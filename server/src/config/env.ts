import { config as loadEnv } from 'dotenv'
import { randomBytes } from 'node:crypto'

loadEnv({ path: '../.env' })

if (
  process.env.NODE_ENV === 'production' &&
  (!process.env.SESSION_SECRET || Buffer.byteLength(process.env.SESSION_SECRET) < 32)
) {
  throw new Error('SESSION_SECRET must be configured with at least 32 bytes in production')
}

export const sessionSecret = process.env.SESSION_SECRET ?? randomBytes(32).toString('hex')
