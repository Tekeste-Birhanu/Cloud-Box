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

export const cloudRunOriginSecret =
  process.env.NODE_ENV === 'production' ? requiredEnv('CLOUD_RUN_ORIGIN_SECRET') : undefined
if (cloudRunOriginSecret && Buffer.byteLength(cloudRunOriginSecret, 'utf8') < 32) {
  throw new Error('CLOUD_RUN_ORIGIN_SECRET must contain at least 32 bytes in production')
}

const configuredAppOrigin = requiredEnv('APP_ORIGIN')
const parsedAppOrigin = new URL(configuredAppOrigin)
if (parsedAppOrigin.origin !== configuredAppOrigin) {
  throw new Error('APP_ORIGIN must be an origin without a path')
}
export const appOrigin = parsedAppOrigin.origin

function requiredEnv(name: string): string {
  const value = process.env[name]
  if (!value) {
    throw new Error(`${name} must be configured`)
  }
  return value
}

const objectStorageEndpoint = requiredEnv('OBJECT_STORAGE_ENDPOINT')
if (!['http:', 'https:'].includes(new URL(objectStorageEndpoint).protocol)) {
  throw new Error('OBJECT_STORAGE_ENDPOINT must use HTTP or HTTPS')
}

export const objectStorageConfig = {
  endpoint: objectStorageEndpoint,
  region: requiredEnv('OBJECT_STORAGE_REGION'),
  bucket: requiredEnv('OBJECT_STORAGE_BUCKET'),
  accessKeyId: requiredEnv('OBJECT_STORAGE_ACCESS_KEY'),
  secretAccessKey: requiredEnv('OBJECT_STORAGE_SECRET_KEY'),
}

const uploadServiceOrigin = requiredEnv('UPLOAD_SERVICE_ORIGIN')
const parsedUploadServiceOrigin = new URL(uploadServiceOrigin)
if (
  !['http:', 'https:'].includes(parsedUploadServiceOrigin.protocol) ||
  parsedUploadServiceOrigin.origin !== uploadServiceOrigin ||
  (process.env.NODE_ENV === 'production' && parsedUploadServiceOrigin.protocol !== 'https:')
) {
  throw new Error('UPLOAD_SERVICE_ORIGIN must be an HTTP(S) origin (HTTPS in production)')
}

const uploadTokenHmacKey = requiredEnv('UPLOAD_TOKEN_HMAC_KEY')
if (Buffer.byteLength(uploadTokenHmacKey) < 32) {
  throw new Error('UPLOAD_TOKEN_HMAC_KEY must contain at least 32 bytes')
}

export const uploadConfig = {
  serviceOrigin: parsedUploadServiceOrigin.origin,
  tokenHmacKey: uploadTokenHmacKey,
}
