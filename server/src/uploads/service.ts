import { createHmac, randomBytes, randomUUID } from 'node:crypto'
import {
  GetObjectCommand,
  HeadObjectCommand,
} from '@aws-sdk/client-s3'
import { prisma } from '../config/database.js'
import { uploadConfig } from '../config/env.js'
import { HttpError } from '../shared/http-error.js'
import { objectStorageClient } from '../storage/client.js'
import { lockProjectQuota } from '../storage/quota-lock.js'
import { enqueueObjectCleanup } from '../storage/cleanup.js'
import { objectStorageConfig } from '../config/env.js'
import { parseUuid, validateItemName } from '../shared/validation.js'

const ACCOUNT_QUOTA_BYTES = 1_000_000_000n
const PROJECT_QUOTA_BYTES = 8_000_000_000n
const RESERVATION_TTL_MS = 2 * 60 * 60 * 1000
const UPLOAD_TOKEN_TTL_MS = 15 * 60 * 1000
const LIVE_RESERVATION_STATUSES = ['ACTIVE', 'STREAMING', 'STAGED'] as const

type ValidatedUpload = {
  fileName: string
  nameKey: string
  sizeBytes: bigint
  declaredMimeType: string | null
  replaceItemId: string | null
}

type ReservationResult =
  | {
      index: number
      fileName: string
      status: 'ready'
      uploadId: string
      uploadUrl: string
      uploadToken: string
      tokenExpiresAt: string
      reservationExpiresAt: string
    }
  | {
      index: number
      fileName: string | null
      status: 'error'
      error: { code: string; message: string }
      conflictItemId?: string
      conflictItemKind?: 'FILE' | 'FOLDER'
    }

export async function reserveUploads(
  accountId: string,
  parentValue: unknown,
  filesValue: unknown,
): Promise<ReservationResult[]> {
  const parentId = parentValue === null ? null : parseUuid(parentValue, 'parent id')
  if (!Array.isArray(filesValue) || filesValue.length === 0) {
    throw new HttpError(400, 'INVALID_FILES', 'Choose at least one file to upload.')
  }

  const results: ReservationResult[] = []
  for (const [index, rawFile] of filesValue.entries()) {
    const suppliedName =
      typeof rawFile === 'object' &&
      rawFile !== null &&
      'name' in rawFile &&
      typeof rawFile.name === 'string'
        ? rawFile.name
        : null
    try {
      const file = validateUpload(rawFile)
      results.push(await reserveOneUpload(accountId, parentId, file, index))
    } catch (error) {
      if (!(error instanceof HttpError)) throw error
      results.push({
        index,
        fileName: suppliedName,
        status: 'error',
        error: { code: error.code, message: error.message },
        ...(error instanceof UploadNameConflictError
          ? {
              conflictItemId: error.conflictItemId,
              conflictItemKind: error.conflictItemKind,
            }
          : {}),
      })
    }
  }
  return results
}

export async function completeUpload(accountId: string, uploadIdValue: unknown) {
  const uploadId = parseUuid(uploadIdValue, 'upload id')
  const reservation = await prisma.uploadReservation.findFirst({
    where: { id: uploadId, userId: accountId },
    select: {
      id: true,
      userId: true,
      parentId: true,
      replaceItemId: true,
      fileName: true,
      nameKey: true,
      stagingObjectKey: true,
      reservedBytes: true,
      actualBytes: true,
      status: true,
      expiresAt: true,
    },
  })
  if (!reservation) throw new HttpError(404, 'UPLOAD_NOT_FOUND', 'This upload is unavailable.')
  if (reservation.status === 'COMPLETED') {
    throw new HttpError(409, 'UPLOAD_ALREADY_COMPLETED', 'This upload has already been completed.')
  }
  if (reservation.status !== 'STAGED' || reservation.expiresAt <= new Date()) {
    throw new HttpError(409, 'UPLOAD_NOT_READY', 'This upload is not ready to be completed.')
  }
  if (reservation.actualBytes === null || reservation.actualBytes !== reservation.reservedBytes) {
    await failStagedReservation(reservation.id, reservation.stagingObjectKey)
    throw new HttpError(
      409,
      'UPLOAD_SIZE_MISMATCH',
      'The staged file does not match its reservation.',
    )
  }

  let storedSize: number | undefined
  let mimeType = 'application/octet-stream'
  try {
    const head = await objectStorageClient.send(
      new HeadObjectCommand({
        Bucket: objectStorageConfig.bucket,
        Key: reservation.stagingObjectKey,
      }),
    )
    storedSize = head.ContentLength
    if (storedSize === undefined || BigInt(storedSize) !== reservation.reservedBytes) {
      await failStagedReservation(reservation.id, reservation.stagingObjectKey)
      throw new HttpError(
        409,
        'UPLOAD_SIZE_MISMATCH',
        'The staged file does not match its reservation.',
      )
    }
    if (storedSize > 0) {
      const sample = await objectStorageClient.send(
        new GetObjectCommand({
          Bucket: objectStorageConfig.bucket,
          Key: reservation.stagingObjectKey,
          Range: 'bytes=0-4100',
        }),
      )
      const bytes = await sample.Body?.transformToByteArray()
      mimeType = detectMimeType(bytes ?? new Uint8Array())
    }
  } catch (error) {
    if (error instanceof HttpError) throw error
    if (isObjectNotFound(error)) {
      await failStagedReservation(reservation.id, reservation.stagingObjectKey)
      throw new HttpError(409, 'STAGED_OBJECT_MISSING', 'The staged file is no longer available.')
    }
    throw new HttpError(503, 'STORAGE_UNAVAILABLE', 'Storage is temporarily unavailable.')
  }

  let item: { id: string; name: string; parentId: string | null; kind: 'FILE' }
  try {
    item = await prisma.$transaction(async (tx) => {
      await lockProjectQuota(tx)
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR UPDATE`
      const rows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "UploadReservation"
        WHERE "id" = ${reservation.id}::uuid AND "userId" = ${accountId}::uuid
        FOR UPDATE
      `
      if (rows.length === 0) {
        throw new HttpError(404, 'UPLOAD_NOT_FOUND', 'This upload is unavailable.')
      }
      const current = await tx.uploadReservation.findFirst({
        where: {
          id: reservation.id,
          userId: accountId,
          status: 'STAGED',
          expiresAt: { gt: new Date() },
          actualBytes: reservation.reservedBytes,
        },
        select: {
          id: true,
          parentId: true,
          replaceItemId: true,
          fileName: true,
          nameKey: true,
          stagingObjectKey: true,
        },
      })
      if (!current) {
        throw new HttpError(
          409,
          'UPLOAD_NOT_READY',
          'This upload is no longer ready to be completed.',
        )
      }
      if (current.parentId) {
        const parent = await tx.driveItem.findFirst({
          where: { id: current.parentId, ownerId: accountId, kind: 'FOLDER', trashedAt: null },
          select: { id: true },
        })
        if (!parent)
          throw new HttpError(
            409,
            'UPLOAD_DESTINATION_UNAVAILABLE',
            'The destination folder is no longer available.',
          )
      }

      let savedItem: typeof item
      if (current.replaceItemId) {
        const replacement = await tx.driveItem.findFirst({
          where: {
            id: current.replaceItemId,
            ownerId: accountId,
            parentId: current.parentId,
            kind: 'FILE',
            trashedAt: null,
          },
          select: { id: true, name: true, parentId: true, kind: true, content: true },
        })
        if (
          !replacement?.content ||
          replacement.name.toLowerCase() !== current.fileName.toLowerCase()
        ) {
          throw new HttpError(
            409,
            'REPLACEMENT_UNAVAILABLE',
            'The file selected for replacement is no longer available.',
          )
        }
        await enqueueObjectCleanup(tx, [{
          objectKey: replacement.content.objectKey,
          sizeBytes: replacement.content.sizeBytes,
        }])
        await tx.fileContent.update({
          where: { itemId: replacement.id },
          data: {
            objectKey: current.stagingObjectKey,
            sizeBytes: reservation.reservedBytes,
            mimeType,
          },
        })
        savedItem = {
          id: replacement.id,
          name: replacement.name,
          parentId: replacement.parentId,
          kind: 'FILE',
        }
      } else {
        const created = await tx.driveItem.create({
          data: {
            ownerId: accountId,
            parentId: current.parentId,
            name: current.fileName,
            nameKey: current.nameKey,
            kind: 'FILE',
            content: {
              create: {
                mimeType,
                objectKey: current.stagingObjectKey,
                sizeBytes: reservation.reservedBytes,
              },
            },
          },
          select: { id: true, name: true, parentId: true, kind: true },
        })
        savedItem = { ...created, kind: 'FILE' }
      }
      await tx.uploadReservation.update({
        where: { id: current.id },
        data: { status: 'COMPLETED', completedAt: new Date() },
      })
      return savedItem
    })
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new HttpError(409, 'NAME_IN_USE', 'This name is now used in that folder.')
    }
    throw error
  }

  return {
    id: item.id,
    name: item.name,
    parentId: item.parentId,
    kind: item.kind,
    sizeBytes: reservation.reservedBytes.toString(),
    mimeType,
  }
}

export async function cancelUpload(accountId: string, uploadIdValue: unknown) {
  const uploadId = parseUuid(uploadIdValue, 'upload id')
  const result = await prisma.$transaction(async (tx) => {
    await lockProjectQuota(tx)
    const rows = await tx.$queryRaw<
      Array<{ id: string; stagingObjectKey: string; status: string; reservedBytes: bigint }>
    >`
      SELECT "id", "stagingObjectKey", "status", "reservedBytes"
      FROM "UploadReservation"
      WHERE "id" = ${uploadId}::uuid AND "userId" = ${accountId}::uuid
      FOR UPDATE
    `
    const reservation = rows[0]
    if (!reservation) throw new HttpError(404, 'UPLOAD_NOT_FOUND', 'This upload is unavailable.')
    if (reservation.status === 'COMPLETED') return { status: 'completed' as const }
    if (reservation.status === 'CANCELLED') return { status: 'cancelled' as const }
    if (!LIVE_RESERVATION_STATUSES.includes(reservation.status as (typeof LIVE_RESERVATION_STATUSES)[number])) {
      return { status: 'ended' as const }
    }
    await tx.uploadReservation.update({
      where: { id: reservation.id },
      data: { status: 'CANCELLED' },
    })
    await enqueueObjectCleanup(
      tx,
      [{ objectKey: reservation.stagingObjectKey, sizeBytes: reservation.reservedBytes }],
      reservation.status === 'STREAMING' ? new Date(Date.now() + 3 * 60 * 60 * 1000) : new Date(),
    )
    return {
      status: 'cancelled' as const,
    }
  })
  return { status: result.status }
}

export async function cleanupExpiredUploadReservations(now = new Date()) {
  const cleanup = await prisma.$transaction(async (tx) => {
    await lockProjectQuota(tx)
    const expiredReservations = await tx.$queryRaw<Array<{
      id: string
      status: string
      stagingObjectKey: string
      reservedBytes: bigint
    }>>`
      SELECT "id", "status", "stagingObjectKey", "reservedBytes"
      FROM "UploadReservation"
      WHERE "status" IN ('ACTIVE', 'STREAMING', 'STAGED') AND "expiresAt" <= ${now}
      FOR UPDATE
    `
    if (expiredReservations.length) {
      await tx.uploadReservation.updateMany({
        where: { id: { in: expiredReservations.map(({ id }) => id) } },
        data: { status: 'EXPIRED' },
      })
    }
    const terminalReservations = await tx.uploadReservation.findMany({
      where: {
        status: { in: ['EXPIRED', 'FAILED', 'CANCELLED'] },
        expiresAt: { lte: now },
      },
      select: { stagingObjectKey: true, reservedBytes: true },
    })
    const delayedKeys = new Set(
      expiredReservations.filter(({ status }) => status === 'STREAMING').map(({ stagingObjectKey }) => stagingObjectKey),
    )
    await enqueueObjectCleanup(
      tx,
      terminalReservations.map(({ stagingObjectKey, reservedBytes }) => ({ objectKey: stagingObjectKey, sizeBytes: reservedBytes })),
      new Date(now.getTime() + (delayedKeys.size ? 3 * 60 * 60 * 1000 : 0)),
    )
    return { expiredCount: expiredReservations.length }
  })
  await prisma.uploadReservation.deleteMany({
    where: {
      status: { in: ['COMPLETED', 'CANCELLED', 'EXPIRED', 'FAILED'] },
      updatedAt: { lte: new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000) },
    },
  })
  return { expiredReservations: cleanup.expiredCount }
}

async function failStagedReservation(id: string, stagingObjectKey: string) {
  await prisma.$transaction(async (tx) => {
    await lockProjectQuota(tx)
    const reservation = await tx.uploadReservation.findFirst({
      where: { id, status: 'STAGED' },
      select: { id: true, reservedBytes: true },
    })
    if (!reservation) return
    const failed = await tx.uploadReservation.updateMany({
      where: { id: reservation.id, status: 'STAGED' },
      data: { status: 'FAILED' },
    })
    if (failed.count === 1) {
      await enqueueObjectCleanup(tx, [{ objectKey: stagingObjectKey, sizeBytes: reservation.reservedBytes }])
    }
  })
}

function detectMimeType(bytes: Uint8Array): string {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return 'image/jpeg'
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  )
    return 'image/png'
  if (bytes.length >= 12 && ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 4) === 'WEBP')
    return 'image/webp'
  if (ascii(bytes, 0, 5) === '%PDF-') return 'application/pdf'
  if (ascii(bytes, 0, 4) === 'ID3' || isMpegAudioFrame(bytes)) return 'audio/mpeg'
  if (bytes.length >= 12 && ascii(bytes, 4, 4) === 'ftyp') return 'video/mp4'
  if (
    bytes.length >= 4 &&
    bytes[0] === 0x1a &&
    bytes[1] === 0x45 &&
    bytes[2] === 0xdf &&
    bytes[3] === 0xa3
  )
    return 'video/webm'
  return 'application/octet-stream'
}

function ascii(bytes: Uint8Array, offset: number, length: number) {
  return String.fromCharCode(...bytes.subarray(offset, offset + length))
}

function isMpegAudioFrame(bytes: Uint8Array) {
  return bytes.length >= 2 && bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0
}

function isObjectNotFound(error: unknown) {
  return (
    typeof error === 'object' &&
    error !== null &&
    '$metadata' in error &&
    typeof error.$metadata === 'object' &&
    error.$metadata !== null &&
    'httpStatusCode' in error.$metadata &&
    error.$metadata.httpStatusCode === 404
  )
}

function validateUpload(value: unknown): ValidatedUpload {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new HttpError(400, 'INVALID_FILE', 'Enter valid file details.')
  }
  const input = value as Record<string, unknown>
  const { name: fileName, nameKey } = validateItemName(input.name)
  if (
    typeof input.sizeBytes !== 'number' ||
    !Number.isSafeInteger(input.sizeBytes) ||
    input.sizeBytes < 0
  ) {
    throw new HttpError(400, 'INVALID_SIZE', 'Enter a valid nonnegative file size.')
  }
  let declaredMimeType: string | null = null
  if (input.declaredMimeType !== undefined && input.declaredMimeType !== null) {
    if (
      typeof input.declaredMimeType !== 'string' ||
      input.declaredMimeType.length > 255 ||
      [...input.declaredMimeType].some((character) => {
        const codePoint = character.codePointAt(0)!
        return codePoint < 32 || codePoint === 127
      })
    ) {
      throw new HttpError(400, 'INVALID_CONTENT_TYPE', 'Enter a valid content type.')
    }
    declaredMimeType = input.declaredMimeType
  }
  const replaceItemId =
    input.replaceItemId === undefined || input.replaceItemId === null
      ? null
      : parseUuid(input.replaceItemId, 'replacement item id')

  return {
    fileName,
    nameKey,
    sizeBytes: BigInt(input.sizeBytes),
    declaredMimeType,
    replaceItemId,
  }
}

async function reserveOneUpload(
  accountId: string,
  parentId: string | null,
  file: ValidatedUpload,
  index: number,
): Promise<ReservationResult> {
  const now = new Date()
  const tokenExpiresAt = new Date(now.getTime() + UPLOAD_TOKEN_TTL_MS)
  const reservationExpiresAt = new Date(now.getTime() + RESERVATION_TTL_MS)
  const uploadToken = randomBytes(32).toString('base64url')
  const uploadTokenHash = createHmac('sha256', uploadConfig.tokenHmacKey)
    .update(uploadToken)
    .digest('hex')
  const uploadId = randomUUID()
  const stagingObjectKey = `staging/${accountId}/${uploadId}/${randomUUID()}`

  try {
    const reservation = await prisma.$transaction(async (tx) => {
      await lockProjectQuota(tx)
      const userRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR UPDATE
      `
      if (userRows.length === 0) {
        throw new HttpError(401, 'UNAUTHENTICATED', 'Sign in to continue.')
      }

      await tx.uploadReservation.updateMany({
        where: {
          status: { in: [...LIVE_RESERVATION_STATUSES] },
          expiresAt: { lte: now },
        },
        data: { status: 'EXPIRED' },
      })

      if (parentId) {
        const parent = await tx.driveItem.findFirst({
          where: { id: parentId, ownerId: accountId, kind: 'FOLDER', trashedAt: null },
          select: { id: true },
        })
        if (!parent) {
          throw new HttpError(404, 'FOLDER_NOT_FOUND', 'This folder is unavailable.')
        }
      }

      const nameReservation = await tx.uploadReservation.findFirst({
        where: {
          userId: accountId,
          parentId,
          nameKey: file.nameKey,
          status: { in: [...LIVE_RESERVATION_STATUSES] },
          expiresAt: { gt: now },
        },
        select: { id: true },
      })
      if (nameReservation) {
        throw new HttpError(
          409,
          'NAME_IN_USE',
          'An upload with this name is already in progress in that folder.',
        )
      }

      const activeName = await tx.driveItem.findFirst({
        where: { ownerId: accountId, parentId, nameKey: file.nameKey, trashedAt: null },
        select: { id: true, kind: true },
      })

      let replacementSize = 0n
      if (file.replaceItemId) {
        const replacement = await tx.driveItem.findFirst({
          where: {
            id: file.replaceItemId,
            ownerId: accountId,
            parentId,
            kind: 'FILE',
            trashedAt: null,
          },
          select: { id: true, name: true, nameKey: true, content: { select: { sizeBytes: true } } },
        })
        if (!replacement?.content) {
          throw new HttpError(404, 'FILE_NOT_FOUND', 'The file to replace is unavailable.')
        }
        if (replacement.nameKey !== file.nameKey || activeName?.id !== replacement.id) {
          if (activeName) {
            throw new UploadNameConflictError(
              activeName.id,
              activeName.kind,
              'Choose the matching file to replace or keep both with a numbered name.',
            )
          }
          throw new HttpError(409, 'NAME_IN_USE', 'Choose the matching file to replace.')
        }
        replacementSize = replacement.content.sizeBytes
        file.fileName = replacement.name
      } else if (activeName) {
        throw new UploadNameConflictError(
          activeName.id,
          activeName.kind,
          'This name is already used in that folder. Replace the file or keep both with a numbered name.',
        )
      }

      const [accountContent, projectContent, projectReservations, pendingStorageCleanup, accountReservationRows] =
        await Promise.all([
          tx.fileContent.aggregate({
            where: { item: { ownerId: accountId } },
            _sum: { sizeBytes: true },
          }),
          tx.fileContent.aggregate({ _sum: { sizeBytes: true } }),
          tx.uploadReservation.aggregate({
            where: {
              status: { in: [...LIVE_RESERVATION_STATUSES] },
              expiresAt: { gt: now },
            },
            _sum: { reservedBytes: true },
          }),
          tx.storageCleanup.aggregate({ _sum: { sizeBytes: true } }),
          tx.$queryRaw<Array<{ bytes: bigint }>>`
            SELECT COALESCE(
              SUM(
                CASE
                  WHEN r."replaceItemId" IS NULL THEN r."reservedBytes"
                  ELSE GREATEST(r."reservedBytes" - COALESCE(f."sizeBytes", 0::bigint), 0::bigint)
                END
              ),
              0::bigint
            ) AS "bytes"
            FROM "UploadReservation" r
            LEFT JOIN "FileContent" f ON f."itemId" = r."replaceItemId"
            WHERE r."userId" = ${accountId}::uuid
              AND r."status" IN ('ACTIVE', 'STREAMING', 'STAGED')
              AND r."expiresAt" > ${now}
          `,
        ])

      const accountUsed = accountContent._sum.sizeBytes ?? 0n
      const accountReserved = BigInt(accountReservationRows[0]?.bytes ?? 0n)
      const accountIncrement = file.replaceItemId
        ? file.sizeBytes > replacementSize
          ? file.sizeBytes - replacementSize
          : 0n
        : file.sizeBytes
      if (accountUsed + accountReserved + accountIncrement > ACCOUNT_QUOTA_BYTES) {
        throw new HttpError(
          409,
          'QUOTA_EXCEEDED',
          'There is not enough account storage available for this file.',
        )
      }

      const projectUsed = projectContent._sum.sizeBytes ?? 0n
      const projectReserved = projectReservations._sum.reservedBytes ?? 0n
      const pendingDeletionBytes = pendingStorageCleanup._sum.sizeBytes ?? 0n
      if (projectUsed + projectReserved + pendingDeletionBytes + file.sizeBytes > PROJECT_QUOTA_BYTES) {
        throw new HttpError(
          409,
          'PROJECT_STORAGE_LIMIT',
          'CloudBox cannot accept more uploads right now.',
        )
      }

      return tx.uploadReservation.create({
        data: {
          id: uploadId,
          userId: accountId,
          parentId,
          replaceItemId: file.replaceItemId,
          fileName: file.fileName,
          nameKey: file.nameKey,
          declaredMimeType: file.declaredMimeType,
          reservedBytes: file.sizeBytes,
          stagingObjectKey,
          uploadTokenHash,
          createdAt: now,
          expiresAt: reservationExpiresAt,
        },
        select: { id: true, fileName: true, expiresAt: true },
      })
    })

    return {
      index,
      fileName: reservation.fileName,
      status: 'ready',
      uploadId: reservation.id,
      uploadUrl: new URL(`/v1/uploads/${reservation.id}/content`, uploadConfig.serviceOrigin).href,
      uploadToken,
      tokenExpiresAt: tokenExpiresAt.toISOString(),
      reservationExpiresAt: reservation.expiresAt.toISOString(),
    }
  } catch (error) {
    if (isUniqueConflict(error)) {
      const existing = await prisma.driveItem.findFirst({
        where: { ownerId: accountId, parentId, nameKey: file.nameKey, trashedAt: null },
        select: { id: true, kind: true },
      })
      if (existing) {
        throw new UploadNameConflictError(
          existing.id,
          existing.kind,
          'This name is already used in that folder. Replace the file or keep both with a numbered name.',
        )
      }
      throw new HttpError(409, 'UPLOAD_IN_PROGRESS', 'This file already has an upload in progress.')
    }
    throw error
  }
}

class UploadNameConflictError extends HttpError {
  constructor(
    readonly conflictItemId: string,
    readonly conflictItemKind: 'FILE' | 'FOLDER',
    message: string,
  ) {
    super(409, 'NAME_IN_USE', message)
  }
}

function isUniqueConflict(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002'
}
