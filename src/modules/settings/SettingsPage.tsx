import { Database, ShieldCheck, Smartphone } from 'lucide-react'
import { useAuth, useEnvironmentLabel, useSync } from '../../app/contexts'

export function SettingsPage() {
  const { session } = useAuth()
  const { pending } = useSync()
  const environment = useEnvironmentLabel()
  return <div className="module-page"><div className="page-heading"><div><span className="eyebrow">Preferensi</span><h1>Pengaturan sekolah</h1><p>Informasi sesi dan perangkat untuk membantu penggunaan yang aman.</p></div></div><div className="settings-grid"><div className="setting-card"><ShieldCheck size={21} /><div><span>Pengguna aktif</span><strong>{session?.user.name}</strong><small>{session?.user.email} · {session?.user.roles.join(', ')}</small></div></div><div className="setting-card"><Database size={21} /><div><span>Ruang data</span><strong>{session?.schoolId === 'school-b' ? 'SMP Harapan 02' : 'SMP Nusantara 01'}</strong><small>Satu sekolah · satu database · cache terisolasi</small></div></div><div className="setting-card"><Smartphone size={21} /><div><span>Status perangkat</span><strong>{environment}</strong><small>{pending ? `${pending} transaksi menunggu` : 'Tidak ada transaksi tertunda'}</small></div></div></div></div>
}
