import { api } from '../api'
import { db } from '../database/db'
import { getPendingOutbox } from '../outbox/repository'
import { secureRandomInt } from '../security/crypto'
import type { OutboxStatus, Session } from '../../types/domain'

export interface SyncSnapshot {
  state: 'idle' | 'syncing' | 'offline' | 'error'
  pending: number
  lastSyncAt?: string
  message?: string
}

const MAX_RETRIES = 6

function emit(schoolId: string): void {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') window.dispatchEvent(new CustomEvent('easyschool:sync', { detail: { schoolId } }))
}

function networkAvailable(): boolean {
  return typeof navigator === 'undefined' || navigator.onLine !== false
}

export class SyncManager {
  private inFlight = false
  private timers = new Map<string, number>()

  async snapshot(schoolId: string): Promise<SyncSnapshot> {
    try {
      const items = await db.outbox.where('schoolId').equals(schoolId).toArray()
      const meta = await db.syncMeta.get(`${schoolId}:current`)
      const pending = items.filter((item) => item.status !== 'SYNCED').length
      return { state: !networkAvailable() ? 'offline' : 'idle', pending, lastSyncAt: meta?.lastSyncAt }
    } catch {
      return { state: 'error', pending: 0, message: 'Penyimpanan lokal tidak dapat diakses. Periksa izin browser lalu coba lagi.' }
    }
  }

  async sync(session: Session): Promise<SyncSnapshot> {
    if (this.inFlight) return this.snapshot(session.schoolId)
    if (!networkAvailable()) return { ...(await this.snapshot(session.schoolId)), state: 'offline', message: 'Menunggu koneksi internet.' }
    this.inFlight = true
    try {
      const items = await getPendingOutbox(session.schoolId)
      if (!items.length) {
        const current = await this.snapshot(session.schoolId)
        return { ...current, state: 'idle' }
      }
      await db.transaction('rw', db.outbox, async () => {
        await Promise.all(items.map((item) => db.outbox.update(item.transactionId, { status: 'SYNCING' as OutboxStatus })))
      })
      emit(session.schoolId)
      const response = await api.submitOutbox(session, items)
      if (response.ok && response.data) {
        const syncResult = response.data
        await db.transaction('rw', [db.teachers, db.outbox, db.revisions, db.syncMeta], async () => {
          await db.teachers.bulkPut(syncResult.teachers)
          await db.revisions.put({ key: `${session.schoolId}:MASTER_GURU`, schoolId: session.schoolId, dataset: 'MASTER_GURU', revision: syncResult.serverRevision, checkedAt: new Date().toISOString() })
          await Promise.all(items.map((item) => db.outbox.delete(item.transactionId)))
          await db.syncMeta.put({ key: `${session.schoolId}:current`, schoolId: session.schoolId, userId: session.user.id, lastSyncAt: new Date().toISOString(), lastServerCheckAt: new Date().toISOString() })
        })
        emit(session.schoolId)
        return { ...(await this.snapshot(session.schoolId)), state: 'idle', message: `${items.length} perubahan tersinkron.` }
      }
      const error = response.error ?? { code: 'UNKNOWN', message: 'Sinkronisasi belum terkonfirmasi.' }
      const nextStatus: OutboxStatus = error.code === 'CONFLICT' || error.code === 'IDEMPOTENCY_CONFLICT' ? 'CONFLICT' : error.code === 'SESSION_EXPIRED' || error.code === 'FORBIDDEN' || error.code === 'VALIDATION' ? 'FAILED' : 'RETRY'
      const nextAttempt = new Date(Date.now() + Math.min(60_000, 1_000 * 2 ** Math.min(items[0].retryCount, 6)) + secureRandomInt(401)).toISOString()
      await db.transaction('rw', db.outbox, async () => {
        await Promise.all(items.map((item) => db.outbox.update(item.transactionId, { status: nextStatus, retryCount: item.retryCount + 1, nextAttemptAt: nextAttempt, lastError: error.message })))
      })
      emit(session.schoolId)
      return { ...(await this.snapshot(session.schoolId)), state: 'error', message: error.message }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Sinkronisasi gagal.'
      try {
        const items = await db.outbox.where('schoolId').equals(session.schoolId).toArray()
        await Promise.all(items.filter((item) => item.status === 'SYNCING').map((item) => db.outbox.update(item.transactionId, { status: item.retryCount + 1 >= MAX_RETRIES ? 'FAILED' : 'RETRY', retryCount: item.retryCount + 1, nextAttemptAt: new Date(Date.now() + 3000).toISOString(), lastError: message })))
      } catch {
        return { state: 'error', pending: 0, message: 'Sinkronisasi gagal karena penyimpanan lokal tidak tersedia.' }
      }
      emit(session.schoolId)
      return { ...(await this.snapshot(session.schoolId)), state: 'error', message }
    } finally {
      this.inFlight = false
    }
  }

  start(session: Session, onChange: (snapshot: SyncSnapshot) => void): () => void {
    const run = () => void this.sync(session).then(onChange)
    const online = () => run()
    const visible = () => { if (document.visibilityState === 'visible') run() }
    window.addEventListener('online', online)
    document.addEventListener('visibilitychange', visible)
    const timer = window.setInterval(run, 30_000)
    this.timers.set(session.schoolId, timer)
    run()
    return () => {
      window.removeEventListener('online', online)
      document.removeEventListener('visibilitychange', visible)
      window.clearInterval(timer)
      this.timers.delete(session.schoolId)
    }
  }
}

export const syncManager = new SyncManager()
