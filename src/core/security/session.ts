import type { Session } from '../../types/domain'

const SESSION_KEY = 'easyschool.session.v1'

function safeStorage(): Storage | null {
  try { return sessionStorage } catch { return null }
}

export function loadSession(): Session | null {
  try {
    const raw = safeStorage()?.getItem(SESSION_KEY)
    if (!raw) return null
    const session = JSON.parse(raw) as Session
    if (session.expiresAt <= Date.now()) {
      safeStorage()?.removeItem(SESSION_KEY)
      return null
    }
    return session
  } catch {
    safeStorage()?.removeItem(SESSION_KEY)
    return null
  }
}

export function saveSession(session: Session): void {
  const store = safeStorage()
  if (!store) throw new Error('Penyimpanan sesi browser tidak tersedia. Izinkan storage lalu coba lagi.')
  store.setItem(SESSION_KEY, JSON.stringify(session))
}

export function clearSession(): void {
  safeStorage()?.removeItem(SESSION_KEY)
}

export function sessionExpired(session: Session | null): boolean {
  return !session || session.expiresAt <= Date.now()
}
