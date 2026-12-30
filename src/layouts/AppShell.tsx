import { BookOpenText, ClipboardCheck, Database, LayoutDashboard, LogOut, Menu, Settings, UsersRound, X } from 'lucide-react'
import { useEffect, useState, type ReactNode } from 'react'
import { NavLink, useNavigate } from 'react-router-dom'
import { useAuth, useEnvironmentLabel, useSync } from '../app/contexts'
import { Brand } from '../components/Brand'
import { ConnectionBadge, SyncBadge } from '../components/StatusBadges'
import type { Role } from '../types/domain'
import { reportRenderMetric } from '../core/runtime/metrics'

const navItems = [
  { to: '/', label: 'Ringkasan', icon: LayoutDashboard, roles: [] as string[] },
  { to: '/admin/teachers', label: 'Administrator', icon: Database, roles: ['ADMIN'] },
  { to: '/piket', label: 'Piket Harian', icon: ClipboardCheck, roles: ['ADMIN', 'GURU_PIKET'] },
  { to: '/jurnal', label: 'Jurnal Guru', icon: BookOpenText, roles: ['ADMIN', 'GURU_PIKET', 'GURU_MAPEL', 'WALI_KELAS'] },
]

export function AppShell({ children }: { children: ReactNode }) {
  const { session, logout } = useAuth()
  const { pending } = useSync()
  const environment = useEnvironmentLabel()
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const roleSet = new Set<Role>(session?.user.roles ?? [])
  const visibleItems = navItems.filter((item) => !item.roles.length || item.roles.some((role) => roleSet.has(role as Role)))
  useEffect(() => { reportRenderMetric('app-shell') }, [])

  const handleLogout = async () => {
    if (pending && !window.confirm(`Masih ada ${pending} transaksi belum tersinkron. Keluar akan mempertahankan antrean lokal; lanjutkan?`)) return
    await logout()
    navigate('/login')
  }

  return <div className="app-frame">
    <aside className={`sidebar ${open ? 'sidebar-open' : ''}`}>
      <div className="sidebar-top"><Brand />{open && <button className="icon-button only-mobile" onClick={() => setOpen(false)} aria-label="Tutup menu"><X size={20} /></button>}</div>
      <div className="school-switcher"><span className="school-avatar">{session?.schoolId === 'school-b' ? 'H2' : 'N1'}</span><div><strong>{session?.schoolId === 'school-b' ? 'SMP Harapan 02' : 'SMP Nusantara 01'}</strong><small>2026/2027 · Ganjil</small></div></div>
      <nav className="side-nav" aria-label="Navigasi utama">{visibleItems.map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'} onClick={() => setOpen(false)} className={({ isActive }) => `nav-item ${isActive ? 'active' : ''}`}><Icon size={19} /><span>{label}</span></NavLink>)}</nav>
      <div className="sidebar-bottom"><div className="side-label">PENGATURAN</div><NavLink to="/settings" onClick={() => setOpen(false)} className="nav-item"><Settings size={19} /><span>Pengaturan sekolah</span></NavLink><button className="nav-item logout-button" onClick={() => void handleLogout()}><LogOut size={19} /><span>Keluar</span></button></div>
    </aside>
    {open && <button className="sidebar-scrim only-mobile" onClick={() => setOpen(false)} aria-label="Tutup navigasi" />}
    <main className="main-area">
      <header className="topbar"><button className="icon-button only-mobile" onClick={() => setOpen(true)} aria-label="Buka menu"><Menu size={19} /></button><div className="mobile-identity only-mobile"><span className="mobile-brand-mark">E</span><span><strong>EasySchool</strong><small>{session?.schoolId === 'school-b' ? 'SMP Harapan 02' : 'SMP Nusantara 01'}</small></span></div><div className="topbar-title"><span className="topbar-kicker">{environment}</span><span className="topbar-period">Tahun pelajaran aktif · <strong>2026/2027</strong></span></div><span className="environment-chip only-mobile" title={environment}>{environment === 'Mode pengembangan' ? 'DEV' : 'API'}</span><div className="topbar-actions"><ConnectionBadge /><SyncBadge /><button className="profile-chip" onClick={() => navigate('/settings')}><span className="profile-avatar">{session?.user.name.slice(0, 1)}</span><span className="profile-name">{session?.user.name}</span></button></div></header>
      <div className="page-content">{children}</div>
    </main>
    <nav className="bottom-nav only-mobile" aria-label="Navigasi mobile">{visibleItems.slice(0, 4).map(({ to, label, icon: Icon }) => <NavLink key={to} to={to} end={to === '/'} className={({ isActive }) => `bottom-nav-item ${isActive ? 'active' : ''}`}><Icon size={19} /><span>{to === '/' ? 'Beranda' : to.startsWith('/admin') ? 'Admin' : label.split(' ')[0]}</span></NavLink>)}</nav>
  </div>
}
