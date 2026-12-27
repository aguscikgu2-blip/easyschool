import { BookOpenText, CalendarDays, FileText, ShieldCheck } from 'lucide-react'
import { EmptyState } from '../../components/EmptyState'
import { useAuth } from '../../app/contexts'

export function JurnalPage() {
  const { session } = useAuth()
  return <div className="module-page"><div className="page-heading"><div><span className="eyebrow">Pembelajaran</span><h1>Jurnal Guru</h1><p>Jurnal akan mengikuti pertemuan terbit, jadwal mengajar, dan permission guru.</p></div><span className="module-state blue"><ShieldCheck size={16} />Fondasi siap</span></div><div className="module-hero blue-hero"><div className="hero-icon blue"><BookOpenText size={26} /></div><div><span className="eyebrow">Pertemuan berikutnya</span><h2>Belum ada pertemuan terbit</h2><p>{session?.user.roles.includes('GURU_MAPEL') ? 'Jadwal mengajar dan formulir jurnal akan tersedia setelah data akademik diterbitkan.' : 'Ringkasan jurnal ditampilkan sesuai penugasan pengguna.'}</p></div></div><div className="foundation-grid"><div className="foundation-item blue"><CalendarDays size={19} /><div><strong>Satu jurnal per pertemuan</strong><span>Meeting ID menjadi identitas stabil jurnal.</span></div></div><div className="foundation-item blue"><FileText size={19} /><div><strong>Draft dan final</strong><span>Draf lokal tidak dianggap final sebelum server mengakui.</span></div></div></div><EmptyState title="Fitur jurnal berikutnya" text="Form jurnal, observasi siswa, dan finalisasi akan ditambahkan setelah fondasi core system stabil." /></div>
}
