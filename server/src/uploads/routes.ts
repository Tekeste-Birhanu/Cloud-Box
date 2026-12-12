import { Router } from 'express'
import { requireAccount } from '../auth/middleware.js'
import { uploadController } from './controller.js'

export const uploadRouter = Router()

uploadRouter.post('/uploads', requireAccount, uploadController.reserve)
uploadRouter.post('/uploads/:uploadId/complete', requireAccount, uploadController.complete)
uploadRouter.delete('/uploads/:uploadId', requireAccount, uploadController.cancel)
