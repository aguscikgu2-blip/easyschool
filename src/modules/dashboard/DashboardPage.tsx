import { ArrowUpRight, BookOpenText, CalendarDays, CheckCircle2, ClipboardCheck, Database, GraduationCap, UsersRound } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { useAuth, useSchoolData, useSync } from '../../app/contexts'
import { EmptyState } from '../../components/EmptyState'
import { formatSchoolDate, formatSchoolTime } from '../../core/config/schoolTime'
import { reportRenderMetric } from '../../core/runtime/metrics'

const number = new Intl.NumberFormat('id-ID')

export function DashboardPage() {
  const { session } = useAuth()
  const { data, loading, offline, error, refresh } = useSchoolData()
  const { pending, lastSyncAt } = useSync()
  const summary = data?.summary
  const isAdmin = session?.user.roles.includes('ADMIN')
  const reported = useRef(false)

  useEffect(() => {
    if (!loading && !reported.current) {
      reported.current = true
      reportRenderMetric('dashboard')
    }
  }, [loading])

  if (loading) return <div className="page-loading"><span className="loader" />Memuat ruang kerja sekolah…</div>

  return <div className="dashboard-page"><div className="page-heading"><div><span className="eyebrow">Ringkasan hari ini</span><h1>Selamat datang, {session?.user.name.split(' ')[0]}.</h1><p>Berikut gambaran singkat kesiapan sekolah Anda.</p></div><div className="date-chip"><CalendarDays size={17} /><span>{formatSchoolDate()}</span></div></div>{offline && <div className="notice notice-warning"><span className="status-dot" />Server belum terjangkau. Data yang tampil berasal dari perangkat dan akan diperbarui saat koneksi tersedia.</div>}{error && <div className="notice notice-warning"><span>{error}</span><button className="notice-button" onClick={() => void refresh()}>Coba lagi</button></div>}<section className="metric-grid"><Metric icon={UsersRound} label="Guru" value={summary?.teachers ?? 0} helper="Master aktif sekolah" accent="green" /><Metric icon={GraduationCap} label="Siswa" value={summary?.students ?? 0} helper="Data roster terbaru" accent="blue" /><Metric icon={Database} label="Rombongan belajar" value={summary?.classes ?? 0} helper="Tahun pelajaran aktif" accent="amber" /><Metric icon={pending ? ArrowUpRight : CheckCircle2} label="Sinkronisasi" value={pending ? pending : 'OK'} helper={pending ? 'Transaksi menunggu' : lastSyncAt ? `Terakhir ${formatSchoolTime(new Date(lastSyncAt))}` : 'Perangkat siap bekerja'} accent={pending ? 'rose' : 'green'} /> </section><section className="module-section"><div className="section-heading"><div><span className="eyebrow">Modul kerja</span><h2>Mulai dari tugas Anda</h2></div><span className="section-note">Akses sesuai peran</span></div><div className="module-grid">{isAdmin && <ModuleCard to="/admin/teachers" icon={Database} title="Administrator" description="Kelola master guru dan fondasi data sekolah." tag="Master Guru aktif" tone="emerald" />}<ModuleCard to="/piket" icon={ClipboardCheck} title="Piket Harian" description="Pantau presensi, kegiatan, dan penanganan KBM." tag="Fondasi modul" tone="slate" /><ModuleCard to="/jurnal" icon={BookOpenText} title="Jurnal Guru" description="Siapkan jurnal pertemuan berdasarkan jadwal mengajar." tag="Fondasi modul" tone="blue" /></div></section><section className="quick-section"><div className="quick-panel"><div className="quick-icon"><CalendarDays size={19} /></div><div><strong>Periode akademik aktif</strong><p>2026/2027 · Semester Ganjil</p></div><span className="quick-status"><CheckCircle2 size={15} />Aktif</span></div><div className="quick-panel"><div className="quick-icon soft"><Database size={19} /></div><div><strong>Data lokal terlindungi</strong><p>Cache sekolah terpisah dari sesi lain</p></div><Link to="/settings" className="text-link">Lihat pengaturan <ArrowUpRight size={15} /></Link></div></section></div>
}

function Metric({ icon: Icon, label, value, helper, accent }: { icon: typeof UsersRound; label: string; value: number | string; helper: string; accent: string }) {
  return <div className="metric-card"><div className={`metric-icon ${accent}`}><Icon size={20} /></div><div><span>{label}</span><strong>{typeof value === 'number' ? number.format(value) : value}</strong><small>{helper}</small></div></div>
}

function ModuleCard({ to, icon: Icon, title, description, tag, tone }: { to: string; icon: typeof Database; title: string; description: string; tag: string; tone: string }) {
  return <Link to={to} className="module-card"><div className={`module-icon ${tone}`}><Icon size={21} /></div><div className="module-body"><h3>{title}</h3><p>{description}</p><span className="module-tag">{tag}</span></div><ArrowUpRight className="module-arrow" size={19} /></Link>
}
