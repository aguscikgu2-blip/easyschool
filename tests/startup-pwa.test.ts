import 'fake-indexeddb/auto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { readCachedBootstrap } from '../src/app/contexts'
import { db } from '../src/core/database/db'
import type { Session } from '../src/types/domain'

const session: Session = {
  sessionId: 'pwa-session',
  schoolId: 'school-a',
  user: { id: 'user-admin-a', schoolId: 'school-a', email: 'admin@example.test', name: 'Admin', roles: ['ADMIN'] },
  expiresAt: Date.now() + 60_000,
  authMode: 'apps-script',
}

describe('cache-first startup and PWA contract', () => {
  it('reads a persisted workspace before any network response', async () => {
    await db.schools.clear()
    await db.teachers.clear()
    await db.revisions.clear()
    await db.syncMeta.clear()
    await db.schools.put({ id: 'school-a', name: 'School A', code: 'A', city: '', activePeriod: '' })
    await db.teachers.put({ id: 'GR001', schoolId: 'school-a', name: 'Cached Teacher', employeeNumber: '1', subjects: ['IPA'], status: 'AKTIF', rev: 1 })
    await db.syncMeta.put({ key: 'school-a:current', schoolId: 'school-a', userId: session.user.id, summary: { teachers: 1, students: 2, classes: 1, pendingTransactions: 0 } })
    const cached = await readCachedBootstrap(session)
    expect(cached?.teachers[0].name).toBe('Cached Teacher')
    expect(cached?.summary.students).toBe(2)
  })

  it('keeps the manifest valid and relative to the deployed base path', () => {
    const manifest = JSON.parse(readFileSync(new URL('../public/manifest.webmanifest', import.meta.url), 'utf8')) as { start_url: string; scope: string; icons: Array<{ src: string }> }
    expect(manifest.start_url).toBe('./')
    expect(manifest.scope).toBe('./')
    expect(manifest.icons.every((icon) => icon.src.startsWith('./icons/'))).toBe(true)
  })

  it('keeps startup validation and bootstrap in the provider/request coordinator path', () => {
    const source = readFileSync(new URL('../src/app/contexts.tsx', import.meta.url), 'utf8')
    expect(source).toContain('bootstrapRequester.request(session)')
    expect(source).toContain('api.validateSession(current)')
    expect(source).toContain('serverValidated')
    expect(source).toContain('if (!session || !serverValidated)')
    expect(source).toContain('setLoading(false)')
  })
})
