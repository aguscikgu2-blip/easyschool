import type { ApiClient, ApiResponse, BootstrapData, HealthStatus, LoginInput, OutboxItem, Session, SyncAcknowledgement, SyncResult, Teacher, User } from '../../types/domain'
import { demoSchools, demoTeachers, demoUsers, schoolFor, summaryFor } from '../../fixtures/demoData'
import { createSecureId } from '../security/crypto'

type ServerState = { teachers: Teacher[]; revision: number; receipts: Map<string, { fingerprint: string; result: SyncResult }> }
const states = new Map<string, ServerState>()

function stateFor(schoolId: string): ServerState {
  let state = states.get(schoolId)
  if (!state) {
    state = { teachers: demoTeachers.filter((teacher) => teacher.schoolId === schoolId).map((teacher) => ({ ...teacher })), revision: 1, receipts: new Map() }
    states.set(schoolId, state)
  }
  return state
}

function ok<T>(data: T): ApiResponse<T> {
  return { ok: true, apiVersion: 1, data }
}

function fail<T>(code: string, message: string, retryable = false): ApiResponse<T> {
  return { ok: false, apiVersion: 1, error: { code, message, retryable } }
}

function requireSession(session: Session): User | null {
  const user = demoUsers.find((candidate) => candidate.id === session.user.id && candidate.schoolId === session.schoolId)
  return user && session.expiresAt > Date.now() ? user : null
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

export const mockApi: ApiClient = {
  async health() {
    return ok<HealthStatus>({ status: 'ok', service: 'EasySchool mock API', serverTime: new Date().toISOString() })
  },

  async login(input: LoginInput) {
    await wait(120)
    const user = demoUsers.find((candidate) => candidate.schoolId === input.schoolId && candidate.email.toLowerCase() === input.email.toLowerCase() && candidate.password === input.password)
    if (!user) return fail('AUTH_INVALID', 'Email, kata sandi, atau sekolah tidak sesuai.')
    const { password: _password, ...safeUser } = user
    return ok({ sessionId: createSecureId(), schoolId: user.schoolId, user: safeUser, expiresAt: Date.now() + 8 * 60 * 60 * 1000, authMode: 'development' as const })
  },

  async validateSession(session) {
    const user = requireSession(session)
    return user ? ok(user) : fail('SESSION_EXPIRED', 'Sesi berakhir. Silakan masuk kembali.')
  },

  async bootstrap(session) {
    const user = requireSession(session)
    if (!user) return fail('SESSION_EXPIRED', 'Sesi berakhir. Silakan masuk kembali.')
    const state = stateFor(session.schoolId)
    return ok({ school: schoolFor(session.schoolId), summary: summaryFor(session.schoolId), revisions: [{ key: `${session.schoolId}:MASTER_GURU`, schoolId: session.schoolId, dataset: 'MASTER_GURU', revision: state.revision, checkedAt: new Date().toISOString() }], teachers: state.teachers.map((teacher) => ({ ...teacher })) })
  },

  async getTeachers(session) {
    const user = requireSession(session)
    if (!user) return fail('SESSION_EXPIRED', 'Sesi berakhir. Silakan masuk kembali.')
    const state = stateFor(session.schoolId)
    return ok({ teachers: state.teachers.map((teacher) => ({ ...teacher })), revision: state.revision })
  },

  async submitOutbox(session, items: OutboxItem[]) {
    const user = requireSession(session)
    if (!user) return fail('SESSION_EXPIRED', 'Sesi berakhir. Antrean dipertahankan.')
    if (!user.roles.includes('ADMIN')) return fail('FORBIDDEN', 'Peran Anda tidak memiliki izin mengubah Master Guru.')
    const state = stateFor(session.schoolId)
    const oldReceipts = []
    const newItems = []
    for (const item of items) {
      if (item.schoolId !== session.schoolId || item.userId !== session.user.id) return fail('SCHOOL_SCOPE', 'Sekolah atau pengguna transaksi tidak sesuai.')
      const oldReceipt = state.receipts.get(item.transactionId)
      if (oldReceipt) {
        if (oldReceipt.fingerprint !== item.fingerprint) return fail('IDEMPOTENCY_CONFLICT', 'Transaction ID digunakan dengan payload berbeda.')
        oldReceipts.push({ ...oldReceipt.result.acknowledgements[0], alreadyApplied: true })
      } else newItems.push(item)
    }
    if (!newItems.length) return ok({ acknowledgements: oldReceipts, teachers: state.teachers.map((teacher) => ({ ...teacher })), serverRevision: state.revision })
    if (newItems.some((item) => item.baseRevision !== state.revision)) return fail('CONFLICT', 'Data Master Guru berubah di server. Tinjau perubahan sebelum mengirim ulang.', false)

    const working = state.teachers.map((teacher) => ({ ...teacher, subjects: [...teacher.subjects] }))
    const acknowledgements: SyncAcknowledgement[] = []
    const newRevision = state.revision + newItems.length
    for (const item of newItems) {
      const index = working.findIndex((teacher) => teacher.id === item.entityId)
      let teacher: Teacher | null = null
      if (item.operation === 'CREATE') {
        if (index >= 0 || !item.payload) return fail('VALIDATION', 'ID guru sudah digunakan atau payload kosong.')
        teacher = { ...item.payload, schoolId: session.schoolId, rev: 1, updatedAt: new Date().toISOString(), updatedBy: session.user.id }
        working.push(teacher)
      } else if (item.operation === 'UPDATE') {
        if (index < 0 || !item.payload) return fail('VALIDATION', 'Guru yang diubah tidak ditemukan.')
        teacher = { ...item.payload, schoolId: session.schoolId, rev: working[index].rev + 1, updatedAt: new Date().toISOString(), updatedBy: session.user.id }
        working[index] = teacher
      } else if (item.operation === 'DELETE') {
        if (index < 0) return fail('VALIDATION', 'Guru yang dihapus tidak ditemukan.')
        working.splice(index, 1)
      }
      acknowledgements.push({ transactionId: item.transactionId, serverRevision: newRevision, alreadyApplied: false, teacher })
    }
    state.teachers = working
    state.revision = newRevision
    const result: SyncResult = { acknowledgements, teachers: state.teachers.map((teacher) => ({ ...teacher })), serverRevision: state.revision }
    newItems.forEach((item, index) => state.receipts.set(item.transactionId, { fingerprint: item.fingerprint, result: { ...result, acknowledgements: [acknowledgements[index]] } }))
    return ok({ acknowledgements: oldReceipts.concat(acknowledgements), teachers: state.teachers.map((teacher) => ({ ...teacher })), serverRevision: state.revision })
  },

  async logout() {
    return ok(null)
  },
}

export function resetMockState(): void {
  states.clear()
}
