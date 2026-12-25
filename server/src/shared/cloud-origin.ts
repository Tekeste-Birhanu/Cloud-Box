import { timingSafeEqual } from 'node:crypto'

export const CLOUD_ORIGIN_SECRET_HEADER = 'x-cloudbox-origin-secret'

export function matchesCloudOriginSecret(expected: string, provided: string | undefined): boolean {
  if (!provided) return false
  const expectedBytes = Buffer.from(expected, 'utf8')
  const providedBytes = Buffer.from(provided, 'utf8')
  return (
    expectedBytes.length === providedBytes.length && timingSafeEqual(expectedBytes, providedBytes)
  )
}
