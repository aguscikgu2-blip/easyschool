import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const code = readFileSync(new URL('../backend/apps-script/Code.gs', import.meta.url), 'utf8')
const provisioning = readFileSync(new URL('../backend/apps-script/Provisioning.gs', import.meta.url), 'utf8')

describe('Apps Script staging source contract', () => {
  it('parses as JavaScript and contains durable auth/sync controls', () => {
    expect(() => new Function(code)).not.toThrow()
    expect(code).toContain('SESSION_STORE')
    expect(code).toContain('TRANSACTION_INTENTS')
    expect(code).toContain('RATE_LIMITED')
    expect(code).toContain('PASSWORD_HASH_IMPLEMENTATION')
    expect(code).toContain('legacyPasswordHash_')
    expect(code).toContain('benchmarkStats_')
    expect(code).not.toContain('LAB_WRITE_KEY')
  })

  it('contains non-destructive, repeatable dummy provisioning', () => {
    expect(() => new Function(provisioning)).not.toThrow()
    expect(provisioning).toContain('provisionDemoDatabases')
    expect(provisioning).toContain('EasySchool_DB_Demo')
    expect(provisioning).toContain("school.id === 'school-a'")
    expect(provisioning).toContain("id: 'school-b'")
    expect(provisioning).toContain('sheet.getLastRow() > 1')
  })
})
