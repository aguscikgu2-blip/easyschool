import { CalendarDays, ClipboardCheck, Clock3, ShieldCheck } from 'lucide-react'
import { EmptyState } from '../../components/EmptyState'
import { useAuth } from '../../app/contexts'
import { formatSchoolDate } from '../../core/config/schoolTime'

export function PiketPage() {
  const { session } = useAuth()
  return <div className="module-page"><div className="page-heading"><div><span className="eyebrow">Operasional sekolah</span><h1>Piket Harian</h1><p>Ruang kerja piket akan menampilkan tugas, presensi resmi, dan penanganan KBM sesuai kewenangan.</p></div><span className="module-state"><ShieldCheck size={16} />Fondasi siap</span></div><div className="module-hero"><div className="hero-icon"><ClipboardCheck size={26} /></div><div><span className="eyebrow">Hari ini · {formatSchoolDate()}</span><h2>Belum ada hari tugas yang dibuka</h2><p>{session?.user.roles.includes('GURU_PIKET') ? 'Saat jadwal piket diterbitkan, daftar kelas dan status konfirmasi akan muncul di sini.' : 'Akses tampilan ini mengikuti jadwal dan permission pengguna.'}</p></div></div><div className="foundation-grid"><div className="foundation-item"><CalendarDays size={19} /><div><strong>Presensi resmi</strong><span>Satu sumber data per kelas dan tanggal.</span></div></div><div className="foundation-item"><Clock3 size={19} /><div><strong>Penanganan KBM</strong><span>Disiapkan untuk catatan pengganti dan kejadian.</span></div></div></div><EmptyState title="Fitur operasional berikutnya" text="Piket Harian belum menampilkan tombol aksi yang belum berfungsi. Fondasi permission, layout, dan integrasi master sudah tersedia." /></div>
}
