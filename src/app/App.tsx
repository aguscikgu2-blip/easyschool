import { HashRouter, Navigate, Outlet, Route, Routes } from 'react-router-dom'
import { useAuth } from './contexts'
import { AppShell } from '../layouts/AppShell'
import { LoginPage } from '../modules/auth/LoginPage'
import { DashboardPage } from '../modules/dashboard/DashboardPage'
import { TeachersPage } from '../modules/administrator/TeachersPage'
import { PiketPage } from '../modules/piket/PiketPage'
import { JurnalPage } from '../modules/jurnal/JurnalPage'
import { SettingsPage } from '../modules/settings/SettingsPage'
import type { ReactNode } from 'react'

export function App() {
  const { session, loading } = useAuth()
  if (loading) return <div className="app-loading"><span className="loader" />Menyiapkan EasySchool…</div>
  return <HashRouter><Routes><Route path="/login" element={session ? <Navigate to="/" replace /> : <LoginPage />} /><Route element={<ProtectedShell />}><Route path="/" element={<DashboardPage />} /><Route path="/admin/teachers" element={<RequireRole roles={['ADMIN']}><TeachersPage /></RequireRole>} /><Route path="/piket" element={<RequireRole roles={['ADMIN', 'GURU_PIKET']}><PiketPage /></RequireRole>} /><Route path="/jurnal" element={<RequireRole roles={['ADMIN', 'GURU_PIKET', 'GURU_MAPEL', 'WALI_KELAS']}><JurnalPage /></RequireRole>} /><Route path="/settings" element={<SettingsPage />} /></Route><Route path="*" element={<Navigate to={session ? '/' : '/login'} replace />} /></Routes></HashRouter>
}

function ProtectedShell() {
  const { session } = useAuth()
  if (!session) return <Navigate to="/login" replace />
  return <AppShell><Outlet /></AppShell>
}

function RequireRole({ roles, children }: { roles: string[]; children: ReactNode }) {
  const { session } = useAuth()
  const allowed = session?.user.roles.some((role) => roles.includes(role))
  return allowed ? <>{children}</> : <Navigate to="/" replace />
}
