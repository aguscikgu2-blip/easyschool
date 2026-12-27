import { describe, expect, it, vi } from 'vitest'
import { createAppsScriptApi } from '../src/core/api/appsScriptApi'

function jsonResponse(body: unknown, status = 200, type: ResponseType = 'basic'): Response {
  return { ok: status >= 200 && status < 300, status, type, json: async () => body } as Response
}

describe('Apps Script real API contract', () => {
  it('never falls back to mock when the real endpoint is missing or unreachable', async () => {
    const missing = await createAppsScriptApi('').login({ schoolId: 'school-a', email: 'admin@example.test', password: 'not-a-secret' })
    expect(missing.error?.code).toBe('CONFIG_MISSING')

    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('offline')))
    const unreachable = await createAppsScriptApi('https://script.google.com/macros/s/staging/exec').health()
    expect(unreachable.ok).toBe(false)
    expect(unreachable.error?.code).toBe('NETWORK')
  })

  it('rejects opaque responses and preserves structured server errors', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValueOnce(jsonResponse({}, 200, 'opaque')).mockResolvedValueOnce(jsonResponse({ ok: false, apiVersion: 2, error: { code: 'AUTH_INVALID', message: 'Invalid staging credentials.' } })))
    const api = createAppsScriptApi('https://script.google.com/macros/s/staging/exec')
    expect((await api.health()).error?.code).toBe('OPAQUE_RESPONSE')
    const failed = await api.login({ schoolId: 'school-a', email: 'admin@example.test', password: 'not-a-secret' })
    expect(failed.ok).toBe(false)
    expect(failed.error?.code).toBe('AUTH_INVALID')
  })

  it('sends session tokens in POST body rather than URL', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse({ ok: true, apiVersion: 2, data: null }))
    vi.stubGlobal('fetch', fetchMock)
    const api = createAppsScriptApi('https://script.google.com/macros/s/staging/exec')
    await api.logout({ sessionId: 'session-1', token: 'secret-session-token', schoolId: 'school-a', user: { id: 'user-1', schoolId: 'school-a', email: 'a@test.local', name: 'A', roles: ['ADMIN'] }, expiresAt: Date.now() + 1000, authMode: 'apps-script' })
    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit]
    expect(url).not.toContain('secret-session-token')
    expect(String(init.body)).toContain('secret-session-token')
  })
})
