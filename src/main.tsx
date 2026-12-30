import ReactDOM from 'react-dom/client'
import { App } from './app/App'
import { AuthProvider, SchoolDataProvider, SyncProvider } from './app/contexts'
import { markStartup } from './core/runtime/metrics'
import './styles/index.css'

markStartup()
ReactDOM.createRoot(document.getElementById('root')!).render(<AuthProvider><SchoolDataProvider><SyncProvider><App /></SyncProvider></SchoolDataProvider></AuthProvider>)

if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`).then((registration) => registration.update()).catch(() => {
      // PWA bersifat peningkatan progresif; gagal register tidak boleh menghalangi aplikasi.
    })
  })
}
