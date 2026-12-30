import { api } from '../api'
import { db } from '../database/db'
import { getPendingOutbox, overlayPendingTeachers } from '../outbox/repository'
import { secureRandomInt } from '../security/crypto'
import { notifySessionExpired } from '../security/session'
import type { ApiClient, OutboxStatus, Session } from '../../types/domain'

export interface SyncSnapshot {
  state: 'idle' | 'waiting' | 'syncing' | 'offline' | 'error'
  pending: number
  lastSyncAt?: string
  message?: string
}

const MAX_RETRIES = 6

function emit(schoolId: string, refreshData = false): void {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('easyschool:sync', { detail: { schoolId, refreshData } }))
}

function networkAvailable(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

function statusFor(pending: number): SyncSnapshot['state'] {
  return pending ? 'waiting' : 'idle'
}

function transientError(code: string): boolean {
  return ['NETWORK', 'TIMEOUT', 'BUSY', 'RATE_LIMITED', 'OPAQUE_RESPONSE', 'INVALID_RESPONSE', 'ERROR', 'UNKNOWN', 'ACK_INCOMPLETE'].includes(code)
}

class SyncProtocolError extends Error {
  code = 'ACK_INCOMPLETE'
}

export class SyncManager {
  private inFlight: Promise<SyncSnapshot> | null = null

  constructor(private readonly client: ApiClient = api) {}

  async snapshot(schoolId: string, userId?: string): Promise<SyncSnapshot> {
    try {
      const items = await db.outbox.where('schoolId').equals(schoolId).toArray()
      const meta = await db.syncMeta.get(`${schoolId}:current`)
      const pending = items.filter((item) => (!userId || item.userId === userId) && item.status !== 'SYNCED').length
      return { state: !networkAvailable() ? 'offline' : statusFor(pending), pending, lastSyncAt: meta?.lastSyncAt }
    } catch {
      return { state: 'error', pending: 0, message: 'Penyimpanan lokal tidak dapat diakses. Periksa izin browser lalu coba lagi.' }
    }
  }

  async sync(session: Session): Promise<SyncSnapshot> {
    if (this.inFlight) return this.inFlight
    const run = this.syncInternal(session)
    this.inFlight = run
    try {
      return await run
    } finally {
      if (this.inFlight === run) this.inFlight = null
    }
  }

  private async syncInternal(session: Session): Promise<SyncSnapshot> {
    if (!networkAvailable()) return { ...(await this.snapshot(session.schoolId, session.user.id)), state: 'offline', message: 'Menunggu koneksi internet.' }
    const stuck = await db.outbox.where('schoolId').equals(session.schoolId).toArray()
    await db.transaction('rw', db.outbox, async () => {
      await Promise.all(stuck.filter((item) => item.userId === session.user.id && item.status === 'SYNCING').map((item) => db.outbox.update(item.transactionId, { status: 'RETRY', nextAttemptAt: new Date().toISOString(), lastError: 'Sinkronisasi sebelumnya terhenti; dicoba kembali.' })))
    })
    const items = await getPendingOutbox(session.schoolId, session.user.id)
    if (!items.length) return { ...(await this.snapshot(session.schoolId, session.user.id)), state: 'idle' }

    try {
      await db.transaction('rw', db.outbox, async () => {
        await Promise.all(items.map((item) => db.outbox.update(item.transactionId, { status: 'SYNCING' as OutboxStatus })))
      })
      emit(session.schoolId)

      const response = await this.client.submitOutbox(session, items)
      if (!response.ok || !response.data) {
        const error = response.error ?? { code: 'UNKNOWN', message: 'Sinkronisasi belum terkonfirmasi.' }
        return this.recordFailure(session, items, error.code, error.message)
      }

      const syncResult = response.data
      const acknowledgements = new Map(syncResult.acknowledgements.map((acknowledgement) => [acknowledgement.transactionId, acknowledgement]))
      if (acknowledgements.size !== items.length || items.some((item) => !acknowledgements.has(item.transactionId))) throw new SyncProtocolError('Server belum mengakui seluruh transaksi; antrean dipertahankan.')

      await db.transaction('rw', [db.teachers, db.outbox, db.revisions, db.syncMeta], async () => {
        const allOutbox = await db.outbox.where('schoolId').equals(session.schoolId).toArray()
        const localTeachers = await db.teachers.where('schoolId').equals(session.schoolId).toArray()
        await Promise.all(items.map((item) => db.outbox.delete(item.transactionId)))
        const unresolved = allOutbox.filter((item) => !items.some((sent) => sent.transactionId === item.transactionId) && item.status !== 'SYNCED')
        const mergedTeachers = overlayPendingTeachers(syncResult.teachers, localTeachers, unresolved)
        const existing = await db.teachers.where('schoolId').equals(session.schoolId).toArray()
        const mergedKeys = new Set(mergedTeachers.map((teacher) => [teacher.schoolId, teacher.id].join(':')))
        await Promise.all(existing.filter((teacher) => !mergedKeys.has([teacher.schoolId, teacher.id].join(':'))).map((teacher) => db.teachers.delete([teacher.schoolId, teacher.id])))
        await db.teachers.bulkPut(mergedTeachers)
        await db.revisions.put({ key: `${session.schoolId}:MASTER_GURU`, schoolId: session.schoolId, dataset: 'MASTER_GURU', revision: syncResult.serverRevision, checkedAt: new Date().toISOString() })
        const previousMeta = await db.syncMeta.get(`${session.schoolId}:current`)
        const now = new Date().toISOString()
        await db.syncMeta.put({ key: `${session.schoolId}:current`, schoolId: session.schoolId, userId: session.user.id, lastSyncAt: now, lastServerCheckAt: now, summary: previousMeta?.summary })
      })
      emit(session.schoolId, true)
      return { ...(await this.snapshot(session.schoolId, session.user.id)), state: 'idle', message: `${items.length} perubahan tersinkron.` }
    } catch (error) {
      const code = error instanceof SyncProtocolError ? error.code : 'NETWORK'
      const message = error instanceof Error ? error.message : 'Sinkronisasi gagal.'
      return this.recordFailure(session, items, code, message)
    }
  }

  private async recordFailure(session: Session, items: Awaited<ReturnType<typeof getPendingOutbox>>, code: string, message: string): Promise<SyncSnapshot> {
    const nextStatus: OutboxStatus = code === 'CONFLICT' || code === 'IDEMPOTENCY_CONFLICT' ? 'CONFLICT' : code === 'FORBIDDEN' || code === 'VALIDATION' || code === 'SCHOOL_SCOPE' ? 'FAILED' : 'RETRY'
    const shouldRetry = transientError(code) || code === 'SESSION_EXPIRED'
    const retryAt = code === 'SESSION_EXPIRED' ? undefined : new Date(Date.now() + Math.min(60_000, 1_000 * 2 ** Math.min(items[0]?.retryCount ?? 0, 6)) + secureRandomInt(401)).toISOString()
    await db.transaction('rw', db.outbox, async () => {
      await Promise.all(items.map(async (item) => {
        const retryCount = item.retryCount + 1
        const status = shouldRetry && (code === 'SESSION_EXPIRED' || retryCount <= MAX_RETRIES) ? nextStatus : (nextStatus === 'RETRY' ? 'FAILED' : nextStatus)
        await db.outbox.update(item.transactionId, { status, retryCount, nextAttemptAt: retryAt, lastError: message })
      }))
    })
    if (code === 'SESSION_EXPIRED') notifySessionExpired(message)
    emit(session.schoolId)
    return { ...(await this.snapshot(session.schoolId, session.user.id)), state: 'error', message }
  }

  start(session: Session, onChange: (snapshot: SyncSnapshot) => void): () => void {
    const run = async () => {
      onChange({ ...(await this.snapshot(session.schoolId, session.user.id)), state: 'syncing' })
      onChange(await this.sync(session))
    }
    const online = () => void run()
    const visible = () => { if (document.visibilityState === 'visible') void run() }
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', visible)
    const timer = window.setInterval(() => void run(), 30_000)
    void run()
    return () => {
      window.removeEventListener('online', online)
      document.removeEventListener('visibilitychange', visible)
      window.clearInterval(timer)
    }
  }
}

export const syncManager = new SyncManager()
