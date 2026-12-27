import { GraduationCap } from 'lucide-react'

export function Brand({ compact = false }: { compact?: boolean }) {
  return <div className={`brand ${compact ? 'brand-compact' : ''}`}><span className="brand-mark"><GraduationCap size={compact ? 19 : 22} /></span><span><strong>EasySchool</strong>{!compact && <small>Administrasi sekolah terintegrasi</small>}</span></div>
}
