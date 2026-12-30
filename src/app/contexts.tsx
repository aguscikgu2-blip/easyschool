import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api } from '../core/api'
import { bootstrapRequester } from '../core/data/bootstrapRequester'
import { db } from '../core/database/db'
import { overlayPendingTeachers } from '../core/outbox/repository'
import { clearSession, loadSession, notifySessionExpired, saveSession } from '../core/security/session'
import { syncManager, type SyncSnapshot } from '../core/sync/syncManager'
import type { BootstrapData, LoginInput, Session } from '../types/domain'
import { isMockMode } from '../core/config/env'
import { errorMessage, withTimeout } from '../core/runtime/async'

interface AuthContextValue {
  session: Session | null
  serverValidated: boolean
  loading: boolean
  error: string | null
  initializationError: string | null
  login: (input: LoginInput) => Promise<boolean>
  logout: () => Promise<void>
  retryInitialization: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

function terminalSessionError(code?: string): boolean {
  return code === 'SESSION_EXPIRED' || code === 'AUTH_INVALID' || code === 'FORBIDDEN'
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => loadSession())
  const [serverValidated, setServerValidated] = useState(false)
  // A persisted session is already available synchronously. Do not block the
  // shell on the background validation request during startup.
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [initializationError, setInitializationError] = useState<string | null>(null)
  const initializationInFlight = useRef<Promise<void> | null>(null)
  const loginInFlight = useRef<Promise<boolean> | null>(null)

  const initialize = useCallback((): Promise<void> => {
    if (initializationInFlight.current) return initializationInFlight.current
    const run = (async () => {
      setInitializationError(null)
      setServerValidated(false)
      const current = loadSession()
      if (!current) {
        setSession(null)
        setLoading(false)
        return
      }
      // An unexpired local session is the offline access grant. Render the
      // cached workspace immediately; server validation continues in the
      // background and can still revoke the session below.
      setSession((previous) => previous?.sessionId === current.sessionId ? previous : current)
      setLoading(false)
      try {
        const response = await api.validateSession(current)
        if (!response.ok || !response.data) {
          if (terminalSessionError(response.error?.code)) {
            clearSession()
            setSession(null)
            setServerValidated(false)
            setInitializationError(response.error?.message ?? 'Sesi tidak dapat diverifikasi. Silakan masuk kembali.')
          } else {
            // A timeout or network failure is not proof that the session is invalid.
            setServerValidated(false)
            setSession(current)
            setInitializationError(response.error?.message ?? 'Sesi belum dapat diperiksa. Data lokal tetap tersedia.')
          }
        } else {
          const refreshed = { ...current, user: response.data }
          saveSession(refreshed)
          setServerValidated(true)
          setSession((previous) => previous && JSON.stringify(previous.user) === JSON.stringify(refreshed.user) ? previous : refreshed)
        }
      } catch (initializationFailure) {
        setServerValidated(false)
        setSession((previous) => previous?.sessionId === current.sessionId ? previous : current)
        setInitializationError(errorMessage(initializationFailure, 'EasySchool belum dapat memeriksa sesi. Data lokal tetap tersedia.'))
      } finally {
        setLoading(false)
      }
    })()
    initializationInFlight.current = run
    run.then(() => {
      if (initializationInFlight.current === run) initializationInFlight.current = null
    }, () => {
      if (initializationInFlight.current === run) initializationInFlight.current = null
    })
    return run
  }, [])

  useEffect(() => { void initialize() }, [initialize])

  useEffect(() => {
    const online = () => { if (loadSession()) void initialize() }
    const expired = (event: Event) => {
      const message = (event as CustomEvent<{ message?: string }>).detail?.message ?? 'Sesi berakhir. Silakan masuk kembali.'
      clearSession()
      setSession(null)
      setServerValidated(false)
      setLoading(false)
      setInitializationError(message)
    }
    window.addEventListener('online', online)
    window.addEventListener('easyschool:session-expired', expired)
    return () => {
      window.removeEventListener('online', online)
      window.removeEventListener('easyschool:session-expired', expired)
    }
  }, [initialize])

  const login = useCallback((input: LoginInput): Promise<boolean> => {
    if (loginInFlight.current) return loginInFlight.current
    const run = (async () => {
      setError(null)
      setInitializationError(null)
      setLoading(true)
      try {
        const response = await api.login(input)
        if (!response.ok || !response.data) {
          setError(response.error?.message ?? 'Login tidak berhasil.')
          return false
        }
        saveSession(response.data)
        setServerValidated(true)
        setSession(response.data)
        return true
      } catch (loginFailure) {
        setError(errorMessage(loginFailure, 'Login tidak berhasil. Periksa koneksi dan kemampuan browser.'))
        return false
      } finally {
        setLoading(false)
      }
    })()
    loginInFlight.current = run
    run.then(() => {
      if (loginInFlight.current === run) loginInFlight.current = null
    }, () => {
      if (loginInFlight.current === run) loginInFlight.current = null
    })
    return run
  }, [])

  const logout = useCallback(async () => {
    const current = session
    if (current) {
      try { await api.logout(current) } catch { /* local logout tetap harus berjalan */ }
    }
    // Local cache and outbox are deliberately retained. Re-authentication must
    // be able to resume an acknowledged identity's pending work without loss.
    clearSession()
    setServerValidated(false)
    setSession(null)
  }, [session])

  const value = useMemo(() => ({ session, serverValidated, loading, error, initializationError, login, logout, retryInitialization: initialize }), [session, serverValidated, loading, error, initializationError, login, logout, initialize])
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth(): AuthContextValue {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth harus digunakan di dalam AuthProvider.')
  return value
}

interface DataContextValue {
  data: BootstrapData | null
  loading: boolean
  offline: boolean
  error: string | null
  refresh: () => Promise<void>
}

const DataContext = createContext<DataContextValue | null>(null)

export async function readCachedBootstrap(session: Session): Promise<BootstrapData | null> {
  const [school, teachers, revision, meta] = await Promise.all([
    db.schools.get(session.schoolId),
    db.teachers.where('schoolId').equals(session.schoolId).toArray(),
    db.revisions.get(`${session.schoolId}:MASTER_GURU`),
    db.syncMeta.get(`${session.schoolId}:current`),
  ])
  if (!school && !teachers.length) return null
  return {
    school: school ?? { id: session.schoolId, name: session.schoolId, code: session.schoolId.toUpperCase(), city: '', activePeriod: '' },
    summary: meta?.summary ?? { teachers: teachers.length, students: 0, classes: 0, pendingTransactions: 0 },
    revisions: revision ? [revision] : [],
    teachers,
  }
}

function isNetworkFailure(code?: string): boolean {
  return code === 'NETWORK' || code === 'TIMEOUT' || code === 'OPAQUE_RESPONSE' || code === 'INVALID_RESPONSE'
}

export function SchoolDataProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const [data, setData] = useState<BootstrapData | null>(null)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const requestId = useRef(0)

  const refresh = useCallback(async () => {
    if (!session) return
    const currentRequest = ++requestId.current
    setLoading(true)
    setError(null)
    let cached: BootstrapData | null = null
    try {
      cached = await withTimeout(readCachedBootstrap(session), 5_000, 'Penyimpanan lokal tidak merespons.')
      if (cached) {
        setData(cached)
        // Cache availability is enough to render the workspace. Network
        // refresh continues below without holding the Dashboard hostage.
        setLoading(false)
      }
    } catch (storageFailure) {
      setError(errorMessage(storageFailure, 'Cache lokal belum dapat dibaca.'))
    }

    if (navigator.onLine === false) {
      if (currentRequest === requestId.current) {
        setOffline(true)
        setError(cached ? 'Offline. Data lokal tetap tersedia.' : 'Offline. Hubungkan internet untuk memuat data sekolah.')
        setLoading(false)
      }
      return
    }

    try {
      const response = await bootstrapRequester.request(session)
      if (currentRequest !== requestId.current) return
      if (response.ok && response.data) {
        const bootstrap = response.data
        const allPending = await db.outbox.where('schoolId').equals(session.schoolId).toArray()
        const localTeachers = await db.teachers.where('schoolId').equals(session.schoolId).toArray()
        const teachers = allPending.some((item) => item.status !== 'SYNCED') ? overlayPendingTeachers(bootstrap.teachers, localTeachers, allPending) : bootstrap.teachers
        try {
          await withTimeout(db.transaction('rw', [db.schools, db.users, db.teachers, db.revisions, db.syncMeta], async () => {
            await db.schools.put(bootstrap.school)
            await db.users.put(session.user)
            const existing = await db.teachers.where('schoolId').equals(session.schoolId).toArray()
            const teacherKeys = new Set(teachers.map((teacher) => [teacher.schoolId, teacher.id].join(':')))
            await Promise.all(existing.filter((teacher) => !teacherKeys.has([teacher.schoolId, teacher.id].join(':'))).map((teacher) => db.teachers.delete([teacher.schoolId, teacher.id])))
            await db.teachers.bulkPut(teachers)
            await db.revisions.bulkPut(bootstrap.revisions)
            await db.syncMeta.put({ key: `${session.schoolId}:current`, schoolId: session.schoolId, userId: session.user.id, lastServerCheckAt: new Date().toISOString(), summary: bootstrap.summary })
          }), 5_000, 'Data berhasil diambil, tetapi cache lokal melewati batas waktu.')
        } catch (storageFailure) {
          setError(errorMessage(storageFailure, 'Data berhasil diambil, tetapi cache lokal belum tersimpan.'))
        }
        setData({ ...bootstrap, teachers })
        setOffline(false)
      } else {
        if (response.error?.code === 'SESSION_EXPIRED') notifySessionExpired(response.error.message)
        setOffline(isNetworkFailure(response.error?.code))
        setError(response.error?.message ?? 'Data sekolah belum dapat diperbarui. Data lokal tetap dipertahankan.')
      }
    } catch (bootstrapFailure) {
      if (currentRequest !== requestId.current) return
      setOffline(true)
      setError(errorMessage(bootstrapFailure, 'Data sekolah belum dapat diperbarui. Data lokal tetap dipertahankan.'))
    } finally {
      if (currentRequest === requestId.current) setLoading(false)
    }
  }, [session])

  useEffect(() => {
    requestId.current += 1
    setData(null)
    setError(null)
    setOffline(false)
    setLoading(Boolean(session))
    if (session) void refresh()
  }, [session, refresh])

  useEffect(() => {
    if (!session) return
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ schoolId?: string; refreshData?: boolean }>).detail
      if (detail?.schoolId === session.schoolId && detail.refreshData) void refresh()
    }
    window.addEventListener('easyschool:sync', listener)
    return () => window.removeEventListener('easyschool:sync', listener)
  }, [session, refresh])

  const value = useMemo(() => ({ data, loading, offline, error, refresh }), [data, loading, offline, error, refresh])
  return <DataContext.Provider value={value}>{children}</DataContext.Provider>
}

export function useSchoolData(): DataContextValue {
  const value = useContext(DataContext)
  if (!value) throw new Error('useSchoolData harus digunakan di dalam SchoolDataProvider.')
  return value
}

interface SyncContextValue extends SyncSnapshot {
  syncNow: () => Promise<void>
}

const SyncContext = createContext<SyncContextValue | null>(null)

export function SyncProvider({ children }: { children: ReactNode }) {
  const { session, serverValidated } = useAuth()
  const [snapshot, setSnapshot] = useState<SyncSnapshot>({ state: 'idle', pending: 0 })

  useEffect(() => {
    if (!session || !serverValidated) {
      if (session) void syncManager.snapshot(session.schoolId, session.user.id).then((current) => setSnapshot({ ...current, state: 'waiting', message: 'Menunggu validasi sesi server.' }))
      setSnapshot({ state: 'idle', pending: 0 })
      return
    }
    const stop = syncManager.start(session, setSnapshot)
    return stop
  }, [session, serverValidated])

  useEffect(() => {
    if (!session) return
    const listener = (event: Event) => {
      const detail = (event as CustomEvent<{ schoolId?: string }>).detail
      if (detail?.schoolId === session.schoolId) void syncManager.snapshot(session.schoolId, session.user.id).then(setSnapshot)
    }
    window.addEventListener('easyschool:sync', listener)
    return () => window.removeEventListener('easyschool:sync', listener)
  }, [session])

  const syncNow = useCallback(async () => {
    if (!session || !serverValidated) return
    setSnapshot({ ...(await syncManager.snapshot(session.schoolId, session.user.id)), state: 'syncing' })
    setSnapshot(await syncManager.sync(session))
  }, [session, serverValidated])

  return <SyncContext.Provider value={{ ...snapshot, syncNow }}>{children}</SyncContext.Provider>
}

export function useSync(): SyncContextValue {
  const value = useContext(SyncContext)
  if (!value) throw new Error('useSync harus digunakan di dalam SyncProvider.')
  return value
}

export function useEnvironmentLabel(): string {
  return isMockMode ? 'Mode pengembangan' : 'API sekolah'
}
