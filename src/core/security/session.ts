import type { Session } from '../../types/domain'

const SESSION_KEY = 'easyschool.session.v2'
const LEGACY_SESSION_KEY = 'easyschool.session.v1'

function safeStorage(kind: 'local' | 'session'): Storage | null {
  try {
    const store = kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage
    const probe = `easyschool.storage.probe.${kind}`
    store.setItem(probe, '1')
    store.removeItem(probe)
    return store
  } catch {
    return null
  }
}

export function loadSession(): Session | null {
  try {
    const local = safeStorage('local')
    const sessionStore = safeStorage('session')
    const raw = local?.getItem(SESSION_KEY) ?? local?.getItem(LEGACY_SESSION_KEY) ?? sessionStore?.getItem(SESSION_KEY) ?? sessionStore?.getItem(LEGACY_SESSION_KEY)
    if (!raw) return null
    const storedSession = JSON.parse(raw) as Session
    if (!storedSession || typeof storedSession !== 'object' || !storedSession.sessionId || !storedSession.schoolId || !storedSession.user || storedSession.expiresAt <= Date.now()) {
      local?.removeItem(SESSION_KEY)
      local?.removeItem(LEGACY_SESSION_KEY)
      sessionStore?.removeItem(SESSION_KEY)
      sessionStore?.removeItem(LEGACY_SESSION_KEY)
      return null
    }
    return storedSession
  } catch {
    safeStorage('local')?.removeItem(SESSION_KEY)
    safeStorage('local')?.removeItem(LEGACY_SESSION_KEY)
    safeStorage('session')?.removeItem(SESSION_KEY)
    safeStorage('session')?.removeItem(LEGACY_SESSION_KEY)
    return null
  }
}

export function saveSession(session: Session): void {
  const raw = JSON.stringify(session)
  const store = safeStorage('local') ?? safeStorage('session')
  if (!store) throw new Error('Penyimpanan sesi browser tidak tersedia. Izinkan storage lalu coba lagi.')
  store.setItem(SESSION_KEY, raw)
  safeStorage('local')?.removeItem(LEGACY_SESSION_KEY)
  safeStorage('session')?.removeItem(LEGACY_SESSION_KEY)
}

export function clearSession(): void {
  safeStorage('local')?.removeItem(SESSION_KEY)
  safeStorage('local')?.removeItem(LEGACY_SESSION_KEY)
  safeStorage('session')?.removeItem(SESSION_KEY)
  safeStorage('session')?.removeItem(LEGACY_SESSION_KEY)
}

export function sessionExpired(session: Session | null): boolean {
  return !session || session.expiresAt <= Date.now()
}

export function notifySessionExpired(message = 'Sesi berakhir. Silakan masuk kembali.'): void {
  if (typeof window !== 'undefined' && typeof CustomEvent !== 'undefined') {
    window.dispatchEvent(new CustomEvent('easyschool:session-expired', { detail: { message } }))
  }
}
