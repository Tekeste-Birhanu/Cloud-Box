import { Router } from 'express'
import { requireAccount } from '../auth/middleware.js'
import { folderController } from './controller.js'

export const folderRouter = Router()

folderRouter.get('/items', requireAccount, folderController.listItems)
folderRouter.get('/folders', requireAccount, folderController.listFolders)
folderRouter.get('/type-view-counts', requireAccount, folderController.typeViewCounts)
folderRouter.post('/folders', requireAccount, folderController.create)
folderRouter.patch('/items/:itemId', requireAccount, folderController.rename)
folderRouter.post('/items/:itemId/move', requireAccount, folderController.move)
