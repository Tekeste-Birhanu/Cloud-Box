import type { RequestHandler } from 'express'
import { HttpError } from '../shared/http-error.js'
import { parseUuid } from '../shared/validation.js'
import {
  createFolder,
  getTypeViewCounts,
  listActiveFolders,
  listFolderItems,
  moveItem,
  renameFolder,
} from './service.js'

export const folderController = {
  listItems: (async (req, res) => {
    const rawParentId = req.query.parentId
    const parentId = rawParentId === undefined ? null : parseUuid(rawParentId, 'parent id')
    const items = await listFolderItems(req.session.accountId!, parentId)
    res.json({ items })
  }) satisfies RequestHandler,

  listFolders: (async (req, res) => {
    const folders = await listActiveFolders(req.session.accountId!)
    res.json({ folders })
  }) satisfies RequestHandler,

  typeViewCounts: (async (req, res) => {
    const counts = await getTypeViewCounts(req.session.accountId!)
    res.json({ counts })
  }) satisfies RequestHandler,

  create: (async (req, res) => {
    const folder = await createFolder(req.session.accountId!, {
      name: req.body?.name,
      parentId: req.body?.parentId ?? null,
    })
    res.status(201).json({ folder })
  }) satisfies RequestHandler,

  rename: (async (req, res) => {
    const itemId = parseUuid(req.params.itemId, 'item id')
    if (req.body?.kind !== undefined && req.body.kind !== 'FOLDER')
      throw new HttpError(
        400,
        'INVALID_ITEM_KIND',
        'Only folders can be renamed in this operation.',
      )
    const folder = await renameFolder(req.session.accountId!, itemId, req.body?.name)
    res.json({ folder })
  }) satisfies RequestHandler,

  move: (async (req, res) => {
    const itemId = parseUuid(req.params.itemId, 'item id')
    if (req.body?.kind !== undefined && req.body.kind !== 'FOLDER' && req.body.kind !== 'FILE')
      throw new HttpError(400, 'INVALID_ITEM_KIND', 'Choose a valid item to move.')
    const item = await moveItem(req.session.accountId!, itemId, req.body?.parentId)
    res.json({ item })
  }) satisfies RequestHandler,
}
