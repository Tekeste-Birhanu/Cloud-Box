import { randomBytes } from 'node:crypto'
import { argon2id, argon2Verify } from 'hash-wasm'

const ARGON2_OPTIONS = {
  parallelism: 4,
  iterations: 3,
  memorySize: 65_536,
  hashLength: 32,
  outputType: 'encoded' as const,
}

export async function hashPassword(password: string): Promise<string> {
  return (await argon2id({
    ...ARGON2_OPTIONS,
    password,
    salt: randomBytes(16),
  })) as string
}

export async function verifyPassword(hash: string, password: string): Promise<boolean> {
  try {
    return await argon2Verify({ password, hash })
  } catch {
    return false
  }
}
