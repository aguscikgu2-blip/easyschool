
import { readFileSync } from 'node:fs'
import { pbkdf2Sync } from 'node:crypto'
import vm from 'node:vm'
import { describe, expect, it } from 'vitest'
import {
  derivePasswordHashBytes,
  normalizePasswordIterations,
  PASSWORD_HASH_BYTES
} from '../src/core/security/passwordHash'

const STANDARD_SALT = 'benchmark-salt'
const STANDARD_PASSWORD = 'DummyBenchmarkPassword123!'
const STANDARD_ITERATIONS = 12_000

const STANDARD_HASH =
  'be3eea09a5d5482f253dfb6b543e6d238de3ba4359d9919659458be234fcbac2'

function nodeReference(
  salt: string,
  password: string,
  iterations: number
): string {
  return pbkdf2Sync(
    Buffer.from(password, 'utf8'),
    Buffer.from(salt, 'utf8'),
    iterations,
    PASSWORD_HASH_BYTES,
    'sha256'
  ).toString('hex')
}

describe('PBKDF2 password hash compatibility', () => {
  const cases = [
    {
      salt: 'salt-ascii',
      password: 'password',
      iterations: 10_000
    },
    {
      salt: 'SALT-ö-安全',
      password: 'Pässwörd 🔐',
      iterations: 12_000
    },
    {
      salt: 'salt-long-' + 'x'.repeat(256),
      password: 'p'.repeat(512),
      iterations: 12_345
    },
    {
      salt: 'another-salt',
      password: 'long-password-✓',
      iterations: 50_000
    },
  ]

  it.each(cases)(
    'matches Node crypto for UTF-8 salt/password at $iterations iterations',
    ({ salt, password, iterations }) => {
      const actual = derivePasswordHashBytes(
        Buffer.from(salt, 'utf8'),
        Buffer.from(password, 'utf8'),
        iterations
      )

      expect(actual).toBe(
        nodeReference(salt, password, iterations)
      )

      expect(actual).toMatch(/^[0-9a-f]{64}$/)
    }
  )

  it('preserves the legacy iteration clamps', () => {
    expect(normalizePasswordIterations(undefined)).toBe(12_000)
    expect(normalizePasswordIterations(1)).toBe(10_000)
    expect(normalizePasswordIterations(60_000)).toBe(50_000)
  })

  it('matches the independently verified standard PBKDF2 vector', () => {
    expect(
      nodeReference(
        STANDARD_SALT,
        STANDARD_PASSWORD,
        STANDARD_ITERATIONS
      )
    ).toBe(STANDARD_HASH)

    expect(
      derivePasswordHashBytes(
        Buffer.from(STANDARD_SALT, 'utf8'),
        Buffer.from(STANDARD_PASSWORD, 'utf8'),
        STANDARD_ITERATIONS
      )
    ).toBe(STANDARD_HASH)
  })

  it('rejects the duplicated PBKDF2 block-index regression', () => {
    const incorrectSalt = Buffer.concat([
      Buffer.from(STANDARD_SALT, 'utf8'),
      Buffer.from([0, 0, 0, 1])
    ])

    const incorrectHash = pbkdf2Sync(
      Buffer.from(STANDARD_PASSWORD, 'utf8'),
      incorrectSalt,
      STANDARD_ITERATIONS,
      PASSWORD_HASH_BYTES,
      'sha256'
    ).toString('hex')

    expect(incorrectHash).not.toBe(STANDARD_HASH)

    expect(
      derivePasswordHashBytes(
        Buffer.from(STANDARD_SALT, 'utf8'),
        Buffer.from(STANDARD_PASSWORD, 'utf8'),
        STANDARD_ITERATIONS
      )
    ).not.toBe(incorrectHash)
  })

  it('loads the generated Apps Script bundle without imports or Node dependencies', () => {
    const source = readFileSync(
      new URL(
        '../backend/apps-script/EasySchoolPasswordHash.bundle.js',
        import.meta.url
      ),
      'utf8'
    )

    expect(source).toContain('EasySchoolPasswordHash')
    expect(source).not.toMatch(/from ['"]node:/)
    expect(source).not.toMatch(/\bimport\s/)

    const context: Record<string, unknown> = {}

    vm.runInNewContext(source, context)

    const bundle = context.EasySchoolPasswordHash as {
      derive: (
        salt: ArrayLike<number>,
        password: ArrayLike<number>,
        iterations: number
      ) => string
    }

    expect(
      bundle.derive(
        [...Buffer.from('salt-ascii', 'utf8')],
        [...Buffer.from('password', 'utf8')],
        12_000
      )
    ).toBe(
      nodeReference('salt-ascii', 'password', 12_000)
    )

    expect(
      bundle.derive(
        [...Buffer.from(STANDARD_SALT, 'utf8')],
        [...Buffer.from(STANDARD_PASSWORD, 'utf8')],
        STANDARD_ITERATIONS
      )
    ).toBe(STANDARD_HASH)
  })
})
