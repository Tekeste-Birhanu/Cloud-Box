import connectPgSimple from 'connect-pg-simple'
import express from 'express'
import session from 'express-session'
import { sessionPool } from './config/database.js'
import { cloudRunOriginSecret, sessionSecret } from './config/env.js'
import { authRouter } from './auth/routes.js'
import { otpRouter } from './auth/otp-routes.js'
import { verifyCsrf } from './auth/middleware.js'
import { folderRouter } from './folders/routes.js'
import { fileRouter } from './files/routes.js'
import { uploadRouter } from './uploads/routes.js'
import { maintenanceRouter } from './maintenance/routes.js'
import { HttpError } from './shared/http-error.js'
import { CLOUD_ORIGIN_SECRET_HEADER, matchesCloudOriginSecret } from './shared/cloud-origin.js'

const PgSession = connectPgSimple(session)
const isProduction = process.env.NODE_ENV === 'production'

export const app = express()

app.disable('x-powered-by')
app.set('trust proxy', isProduction ? 1 : false)
app.use(express.json({ limit: '32kb', strict: true }))
app.use(
  session({
    name: 'cloudbox.sid',
    secret: sessionSecret,
    store: new PgSession({
      pool: sessionPool,
      tableName: 'session',
      createTableIfMissing: false,
      pruneSessionInterval: 15 * 60,
    }),
    resave: false,
    saveUninitialized: false,
    rolling: true,
    cookie: {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction,
      path: '/',
      maxAge: 14 * 24 * 60 * 60 * 1000,
    },
  }),
)

app.get('/health', (_req, res) => {
  res.json({ status: 'ok' })
})

app.use((req, _res, next) => {
  if (
    !isProduction ||
    req.path === '/api/internal/maintenance' ||
    req.path.startsWith('/api/internal/maintenance/')
  ) {
    return next()
  }
  if (cloudRunOriginSecret && matchesCloudOriginSecret(cloudRunOriginSecret, req.get(CLOUD_ORIGIN_SECRET_HEADER))) {
    return next()
  }
  return next(new HttpError(403, 'ORIGIN_RESTRICTED', 'This API can only be reached through CloudBox.'))
})

app.use('/api/internal/maintenance', maintenanceRouter)
app.use('/api', verifyCsrf)
app.use('/api/auth', authRouter)
app.use('/api/auth', otpRouter)
app.use('/api', folderRouter)
app.use('/api', fileRouter)
app.use('/api', uploadRouter)

app.use((_req, _res, next) =>
  next(new HttpError(404, 'NOT_FOUND', 'The requested resource was not found.')),
)

app.use(
  (error: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    void next
    if (error instanceof HttpError) {
      return res.status(error.status).json({ error: { code: error.code, message: error.message } })
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'type' in error &&
      error.type === 'entity.too.large'
    ) {
      return res
        .status(413)
        .json({ error: { code: 'REQUEST_TOO_LARGE', message: 'This request is too large.' } })
    }
    if (
      typeof error === 'object' &&
      error !== null &&
      'type' in error &&
      error.type === 'entity.parse.failed'
    ) {
      return res
        .status(400)
        .json({ error: { code: 'INVALID_JSON', message: 'Check the request and try again.' } })
    }
    const diagnostic = {
      method: _req.method,
      path: _req.path,
      name: error instanceof Error ? error.name : 'unknown',
      ...(typeof error === 'object' && error !== null && 'code' in error && typeof error.code === 'string'
        ? { code: error.code }
        : {}),
    }
    console.error(
      'Unhandled API error',
      diagnostic,
    )
    return res.status(500).json({
      error: { code: 'INTERNAL_ERROR', message: 'Something went wrong. Please try again.' },
    })
  },
)
