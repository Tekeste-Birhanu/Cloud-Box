import { createHmac, timingSafeEqual } from 'node:crypto'
import type { IncomingHttpHeaders, IncomingMessage, ServerResponse } from 'node:http'
import type { Http2ServerRequest, Http2ServerResponse } from 'node:http2'
import {
  AbortMultipartUploadCommand,
  CompleteMultipartUploadCommand,
  CreateMultipartUploadCommand,
  DeleteObjectCommand,
  PutObjectCommand,
  UploadPartCommand,
} from '@aws-sdk/client-s3'
import { appOrigin, objectStorageConfig, uploadConfig } from '../config/env.js'
import { prisma } from '../config/database.js'
import { parseUuid } from '../shared/validation.js'
import { objectStorageClient } from '../storage/client.js'
import { enqueueObjectCleanup } from '../storage/cleanup.js'
import { lockProjectQuota } from '../storage/quota-lock.js'

const SINGLE_PUT_MAX_BYTES = 8 * 1024 * 1024
const MULTIPART_PART_BYTES = 8 * 1024 * 1024
const UPLOAD_TOKEN_TTL_MS = 15 * 60 * 1000

type StreamRequest = AsyncIterable<Uint8Array> & {
  method?: string | undefined
  url?: string | undefined
  headers: IncomingHttpHeaders | Http2ServerRequest['headers']
  resume(): unknown
}

type StreamResponse = {
  headersSent: boolean
  setHeader(name: string, value: string): void
  writeHead(status: number): void
  end(body?: string): void
}

type Reservation = NonNullable<Awaited<ReturnType<typeof findReservation>>>

class UploadRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
}

export function createStreamingUploadHandler() {
  return (
    request: IncomingMessage | Http2ServerRequest,
    response: ServerResponse | Http2ServerResponse,
  ) => {
    const streamResponse: StreamResponse = {
      get headersSent() {
        return response.headersSent
      },
      setHeader(name, value) {
        response.setHeader(name, value)
      },
      writeHead(status) {
        const writeHead = response as unknown as { writeHead(status: number): unknown }
        writeHead.writeHead(status)
      },
      end(body) {
        if (body === undefined) response.end()
        else response.end(body)
      },
    }
    void handleUpload(request, streamResponse).catch((error: unknown) => {
      console.error(
        'Unhandled streaming upload error',
        error instanceof Error ? error.name : 'unknown',
      )
      sendError(streamResponse, 500, 'UPLOAD_FAILED', 'The upload could not be completed.')
    })
  }
}

async function handleUpload(request: StreamRequest, response: StreamResponse) {
  const origin = getHeader(request.headers, 'origin')
  if (origin && origin !== appOrigin) {
    sendError(response, 403, 'ORIGIN_NOT_ALLOWED', 'This upload origin is not allowed.')
    return
  }

  const match = /^\/v1\/uploads\/([^/]+)\/content$/u.exec(request.url ?? '')
  if (!match) {
    sendError(response, 404, 'NOT_FOUND', 'The requested upload was not found.')
    return
  }

  if (request.method === 'OPTIONS') {
    handlePreflight(request, response, origin)
    return
  }
  if (request.method !== 'PUT') {
    response.setHeader('Allow', 'PUT, OPTIONS')
    sendError(response, 405, 'METHOD_NOT_ALLOWED', 'Use PUT to upload file bytes.')
    return
  }
  if (origin) setCorsHeaders(response, origin)

  let uploadId: string
  try {
    uploadId = parseUuid(match[1], 'upload id')
  } catch {
    sendError(response, 400, 'INVALID_UPLOAD_ID', 'Enter a valid upload ID.')
    return
  }

  const authorization = getHeader(request.headers, 'authorization')
  const tokenMatch = authorization && /^Bearer ([A-Za-z0-9_-]{43})$/u.exec(authorization)
  if (!tokenMatch) {
    sendError(response, 401, 'UPLOAD_TOKEN_INVALID', 'The upload token is invalid or expired.')
    return
  }

  let reservation: Reservation
  try {
    reservation = await claimReservation(uploadId, tokenMatch[1]!)
  } catch (error) {
    if (error instanceof UploadRequestError) {
      sendError(response, error.status, error.code, error.message)
      return
    }
    throw error
  }

  let multipartUploadId: string | undefined
  let objectMayExist = false
  let stagedSuccessfully = false
  try {
    const contentLength = parseContentLength(request.headers)
    if (contentLength !== null && contentLength > reservation.reservedBytes) {
      request.resume()
      throw new UploadRequestError(
        413,
        'UPLOAD_TOO_LARGE',
        'The file is larger than its reserved size.',
      )
    }

    const uploaded = await streamToStorage(request, reservation, contentLength, (id) => {
      multipartUploadId = id
    })
    multipartUploadId = uploaded.multipartUploadId
    objectMayExist = uploaded.objectMayExist

    if (uploaded.actualBytes !== reservation.reservedBytes) {
      throw new UploadRequestError(
        400,
        'UPLOAD_SIZE_MISMATCH',
        'The received file size does not match its reservation.',
      )
    }

    const staged = await prisma.uploadReservation.updateMany({
      where: {
        id: reservation.id,
        status: 'STREAMING',
        expiresAt: { gt: new Date() },
      },
      data: { status: 'STAGED', actualBytes: uploaded.actualBytes },
    })
    if (staged.count !== 1) {
      throw new UploadRequestError(409, 'UPLOAD_CANCELLED', 'This upload was cancelled or expired.')
    }

    stagedSuccessfully = true
    response.writeHead(204)
    response.end()
  } catch (error) {
    if (stagedSuccessfully) return
    await cleanupFailedUpload(reservation, multipartUploadId, objectMayExist)
    await prisma.$transaction(async (tx) => {
      await lockProjectQuota(tx)
      const failed = await tx.uploadReservation.updateMany({
        where: { id: reservation.id, status: 'STREAMING' },
        data: { status: 'FAILED' },
      })
      if (failed.count === 1) {
        await enqueueObjectCleanup(
          tx,
          [{ objectKey: reservation.stagingObjectKey, sizeBytes: reservation.reservedBytes }],
          new Date(Date.now() + 3 * 60 * 60 * 1000),
        )
      }
    })

    if (response.headersSent) return
    if (error instanceof UploadRequestError) {
      sendError(response, error.status, error.code, error.message)
      return
    }
    const wasDisconnected = 'aborted' in request && request.aborted
    if (wasDisconnected) return
    if (error instanceof StorageError) {
      sendError(response, 503, 'STORAGE_UNAVAILABLE', 'Storage is temporarily unavailable.')
      return
    }
    console.error('Streaming upload failed', error instanceof Error ? error.name : 'unknown')
    sendError(response, 500, 'UPLOAD_FAILED', 'The upload could not be completed.')
  }
}

async function claimReservation(uploadId: string, token: string): Promise<Reservation> {
  const uploadTokenHash = createHmac('sha256', uploadConfig.tokenHmacKey)
    .update(token)
    .digest('hex')
  const reservation = await findReservation(uploadId)
  if (!reservation || !constantTimeHashMatches(reservation.uploadTokenHash, uploadTokenHash)) {
    throw new UploadRequestError(
      401,
      'UPLOAD_TOKEN_INVALID',
      'The upload token is invalid or expired.',
    )
  }

  const now = new Date()
  const tokenExpiresAt = new Date(reservation.createdAt.getTime() + UPLOAD_TOKEN_TTL_MS)
  if (now >= tokenExpiresAt || now >= reservation.expiresAt) {
    if (now >= reservation.expiresAt && isLiveStatus(reservation.status)) {
      await prisma.uploadReservation.updateMany({
        where: { id: reservation.id, status: reservation.status, expiresAt: { lte: now } },
        data: { status: 'EXPIRED' },
      })
    }
    throw new UploadRequestError(
      401,
      'UPLOAD_TOKEN_INVALID',
      'The upload token is invalid or expired.',
    )
  }
  if (reservation.status !== 'ACTIVE') {
    if (reservation.status === 'FAILED' || reservation.status === 'EXPIRED') {
      throw new UploadRequestError(
        401,
        'UPLOAD_TOKEN_INVALID',
        'The upload token is invalid or expired.',
      )
    }
    throw new UploadRequestError(
      409,
      'UPLOAD_ALREADY_CLAIMED',
      'This upload token has already been used.',
    )
  }

  const claimed = await prisma.uploadReservation.updateMany({
    where: {
      id: reservation.id,
      uploadTokenHash,
      status: 'ACTIVE',
      createdAt: { gt: new Date(now.getTime() - UPLOAD_TOKEN_TTL_MS) },
      expiresAt: { gt: now },
    },
    data: { status: 'STREAMING' },
  })
  if (claimed.count !== 1) {
    const latest = await findReservation(uploadId)
    if (latest && latest.uploadTokenHash === uploadTokenHash && latest.status !== 'ACTIVE') {
      throw new UploadRequestError(
        409,
        'UPLOAD_ALREADY_CLAIMED',
        'This upload token has already been used.',
      )
    }
    throw new UploadRequestError(
      401,
      'UPLOAD_TOKEN_INVALID',
      'The upload token is invalid or expired.',
    )
  }
  return reservation
}

async function findReservation(uploadId: string) {
  return prisma.uploadReservation.findUnique({
    where: { id: uploadId },
    select: {
      id: true,
      userId: true,
      parentId: true,
      replaceItemId: true,
      fileName: true,
      declaredMimeType: true,
      reservedBytes: true,
      stagingObjectKey: true,
      uploadTokenHash: true,
      status: true,
      createdAt: true,
      expiresAt: true,
    },
  })
}

function constantTimeHashMatches(storedHash: string, suppliedHash: string) {
  const stored = Buffer.from(storedHash, 'hex')
  const supplied = Buffer.from(suppliedHash, 'hex')
  return stored.length === supplied.length && timingSafeEqual(stored, supplied)
}

function isLiveStatus(status: string) {
  return status === 'ACTIVE' || status === 'STREAMING' || status === 'STAGED'
}

function parseContentLength(headers: StreamRequest['headers']): bigint | null {
  const value = getHeader(headers, 'content-length')
  if (value === undefined) return null
  if (!/^\d+$/u.test(value)) {
    throw new UploadRequestError(400, 'INVALID_CONTENT_LENGTH', 'The upload length is invalid.')
  }
  return BigInt(value)
}

async function streamToStorage(
  request: StreamRequest,
  reservation: Reservation,
  contentLength: bigint | null,
  onMultipartStarted: (uploadId: string) => void,
) {
  let actualBytes = 0n
  let multipartUploadId: string | undefined
  let objectMayExist = false
  let smallChunks: Buffer[] = []
  let pendingPartChunks: Buffer[] = []
  let pendingPartBytes = 0
  const completedParts: Array<{ ETag: string; PartNumber: number }> = []

  async function startMultipart() {
    await ensureStreaming(reservation)
    const created = await storageCommand(() =>
      objectStorageClient.send(
        new CreateMultipartUploadCommand({
          Bucket: objectStorageConfig.bucket,
          Key: reservation.stagingObjectKey,
          ContentType: 'application/octet-stream',
        }),
      ),
    )
    if (!created.UploadId) throw new StorageError()
    multipartUploadId = created.UploadId
    onMultipartStarted(multipartUploadId)
    const initial = Buffer.concat(smallChunks)
    smallChunks = []
    await appendMultipart(initial)
  }

  async function uploadPart(body: Buffer) {
    if (!multipartUploadId) throw new StorageError()
    await ensureStreaming(reservation)
    const partNumber = completedParts.length + 1
    const result = await storageCommand(() =>
      objectStorageClient.send(
        new UploadPartCommand({
          Bucket: objectStorageConfig.bucket,
          Key: reservation.stagingObjectKey,
          UploadId: multipartUploadId,
          PartNumber: partNumber,
          Body: body,
          ContentLength: body.length,
        }),
      ),
    )
    if (!result.ETag) throw new StorageError()
    completedParts.push({ ETag: result.ETag, PartNumber: partNumber })
  }

  async function appendMultipart(data: Buffer) {
    let offset = 0
    while (offset < data.length) {
      const take = Math.min(MULTIPART_PART_BYTES - pendingPartBytes, data.length - offset)
      pendingPartChunks.push(data.subarray(offset, offset + take))
      pendingPartBytes += take
      offset += take
      if (pendingPartBytes === MULTIPART_PART_BYTES) {
        const part = Buffer.concat(pendingPartChunks, pendingPartBytes)
        pendingPartChunks = []
        pendingPartBytes = 0
        await uploadPart(part)
      }
    }
  }

  try {
    if (contentLength !== null && contentLength > BigInt(SINGLE_PUT_MAX_BYTES)) {
      await startMultipart()
    }

    for await (const value of request) {
      const chunk = Buffer.from(value)
      actualBytes += BigInt(chunk.length)
      if (actualBytes > reservation.reservedBytes) {
        request.resume()
        throw new UploadRequestError(
          413,
          'UPLOAD_TOO_LARGE',
          'The file is larger than its reserved size.',
        )
      }

      if (!multipartUploadId && actualBytes <= BigInt(SINGLE_PUT_MAX_BYTES)) {
        smallChunks.push(chunk)
      } else {
        if (!multipartUploadId) await startMultipart()
        await appendMultipart(chunk)
      }
    }

    if (actualBytes !== reservation.reservedBytes) {
      throw new UploadRequestError(
        400,
        'UPLOAD_SIZE_MISMATCH',
        'The received file size does not match its reservation.',
      )
    }

    await ensureStreaming(reservation)
    if (!multipartUploadId) {
      objectMayExist = true
      await storageCommand(() =>
        objectStorageClient.send(
          new PutObjectCommand({
            Bucket: objectStorageConfig.bucket,
            Key: reservation.stagingObjectKey,
            Body: Buffer.concat(smallChunks),
            ContentLength: Number(actualBytes),
            ContentType: 'application/octet-stream',
          }),
        ),
      )
    } else {
      if (pendingPartBytes > 0) {
        const finalPart = Buffer.concat(pendingPartChunks, pendingPartBytes)
        pendingPartChunks = []
        pendingPartBytes = 0
        await uploadPart(finalPart)
      }
      await ensureStreaming(reservation)
      objectMayExist = true
      await storageCommand(() =>
        objectStorageClient.send(
          new CompleteMultipartUploadCommand({
            Bucket: objectStorageConfig.bucket,
            Key: reservation.stagingObjectKey,
            UploadId: multipartUploadId,
            MultipartUpload: { Parts: completedParts },
          }),
        ),
      )
    }
    return { actualBytes, multipartUploadId, objectMayExist }
  } catch (error) {
    if (multipartUploadId) {
      try {
        await objectStorageClient.send(
          new AbortMultipartUploadCommand({
            Bucket: objectStorageConfig.bucket,
            Key: reservation.stagingObjectKey,
            UploadId: multipartUploadId,
          }),
        )
      } catch {
        // The hourly cleanup job also removes abandoned multipart uploads and staging objects.
      }
    }
    if (objectMayExist) {
      try {
        await objectStorageClient.send(
          new DeleteObjectCommand({
            Bucket: objectStorageConfig.bucket,
            Key: reservation.stagingObjectKey,
          }),
        )
      } catch {
        // The hourly cleanup job also removes abandoned staging objects.
      }
    }
    if (error instanceof StorageError) {
      throw new UploadRequestError(
        503,
        'STORAGE_UNAVAILABLE',
        'Storage is temporarily unavailable.',
      )
    }
    throw error
  }
}

async function ensureStreaming(reservation: Reservation) {
  const current = await prisma.uploadReservation.findFirst({
    where: { id: reservation.id, status: 'STREAMING', expiresAt: { gt: new Date() } },
    select: { id: true },
  })
  if (!current) {
    throw new UploadRequestError(409, 'UPLOAD_CANCELLED', 'This upload was cancelled or expired.')
  }
  if (reservation.parentId) {
    const destination = await prisma.driveItem.findFirst({
      where: {
        id: reservation.parentId,
        ownerId: reservation.userId,
        kind: 'FOLDER',
        trashedAt: null,
      },
      select: { id: true },
    })
    if (!destination) {
      throw new UploadRequestError(
        409,
        'UPLOAD_CANCELLED',
        'The destination folder is no longer available.',
      )
    }
  }
  if (reservation.replaceItemId) {
    const replacement = await prisma.driveItem.findFirst({
      where: {
        id: reservation.replaceItemId,
        ownerId: reservation.userId,
        parentId: reservation.parentId,
        kind: 'FILE',
        trashedAt: null,
      },
      select: { id: true },
    })
    if (!replacement) {
      throw new UploadRequestError(
        409,
        'UPLOAD_CANCELLED',
        'The replacement file is no longer available.',
      )
    }
  }
}

async function cleanupFailedUpload(
  reservation: Reservation,
  multipartUploadId: string | undefined,
  objectMayExist: boolean,
) {
  if (multipartUploadId) {
    try {
      await objectStorageClient.send(
        new AbortMultipartUploadCommand({
          Bucket: objectStorageConfig.bucket,
          Key: reservation.stagingObjectKey,
          UploadId: multipartUploadId,
        }),
      )
    } catch {
      // Best effort; scheduled cleanup removes abandoned multipart uploads.
    }
  }
  if (objectMayExist) {
    try {
      await objectStorageClient.send(
        new DeleteObjectCommand({
          Bucket: objectStorageConfig.bucket,
          Key: reservation.stagingObjectKey,
        }),
      )
    } catch {
      // Best effort; scheduled cleanup removes abandoned staging objects.
    }
  }
}

class StorageError extends Error {}

async function storageCommand<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await run()
  } catch {
    throw new StorageError()
  }
}

function handlePreflight(
  request: StreamRequest,
  response: StreamResponse,
  origin: string | undefined,
) {
  const requestedMethod = getHeader(request.headers, 'access-control-request-method')
  const requestedHeaders = getHeader(request.headers, 'access-control-request-headers')
    ?.split(',')
    .map((header) => header.trim().toLowerCase())
  if (
    !origin ||
    requestedMethod !== 'PUT' ||
    !requestedHeaders ||
    requestedHeaders.some((header) => !['authorization', 'content-type'].includes(header))
  ) {
    sendError(response, 403, 'CORS_NOT_ALLOWED', 'This upload request is not allowed.')
    return
  }
  setCorsHeaders(response, origin)
  response.setHeader('Access-Control-Allow-Methods', 'PUT, OPTIONS')
  response.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type')
  response.setHeader('Access-Control-Max-Age', '600')
  response.writeHead(204)
  response.end()
}

function setCorsHeaders(response: StreamResponse, origin: string) {
  response.setHeader('Access-Control-Allow-Origin', origin)
  response.setHeader('Vary', 'Origin')
}

function sendError(response: StreamResponse, status: number, code: string, message: string) {
  if (response.headersSent) return
  response.setHeader('Content-Type', 'application/json; charset=utf-8')
  response.setHeader('Cache-Control', 'no-store')
  response.setHeader('X-Content-Type-Options', 'nosniff')
  response.writeHead(status)
  response.end(JSON.stringify({ error: { code, message } }))
}

function getHeader(
  headers: IncomingHttpHeaders | Http2ServerRequest['headers'],
  name: string,
): string | undefined {
  const value = headers[name]
  return typeof value === 'string' ? value : undefined
}
