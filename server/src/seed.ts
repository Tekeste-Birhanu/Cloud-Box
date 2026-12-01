import { config as loadEnv } from 'dotenv'
import { PrismaPg } from '@prisma/adapter-pg'
import { PrismaClient } from './generated/prisma/client.js'
import { createAccountWithStarterFolder } from './accounts/create-account.js'
import { getDatabaseUrl } from './config/database-url.js'

loadEnv({ path: '../.env' })

function getSafeDevelopmentUrl(): string {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Development seed data is disabled when NODE_ENV=production')
  }

  const url = new URL(getDatabaseUrl('development'))
  const database = decodeURIComponent(url.pathname.slice(1))
  const isLocal = ['localhost', '127.0.0.1', '::1'].includes(url.hostname)

  if (!isLocal || url.port !== '5433' || !database.endsWith('_dev')) {
    throw new Error(
      'Seed is restricted to a local PostgreSQL database on port 5433 with a _dev database name',
    )
  }

  return url.toString()
}

async function main() {
  const adapter = new PrismaPg({ connectionString: getSafeDevelopmentUrl() })
  const prisma = new PrismaClient({ adapter })
  const email = 'demo@cloudbox.local'

  try {
    const existingUser = await prisma.user.findUnique({ where: { email } })
    const { user, starterFolder } = existingUser
      ? await prisma.$transaction(async (transaction) => {
          const starterFolder =
            (await transaction.driveItem.findFirst({
              where: { ownerId: existingUser.id, parentId: null, nameKey: 'my folder' },
            })) ??
            (await transaction.driveItem.create({
              data: {
                ownerId: existingUser.id,
                parentId: null,
                name: 'My Folder',
                nameKey: 'my folder',
                kind: 'FOLDER',
              },
            }))

          return { user: existingUser, starterFolder }
        })
      : await createAccountWithStarterFolder(prisma, { email })

    for (const name of ['Work', 'Personal']) {
      const nameKey = name.toLowerCase()
      const found = await prisma.driveItem.findFirst({
        where: { ownerId: user.id, parentId: starterFolder.id, nameKey, trashedAt: null },
      })

      if (!found) {
        await prisma.driveItem.create({
          data: {
            ownerId: user.id,
            parentId: starterFolder.id,
            name,
            nameKey,
            kind: 'FOLDER',
          },
        })
      }
    }

    console.log(
      'Local development seed data is ready (demo@cloudbox.local; no sign-in credentials).',
    )
  } finally {
    await prisma.$disconnect()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Development seeding failed')
  process.exitCode = 1
})
