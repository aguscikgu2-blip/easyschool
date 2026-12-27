import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { api } from '../core/api'
import { db } from '../core/database/db'
import { clearSession, loadSession, saveSession } from '../core/security/session'
import { syncManager, type SyncSnapshot } from '../core/sync/syncManager'
import type { BootstrapData, LoginInput, Session, User } from '../types/domain'
import { isMockMode } from '../core/config/env'
import { errorMessage, withTimeout } from '../core/runtime/async'

interface AuthContextValue {
  session: Session | null
  loading: boolean
  error: string | null
  initializationError: string | null
  login: (input: LoginInput) => Promise<boolean>
  logout: () => Promise<void>
  retryInitialization: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => loadSession())
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [initializationError, setInitializationError] = useState<string | null>(null)

  const initialize = useCallback(async () => {
    setLoading(true)
    setInitializationError(null)
    const current = loadSession()
    if (!current) {
      setSession(null)
      setLoading(false)
      return
    }
    try {
      const response = await withTimeout(api.validateSession(current), 10_000, 'Pemeriksaan sesi melewati batas waktu. Periksa koneksi lalu coba lagi.')
      if (!response.ok || !response.data) {
        clearSession()
        setSession(null)
        setInitializationError(response.error?.message ?? 'Sesi tidak dapat diverifikasi. Silakan masuk kembali.')
      } else {
        setSession(current)
      }
    } catch (initializationFailure) {
      clearSession()
      setSession(null)
      setInitializationError(errorMessage(initializationFailure, 'EasySchool gagal menyiapkan sesi. Periksa koneksi lalu coba lagi.'))
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { void initialize() }, [initialize])

  const login = useCallback(async (input: LoginInput) => {
    setError(null)
    setInitializationError(null)
    setLoading(true)
    try {
      const response = await withTimeout(api.login(input), 10_000, 'Login melewati batas waktu. Periksa koneksi lalu coba lagi.')
      if (!response.ok || !response.data) {
        setError(response.error?.message ?? 'Login tidak berhasil.')
        return false
      }
      saveSession(response.data)
      setSession(response.data)
      return true
    } catch (loginFailure) {
      setError(errorMessage(loginFailure, 'Login tidak berhasil. Periksa koneksi dan kemampuan browser.'))
      return false
    } finally {
      setLoading(false)
    }
  }, [])

  const logout = useCallback(async () => {
    const current = session
    if (current) {
      try { await withTimeout(api.logout(current), 5_000, 'Logout melewati batas waktu.') } catch { /* local logout tetap harus berjalan */ }
      try {
        await db.users.where('schoolId').equals(current.schoolId).delete()
        await db.teachers.where('schoolId').equals(current.schoolId).delete()
        await db.revisions.where('schoolId').equals(current.schoolId).delete()
        await db.syncMeta.where('schoolId').equals(current.schoolId).delete()
      } catch { /* IndexedDB yang gagal tidak boleh mempertahankan sesi aktif */ }
    }
    clearSession()
    setSession(null)
  }, [session])

  const value = useMemo(() => ({ session, loading, error, initializationError, login, logout, retryInitialization: initialize }), [session, loading, error, initializationError, login, logout, initialize])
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
    setError(null)
    let localStorageError: string | null = null
    try {
      const localTeachers = await withTimeout(db.teachers.where('schoolId').equals(session.schoolId).toArray(), 5_000, 'Penyimpanan lokal tidak merespons.')
      if (localTeachers.length) setData((current) => current ? { ...current, teachers: localTeachers } : current)
    } catch (storageFailure) {
      localStorageError = errorMessage(storageFailure, 'Cache lokal belum dapat dibaca.')
    }
    try {
      const response = await withTimeout(api.bootstrap(session), 12_000, 'Bootstrap sekolah melewati batas waktu. Data lokal tetap dipertahankan.')
      if (currentRequest !== requestId.current) return
      if (response.ok && response.data) {
        const bootstrap = response.data
        try {
          await withTimeout(db.transaction('rw', [db.schools, db.users, db.teachers, db.revisions], async () => {
            await db.schools.put(bootstrap.school)
            await db.users.put(session.user)
            await db.teachers.bulkPut(bootstrap.teachers)
            await db.revisions.bulkPut(bootstrap.revisions)
          }), 5_000, 'Data berhasil diambil, tetapi cache lokal melewati batas waktu.')
        } catch (storageFailure) {
          setError(errorMessage(storageFailure, 'Data berhasil diambil, tetapi cache lokal belum tersimpan.'))
        }
        setData(bootstrap)
        setOffline(false)
      } else {
        setOffline(true)
        setError(response.error?.message ?? localStorageError ?? 'Data sekolah belum dapat diperbarui. Data lokal tetap dipertahankan.')
      }
    } catch (bootstrapFailure) {
      if (currentRequest !== requestId.current) return
      setOffline(true)
      setError(errorMessage(bootstrapFailure, localStorageError ?? 'Data sekolah belum dapat diperbarui. Data lokal tetap dipertahankan.'))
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
    const listener = () => void refresh()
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
  const { session } = useAuth()
  const [snapshot, setSnapshot] = useState<SyncSnapshot>({ state: 'idle', pending: 0 })

  useEffect(() => {
    if (!session) {
      setSnapshot({ state: 'idle', pending: 0 })
      return
    }
    const stop = syncManager.start(session, setSnapshot)
    return stop
  }, [session])

  useEffect(() => {
    if (!session) return
    const listener = () => void syncManager.snapshot(session.schoolId).then(setSnapshot)
    window.addEventListener('easyschool:sync', listener)
    return () => window.removeEventListener('easyschool:sync', listener)
  }, [session])

  const syncNow = useCallback(async () => {
    if (session) setSnapshot(await syncManager.sync(session))
  }, [session])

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
