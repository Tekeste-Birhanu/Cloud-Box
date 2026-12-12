import { createPublicKey, verify as verifySignature } from 'node:crypto'
import { Router } from 'express'
import { cleanupExpiredUploadReservations } from '../uploads/service.js'
import { permanentlyDeleteExpiredTrash } from '../folders/service.js'
import { cleanupAbandonedMultipartUploads, cleanupQueuedStorageObjects } from '../storage/cleanup.js'
import { HttpError } from '../shared/http-error.js'

const router = Router()
const GOOGLE_KEYS_URL = 'https://www.googleapis.com/oauth2/v3/certs'
type GoogleJwk = JsonWebKey & { kid: string }
let keyCache: { expiresAt: number; keys: GoogleJwk[] } | null = null

router.post('/cleanup', async (req, res) => {
  await verifySchedulerIdentity(req.get('authorization'))
  const [uploads, trash, storage, multipart] = await Promise.all([
    cleanupExpiredUploadReservations(),
    permanentlyDeleteExpiredTrash(),
    cleanupQueuedStorageObjects(),
    cleanupAbandonedMultipartUploads(),
  ])
  res.json({ uploads, trash, storage, multipart })
})

async function verifySchedulerIdentity(authorization: string | undefined) {
  const expectedEmail = process.env.MAINTENANCE_SERVICE_ACCOUNT_EMAIL
  const expectedAudience = process.env.MAINTENANCE_OIDC_AUDIENCE
  if (!expectedEmail || !expectedAudience) {
    throw new HttpError(503, 'MAINTENANCE_NOT_CONFIGURED', 'Scheduled cleanup is not configured.')
  }
  const match = authorization?.match(/^Bearer ([A-Za-z0-9._~-]+)$/)
  if (!match) throw unauthorized()
  const [encodedHeader, encodedPayload, encodedSignature] = match[1]!.split('.')
  if (!encodedHeader || !encodedPayload || !encodedSignature) throw unauthorized()

  let header: { alg?: string; kid?: string }
  let claims: {
    iss?: string
    aud?: string | string[]
    exp?: number
    nbf?: number
    email?: string
    email_verified?: boolean
  }
  try {
    header = JSON.parse(Buffer.from(encodedHeader, 'base64url').toString('utf8'))
    claims = JSON.parse(Buffer.from(encodedPayload, 'base64url').toString('utf8'))
  } catch {
    throw unauthorized()
  }
  if (header.alg !== 'RS256' || !header.kid) throw unauthorized()
  const key = (await getGoogleKeys()).find((candidate) => candidate.kid === header.kid)
  if (!key) throw unauthorized()
  const signedData = Buffer.from(`${encodedHeader}.${encodedPayload}`)
  const signature = Buffer.from(encodedSignature, 'base64url')
  const publicKey = createPublicKey({ key, format: 'jwk' })
  if (!verifySignature('RSA-SHA256', signedData, publicKey, signature)) throw unauthorized()

  const now = Math.floor(Date.now() / 1000)
  const audienceMatches = Array.isArray(claims.aud)
    ? claims.aud.includes(expectedAudience)
    : claims.aud === expectedAudience
  if (
    !['https://accounts.google.com', 'accounts.google.com'].includes(claims.iss ?? '') ||
    !audienceMatches ||
    !claims.exp || claims.exp <= now ||
    (claims.nbf !== undefined && claims.nbf > now) ||
    claims.email !== expectedEmail || claims.email_verified !== true
  ) throw unauthorized()
}

async function getGoogleKeys() {
  if (keyCache && keyCache.expiresAt > Date.now()) return keyCache.keys
  let response: Response
  try {
    response = await fetch(GOOGLE_KEYS_URL, { signal: AbortSignal.timeout(5000) })
  } catch {
    throw new HttpError(503, 'OIDC_KEYS_UNAVAILABLE', 'Could not verify scheduled cleanup identity.')
  }
  if (!response.ok) throw new HttpError(503, 'OIDC_KEYS_UNAVAILABLE', 'Could not verify scheduled cleanup identity.')
  const body = await response.json() as { keys?: GoogleJwk[] }
  if (!Array.isArray(body.keys)) throw new HttpError(503, 'OIDC_KEYS_UNAVAILABLE', 'Could not verify scheduled cleanup identity.')
  const cacheControl = response.headers.get('cache-control') ?? ''
  const maxAge = Number(cacheControl.match(/max-age=(\d+)/)?.[1] ?? 300)
  keyCache = { keys: body.keys, expiresAt: Date.now() + Math.min(maxAge, 3600) * 1000 }
  return keyCache.keys
}

function unauthorized() {
  return new HttpError(401, 'MAINTENANCE_UNAUTHORIZED', 'A trusted scheduler identity is required.')
}

export { router as maintenanceRouter }
