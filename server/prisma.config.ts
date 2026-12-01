import { config as loadEnv } from 'dotenv'
import { defineConfig } from 'prisma/config'
import { getDatabaseUrl } from './src/config/database-url.js'

loadEnv({ path: '../.env' })

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
    seed: 'tsx src/seed.ts',
  },
  datasource: {
    url: getDatabaseUrl('development'),
  },
})
