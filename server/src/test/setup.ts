import { config as loadEnv } from 'dotenv'
import { getDatabaseUrl } from '../config/database-url.js'

loadEnv({ path: '../.env' })
const testUrl = new URL(getDatabaseUrl('test'))
const database = decodeURIComponent(testUrl.pathname.slice(1))
if (testUrl.port !== '5434' || database !== (process.env.POSTGRES_TEST_DB ?? 'cloudbox_test')) {
  throw new Error(
    'Integration tests are restricted to the configured local test database on port 5434.',
  )
}
process.env.DATABASE_URL = testUrl.toString()
process.env.OTP_HMAC_KEY = 'integration-test-only-otp-hmac-key-32-bytes'
