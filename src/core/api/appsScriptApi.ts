import type { ApiClient, ApiResponse, BootstrapData, HealthStatus, LoginInput, OutboxItem, Session, SyncResult, Teacher, User } from '../../types/domain'
import { reportApiMetric } from '../runtime/metrics'

export type ApiAction = 'health' | 'login' | 'validateSession' | 'bootstrap' | 'getTeachers' | 'submitOutbox' | 'logout'

export const API_TIMEOUTS_MS: Record<ApiAction, number> = {
  health: 10_000,
  login: 30_000,
  validateSession: 15_000,
  bootstrap: 20_000,
  getTeachers: 20_000,
  submitOutbox: 30_000,
  logout: 10_000,
}

export interface AppsScriptApiOptions {
  timeouts?: Partial<Record<ApiAction, number>>
}

function failure<T>(code: string, message: string, retryable = false): ApiResponse<T> {
  return { ok: false, apiVersion: 2, error: { code, message, retryable } }
}

export function createAppsScriptApi(endpoint: string, options: AppsScriptApiOptions = {}): ApiClient {
  const timeouts = { ...API_TIMEOUTS_MS, ...options.timeouts }

  async function request<T>(method: 'GET' | 'POST', action: ApiAction, body: Record<string, unknown> = {}): Promise<ApiResponse<T>> {
    if (!endpoint) return failure('CONFIG_MISSING', 'URL Apps Script belum dikonfigurasi untuk Real API Mode.')
    const startedAt = Date.now()
    const controller = new AbortController()
    const timeout = globalThis.setTimeout(() => controller.abort(), timeouts[action])
    try {
      const response = await fetch(endpoint, {
        method,
        headers: method === 'POST' ? { 'Content-Type': 'text/plain;charset=utf-8' } : undefined,
        body: method === 'POST' ? JSON.stringify({ action, ...body }) : undefined,
        credentials: 'omit',
        redirect: 'follow',
        signal: controller.signal,
      })
      if (response.type === 'opaque') return failure('OPAQUE_RESPONSE', 'Respons API opaque dan tidak dapat dianggap sebagai konfirmasi transaksi.')
      let json: ApiResponse<T>
      try {
        json = (await response.json()) as ApiResponse<T>
      } catch {
        return failure('INVALID_RESPONSE', `Respons Apps Script bukan JSON yang valid (HTTP ${response.status}).`)
      }
      if (typeof json.ok !== 'boolean') return failure('INVALID_RESPONSE', 'Kontrak respons Apps Script tidak sesuai.')
      if (!response.ok) return { ok: false, apiVersion: json.apiVersion ?? 2, error: json.error ?? { code: `HTTP_${response.status}`, message: 'Apps Script menolak permintaan.', retryable: response.status >= 500 } }
      return json
    } catch (error) {
      const timedOut = Boolean(error && typeof error === 'object' && 'name' in error && error.name === 'AbortError')
      const labels: Record<ApiAction, string> = {
        health: 'Pemeriksaan API',
        login: 'Login',
        validateSession: 'Pemeriksaan sesi',
        bootstrap: 'Pemuatan data sekolah',
        getTeachers: 'Pemuatan guru',
        submitOutbox: 'Sinkronisasi transaksi',
        logout: 'Logout',
      }
      return failure(timedOut ? 'TIMEOUT' : 'NETWORK', timedOut ? `${labels[action]} Apps Script melewati batas waktu.` : `${labels[action]} gagal karena koneksi ke Apps Script tidak tersedia.`, true)
    } finally {
      globalThis.clearTimeout(timeout)
      reportApiMetric(action, Date.now() - startedAt)
    }
  }

  return {
    health: () => request<HealthStatus>('GET', 'health'),
    login: (input: LoginInput) => request<Session>('POST', 'login', { ...input }),
    validateSession: (session: Session) => request<User>('POST', 'validateSession', { sessionToken: session.token, sessionId: session.sessionId, schoolId: session.schoolId }),
    bootstrap: (session: Session) => request<BootstrapData>('POST', 'bootstrap', { sessionToken: session.token, sessionId: session.sessionId, schoolId: session.schoolId }),
    getTeachers: (session: Session) => request<{ teachers: Teacher[]; revision: number }>('POST', 'getTeachers', { sessionToken: session.token, sessionId: session.sessionId, schoolId: session.schoolId }),
    submitOutbox: (session: Session, items: OutboxItem[]) => request<SyncResult>('POST', 'submitOutbox', { sessionToken: session.token, sessionId: session.sessionId, schoolId: session.schoolId, items }),
    logout: (session: Session) => request<null>('POST', 'logout', { sessionToken: session.token, sessionId: session.sessionId, schoolId: session.schoolId }),
  }
}
