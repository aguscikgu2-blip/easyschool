import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { api } from '../core/api'
import { db } from '../core/database/db'
import { clearSession, loadSession, saveSession } from '../core/security/session'
import { syncManager, type SyncSnapshot } from '../core/sync/syncManager'
import type { BootstrapData, LoginInput, Session, User } from '../types/domain'
import { isMockMode } from '../core/config/env'

interface AuthContextValue {
  session: Session | null
  loading: boolean
  error: string | null
  login: (input: LoginInput) => Promise<boolean>
  logout: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(() => loadSession())
  const [loading, setLoading] = useState(() => Boolean(loadSession()))
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const current = loadSession()
    if (!current) {
      setLoading(false)
      return
    }
    void api.validateSession(current).then((response) => {
      if (!response.ok || !response.data) {
        clearSession()
        setSession(null)
      }
      setLoading(false)
    })
  }, [])

  const login = useCallback(async (input: LoginInput) => {
    setError(null)
    setLoading(true)
    const response = await api.login(input)
    setLoading(false)
    if (!response.ok || !response.data) {
      setError(response.error?.message ?? 'Login tidak berhasil.')
      return false
    }
    saveSession(response.data)
    setSession(response.data)
    return true
  }, [])

  const logout = useCallback(async () => {
    const current = session
    if (current) {
      await api.logout(current)
      await db.users.where('schoolId').equals(current.schoolId).delete()
      await db.teachers.where('schoolId').equals(current.schoolId).delete()
      await db.revisions.where('schoolId').equals(current.schoolId).delete()
      await db.syncMeta.where('schoolId').equals(current.schoolId).delete()
    }
    clearSession()
    setSession(null)
  }, [session])

  const value = useMemo(() => ({ session, loading, error, login, logout }), [session, loading, error, login, logout])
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
  refresh: () => Promise<void>
}

const DataContext = createContext<DataContextValue | null>(null)

export function SchoolDataProvider({ children }: { children: ReactNode }) {
  const { session } = useAuth()
  const [data, setData] = useState<BootstrapData | null>(null)
  const [loading, setLoading] = useState(true)
  const [offline, setOffline] = useState(false)

  const refresh = useCallback(async () => {
    if (!session) return
    const localTeachers = await db.teachers.where('schoolId').equals(session.schoolId).toArray()
    if (localTeachers.length) setData((current) => current ? { ...current, teachers: localTeachers } : current)
    const response = await api.bootstrap(session)
    if (response.ok && response.data) {
      const bootstrap = response.data
      await db.transaction('rw', [db.schools, db.users, db.teachers, db.revisions], async () => {
        await db.schools.put(bootstrap.school)
        await db.users.put(session.user)
        await db.teachers.bulkPut(bootstrap.teachers)
        await db.revisions.bulkPut(bootstrap.revisions)
      })
      setData(bootstrap)
      setOffline(false)
    } else {
      setOffline(true)
    }
    setLoading(false)
  }, [session])

  useEffect(() => {
    setData(null)
    setLoading(Boolean(session))
    if (session) void refresh()
  }, [session, refresh])

  useEffect(() => {
    if (!session) return
    const listener = () => void refresh()
    window.addEventListener('easyschool:sync', listener)
    return () => window.removeEventListener('easyschool:sync', listener)
  }, [session, refresh])

  const value = useMemo(() => ({ data, loading, offline, refresh }), [data, loading, offline, refresh])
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
