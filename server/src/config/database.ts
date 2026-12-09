import { PrismaPg } from '@prisma/adapter-pg'
import { Pool } from 'pg'
import { PrismaClient } from '../generated/prisma/client.js'
import { getDatabaseUrl } from './database-url.js'
import './env.js'

const connectionString = getDatabaseUrl('development')
const pool = new Pool({ connectionString })
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) })

export const sessionPool = pool

export { prisma }
