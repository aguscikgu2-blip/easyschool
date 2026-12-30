
import { pbkdf2 } from '@noble/hashes/pbkdf2.js'
import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'

export const NOBLE_HASH_VERSION = '@noble/hashes@1.8.0'
export const PASSWORD_HASH_BYTES = 32
export const PASSWORD_ITERATIONS_MIN = 10_000
export const PASSWORD_ITERATIONS_MAX = 50_000

export function normalizePasswordIterations(
  iterations: number | string | undefined
): number {
  const value = Number(iterations || 12_000)
  return Math.max(
    PASSWORD_ITERATIONS_MIN,
    Math.min(value, PASSWORD_ITERATIONS_MAX)
  )
}

/**
 * Standard PBKDF2-HMAC-SHA256 compatible with
 * the legacy Apps Script implementation.
 *
 * The PBKDF2 library appends the block index internally.
 * Pass the original salt without additional block bytes.
 */
export function derivePasswordHashBytes(
  salt: ArrayLike<number>,
  password: ArrayLike<number>,
  iterations: number | string | undefined
): string {
  const saltBytes = new Uint8Array(salt)
  const passwordBytes = new Uint8Array(password)

  const derived = pbkdf2(
    sha256,
    passwordBytes,
    saltBytes,
    {
      c: normalizePasswordIterations(iterations),
      dkLen: PASSWORD_HASH_BYTES
    }
  )

  return bytesToHex(derived)
}
