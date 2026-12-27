import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { db } from '../src/core/database/db'
import { saveTeacherLocal } from '../src/core/outbox/repository'
import { syncManager } from '../src/core/sync/syncManager'
import type { Session } from '../src/types/domain'

const testSession: Session = { sessionId: 'local-session', schoolId: 'school-a', user: { id: 'user-admin-a', schoolId: 'school-a', email: 'admin@demo.local', name: 'Admin Demo', roles: ['ADMIN'] }, expiresAt: Date.now() + 60_000, authMode: 'development' }

describe('IndexedDB local-first vertical slice', () => {
  beforeEach(async () => {
    await db.teachers.clear()
    await db.outbox.clear()
    await db.revisions.clear()
    await db.syncMeta.clear()
    await db.revisions.put({ key: 'school-a:MASTER_GURU', schoolId: 'school-a', dataset: 'MASTER_GURU', revision: 1, checkedAt: new Date().toISOString() })
    Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true })
    ;(globalThis as unknown as { window?: { dispatchEvent: (...args: unknown[]) => void } }).window = { dispatchEvent: () => undefined }
  })

  it('commits local entity and outbox in one IndexedDB transaction', async () => {
    const item = await saveTeacherLocal(testSession, { id: 'GR901', name: 'Guru Lokal', employeeNumber: '19900901', subjects: ['Informatika'], status: 'AKTIF' })
    expect((await db.teachers.get(['school-a', 'GR901']))?.name).toBe('Guru Lokal')
    expect((await db.outbox.get(item.transactionId))?.status).toBe('PENDING')
  })

  it('syncs the persistent outbox and removes it only after acknowledgement', async () => {
    await saveTeacherLocal(testSession, { id: 'GR902', name: 'Guru Sinkron', employeeNumber: '19900902', subjects: ['IPA'], status: 'AKTIF' })
    const result = await syncManager.sync(testSession)
    expect(result.state).toBe('idle')
    expect(await db.outbox.where('schoolId').equals('school-a').count()).toBe(0)
    expect((await db.teachers.get(['school-a', 'GR902']))?.name).toBe('Guru Sinkron')
  })
})
