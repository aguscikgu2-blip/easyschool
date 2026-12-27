import type { ApiClient, ApiResponse, BootstrapData, HealthStatus, LoginInput, OutboxItem, Session, SyncResult, Teacher, User } from '../../types/domain'

const API_TIMEOUT_MS = 15_000

function failure<T>(code: string, message: string, retryable = false): ApiResponse<T> {
  return { ok: false, apiVersion: 2, error: { code, message, retryable } }
}

export function createAppsScriptApi(endpoint: string): ApiClient {
  async function request<T>(method: 'GET' | 'POST', action: string, body: Record<string, unknown> = {}): Promise<ApiResponse<T>> {
    if (!endpoint) return failure('CONFIG_MISSING', 'URL Apps Script belum dikonfigurasi untuk Real API Mode.')
    const controller = new AbortController()
    const timeout = globalThis.setTimeout(() => controller.abort(), API_TIMEOUT_MS)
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
      const timedOut = error instanceof DOMException && error.name === 'AbortError'
      return failure(timedOut ? 'TIMEOUT' : 'NETWORK', timedOut ? 'Permintaan Apps Script melewati batas waktu.' : 'Apps Script tidak dapat dihubungi.', true)
    } finally {
      globalThis.clearTimeout(timeout)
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
