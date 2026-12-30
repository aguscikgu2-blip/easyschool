import { readFileSync } from 'node:fs'
import { pbkdf2Sync } from 'node:crypto'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import { derivePasswordHashBytes, normalizePasswordIterations, PASSWORD_HASH_BYTES } from '../src/core/security/passwordHash'

function nodeReference(salt: string, password: string, iterations: number): string {
  const saltBlock = Buffer.concat([Buffer.from(salt, 'utf8'), Buffer.from([0, 0, 0, 1])])
  return pbkdf2Sync(Buffer.from(password, 'utf8'), saltBlock, iterations, PASSWORD_HASH_BYTES, 'sha256').toString('hex')
}

describe('PBKDF2 password hash compatibility', () => {
  const cases = [
    { salt: 'salt-ascii', password: 'password', iterations: 10_000 },
    { salt: 'SALT-ö-安全', password: 'Pässwörd 🔐', iterations: 12_000 },
    { salt: 'salt-long-' + 'x'.repeat(256), password: 'p'.repeat(512), iterations: 12_345 },
    { salt: 'another-salt', password: 'long-password-✓', iterations: 50_000 },
  ]

  it.each(cases)('matches Node crypto for UTF-8 salt/password at $iterations iterations', ({ salt, password, iterations }) => {
    expect(derivePasswordHashBytes(Buffer.from(salt, 'utf8'), Buffer.from(password, 'utf8'), iterations)).toBe(nodeReference(salt, password, iterations))
    expect(derivePasswordHashBytes(Buffer.from(salt, 'utf8'), Buffer.from(password, 'utf8'), iterations)).toMatch(/^[0-9a-f]{64}$/)
  })

  it('preserves the legacy iteration clamps', () => {
    expect(normalizePasswordIterations(undefined)).toBe(12_000)
    expect(normalizePasswordIterations(1)).toBe(10_000)
    expect(normalizePasswordIterations(60_000)).toBe(50_000)
  })

  it('loads the generated Apps Script bundle without imports or Node dependencies', () => {
    const source = readFileSync(new URL('../backend/apps-script/EasySchoolPasswordHash.bundle.js', import.meta.url), 'utf8')
    expect(source).toContain('EasySchoolPasswordHash')
    expect(source).not.toMatch(/from ['"]node:/)
    expect(source).not.toMatch(/\bimport\s/)
    const context: Record<string, unknown> = {}
    vm.runInNewContext(source, context)
    const bundle = context.EasySchoolPasswordHash as { derive: (salt: ArrayLike<number>, password: ArrayLike<number>, iterations: number) => string }
    expect(bundle.derive([...Buffer.from('salt-ascii', 'utf8')], [...Buffer.from('password', 'utf8')], 12_000)).toBe(nodeReference('salt-ascii', 'password', 12_000))
  })
})
