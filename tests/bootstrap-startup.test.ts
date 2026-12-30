import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { BootstrapRequester } from '../src/core/data/bootstrapRequester'
import type { ApiClient, BootstrapData, Session } from '../src/types/domain'

const session: Session = {
  sessionId: 'startup-session',
  schoolId: 'school-a',
  user: { id: 'user-admin-a', schoolId: 'school-a', email: 'admin@example.test', name: 'Admin', roles: ['ADMIN'] },
  expiresAt: Date.now() + 60_000,
  authMode: 'apps-script',
}

const data: BootstrapData = {
  school: { id: 'school-a', name: 'School A', code: 'A', city: '', activePeriod: '' },
  summary: { teachers: 0, students: 0, classes: 0, pendingTransactions: 0 },
  revisions: [],
  teachers: [],
}

function client(bootstrap: ApiClient['bootstrap']): ApiClient {
  return {
    health: async () => ({ ok: true, apiVersion: 2, data: { status: 'ok', service: 'test', serverTime: new Date().toISOString() } }),
    login: async () => ({ ok: true, apiVersion: 2, data: session }),
    validateSession: async () => ({ ok: true, apiVersion: 2, data: session.user }),
    bootstrap,
    getTeachers: async () => ({ ok: true, apiVersion: 2, data: { teachers: [], revision: 1 } }),
    submitOutbox: async () => ({ ok: true, apiVersion: 2, data: { acknowledgements: [], teachers: [], serverRevision: 1 } }),
    logout: async () => ({ ok: true, apiVersion: 2, data: null }),
  }
}

describe('startup bootstrap coordination', () => {
  it('deduplicates concurrent bootstrap calls by session, user, and school', async () => {
    const bootstrap = vi.fn(async () => ({ ok: true as const, apiVersion: 2, data }))
    const requester = new BootstrapRequester(client(bootstrap))
    const first = requester.request(session)
    const second = requester.request({ ...session, user: { ...session.user } })
    expect(first).toBe(second)
    await Promise.all([first, second])
    expect(bootstrap).toHaveBeenCalledTimes(1)
    await requester.request(session)
    expect(bootstrap).toHaveBeenCalledTimes(2)
  })

  it('does not deduplicate a different authenticated identity or school', async () => {
    const bootstrap = vi.fn(async () => ({ ok: true as const, apiVersion: 2, data }))
    const requester = new BootstrapRequester(client(bootstrap))
    await requester.request(session)
    await requester.request({ ...session, user: { ...session.user, id: 'user-other' } })
    await requester.request({ ...session, schoolId: 'school-b', user: { ...session.user, schoolId: 'school-b' } })
    expect(bootstrap).toHaveBeenCalledTimes(3)
  })
})
