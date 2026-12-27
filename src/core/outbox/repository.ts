import { db, scopedTeachers } from '../database/db'
import { fingerprint } from './fingerprint'
import { createSecureId } from '../security/crypto'
import type { OutboxItem, Operation, Session, Teacher } from '../../types/domain'

export interface TeacherDraft {
  id: string
  name: string
  employeeNumber: string
  subjects: string[]
  status: Teacher['status']
}

export function validateTeacherDraft(draft: TeacherDraft): string | null {
  if (!/^[A-Z0-9-]{2,30}$/.test(draft.id)) return 'ID guru hanya boleh berisi huruf kapital, angka, atau tanda hubung (2–30 karakter).'
  if (!draft.name.trim() || draft.name.trim().length > 120) return 'Nama guru wajib diisi dan maksimal 120 karakter.'
  if (/^[=+@-]/.test(draft.name.trim())) return 'Nama guru tidak boleh diawali karakter formula Spreadsheet.'
  if (!draft.employeeNumber.trim() || draft.employeeNumber.length > 40) return 'NIP/NIK wajib diisi dan maksimal 40 karakter.'
  if (!draft.subjects.length || draft.subjects.some((subject) => !subject.trim())) return 'Pilih minimal satu mata pelajaran.'
  return null
}

export async function listLocalTeachers(schoolId: string): Promise<Teacher[]> {
  return scopedTeachers(schoolId).toArray()
}

export async function countPending(schoolId: string): Promise<number> {
  const items = await db.outbox.where('schoolId').equals(schoolId).toArray()
  return items.filter((item) => ['PENDING', 'RETRY', 'SYNCING', 'CONFLICT', 'FAILED'].includes(item.status)).length
}

export async function getPendingOutbox(schoolId: string): Promise<OutboxItem[]> {
  const items = await db.outbox.where('schoolId').equals(schoolId).toArray()
  const now = Date.now()
  return items.filter((item) => (item.status === 'PENDING' || item.status === 'RETRY') && (!item.nextAttemptAt || new Date(item.nextAttemptAt).getTime() <= now)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
}

function toTeacher(session: Session, draft: TeacherDraft, previous?: Teacher): Teacher {
  return {
    id: draft.id.trim(),
    schoolId: session.schoolId,
    name: draft.name.trim(),
    employeeNumber: draft.employeeNumber.trim(),
    subjects: draft.subjects.map((subject) => subject.trim()).filter(Boolean),
    status: draft.status,
    rev: previous?.rev ?? 1,
    updatedAt: new Date().toISOString(),
    updatedBy: session.user.id,
  }
}

export async function saveTeacherLocal(session: Session, draft: TeacherDraft, previous?: Teacher): Promise<OutboxItem> {
  const validationError = validateTeacherDraft(draft)
  if (validationError) throw new Error(validationError)
  if (!previous && (await db.teachers.get([session.schoolId, draft.id]))) throw new Error('ID guru sudah digunakan pada sekolah ini.')
  if (previous && previous.id !== draft.id) throw new Error('ID guru tidak dapat diubah setelah dibuat.')
  const operation: Operation = previous ? 'UPDATE' : 'CREATE'
  const teacher = toTeacher(session, draft, previous)
  const revision = await db.revisions.get(`${session.schoolId}:MASTER_GURU`)
  const transactionId = createSecureId()
  const item: OutboxItem = {
    transactionId,
    schoolId: session.schoolId,
    userId: session.user.id,
    entityType: 'TEACHER',
    entityId: teacher.id,
    operation,
    payload: teacher,
    baseRevision: revision?.revision ?? 1,
    createdAt: new Date().toISOString(),
    retryCount: 0,
    status: 'PENDING',
    fingerprint: fingerprint({ operation, entityId: teacher.id, payload: teacher, baseRevision: revision?.revision ?? 1 }),
  }
  await db.transaction('rw', [db.teachers, db.outbox], async () => {
    await db.teachers.put(teacher)
    await db.outbox.add(item)
  })
  return item
}

export async function deleteTeacherLocal(session: Session, teacher: Teacher): Promise<OutboxItem> {
  const revision = await db.revisions.get(`${session.schoolId}:MASTER_GURU`)
  const item: OutboxItem = {
    transactionId: createSecureId(),
    schoolId: session.schoolId,
    userId: session.user.id,
    entityType: 'TEACHER',
    entityId: teacher.id,
    operation: 'DELETE',
    payload: null,
    baseRevision: revision?.revision ?? 1,
    createdAt: new Date().toISOString(),
    retryCount: 0,
    status: 'PENDING',
    fingerprint: fingerprint({ operation: 'DELETE', entityId: teacher.id, baseRevision: revision?.revision ?? 1 }),
  }
  await db.transaction('rw', [db.teachers, db.outbox], async () => {
    await db.teachers.delete([session.schoolId, teacher.id])
    await db.outbox.add(item)
  })
  return item
}

export async function pendingBySchool(schoolId: string): Promise<OutboxItem[]> {
  return db.outbox.where('schoolId').equals(schoolId).toArray()
}
