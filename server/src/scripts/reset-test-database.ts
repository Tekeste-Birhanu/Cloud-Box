import { config as loadEnv } from 'dotenv'
import { spawnSync } from 'node:child_process'
import { resolve } from 'node:path'
import { Pool } from 'pg'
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

const prismaCli = resolve('node_modules/prisma/build/index.js')
const pool = new Pool({ connectionString: databaseUrl })
const migrationTable = await pool.query("SELECT to_regclass('public._prisma_migrations') AS name")
await pool.end()

function runPrisma(command: 'deploy' | 'reset') {
  const args =
    command === 'reset'
      ? [prismaCli, 'migrate', 'reset', '--force']
      : [prismaCli, 'migrate', 'deploy']
  return spawnSync(process.execPath, args, {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: databaseUrl },
  })
}

if (!migrationTable.rows[0]?.name) {
  const deploy = runPrisma('deploy')
  if (deploy.error) throw deploy.error
  if (deploy.status !== 0) {
    process.exitCode = deploy.status ?? 1
  } else {
    const reset = runPrisma('reset')
    if (reset.error) throw reset.error
    process.exitCode = reset.status ?? 1
  }
} else {
  const reset = runPrisma('reset')
  if (reset.error) throw reset.error
  process.exitCode = reset.status ?? 1
}
