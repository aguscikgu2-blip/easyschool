import { beforeEach, describe, expect, it } from 'vitest'
import { mockApi, resetMockState } from '../src/core/api/mockApi'
import { fingerprint } from '../src/core/outbox/fingerprint'
import { validateTeacherDraft } from '../src/core/outbox/repository'
import { createSecureId } from '../src/core/security/crypto'
import { formatSchoolDate } from '../src/core/config/schoolTime'
import type { OutboxItem, Session } from '../src/types/domain'

function session(userId = 'user-admin-a', schoolId = 'school-a'): Session {
  return { sessionId: 'test-session', schoolId, user: { id: userId, schoolId, email: 'admin@demo.local', name: 'Admin Demo', roles: ['ADMIN'] }, expiresAt: Date.now() + 60_000, authMode: 'development' }
}

function operation(baseRevision: number, id: string, name: string, tx: string): OutboxItem {
  const payload = { id, schoolId: 'school-a', name, employeeNumber: '19900009', subjects: ['Informatika'], status: 'AKTIF' as const, rev: 1 }
  return { transactionId: tx, schoolId: 'school-a', userId: 'user-admin-a', entityType: 'TEACHER', entityId: id, operation: 'CREATE', payload, baseRevision, createdAt: new Date().toISOString(), retryCount: 0, status: 'PENDING', fingerprint: fingerprint({ id, name, tx }) }
}

describe('core local-first contracts', () => {
  beforeEach(() => resetMockState())

  it('fingerprint is stable for key order and validation rejects spreadsheet formulas', () => {
    expect(fingerprint({ b: 2, a: 1 })).toBe(fingerprint({ a: 1, b: 2 }))
    expect(validateTeacherDraft({ id: 'GR009', name: '=HYPERLINK("x")', employeeNumber: '19900009', subjects: ['IPA'], status: 'AKTIF' })).toContain('diawali')
  })

  it('creates a UUID with getRandomValues when randomUUID is unavailable', () => {
    const id = createSecureId({ getRandomValues: (bytes) => { new Uint8Array(bytes.buffer as ArrayBuffer, bytes.byteOffset, bytes.byteLength).fill(7); return bytes } })
    expect(id).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })

  it('formats the school date in Asia/Jakarta with the correct weekday', () => {
    expect(formatSchoolDate(new Date('2026-12-27T03:00:00.000Z'))).toBe('Minggu, 27 Desember 2026')
  })

  it('enforces school isolation during authentication and mutation', async () => {
    const loginA = await mockApi.login({ schoolId: 'school-a', email: 'admin@demo.local', password: 'admin123' })
    const loginB = await mockApi.login({ schoolId: 'school-b', email: 'admin@harapan.local', password: 'admin123' })
    expect(loginA.ok && loginB.ok).toBe(true)
    const resultA = await mockApi.bootstrap(loginA.data!)
    const resultB = await mockApi.bootstrap(loginB.data!)
    expect(resultA.data?.teachers.every((teacher) => teacher.schoolId === 'school-a')).toBe(true)
    expect(resultB.data?.teachers.every((teacher) => teacher.schoolId === 'school-b')).toBe(true)
    const denied = await mockApi.submitOutbox(loginB.data!, [operation(1, 'GR999', 'Salah Sekolah', 'tx-scope')])
    expect(denied.ok).toBe(false)
    expect(denied.error?.code).toBe('SCHOOL_SCOPE')
  })

  it('acknowledges duplicate transaction without creating a duplicate row', async () => {
    const current = session()
    const first = await mockApi.submitOutbox(current, [operation(1, 'GR999', 'Guru Baru', 'tx-duplicate')])
    const second = await mockApi.submitOutbox(current, [operation(1, 'GR999', 'Guru Baru', 'tx-duplicate')])
    expect(first.ok).toBe(true)
    expect(second.ok).toBe(true)
    expect(second.data?.acknowledgements[0].alreadyApplied).toBe(true)
    expect(second.data?.teachers.filter((teacher) => teacher.id === 'GR999')).toHaveLength(1)
  })

  it('rejects stale base revision instead of overwriting server data', async () => {
    const current = session()
    const first = await mockApi.submitOutbox(current, [operation(1, 'GR998', 'Guru Pertama', 'tx-first')])
    expect(first.ok).toBe(true)
    const stale = await mockApi.submitOutbox(current, [operation(1, 'GR997', 'Guru Stale', 'tx-stale')])
    expect(stale.ok).toBe(false)
    expect(stale.error?.code).toBe('CONFLICT')
  })
})
