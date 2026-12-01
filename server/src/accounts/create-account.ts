import type { Prisma, PrismaClient } from '../generated/prisma/client.js'

/** Creates an account and its ordinary My Folder starter folder atomically. */
export function createAccountWithStarterFolder(
  prisma: PrismaClient,
  account: Prisma.UserCreateInput,
) {
  return prisma.$transaction(async (transaction) => {
    const user = await transaction.user.create({ data: account })
    const starterFolder = await transaction.driveItem.create({
      data: {
        ownerId: user.id,
        parentId: null,
        name: 'My Folder',
        nameKey: 'my folder',
        kind: 'FOLDER',
      },
    })

    return { user, starterFolder }
  })
}
