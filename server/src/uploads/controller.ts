import type { RequestHandler } from 'express'
import { cancelUpload, completeUpload, reserveUploads } from './service.js'

export const uploadController = {
  reserve: (async (req, res) => {
    const results = await reserveUploads(
      req.session.accountId!,
      req.body?.parentId,
      req.body?.files,
    )
    res.status(results.some((result) => result.status === 'ready') ? 201 : 200).json({ results })
  }) satisfies RequestHandler,
  complete: (async (req, res) => {
    const item = await completeUpload(req.session.accountId!, req.params.uploadId)
    res.status(200).json({ item })
  }) satisfies RequestHandler,
  cancel: (async (req, res) => {
    const result = await cancelUpload(req.session.accountId!, req.params.uploadId)
    res.status(200).json(result)
  }) satisfies RequestHandler,
}
