import { createHash } from 'node:crypto'
import { GetObjectCommand } from '@aws-sdk/client-s3'
import { Router } from 'express'
import type { RequestHandler } from 'express'
import { pipeline } from 'node:stream/promises'
import { prisma } from '../config/database.js'
import { requireAccount } from '../auth/middleware.js'
import { objectStorageConfig } from '../config/env.js'
import { objectStorageClient } from '../storage/client.js'
import { HttpError } from '../shared/http-error.js'
import { detectMimeType, inlineMimeTypes } from '../shared/mime-type.js'
import { parseUuid } from '../shared/validation.js'

export const fileRouter = Router()

fileRouter.get('/files/:fileId/content', requireAccount, (async (req, res) => {
  const fileId = parseUuid(req.params.fileId, 'file id')
  const file = await prisma.driveItem.findFirst({
    where: { id: fileId, ownerId: req.session.accountId!, kind: 'FILE', trashedAt: null },
    select: {
      name: true,
      updatedAt: true,
      content: { select: { objectKey: true, mimeType: true, sizeBytes: true } },
    },
  })
  if (!file?.content) throw new HttpError(404, 'FILE_NOT_FOUND', 'This file is unavailable.')

  const { content } = file
  const size = content.sizeBytes
  const isDownload = req.query.download === '1'
  if (req.query.download !== undefined && !isDownload)
    throw new HttpError(400, 'INVALID_DOWNLOAD_MODE', 'Choose a valid file response mode.')

  let verifiedMimeType = content.mimeType
  if (
    !isDownload &&
    !inlineMimeTypes.has(verifiedMimeType) &&
    file.name.toLowerCase().endsWith('.mp3') &&
    size > 0n
  ) {
    let isVerifiedMp3: boolean
    try {
      const sample = await objectStorageClient.send(
        new GetObjectCommand({
          Bucket: objectStorageConfig.bucket,
          Key: content.objectKey,
          Range: 'bytes=0-4100',
        }),
      )
      const sampleBytes = await sample.Body?.transformToByteArray()
      isVerifiedMp3 = detectMimeType(sampleBytes ?? new Uint8Array()) === 'audio/mpeg'
    } catch {
      throw new HttpError(
        503,
        'FILE_STORAGE_UNAVAILABLE',
        'This file is temporarily unavailable. Try again.',
      )
    }
    if (isVerifiedMp3) {
      verifiedMimeType = 'audio/mpeg'
      await prisma.fileContent.updateMany({
        where: {
          itemId: fileId,
          objectKey: content.objectKey,
          mimeType: content.mimeType,
        },
        data: { mimeType: verifiedMimeType },
      })
    }
  }

  const isInline = inlineMimeTypes.has(verifiedMimeType)
  const mimeType = isInline ? verifiedMimeType : 'application/octet-stream'
  const etag = `"${createHash('sha256')
    .update(`${fileId}:${content.objectKey}:${size}:${verifiedMimeType}:${file.name}:${file.updatedAt.toISOString()}`)
    .digest('hex')}"`
  const cacheHeaders = {
    ETag: etag,
    'Last-Modified': file.updatedAt.toUTCString(),
    'Cache-Control': 'private, no-cache',
    'X-Content-Type-Options': 'nosniff',
    Vary: 'Cookie',
  }
  res.set(cacheHeaders)
  if (matchesEtag(req.get('if-none-match'), etag)) return res.status(304).end()

  const disposition = isDownload || !isInline ? 'attachment' : 'inline'
  const fileName = contentDispositionName(file.name)
  res.set({
    'Content-Type': mimeType,
    'Content-Disposition': `${disposition}; filename="${fileName.ascii}"; filename*=UTF-8''${fileName.encoded}`,
    'Accept-Ranges': 'bytes',
  })

  const ifRange = req.get('if-range')
  const rangeHeader = !ifRange || ifRange === etag ? req.get('range') : undefined
  const range = rangeHeader ? parseRange(rangeHeader, size) : null
  if (rangeHeader && !range) {
    res.set('Content-Range', `bytes */${size}`)
    return res.status(416).end()
  }

  let object
  try {
    object = await objectStorageClient.send(new GetObjectCommand({
      Bucket: objectStorageConfig.bucket,
      Key: content.objectKey,
      ...(range ? { Range: `bytes=${range.start}-${range.end}` } : {}),
    }))
  } catch {
    throw new HttpError(503, 'FILE_STORAGE_UNAVAILABLE', 'This file is temporarily unavailable. Try again.')
  }
  if (!object.Body) throw new HttpError(503, 'FILE_STORAGE_UNAVAILABLE', 'This file is temporarily unavailable. Try again.')

  if (range) {
    res.status(206).set({
      'Content-Length': String(range.end - range.start + 1n),
      'Content-Range': `bytes ${range.start}-${range.end}/${size}`,
    })
  } else {
    res.status(200).set('Content-Length', String(size))
  }
  try {
    await pipeline(object.Body as NodeJS.ReadableStream, res)
  } catch {
    if (!res.destroyed) res.destroy()
  }
}) satisfies RequestHandler)

function matchesEtag(header: string | undefined, etag: string) {
  return header?.split(',').some((value) => value.trim() === '*' || value.trim() === etag) ?? false
}

function parseRange(header: string, size: bigint): { start: bigint; end: bigint } | null {
  const match = /^bytes=(\d*)-(\d*)$/.exec(header.trim())
  if (!match || size <= 0n || (!match[1] && !match[2])) return null
  if (!match[1]) {
    const suffix = BigInt(match[2]!)
    if (suffix <= 0n) return null
    return { start: suffix >= size ? 0n : size - suffix, end: size - 1n }
  }
  const start = BigInt(match[1])
  const end = match[2] ? BigInt(match[2]) : size - 1n
  if (start >= size || end < start) return null
  return { start, end: end >= size ? size - 1n : end }
}

function contentDispositionName(name: string) {
  const ascii = name.replace(/[^\x20-\x7e]|["\\]/g, '_')
  const encoded = encodeURIComponent(name).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16).toUpperCase()}`)
  return { ascii, encoded }
}
