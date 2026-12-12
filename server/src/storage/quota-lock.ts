import type { Prisma } from '../generated/prisma/client.js'

export const PROJECT_ADVISORY_LOCK_KEY = 0x434c6f7564426f78n

export async function lockProjectQuota(tx: Prisma.TransactionClient) {
  await tx.$queryRaw`SELECT 1::int AS locked FROM (SELECT pg_advisory_xact_lock(${PROJECT_ADVISORY_LOCK_KEY})) AS advisory_lock`
}
