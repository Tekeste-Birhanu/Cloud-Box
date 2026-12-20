import type { RequestHandler } from 'express'
import { HttpError } from '../shared/http-error.js'
import { parseUuid } from '../shared/validation.js'
import {
  createFolder,
  getTypeViewCounts,
  listActiveFolders,
  listFolderItems,
  listTrashItems,
  moveItem,
  getStorageUsage,
  permanentlyDeleteTrashedItem,
  restoreTrashedItem,
  renameItem,
  trashItem,
  setQuickAccess,
  getItemDetails,
} from './service.js'

export const folderController = {
  itemDetails: (async (req, res) => {
    const itemId = parseUuid(req.params.itemId, 'item id')
    const item = await getItemDetails(req.session.accountId!, itemId)
    res.json({ item })
  }) satisfies RequestHandler,

  listItems: (async (req, res) => {
    const rawParentId = req.query.parentId
    const parentId = rawParentId === undefined ? null : parseUuid(rawParentId, 'parent id')
    const queryString = (key: string) => {
      const value = req.query[key]
      if (value === undefined) return undefined
      if (typeof value !== 'string') throw new HttpError(400, 'INVALID_QUERY', 'Check the list filters and try again.')
      return value
    }
    const search = queryString('q')?.trim()
    if (search !== undefined && (search.length < 1 || search.length > 255))
      throw new HttpError(400, 'INVALID_SEARCH', 'Enter a search between 1 and 255 characters.')
    const type = queryString('type')
    const types = ['Photos', 'Documents', 'Videos', 'Audio', 'Others']
    if (type && !types.includes(type)) throw new HttpError(400, 'INVALID_TYPE', 'Choose a valid file type.')
    const documentTab = queryString('tab')
    if (documentTab && !['all', 'word', 'pdf', 'spreadsheets', 'presentations'].includes(documentTab))
      throw new HttpError(400, 'INVALID_TAB', 'Choose a valid document tab.')
    const sort = queryString('sort')
    if (sort && !['name', 'date', 'size', 'type'].includes(sort))
      throw new HttpError(400, 'INVALID_SORT', 'Choose a valid sort order.')
    const direction = queryString('direction')
    if (direction && direction !== 'asc' && direction !== 'desc')
      throw new HttpError(400, 'INVALID_SORT', 'Choose a valid sort direction.')
    const view = queryString('view')
    if (view && view !== 'favorites' && view !== 'recent')
      throw new HttpError(400, 'INVALID_VIEW', 'Choose a valid file view.')
    const items = await listFolderItems(req.session.accountId!, parentId, {
      ...(search !== undefined ? { search } : {}),
      ...(type ? { type: type as 'Photos' | 'Documents' | 'Videos' | 'Audio' | 'Others' } : {}),
      ...(documentTab ? { documentTab: documentTab as 'all' | 'word' | 'pdf' | 'spreadsheets' | 'presentations' } : {}),
      ...(sort ? { sort: sort as 'name' | 'date' | 'size' | 'type' } : {}),
      ...(direction ? { direction: direction as 'asc' | 'desc' } : {}),
      ...(view === 'favorites' ? { favorites: true } : {}),
      ...(view === 'recent' ? { recent: true } : {}),
    })
    res.json({ items })
  }) satisfies RequestHandler,

  quickAccess: (async (req, res) => {
    const itemId = parseUuid(req.params.itemId, 'item id')
    const body = req.body
    if (!body || typeof body !== 'object' || Array.isArray(body) ||
      Object.keys(body).length !== 1 || typeof body.isFavorite !== 'boolean')
      throw new HttpError(400, 'INVALID_QUICK_ACCESS', 'Choose a valid favorite update.')
    const item = await setQuickAccess(req.session.accountId!, itemId, body.isFavorite)
    res.json({ item })
  }) satisfies RequestHandler,

  listFolders: (async (req, res) => {
    const folders = await listActiveFolders(req.session.accountId!)
    res.json({ folders })
  }) satisfies RequestHandler,

  typeViewCounts: (async (req, res) => {
    const counts = await getTypeViewCounts(req.session.accountId!)
    res.json({ counts })
  }) satisfies RequestHandler,

  listTrash: (async (req, res) => {
    const items = await listTrashItems(req.session.accountId!)
    res.json({ items })
  }) satisfies RequestHandler,

  storageUsage: (async (req, res) => {
    const usage = await getStorageUsage(req.session.accountId!)
    res.json({ usage })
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
    if (req.body?.kind !== undefined && req.body.kind !== 'FOLDER' && req.body.kind !== 'FILE')
      throw new HttpError(
        400,
        'INVALID_ITEM_KIND',
        'Choose a valid item to rename.',
      )
    const item = await renameItem(req.session.accountId!, itemId, req.body?.name)
    res.json({ item })
  }) satisfies RequestHandler,

  move: (async (req, res) => {
    const itemId = parseUuid(req.params.itemId, 'item id')
    if (req.body?.kind !== undefined && req.body.kind !== 'FOLDER' && req.body.kind !== 'FILE')
      throw new HttpError(400, 'INVALID_ITEM_KIND', 'Choose a valid item to move.')
    const item = await moveItem(req.session.accountId!, itemId, req.body?.parentId, req.body?.name)
    res.json({ item })
  }) satisfies RequestHandler,

  trash: (async (req, res) => {
    const itemId = parseUuid(req.params.itemId, 'item id')
    const item = await trashItem(req.session.accountId!, itemId)
    res.json({ item })
  }) satisfies RequestHandler,

  restore: (async (req, res) => {
    const itemId = parseUuid(req.params.itemId, 'item id')
    const item = await restoreTrashedItem(req.session.accountId!, itemId, req.body?.name)
    res.json({ item })
  }) satisfies RequestHandler,

  permanentlyDelete: (async (req, res) => {
    const itemId = parseUuid(req.params.itemId, 'item id')
    const result = await permanentlyDeleteTrashedItem(req.session.accountId!, itemId)
    res.json(result)
  }) satisfies RequestHandler,
}
