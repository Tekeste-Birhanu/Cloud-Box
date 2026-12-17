import { createHmac } from 'node:crypto'
import { ipKeyGenerator, rateLimit, type ClientRateLimitInfo, type Store } from 'express-rate-limit'
import type { Request, Response } from 'express'
import { sessionPool } from '../config/database.js'
import { sessionSecret } from '../config/env.js'

const cleanupIntervalMs = 60 * 60 * 1000
let cleanupTimer: NodeJS.Timeout | undefined

class PostgresRateLimitStore implements Store {
  readonly prefix: string
  private windowMs = 0

  constructor(prefix: string) {
    this.prefix = prefix
  }

  init(options: { windowMs: number }) {
    this.windowMs = options.windowMs
    if (!cleanupTimer) {
      cleanupTimer = setInterval(() => {
        void sessionPool
          .query('DELETE FROM "RateLimitCounter" WHERE "resetAt" <= NOW()')
          .catch((error: unknown) => {
            console.error(
              'Rate-limit counter cleanup failed',
              error instanceof Error ? error.name : 'unknown',
            )
          })
      }, cleanupIntervalMs)
      cleanupTimer.unref()
    }
  }

  async get(key: string): Promise<ClientRateLimitInfo | undefined> {
    const result = await sessionPool.query<{ hits: number; resetAt: Date }>(
      'SELECT "hits", "resetAt" FROM "RateLimitCounter" WHERE "scope" = $1 AND "key" = $2 AND "resetAt" > NOW()',
      [this.prefix, key],
    )
    const row = result.rows[0]
    return row ? { totalHits: row.hits, resetTime: row.resetAt } : undefined
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const result = await sessionPool.query<{ hits: number; resetAt: Date }>(
      `INSERT INTO "RateLimitCounter" AS counter ("scope", "key", "hits", "resetAt")
       VALUES ($1, $2, 1, NOW() + ($3 * INTERVAL '1 millisecond'))
       ON CONFLICT ("scope", "key") DO UPDATE
       SET "hits" = CASE WHEN counter."resetAt" <= NOW() THEN 1 ELSE counter."hits" + 1 END,
           "resetAt" = CASE WHEN counter."resetAt" <= NOW() THEN EXCLUDED."resetAt" ELSE counter."resetAt" END
       RETURNING "hits", "resetAt"`,
      [this.prefix, key, this.windowMs],
    )
    const row = result.rows[0]
    if (!row) throw new Error('Rate-limit counter update returned no row')
    return { totalHits: row.hits, resetTime: row.resetAt }
  }

  async decrement(key: string) {
    await sessionPool.query(
      'UPDATE "RateLimitCounter" SET "hits" = GREATEST("hits" - 1, 0) WHERE "scope" = $1 AND "key" = $2 AND "resetAt" > NOW()',
      [this.prefix, key],
    )
  }

  async resetKey(key: string) {
    await sessionPool.query('DELETE FROM "RateLimitCounter" WHERE "scope" = $1 AND "key" = $2', [
      this.prefix,
      key,
    ])
  }

  async resetAll() {
    await sessionPool.query('DELETE FROM "RateLimitCounter" WHERE "scope" = $1', [this.prefix])
  }
}

function privacyKey(value: string) {
  return createHmac('sha256', process.env.RATE_LIMIT_HMAC_KEY ?? sessionSecret)
    .update(value)
    .digest('hex')
}

const normalizedIp = (req: Request) => (req.ip ? ipKeyGenerator(req.ip) : 'unknown')
const ipKey = (req: Request) => privacyKey(`ip:${normalizedIp(req)}`)
const loginKey = (req: Request) =>
  privacyKey(
    `login:${String(req.body?.email ?? '')
      .trim()
      .toLowerCase()}:${normalizedIp(req)}`,
  )
const sendKey = (req: Request) =>
  privacyKey(
    `send:${String(req.body?.email ?? req.session.accountId ?? '')
      .trim()
      .toLowerCase()}`,
  )
const verifyKey = (req: Request) =>
  privacyKey(
    `verify:${String(req.body?.email ?? req.session.accountId ?? '')
      .trim()
      .toLowerCase()}:${req.path}`,
  )
function limiter(
  prefix: string,
  windowMs: number,
  limit: number,
  keyGenerator: (req: Request) => string,
  skipSuccessfulRequests = false,
) {
  return rateLimit({
    windowMs,
    limit,
    keyGenerator,
    skipSuccessfulRequests,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req: Request, res: Response) => {
      const resetTime = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime
      const retryAfterSeconds = resetTime
        ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
        : Math.ceil(windowMs / 1000)
      res.setHeader('Retry-After', retryAfterSeconds)
      res.status(429).json({
        error: { code: 'RATE_LIMITED', message: 'Too many attempts. Please try again later.' },
      })
    },
    store: new PostgresRateLimitStore(prefix),
  })
}

export const loginIdentityLimiter = limiter(
  'cloudbox-login-identity',
  15 * 60 * 1000,
  5,
  loginKey,
  true,
)
export const loginIpLimiter = limiter('cloudbox-login-ip', 24 * 60 * 60 * 1000, 100, ipKey, true)
export const otpSendAccountLimiter = limiter(
  'cloudbox-otp-send-account',
  60 * 60 * 1000,
  3,
  sendKey,
)
export const otpSendIpLimiter = limiter('cloudbox-otp-send-ip', 60 * 60 * 1000, 10, ipKey)
export const otpVerifyAccountLimiter = limiter(
  'cloudbox-otp-verify-account',
  15 * 60 * 1000,
  5,
  verifyKey,
  true,
)
export const otpVerifyIpLimiter = limiter('cloudbox-otp-verify-ip', 15 * 60 * 1000, 30, ipKey, true)
