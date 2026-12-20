import { Router } from 'express'
import { requireAccount } from '../auth/middleware.js'
import { folderController } from './controller.js'

export const folderRouter = Router()

folderRouter.get('/items', requireAccount, folderController.listItems)
folderRouter.get('/items/:itemId/details', requireAccount, folderController.itemDetails)
folderRouter.patch('/items/:itemId/quick-access', requireAccount, folderController.quickAccess)
folderRouter.get('/folders', requireAccount, folderController.listFolders)
folderRouter.get('/type-view-counts', requireAccount, folderController.typeViewCounts)
folderRouter.get('/trash', requireAccount, folderController.listTrash)
folderRouter.get('/storage/usage', requireAccount, folderController.storageUsage)
folderRouter.post('/folders', requireAccount, folderController.create)
folderRouter.patch('/items/:itemId', requireAccount, folderController.rename)
folderRouter.post('/items/:itemId/move', requireAccount, folderController.move)
folderRouter.post('/items/:itemId/trash', requireAccount, folderController.trash)
folderRouter.post('/trash/:itemId/restore', requireAccount, folderController.restore)
folderRouter.delete('/trash/:itemId', requireAccount, folderController.permanentlyDelete)
