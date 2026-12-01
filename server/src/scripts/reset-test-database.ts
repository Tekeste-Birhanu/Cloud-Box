import { config as loadEnv } from 'dotenv'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { getDatabaseUrl } from '../config/database-url.js'

loadEnv({ path: '../.env' })

if (process.env.NODE_ENV === 'production') {
  throw new Error('Test database reset is disabled when NODE_ENV=production')
}

const databaseUrl = getDatabaseUrl('test')
const url = new URL(databaseUrl)
const database = decodeURIComponent(url.pathname.slice(1))

if (
  !['localhost', '127.0.0.1', '::1'].includes(url.hostname) ||
  url.port !== '5434' ||
  database !== 'cloudbox_test'
) {
  throw new Error('Refusing reset: test database must be cloudbox_test on local port 5434')
}

process.env.DATABASE_URL = databaseUrl

const prismaCli = resolve('node_modules/prisma/build/index.js')
const result = spawnSync(process.execPath, [prismaCli, 'migrate', 'reset', '--force'], {
  stdio: 'inherit',
  env: process.env,
})

if (result.error) throw result.error
process.exitCode = result.status ?? 1
