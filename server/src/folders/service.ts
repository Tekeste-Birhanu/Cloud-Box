import type { Prisma } from '../generated/prisma/client.js'
import { prisma } from '../config/database.js'
import { HttpError } from '../shared/http-error.js'
import { parseUuid, validateItemName } from '../shared/validation.js'

type Transaction = Prisma.TransactionClient

export async function listFolderItems(accountId: string, parentId: string | null) {
  if (parentId) await requireActiveFolder(prisma, accountId, parentId)
  return prisma.driveItem.findMany({
    where: { ownerId: accountId, parentId, trashedAt: null },
    orderBy: [{ kind: 'desc' }, { nameKey: 'asc' }],
    select: {
      id: true,
      parentId: true,
      name: true,
      kind: true,
      isFavorite: true,
      isPinned: true,
      createdAt: true,
      updatedAt: true,
    },
  })
}

export function listActiveFolders(accountId: string) {
  return prisma.driveItem.findMany({
    where: { ownerId: accountId, kind: 'FOLDER', trashedAt: null },
    orderBy: { nameKey: 'asc' },
    select: { id: true, parentId: true, name: true, createdAt: true, updatedAt: true },
  })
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
  const extension = name.split('.').pop()?.toLowerCase() ?? ''
  if (['jpg', 'jpeg', 'png', 'webp'].includes(extension)) return 'Photos'
  if (['pdf', 'doc', 'docx', 'xls', 'xlsx', 'csv', 'ppt', 'pptx'].includes(extension))
    return 'Documents'
  if (extension === 'mp3') return 'Audio'
  if (['mp4', 'webm'].includes(extension)) return 'Videos'
  return 'Others'
}

export async function createFolder(accountId: string, input: { name: unknown; parentId: unknown }) {
  const { name, nameKey } = validateItemName(input.name)
  const parentId = input.parentId === null ? null : parseUuid(input.parentId, 'parent id')
  try {
    return await prisma.$transaction(async (tx) => {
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

export async function renameFolder(accountId: string, folderId: string, value: unknown) {
  const { name, nameKey } = validateItemName(value)
  await requireActiveFolder(prisma, accountId, folderId)
  try {
    return await prisma.driveItem.update({
      where: { ownerId_id: { ownerId: accountId, id: folderId } },
      data: { name, nameKey },
      select: { id: true, name: true, parentId: true, updatedAt: true },
    })
  } catch (error) {
    if (isUniqueConflict(error))
      throw new HttpError(
        409,
        'NAME_IN_USE',
        'This name is already used in that folder. Choose another name.',
      )
    if (isNotFound(error))
      throw new HttpError(404, 'ITEM_NOT_FOUND', 'This folder is no longer available.')
    throw error
  }
}

export async function moveItem(accountId: string, itemId: string, parentValue: unknown) {
  if (parentValue !== null && typeof parentValue !== 'string')
    throw new HttpError(400, 'INVALID_PARENT_ID', 'Choose a valid destination folder.')
  const parentId = parentValue === null ? null : parseUuid(parentValue, 'parent id')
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
        data: { parentId },
        select: { id: true, name: true, parentId: true, updatedAt: true },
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
    select: { id: true, parentId: true, kind: true },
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
