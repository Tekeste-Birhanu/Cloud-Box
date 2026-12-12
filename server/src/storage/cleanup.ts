import type { Prisma } from '../generated/prisma/client.js'
import {
  AbortMultipartUploadCommand,
  DeleteObjectsCommand,
  ListMultipartUploadsCommand,
  type MultipartUpload,
} from '@aws-sdk/client-s3'
import { objectStorageConfig } from '../config/env.js'
import { prisma } from '../config/database.js'
import { HttpError } from '../shared/http-error.js'
import { objectStorageClient } from './client.js'

const DELETE_BATCH_SIZE = 1000
const MAX_DELETE_BATCHES_PER_RUN = 10
const MULTIPART_GRACE_MS = 3 * 60 * 60 * 1000

export async function enqueueObjectCleanup(
  tx: Prisma.TransactionClient,
  objects: Array<{ objectKey: string; sizeBytes: bigint; availableAt?: Date }>,
  availableAt = new Date(),
) {
  if (!objects.length) return
  await tx.storageCleanup.createMany({
    data: objects.map(({ objectKey, sizeBytes, availableAt: objectAvailableAt }) => ({
      objectKey,
      sizeBytes,
      availableAt: objectAvailableAt ?? availableAt,
    })),
    skipDuplicates: true,
  })
}

export async function cleanupQueuedStorageObjects(now = new Date()) {
  let deleted = 0
  for (let batchNumber = 0; batchNumber < MAX_DELETE_BATCHES_PER_RUN; batchNumber += 1) {
    const jobs = await prisma.storageCleanup.findMany({
      where: { availableAt: { lte: now } },
      orderBy: [{ availableAt: 'asc' }, { createdAt: 'asc' }],
      take: DELETE_BATCH_SIZE,
      select: { id: true, objectKey: true },
    })
    if (!jobs.length) break

    const response = await objectStorageClient.send(
      new DeleteObjectsCommand({
        Bucket: objectStorageConfig.bucket,
        Delete: { Objects: jobs.map(({ objectKey }) => ({ Key: objectKey })) },
      }),
    )
    if (response.Errors?.length) {
      throw new HttpError(503, 'STORAGE_UNAVAILABLE', 'Storage cleanup could not finish. It will be retried.')
    }

    const removed = await prisma.storageCleanup.deleteMany({ where: { id: { in: jobs.map(({ id }) => id) } } })
    deleted += removed.count
    if (removed.count === 0) break
  }
  return { deleted }
}

export async function cleanupAbandonedMultipartUploads(now = new Date()) {
  const olderThan = new Date(now.getTime() - MULTIPART_GRACE_MS)
  let keyMarker: string | undefined
  let uploadIdMarker: string | undefined
  let aborted = 0
  let hasMorePages = true

  while (hasMorePages) {
    const page = await objectStorageClient.send(
      new ListMultipartUploadsCommand({
        Bucket: objectStorageConfig.bucket,
        Prefix: 'staging/',
        MaxUploads: DELETE_BATCH_SIZE,
        ...(keyMarker ? { KeyMarker: keyMarker } : {}),
        ...(uploadIdMarker ? { UploadIdMarker: uploadIdMarker } : {}),
      }),
    )
    const staleUploads = selectStaleMultipartUploads(page.Uploads ?? [], olderThan)
    for (const upload of staleUploads) {
      try {
        await objectStorageClient.send(
          new AbortMultipartUploadCommand({
            Bucket: objectStorageConfig.bucket,
            Key: upload.Key!,
            UploadId: upload.UploadId!,
          }),
        )
        aborted += 1
      } catch (error) {
        if (!isMissingMultipartUpload(error)) throw error
      }
    }

    hasMorePages = Boolean(page.IsTruncated)
    if (!hasMorePages) continue
    const lastUpload = page.Uploads?.at(-1)
    keyMarker = page.NextKeyMarker ?? lastUpload?.Key
    uploadIdMarker = page.NextUploadIdMarker ?? lastUpload?.UploadId
    if (!keyMarker || !uploadIdMarker) {
      throw new HttpError(503, 'STORAGE_UNAVAILABLE', 'Storage cleanup could not continue. It will be retried.')
    }
  }

  return { aborted }
}

export function selectStaleMultipartUploads(uploads: MultipartUpload[], olderThan: Date) {
  return uploads.filter(
    (upload) =>
      upload.Key?.startsWith('staging/') &&
      upload.UploadId &&
      upload.Initiated &&
      upload.Initiated <= olderThan,
  )
}

function isMissingMultipartUpload(error: unknown) {
  if (typeof error !== 'object' || error === null) return false
  const candidate = error as { name?: string; Code?: string }
  return candidate.name === 'NoSuchUpload' || candidate.Code === 'NoSuchUpload'
}
