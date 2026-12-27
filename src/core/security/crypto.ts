type RandomSource = Pick<Crypto, 'getRandomValues'> & Partial<Pick<Crypto, 'randomUUID'>>

function sourceOrGlobal(source?: RandomSource): RandomSource {
  const candidate = source ?? (globalThis.crypto as RandomSource | undefined)
  if (!candidate || typeof candidate.getRandomValues !== 'function') {
    throw new Error('Browser tidak menyediakan generator acak yang aman. Gunakan browser modern atau HTTPS produksi.')
  }
  return candidate
}

/** UUID untuk identitas transaksi/session non-password. Tidak memakai Math.random(). */
export function createSecureId(source?: RandomSource): string {
  const cryptoSource = sourceOrGlobal(source)
  if (typeof cryptoSource.randomUUID === 'function') return cryptoSource.randomUUID()
  const bytes = new Uint8Array(16)
  cryptoSource.getRandomValues(bytes)
  bytes[6] = (bytes[6] & 0x0f) | 0x40
  bytes[8] = (bytes[8] & 0x3f) | 0x80
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

/** Jitter retry opsional. Jika random source tidak tersedia, retry tetap aman tanpa jitter. */
export function secureRandomInt(maxExclusive: number): number {
  if (maxExclusive <= 1) return 0
  try {
    const bytes = new Uint32Array(1)
    sourceOrGlobal().getRandomValues(bytes)
    return bytes[0] % maxExclusive
  } catch {
    return 0
  }
}
