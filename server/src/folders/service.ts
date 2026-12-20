import type { Prisma } from '../generated/prisma/client.js'
import { prisma } from '../config/database.js'
import { HttpError } from '../shared/http-error.js'
import { enqueueObjectCleanup } from '../storage/cleanup.js'
import { lockProjectQuota } from '../storage/quota-lock.js'
import { parseUuid, validateItemName } from '../shared/validation.js'

type Transaction = Prisma.TransactionClient
const ACCOUNT_QUOTA_BYTES = 1_000_000_000n

export type ItemListOptions = {
  search?: string
  type?: 'Photos' | 'Documents' | 'Videos' | 'Audio' | 'Others'
  documentTab?: 'all' | 'word' | 'pdf' | 'spreadsheets' | 'presentations'
  sort?: 'name' | 'date' | 'size' | 'type'
  direction?: 'asc' | 'desc'
  favorites?: boolean
  recent?: boolean
}

export async function listFolderItems(accountId: string, parentId: string | null, options: ItemListOptions = {}) {
  if (parentId) await requireActiveFolder(prisma, accountId, parentId)
  const where: Prisma.DriveItemWhereInput = {
    ownerId: accountId,
    trashedAt: null,
    ...(options.search !== undefined
      ? { name: { contains: options.search, mode: 'insensitive' } }
      : options.type || options.favorites || options.recent
        ? {}
        : { parentId }),
    ...(options.favorites ? { kind: 'FILE', isFavorite: true } : {}),
    ...(options.recent ? { kind: 'FILE' } : {}),
  }
  const rows = await prisma.driveItem.findMany({
    where,
    orderBy: [{ nameKey: 'asc' }, { id: 'asc' }],
    select: {
      id: true,
      parentId: true,
      name: true,
      nameKey: true,
      kind: true,
      isFavorite: true,
      createdAt: true,
      updatedAt: true,
      content: { select: { mimeType: true, sizeBytes: true } },
      parent: { select: { name: true } },
    },
  })
  let filtered = rows.filter((row) => row.kind === 'FILE' || (!options.type && !options.favorites && !options.recent))
  if (options.type) filtered = filtered.filter((row) => row.kind === 'FILE' && classifyFileType(row.name) === options.type)
  if (options.documentTab && options.documentTab !== 'all') {
    const extensions: Record<NonNullable<ItemListOptions['documentTab']>, string[]> = {
      all: [], word: ['doc', 'docx'], pdf: ['pdf'], spreadsheets: ['xls', 'xlsx', 'csv'], presentations: ['ppt', 'pptx'],
    }
    filtered = filtered.filter((row) => extensions[options.documentTab!].includes(fileExtension(row.name)))
  }
  const direction = options.direction === 'desc' ? -1 : 1
  const compareName = (a: (typeof filtered)[number], b: (typeof filtered)[number]) =>
    direction * a.nameKey.localeCompare(b.nameKey) || a.id.localeCompare(b.id)
  if (options.recent) {
    filtered.sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime() || a.id.localeCompare(b.id))
  } else if (options.sort === 'date') {
    filtered.sort((a, b) => direction * (a.updatedAt.getTime() - b.updatedAt.getTime()) || compareName(a, b))
  } else if (options.sort === 'size') {
    filtered.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'FOLDER' ? -1 : 1
      if (a.kind === 'FOLDER' && b.kind === 'FOLDER') return compareName(a, b)
      const aSize = a.content?.sizeBytes ?? 0n
      const bSize = b.content?.sizeBytes ?? 0n
      return direction * (aSize < bSize ? -1 : aSize > bSize ? 1 : 0) || compareName(a, b)
    })
  } else if (options.sort === 'type') {
    filtered.sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === 'FOLDER' ? -1 : 1
      if (a.kind === 'FOLDER' && b.kind === 'FOLDER') return compareName(a, b)
      const comparison = (a.content?.mimeType ?? '').localeCompare(b.content?.mimeType ?? '')
      return direction * comparison || compareName(a, b)
    })
  } else {
    filtered.sort((a, b) => {
      if (options.search === undefined && a.kind !== b.kind) return a.kind === 'FOLDER' ? -1 : 1
      return compareName(a, b)
    })
  }
  return filtered.map(({ content, parent, ...row }) => ({
    ...row,
    sizeBytes: content?.sizeBytes.toString() ?? null,
    mimeType: content?.mimeType ?? null,
    parentName: parent?.name ?? null,
  }))
}

export async function getItemDetails(accountId: string, itemId: string) {
  const item = await prisma.driveItem.findFirst({
    where: { id: itemId, ownerId: accountId, trashedAt: null },
    select: {
      id: true,
      parentId: true,
      name: true,
      kind: true,
      createdAt: true,
      updatedAt: true,
      content: { select: { mimeType: true, sizeBytes: true } },
    },
  })
  if (!item) throw new HttpError(404, 'ITEM_NOT_FOUND', 'This item is no longer available.')

  const ancestors: string[] = []
  let parentId = item.parentId
  while (parentId) {
    const parent = await prisma.driveItem.findFirst({
      where: { id: parentId, ownerId: accountId, kind: 'FOLDER', trashedAt: null },
      select: { id: true, parentId: true, name: true },
    })
    if (!parent) break
    ancestors.unshift(parent.name)
    parentId = parent.parentId
  }

  let itemCount = 0
  if (item.kind === 'FOLDER') {
    let frontier = [item.id]
    while (frontier.length) {
      const children = await prisma.driveItem.findMany({
        where: { ownerId: accountId, parentId: { in: frontier }, trashedAt: null },
        select: { id: true, kind: true },
      })
      const childFolders = children.filter((child) => child.kind === 'FOLDER')
      itemCount += children.length
      frontier = childFolders.map((child) => child.id)
    }
  }

  return {
    id: item.id,
    name: item.name,
    kind: item.kind,
    createdAt: item.createdAt,
    updatedAt: item.updatedAt,
    sizeBytes: item.content?.sizeBytes.toString() ?? null,
    mimeType: item.content?.mimeType ?? null,
    location: ['My Files', ...ancestors],
    itemCount,
  }
}

export async function setQuickAccess(accountId: string, itemId: string, isFavorite: boolean) {
  const item = await prisma.driveItem.findFirst({ where: { id: itemId, ownerId: accountId, trashedAt: null }, select: { kind: true } })
  if (!item || item.kind !== 'FILE')
    throw new HttpError(404, 'ITEM_NOT_FOUND', 'This item is no longer available.')
  return prisma.driveItem.update({ where: { ownerId_id: { ownerId: accountId, id: itemId } }, data: { isFavorite }, select: { id: true, isFavorite: true } })
}

export function listActiveFolders(accountId: string) {
  return prisma.driveItem.findMany({
    where: { ownerId: accountId, kind: 'FOLDER', trashedAt: null },
    orderBy: { nameKey: 'asc' },
    select: { id: true, parentId: true, name: true, createdAt: true, updatedAt: true },
  })
}

export function listTrashItems(accountId: string) {
  return prisma.driveItem.findMany({
    where: {
      ownerId: accountId,
      trashedAt: { not: null },
      OR: [{ parentId: null }, { parent: { is: { trashedAt: null } } }],
    },
    orderBy: [{ trashedAt: 'desc' }, { nameKey: 'asc' }],
    select: { id: true, parentId: true, name: true, kind: true, trashedAt: true },
  })
}

export async function trashItem(accountId: string, itemId: string) {
  const result = await prisma.$transaction(async (tx) => {
    await lockProjectQuota(tx)
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR UPDATE`
    const item = await tx.driveItem.findFirst({
      where: { id: itemId, ownerId: accountId, trashedAt: null },
      select: { id: true, parentId: true, name: true, kind: true },
    })
    if (!item) throw new HttpError(404, 'ITEM_NOT_FOUND', 'This item is no longer available.')

    const itemIds = [item.id]
    const folderIds = item.kind === 'FOLDER' ? [item.id] : []
    let parentIds = [...folderIds]
    while (parentIds.length) {
      const children = await tx.driveItem.findMany({
        where: { ownerId: accountId, parentId: { in: parentIds } },
        select: { id: true, kind: true },
      })
      const childFolders = children.filter((child) => child.kind === 'FOLDER').map((child) => child.id)
      itemIds.push(...children.map((child) => child.id))
      folderIds.push(...childFolders)
      parentIds = childFolders
    }

    const trashedAt = new Date()
    await tx.driveItem.updateMany({
      where: { ownerId: accountId, id: { in: itemIds } },
      data: { trashedAt },
    })

    const candidateReservations = await tx.uploadReservation.findMany({
      where: {
        userId: accountId,
        status: { in: ['ACTIVE', 'STREAMING', 'STAGED'] },
        OR: [
          ...(folderIds.length ? [{ parentId: { in: folderIds } }] : []),
          { replaceItemId: { in: itemIds } },
        ],
      },
      select: { id: true },
    })
    const reservations = candidateReservations.length
      ? await tx.$queryRaw<Array<{ id: string; stagingObjectKey: string; status: string; reservedBytes: bigint }>>`
          SELECT "id", "stagingObjectKey", "status", "reservedBytes"
          FROM "UploadReservation"
          WHERE "id" = ANY(${candidateReservations.map(({ id }) => id)}::uuid[])
            AND "userId" = ${accountId}::uuid
            AND "status" IN ('ACTIVE', 'STREAMING', 'STAGED')
          FOR UPDATE
        `
      : []
    if (reservations.length) {
      const delayStreamingUntil = new Date(Date.now() + 3 * 60 * 60 * 1000)
      await enqueueObjectCleanup(
        tx,
        reservations.map((reservation) => ({
          objectKey: reservation.stagingObjectKey,
          sizeBytes: reservation.reservedBytes,
          availableAt: reservation.status === 'STREAMING' ? delayStreamingUntil : new Date(),
        })),
      )
      await tx.uploadReservation.updateMany({
        where: {
          id: { in: reservations.map((reservation) => reservation.id) },
          status: { in: ['ACTIVE', 'STREAMING', 'STAGED'] },
        },
        data: { status: 'CANCELLED' },
      })
    }
    return { item: { ...item, trashedAt } }
  })
  return result.item
}

export async function restoreTrashedItem(accountId: string, itemId: string, nameValue?: unknown) {
  const renamed = nameValue === undefined ? null : validateItemName(nameValue)
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR UPDATE`
      const item = await tx.driveItem.findFirst({
        where: {
          id: itemId,
          ownerId: accountId,
          trashedAt: { not: null },
          OR: [{ parentId: null }, { parent: { is: { trashedAt: null } } }],
        },
        select: { id: true, parentId: true, name: true, nameKey: true, kind: true },
      })
      if (!item) throw new HttpError(404, 'TRASH_ITEM_NOT_FOUND', 'This Trash item is unavailable.')
      if (item.parentId) {
        const parent = await tx.driveItem.findFirst({
          where: { id: item.parentId, ownerId: accountId, kind: 'FOLDER', trashedAt: null },
          select: { id: true },
        })
        if (!parent) {
          throw new HttpError(
            409,
            'RESTORE_PARENT_UNAVAILABLE',
            'Restore the original folder before restoring this item.',
          )
        }
      }

      const name = renamed?.name ?? item.name
      const nameKey = renamed?.nameKey ?? item.nameKey
      const conflict = await tx.driveItem.findFirst({
        where: { ownerId: accountId, parentId: item.parentId, nameKey, trashedAt: null },
        select: { id: true },
      })
      if (conflict) {
        throw new HttpError(
          409,
          'NAME_IN_USE',
          'An item with this name already exists in the original folder. Choose another name to restore it.',
        )
      }

      const itemIds = await collectDescendantItemIds(tx, accountId, item.id, item.kind)
      await tx.driveItem.update({
        where: { ownerId_id: { ownerId: accountId, id: item.id } },
        data: { name, nameKey },
      })
      await tx.driveItem.updateMany({
        where: { ownerId: accountId, id: { in: itemIds } },
        data: { trashedAt: null },
      })
      return { id: item.id, parentId: item.parentId, name, kind: item.kind, trashedAt: null }
    })
  } catch (error) {
    if (isUniqueConflict(error)) {
      throw new HttpError(
        409,
        'NAME_IN_USE',
        'An item with this name already exists in the original folder. Choose another name to restore it.',
      )
    }
    throw error
  }
}

export async function permanentlyDeleteTrashedItem(accountId: string, itemId: string) {
  return prisma.$transaction(async (tx) => {
    await lockProjectQuota(tx)
    await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR UPDATE`
    const item = await tx.driveItem.findFirst({
      where: {
        id: itemId,
        ownerId: accountId,
        trashedAt: { not: null },
        OR: [{ parentId: null }, { parent: { is: { trashedAt: null } } }],
      },
      select: { id: true, kind: true, name: true },
    })
    if (!item) throw new HttpError(404, 'TRASH_ITEM_NOT_FOUND', 'This Trash item is unavailable.')

    const itemIds = await collectDescendantItemIds(tx, accountId, item.id, item.kind)
    const contents = await tx.fileContent.findMany({
      where: { itemId: { in: itemIds }, item: { ownerId: accountId } },
      select: { objectKey: true, sizeBytes: true },
    })
    await enqueueObjectCleanup(
      tx,
      contents.map((content) => ({ objectKey: content.objectKey, sizeBytes: content.sizeBytes })),
    )

    const deleted = await tx.driveItem.deleteMany({
      where: { ownerId: accountId, id: { in: itemIds }, trashedAt: { not: null } },
    })
    if (!deleted.count) throw new HttpError(404, 'TRASH_ITEM_NOT_FOUND', 'This Trash item is unavailable.')
    return {
      itemId: item.id,
      deletedItems: deleted.count,
      freedBytes: contents.reduce((total, content) => total + content.sizeBytes, 0n).toString(),
    }
  })
}

export async function permanentlyDeleteExpiredTrash(now = new Date()) {
  const cutoff = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000)
  const expiredItems = await prisma.driveItem.findMany({
    where: {
      trashedAt: { lte: cutoff },
      OR: [{ parentId: null }, { parent: { is: { trashedAt: null } } }],
    },
    select: { id: true, ownerId: true },
    orderBy: { trashedAt: 'asc' },
  })
  let deletedItems = 0
  let failures = 0
  for (const item of expiredItems) {
    try {
      const result = await permanentlyDeleteTrashedItem(item.ownerId, item.id)
      deletedItems += result.deletedItems
    } catch {
      failures += 1
    }
  }
  return { deletedItems, failures }
}

export async function getStorageUsage(accountId: string) {
  const aggregate = await prisma.fileContent.aggregate({
    where: { item: { ownerId: accountId } },
    _sum: { sizeBytes: true },
  })
  const usedBytes = aggregate._sum.sizeBytes ?? 0n
  return {
    usedBytes: usedBytes.toString(),
    availableBytes: (usedBytes >= ACCOUNT_QUOTA_BYTES ? 0n : ACCOUNT_QUOTA_BYTES - usedBytes).toString(),
    quotaBytes: ACCOUNT_QUOTA_BYTES.toString(),
  }
}

async function collectDescendantItemIds(
  tx: Transaction,
  accountId: string,
  itemId: string,
  kind: 'FILE' | 'FOLDER',
) {
  const itemIds = [itemId]
  if (kind === 'FILE') return itemIds
  let parentIds = [itemId]
  while (parentIds.length) {
    const children = await tx.driveItem.findMany({
      where: { ownerId: accountId, parentId: { in: parentIds } },
      select: { id: true, kind: true },
    })
    itemIds.push(...children.map((child) => child.id))
    parentIds = children.filter((child) => child.kind === 'FOLDER').map((child) => child.id)
  }
  return itemIds
}

export async function getTypeViewCounts(accountId: string) {
  const files = await prisma.driveItem.findMany({
    where: { ownerId: accountId, kind: 'FILE', trashedAt: null },
    select: { name: true },
  })
  const counts: Record<TypeViewName, number> = {
    Photos: 0,
    Documents: 0,
    Videos: 0,
    Audio: 0,
    Others: 0,
  }
  for (const file of files) counts[classifyFileType(file.name)] += 1
  return counts
}

type TypeViewName = 'Photos' | 'Documents' | 'Videos' | 'Audio' | 'Others'

function classifyFileType(name: string): TypeViewName {
  const extension = fileExtension(name)
  if (['jpg', 'jpeg', 'png', 'webp'].includes(extension)) return 'Photos'
  if (extension === 'pdf') return 'Documents'
  if (['doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx'].includes(extension))
    return 'Documents'
  if (extension === 'mp3') return 'Audio'
  if (['mp4', 'webm'].includes(extension)) return 'Videos'
  return 'Others'
}

function fileExtension(name: string) { return name.split('.').pop()?.toLowerCase() ?? '' }

export async function createFolder(accountId: string, input: { name: unknown; parentId: unknown }) {
  const { name, nameKey } = validateItemName(input.name)
  const parentId = input.parentId === null ? null : parseUuid(input.parentId, 'parent id')
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR UPDATE`
      if (parentId) await requireActiveFolder(tx, accountId, parentId)
      return tx.driveItem.create({
        data: { ownerId: accountId, parentId, name, nameKey, kind: 'FOLDER' },
        select: { id: true, name: true, parentId: true, createdAt: true },
      })
    })
  } catch (error) {
    if (isUniqueConflict(error))
      throw new HttpError(
        409,
        'NAME_IN_USE',
        'This name is already used in that folder. Choose another name.',
      )
    if (isNotFound(error) || isForeignKeyConflict(error))
      throw new HttpError(404, 'FOLDER_NOT_FOUND', 'This folder is unavailable.')
    throw error
  }
}

export async function renameItem(accountId: string, itemId: string, value: unknown) {
  const { name, nameKey } = validateItemName(value)
  try {
    return await prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId}::uuid FOR UPDATE`
      await requireActiveItem(tx, accountId, itemId)
      return tx.driveItem.update({
        where: { ownerId_id: { ownerId: accountId, id: itemId } },
        data: { name, nameKey },
        select: { id: true, name: true, parentId: true, kind: true, updatedAt: true },
      })
    })
  } catch (error) {
    if (isUniqueConflict(error))
      throw new HttpError(
        409,
        'NAME_IN_USE',
        'This name is already used in that folder. Choose another name.',
      )
    if (isNotFound(error))
      throw new HttpError(404, 'ITEM_NOT_FOUND', 'This item is no longer available.')
    throw error
  }
}

export async function moveItem(
  accountId: string,
  itemId: string,
  parentValue: unknown,
  nameValue?: unknown,
) {
  if (parentValue !== null && typeof parentValue !== 'string')
    throw new HttpError(400, 'INVALID_PARENT_ID', 'Choose a valid destination folder.')
  const parentId = parentValue === null ? null : parseUuid(parentValue, 'parent id')
  const renamed = nameValue === undefined ? null : validateItemName(nameValue)
  try {
    return await prisma.$transaction(async (tx) => {
      // Serialize hierarchy changes for one owner so simultaneous moves cannot create a cycle.
      await tx.$queryRaw`SELECT "id" FROM "User" WHERE "id" = ${accountId} FOR UPDATE`
      const item = await requireActiveItem(tx, accountId, itemId)
      if (parentId) {
        await requireActiveFolder(tx, accountId, parentId)
        if (item.kind === 'FOLDER') {
          if (itemId === parentId)
            throw new HttpError(
              400,
              'FOLDER_CYCLE',
              'A folder cannot be moved into itself or its descendants.',
            )
          const descendants = await collectDescendantIds(tx, accountId, itemId)
          if (descendants.has(parentId))
            throw new HttpError(
              400,
              'FOLDER_CYCLE',
              'A folder cannot be moved into itself or its descendants.',
            )
        }
      }
      return tx.driveItem.update({
        where: { ownerId_id: { ownerId: accountId, id: itemId } },
        data: {
          parentId,
          name: renamed?.name ?? item.name,
          nameKey: renamed?.nameKey ?? item.nameKey,
        },
        select: { id: true, name: true, parentId: true, kind: true, updatedAt: true },
      })
    })
  } catch (error) {
    if (isUniqueConflict(error))
      throw new HttpError(
        409,
        'NAME_IN_USE',
        'An item with this name already exists at the destination. Choose another name or destination.',
      )
    if (isNotFound(error))
      throw new HttpError(404, 'ITEM_NOT_FOUND', 'This folder is no longer available.')
    throw error
  }
}

async function requireActiveFolder(
  client: Transaction | typeof prisma,
  accountId: string,
  folderId: string,
) {
  const folder = await client.driveItem.findFirst({
    where: { id: folderId, ownerId: accountId, kind: 'FOLDER', trashedAt: null },
    select: { id: true, parentId: true },
  })
  if (!folder) throw new HttpError(404, 'FOLDER_NOT_FOUND', 'This folder is unavailable.')
  return folder
}

async function requireActiveItem(client: Transaction, accountId: string, itemId: string) {
  const item = await client.driveItem.findFirst({
    where: { id: itemId, ownerId: accountId, trashedAt: null },
    select: { id: true, parentId: true, kind: true, name: true, nameKey: true },
  })
  if (!item) throw new HttpError(404, 'ITEM_NOT_FOUND', 'This item is no longer available.')
  return item
}

async function collectDescendantIds(
  client: Transaction | typeof prisma,
  accountId: string,
  folderId: string,
) {
  const descendants = new Set<string>()
  let parents = [folderId]
  while (parents.length) {
    const rows = await client.driveItem.findMany({
      where: { ownerId: accountId, parentId: { in: parents }, kind: 'FOLDER', trashedAt: null },
      select: { id: true },
    })
    parents = rows.map((row) => row.id)
    parents.forEach((id) => descendants.add(id))
  }
  return descendants
}

function isUniqueConflict(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2002'
}

function isNotFound(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2025'
}

function isForeignKeyConflict(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === 'P2003'
}
