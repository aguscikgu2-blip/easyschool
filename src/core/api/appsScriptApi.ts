import type { ApiClient, ApiResponse, BootstrapData, LoginInput, OutboxItem, Session, SyncResult, Teacher, User } from '../../types/domain'

export function createAppsScriptApi(endpoint: string): ApiClient {
  async function post<T>(action: string, body: Record<string, unknown> = {}): Promise<ApiResponse<T>> {
    if (!endpoint) return { ok: false, apiVersion: 1, error: { code: 'CONFIG_MISSING', message: 'API sekolah belum dikonfigurasi untuk build ini.' } }
    const controller = new AbortController()
    const timeout = window.setTimeout(() => controller.abort(), 15000)
    try {
      const response = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, ...body }), signal: controller.signal })
      const json = (await response.json()) as ApiResponse<T>
      if (!response.ok && json.ok) return { ok: false, apiVersion: json.apiVersion ?? 1, error: { code: `HTTP_${response.status}`, message: 'Server tidak menerima permintaan.' } }
      return json
    } catch (error) {
      const message = error instanceof DOMException && error.name === 'AbortError' ? 'Permintaan API melewati batas waktu.' : 'Server tidak dapat dihubungi.'
      return { ok: false, apiVersion: 1, error: { code: 'NETWORK', message, retryable: true } }
    } finally {
      window.clearTimeout(timeout)
    }
  }

  return {
    login: (input: LoginInput) => post<Session>('login', { ...input }),
    validateSession: (session: Session) => post<User>('validateSession', { sessionToken: session.token, sessionId: session.sessionId, schoolId: session.schoolId }),
    bootstrap: (session: Session) => post<BootstrapData>('bootstrap', { sessionToken: session.token, sessionId: session.sessionId, schoolId: session.schoolId }),
    getTeachers: (session: Session) => post<{ teachers: Teacher[]; revision: number }>('getTeachers', { sessionToken: session.token, sessionId: session.sessionId, schoolId: session.schoolId }),
    submitOutbox: (session: Session, items: OutboxItem[]) => post<SyncResult>('submitOutbox', { sessionToken: session.token, sessionId: session.sessionId, schoolId: session.schoolId, items }),
    logout: (session: Session) => post<null>('logout', { sessionToken: session.token, sessionId: session.sessionId, schoolId: session.schoolId }),
  }
}
