import { describe, expect, it } from 'vitest'
import { matchesCloudOriginSecret } from './cloud-origin.js'

describe('Cloud Run origin secret', () => {
  it('accepts only the configured secret', () => {
    expect(matchesCloudOriginSecret('a'.repeat(32), 'a'.repeat(32))).toBe(true)
    expect(matchesCloudOriginSecret('a'.repeat(32), 'b'.repeat(32))).toBe(false)
    expect(matchesCloudOriginSecret('a'.repeat(32), undefined)).toBe(false)
  })
})
