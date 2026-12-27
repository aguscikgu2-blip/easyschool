import { Check, Edit3, Plus, Search, Trash2, UserRound, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import type { FormEvent } from 'react'
import { useAuth, useSchoolData, useSync } from '../../app/contexts'
import { EmptyState } from '../../components/EmptyState'
import { db } from '../../core/database/db'
import { deleteTeacherLocal, saveTeacherLocal, type TeacherDraft } from '../../core/outbox/repository'
import type { Teacher } from '../../types/domain'

const emptyDraft: TeacherDraft = { id: '', name: '', employeeNumber: '', subjects: [], status: 'AKTIF' }

export function TeachersPage() {
  const { session } = useAuth()
  const { data, loading } = useSchoolData()
  const { pending, syncNow } = useSync()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState<'SEMUA' | Teacher['status']>('SEMUA')
  const [editing, setEditing] = useState<Teacher | null>(null)
  const [creating, setCreating] = useState(false)
  const [feedback, setFeedback] = useState<string | null>(null)

  const teachers = useMemo(() => (data?.teachers ?? []).filter((teacher) => {
    const haystack = `${teacher.id} ${teacher.name} ${teacher.employeeNumber} ${teacher.subjects.join(' ')}`.toLowerCase()
    return (!query || haystack.includes(query.toLowerCase())) && (status === 'SEMUA' || teacher.status === status)
  }), [data?.teachers, query, status])

  const openCreate = () => { setEditing(null); setCreating(true); setFeedback(null) }
  const openEdit = (teacher: Teacher) => { setEditing(teacher); setCreating(true); setFeedback(null) }
  const closeForm = () => setCreating(false)

  const submit = async (draft: TeacherDraft) => {
    if (!session) return
    try {
      await saveTeacherLocal(session, draft, editing ?? undefined)
      setCreating(false)
      setFeedback(editing ? 'Perubahan guru disimpan di perangkat.' : 'Guru baru ditambahkan ke perangkat.')
      void syncNow()
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Perubahan belum dapat disimpan.')
    }
  }

  const remove = async (teacher: Teacher) => {
    if (!session || !window.confirm(`Hapus ${teacher.name} dari Master Guru?`)) return
    try {
      await deleteTeacherLocal(session, teacher)
      setFeedback('Guru dihapus di perangkat dan menunggu sinkronisasi.')
      void syncNow()
    } catch (error) {
      setFeedback(error instanceof Error ? error.message : 'Guru belum dapat dihapus.')
    }
  }

  if (loading) return <div className="page-loading"><span className="loader" />Memuat Master Guru…</div>
  return <div className="teachers-page"><div className="page-heading"><div><span className="eyebrow">Administrator · Master data</span><h1>Master Guru</h1><p>Kelola identitas guru sebagai sumber bersama untuk piket dan jurnal.</p></div><button className="primary-button" onClick={openCreate}><Plus size={18} />Tambah guru</button></div>{feedback && <div className="notice notice-success"><Check size={16} />{feedback}{pending > 0 && <span className="notice-action">{pending} antrean menunggu sinkronisasi.</span>}</div>}<section className="data-panel"><div className="panel-toolbar"><div className="search-box"><Search size={17} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Cari nama, ID, atau mata pelajaran…" /></div><div className="filter-tabs" role="group" aria-label="Filter status"><button className={status === 'SEMUA' ? 'active' : ''} onClick={() => setStatus('SEMUA')}>Semua <span>{data?.teachers.length ?? 0}</span></button><button className={status === 'AKTIF' ? 'active' : ''} onClick={() => setStatus('AKTIF')}>Aktif</button><button className={status === 'NONAKTIF' ? 'active' : ''} onClick={() => setStatus('NONAKTIF')}>Nonaktif</button></div></div><div className="table-meta"><span>Menampilkan <strong>{teachers.length}</strong> dari {data?.teachers.length ?? 0} guru</span><span className="table-scope">Sekolah: <strong>{session?.schoolId === 'school-b' ? 'SMP Harapan 02' : 'SMP Nusantara 01'}</strong></span></div>{teachers.length ? <div className="responsive-table"><table><thead><tr><th>Guru</th><th>NIP / NIK</th><th>Mata pelajaran</th><th>Status</th><th><span className="sr-only">Aksi</span></th></tr></thead><tbody>{teachers.map((teacher) => <tr key={teacher.id}><td><div className="teacher-cell"><span className="teacher-avatar">{teacher.name.split(' ').map((part) => part[0]).slice(0, 2).join('')}</span><div><strong>{teacher.name}</strong><small>{teacher.id}</small></div></div></td><td className="muted-cell">{teacher.employeeNumber}</td><td><div className="subject-list">{teacher.subjects.map((subject) => <span key={subject}>{subject}</span>)}</div></td><td><span className={`status-pill ${teacher.status === 'AKTIF' ? 'success' : 'neutral'}`}><span className="status-dot" />{teacher.status === 'AKTIF' ? 'Aktif' : 'Nonaktif'}</span></td><td><div className="row-actions"><button className="icon-button subtle" onClick={() => openEdit(teacher)} aria-label={`Edit ${teacher.name}`}><Edit3 size={17} /></button><button className="icon-button subtle danger" onClick={() => void remove(teacher)} aria-label={`Hapus ${teacher.name}`}><Trash2 size={17} /></button></div></td></tr>)}</tbody></table></div> : <EmptyState title="Guru tidak ditemukan" text="Ubah kata pencarian atau tambahkan guru baru." />}</section>{creating && <TeacherForm teacher={editing} onClose={closeForm} onSubmit={submit} />}</div>
}

function TeacherForm({ teacher, onClose, onSubmit }: { teacher: Teacher | null; onClose: () => void; onSubmit: (draft: TeacherDraft) => Promise<void> }) {
  const [draft, setDraft] = useState<TeacherDraft>(teacher ? { id: teacher.id, name: teacher.name, employeeNumber: teacher.employeeNumber, subjects: teacher.subjects, status: teacher.status } : emptyDraft)
  const [subjectInput, setSubjectInput] = useState(draft.subjects.join(', '))
  const update = <K extends keyof TeacherDraft>(key: K, value: TeacherDraft[K]) => setDraft((current) => ({ ...current, [key]: value }))
  const submit = (event: FormEvent) => { event.preventDefault(); void onSubmit({ ...draft, subjects: subjectInput.split(',').map((subject) => subject.trim()).filter(Boolean) }) }
  return <div className="modal-backdrop" role="presentation"><section className="modal-card" role="dialog" aria-modal="true" aria-labelledby="teacher-form-title"><div className="modal-header"><div><span className="eyebrow">Master Guru</span><h2 id="teacher-form-title">{teacher ? 'Ubah data guru' : 'Tambah guru'}</h2></div><button className="icon-button" onClick={onClose} aria-label="Tutup form"><X size={20} /></button></div><form onSubmit={submit} className="modal-form"><div className="form-grid"><label>ID Guru<input value={draft.id} onChange={(event) => update('id', event.target.value.toUpperCase())} disabled={Boolean(teacher)} placeholder="GR004" required /><small>ID stabil dan tidak dapat diubah setelah dibuat.</small></label><label>NIP / NIK<input value={draft.employeeNumber} onChange={(event) => update('employeeNumber', event.target.value)} placeholder="Nomor induk sebagai teks" required /></label></div><label>Nama lengkap<input value={draft.name} onChange={(event) => update('name', event.target.value)} placeholder="Nama guru" autoFocus required /></label><label>Mata pelajaran<input value={subjectInput} onChange={(event) => setSubjectInput(event.target.value)} placeholder="Contoh: Matematika, Informatika" required /><small>Pisahkan beberapa mata pelajaran dengan koma.</small></label><label>Status<select value={draft.status} onChange={(event) => update('status', event.target.value as Teacher['status'])}><option value="AKTIF">Aktif</option><option value="NONAKTIF">Nonaktif</option></select></label><div className="modal-actions"><button type="button" className="secondary-button" onClick={onClose}>Batal</button><button className="primary-button" type="submit"><Check size={17} />Simpan di perangkat</button></div></form></section></div>
}
