import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppsScriptApi } from '../src/core/api/appsScriptApi'
import { db } from '../src/core/database/db'
import { saveTeacherLocal } from '../src/core/outbox/repository'
import { loadSession, saveSession, clearSession, sessionExpired } from '../src/core/security/session'
import { SyncManager } from '../src/core/sync/syncManager'
import type { ApiClient, ApiResponse, Session, SyncResult, Teacher } from '../src/types/domain'

const sessionA: Session = { sessionId: 'session-a', schoolId: 'school-a', user: { id: 'user-admin-a', schoolId: 'school-a', email: 'admin@example.test', name: 'Admin A', roles: ['ADMIN'] }, expiresAt: Date.now() + 60_000, authMode: 'apps-script' }
const sessionB: Session = { ...sessionA, sessionId: 'session-b', user: { ...sessionA.user, id: 'user-admin-b', email: 'admin-b@example.test' } }

function response<T>(data: T): ApiResponse<T> {
  return { ok: true, apiVersion: 2, data }
}

function jsonResponse(body: unknown): Response {
  return { ok: true, status: 200, type: 'basic', json: async () => body } as Response
}

function client(submitOutbox: ApiClient['submitOutbox']): ApiClient {
  return {
    health: async () => response({ status: 'ok', service: 'test', serverTime: new Date().toISOString() }),
    login: async () => response(sessionA),
    validateSession: async () => response(sessionA.user),
    bootstrap: async () => response({ school: { id: 'school-a', name: 'A', code: 'A', city: '', activePeriod: '' }, summary: { teachers: 0, students: 0, classes: 0, pendingTransactions: 0 }, revisions: [], teachers: [] }),
    getTeachers: async () => response({ teachers: [], revision: 1 }),
    submitOutbox,
    logout: async () => response(null),
  }
}

function storage(): Storage {
  const values = new Map<string, string>()
  return {
    get length() { return values.size },
    clear: () => values.clear(),
    getItem: (key) => values.get(key) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => { values.delete(key) },
    setItem: (key, value) => { values.set(key, String(value)) },
  }
}

beforeEach(async () => {
  await db.teachers.clear()
  await db.outbox.clear()
  await db.revisions.clear()
  await db.syncMeta.clear()
  Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('authentication and reconnection stability', () => {
  it('keeps a valid session across storage reload and removes only expired sessions', () => {
    vi.stubGlobal('localStorage', storage())
    vi.stubGlobal('sessionStorage', storage())
    saveSession(sessionA)
    expect(loadSession()?.sessionId).toBe('session-a')
    expect(sessionExpired(loadSession())).toBe(false)
    saveSession({ ...sessionA, expiresAt: Date.now() - 1 })
    expect(loadSession()).toBeNull()
    clearSession()
  })

  it('returns a clear authentication timeout while aborting the underlying request', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
    }))
    vi.stubGlobal('fetch', fetchMock)
    const promise = createAppsScriptApi('https://script.google.com/macros/s/test/exec', { timeouts: { login: 25 } }).login({ schoolId: 'school-a', email: 'admin@example.test', password: 'secret' })
    await vi.advanceTimersByTimeAsync(25)
    const result = await promise
    expect(result.error?.code).toBe('TIMEOUT')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('returns a clear bootstrap timeout without turning it into a second request', async () => {
    vi.useFakeTimers()
    const fetchMock = vi.fn((_url: string, init: RequestInit) => new Promise<Response>((_, reject) => {
      init.signal?.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
    }))
    vi.stubGlobal('fetch', fetchMock)
    const api = createAppsScriptApi('https://script.google.com/macros/s/test/exec', { timeouts: { bootstrap: 25 } })
    const promise = api.bootstrap(sessionA)
    await vi.advanceTimersByTimeAsync(25)
    const result = await promise
    expect(result.error?.code).toBe('TIMEOUT')
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('allows a slow authentication response when it completes within the dedicated timeout', async () => {
    vi.useFakeTimers()
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>((resolve) => {
      globalThis.setTimeout(() => resolve(jsonResponse({ ok: true, apiVersion: 2, data: sessionA })), 40)
    })))
    const promise = createAppsScriptApi('https://script.google.com/macros/s/test/exec', { timeouts: { login: 100 } }).login({ schoolId: 'school-a', email: 'admin@example.test', password: 'secret' })
    await vi.advanceTimersByTimeAsync(40)
    expect((await promise).ok).toBe(true)
  })

  it('distinguishes a temporary network failure from authentication rejection', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const result = await createAppsScriptApi('https://script.google.com/macros/s/test/exec').login({ schoolId: 'school-a', email: 'admin@example.test', password: 'secret' })
    expect(result.error?.code).toBe('NETWORK')
    expect(result.error?.retryable).toBe(true)
  })

  it('does not sync another identity\'s outbox', async () => {
    await saveTeacherLocal(sessionA, { id: 'GR-A1', name: 'Guru A', employeeNumber: '1', subjects: ['IPA'], status: 'AKTIF' })
    const submit = vi.fn()
    const manager = new SyncManager(client(submit))
    const result = await manager.sync(sessionB)
    expect(result.pending).toBe(0)
    expect(submit).not.toHaveBeenCalled()
    expect(await db.outbox.count()).toBe(1)
  })

  it('keeps the outbox on session expiry and allows it after reauthentication', async () => {
    const item = await saveTeacherLocal(sessionA, { id: 'GR-A2', name: 'Guru A', employeeNumber: '2', subjects: ['IPA'], status: 'AKTIF' })
    const expiredClient = client(async () => ({ ok: false, apiVersion: 2, error: { code: 'SESSION_EXPIRED', message: 'Sesi berakhir.' } }))
    const expired = await new SyncManager(expiredClient).sync(sessionA)
    expect(expired.state).toBe('error')
    expect((await db.outbox.get(item.transactionId))?.status).toBe('RETRY')

    const teacher = (await db.teachers.get(['school-a', 'GR-A2'])) as Teacher
    const result: SyncResult = { acknowledgements: [{ transactionId: item.transactionId, serverRevision: 2, alreadyApplied: false, teacher }], teachers: [teacher], serverRevision: 2 }
    const recovered = await new SyncManager(client(async () => response(result))).sync(sessionA)
    expect(recovered.state).toBe('idle')
    expect(await db.outbox.get(item.transactionId)).toBeUndefined()
  })

  it('recovers a persisted SYNCING item after a browser restart', async () => {
    const item = await saveTeacherLocal(sessionA, { id: 'GR-A3', name: 'Guru A', employeeNumber: '3', subjects: ['IPA'], status: 'AKTIF' })
    await db.outbox.update(item.transactionId, { status: 'SYNCING' })
    const teacher = (await db.teachers.get(['school-a', 'GR-A3'])) as Teacher
    const result: SyncResult = { acknowledgements: [{ transactionId: item.transactionId, serverRevision: 2, alreadyApplied: false, teacher }], teachers: [teacher], serverRevision: 2 }
    const manager = new SyncManager(client(async () => response(result)))
    expect((await manager.sync(sessionA)).state).toBe('idle')
    expect(await db.outbox.count()).toBe(0)
  })

  it('does not delete an outbox batch when acknowledgement is incomplete', async () => {
    const item = await saveTeacherLocal(sessionA, { id: 'GR-A4', name: 'Guru A', employeeNumber: '4', subjects: ['IPA'], status: 'AKTIF' })
    const result = await new SyncManager(client(async () => response({ acknowledgements: [], teachers: [], serverRevision: 1 }))).sync(sessionA)
    expect(result.state).toBe('error')
    expect(await db.outbox.get(item.transactionId)).toBeDefined()
    expect((await db.outbox.get(item.transactionId))?.status).toBe('RETRY')
  })

  it('serializes concurrent sync calls and retries after reconnection', async () => {
    let release!: (value: ApiResponse<SyncResult>) => void
    const submit = vi.fn(() => new Promise<ApiResponse<SyncResult>>((resolve) => { release = resolve }))
    const item = await saveTeacherLocal(sessionA, { id: 'GR-A5', name: 'Guru A', employeeNumber: '5', subjects: ['IPA'], status: 'AKTIF' })
    const teacher = (await db.teachers.get(['school-a', 'GR-A5'])) as Teacher
    const manager = new SyncManager(client(submit))
    const first = manager.sync(sessionA)
    const second = manager.sync(sessionA)
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1))
    release(response({ acknowledgements: [{ transactionId: item.transactionId, serverRevision: 2, alreadyApplied: false, teacher }], teachers: [teacher], serverRevision: 2 }))
    await Promise.all([first, second])
    expect(submit).toHaveBeenCalledTimes(1)
  })

  it('reports offline without discarding a durable local transaction, then syncs online', async () => {
    const item = await saveTeacherLocal(sessionA, { id: 'GR-A6', name: 'Guru A', employeeNumber: '6', subjects: ['IPA'], status: 'AKTIF' })
    Object.defineProperty(globalThis.navigator, 'onLine', { value: false, configurable: true })
    const offline = await new SyncManager(client(async () => response({ acknowledgements: [], teachers: [], serverRevision: 1 }))).sync(sessionA)
    expect(offline.state).toBe('offline')
    expect(await db.outbox.get(item.transactionId)).toBeDefined()
    Object.defineProperty(globalThis.navigator, 'onLine', { value: true, configurable: true })
    const teacher = (await db.teachers.get(['school-a', 'GR-A6'])) as Teacher
    const online = await new SyncManager(client(async () => response({ acknowledgements: [{ transactionId: item.transactionId, serverRevision: 2, alreadyApplied: false, teacher }], teachers: [teacher], serverRevision: 2 }))).sync(sessionA)
    expect(online.state).toBe('idle')
    expect(await db.outbox.get(item.transactionId)).toBeUndefined()
  })

  it('starts auto-sync on session startup without a parallel sync request', async () => {
    const item = await saveTeacherLocal(sessionA, { id: 'GR-A7', name: 'Guru A', employeeNumber: '7', subjects: ['IPA'], status: 'AKTIF' })
    const teacher = (await db.teachers.get(['school-a', 'GR-A7'])) as Teacher
    const submit = vi.fn(async () => response({ acknowledgements: [{ transactionId: item.transactionId, serverRevision: 2, alreadyApplied: false, teacher }], teachers: [teacher], serverRevision: 2 }))
    const listeners = new Map<string, EventListener>()
    vi.stubGlobal('window', {
      addEventListener: (name: string, listener: EventListener) => listeners.set(name, listener),
      removeEventListener: (name: string) => listeners.delete(name),
      dispatchEvent: () => true,
      setInterval: () => 1,
      clearInterval: () => undefined,
    })
    vi.stubGlobal('document', { visibilityState: 'hidden', addEventListener: () => undefined, removeEventListener: () => undefined })
    const snapshots: string[] = []
    const manager = new SyncManager(client(submit))
    const stop = manager.start(sessionA, (snapshot) => snapshots.push(snapshot.state))
    await vi.waitFor(() => expect(submit).toHaveBeenCalledTimes(1))
    stop()
    expect(snapshots).toContain('syncing')
    expect(await db.outbox.get(item.transactionId)).toBeUndefined()
  })
})
