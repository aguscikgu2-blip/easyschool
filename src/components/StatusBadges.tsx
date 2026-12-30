import { Cloud, CloudOff, LoaderCircle, RefreshCw } from 'lucide-react'
import { useSync } from '../app/contexts'

export function ConnectionBadge() {
  const online = navigator.onLine
  return <span className={`connection-badge ${online ? 'online' : 'offline'}`}><span className="status-dot" />{online ? 'Online' : 'Offline'}</span>
}

export function SyncBadge() {
  const { state, pending, syncNow } = useSync()
  const Icon = state === 'offline' ? CloudOff : state === 'syncing' ? LoaderCircle : state === 'error' ? RefreshCw : Cloud
  const label = state === 'syncing' ? 'Sedang sinkronisasi' : state === 'offline' ? 'Offline' : state === 'error' ? 'Gagal sinkronisasi' : pending ? `${pending} menunggu sinkronisasi` : 'Tersinkron'
  return <button className={`sync-badge sync-${state}`} onClick={() => void syncNow()} title="Sinkronkan sekarang"><Icon size={15} className={state === 'syncing' ? 'spin' : undefined} />{label}</button>
}
