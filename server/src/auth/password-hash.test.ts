import { describe, expect, it } from 'vitest'
import { argon2id } from 'hash-wasm'
import { hashPassword, verifyPassword } from './password-hash.js'

// Encoded Argon2id fixture from node-argon2's test suite (password: "password").
const nativeArgon2Hash =
  '$argon2id$v=19$m=65536,p=4,t=3$c2FsdHNhbHRzYWx0c2FsdA$rBWULD5jOGpQy32rLvGcmvQMVqIVNAmrCtekWvUA8bw'

describe('password hashing', () => {
  it('creates and verifies an Argon2id hash with the configured parameters', async () => {
    const hash = await hashPassword('correct-horse-battery')

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/u)
    await expect(verifyPassword(hash, 'correct-horse-battery')).resolves.toBe(true)
    await expect(verifyPassword(hash, 'wrong-password')).resolves.toBe(false)
  })

  it('verifies hashes written by the previous native Argon2 implementation', async () => {
    await expect(verifyPassword(nativeArgon2Hash, 'password')).resolves.toBe(true)
    await expect(verifyPassword(nativeArgon2Hash, 'not-the-password')).resolves.toBe(false)
  })

  it('writes the same encoded hash as the previous native implementation', async () => {
    const hash = await argon2id({
      password: 'password',
      salt: Buffer.alloc(16, 'salt'),
      parallelism: 4,
      iterations: 3,
      memorySize: 65_536,
      hashLength: 32,
      outputType: 'encoded',
    })

    expect(hash).toMatch(/^\$argon2id\$v=19\$m=65536,t=3,p=4\$/u)
    expect(hash.split('$').slice(4)).toEqual(nativeArgon2Hash.split('$').slice(4))
  })

  it('rejects malformed and non-Argon2 hashes', async () => {
    await expect(verifyPassword('not-a-password-hash', 'password')).resolves.toBe(false)
  })
})
