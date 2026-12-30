import { ArrowRight, Eye, EyeOff, LockKeyhole, School, ShieldCheck } from 'lucide-react'
import { useState } from 'react'
import type { FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth, useEnvironmentLabel } from '../../app/contexts'
import { Brand } from '../../components/Brand'
import { demoSchools } from '../../fixtures/demoData'
import { isMockMode } from '../../core/config/env'

export function LoginPage() {
  const { login, loading, error, initializationError, retryInitialization } = useAuth()
  const navigate = useNavigate()
  const environment = useEnvironmentLabel()
  const [schoolId, setSchoolId] = useState('school-a')
  const [email, setEmail] = useState(isMockMode ? 'admin@demo.local' : '')
  const [password, setPassword] = useState(isMockMode ? 'admin123' : '')
  const [showPassword, setShowPassword] = useState(false)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    if (await login({ schoolId, email, password })) navigate('/')
  }

  return <main className="login-page">
    <div className="login-decoration"><div className="orb orb-one" /><div className="orb orb-two" /><div className="login-grid" /></div>
    <section className="login-panel">
      <Brand />
      <div className="login-copy"><span className="eyebrow">Pintu masuk sekolah</span><h1>Kelola sekolah dengan tenang.</h1><p>Satu ruang kerja untuk administrasi, piket harian, dan jurnal guruâ€”tetap siap saat koneksi berubah.</p></div>
      <form className="login-form" onSubmit={submit}>
        <label>Sekolah<select value={schoolId} onChange={(event) => setSchoolId(event.target.value)}>{demoSchools.map((school) => <option key={school.id} value={school.id}>{school.name} Â· {school.city}</option>)}</select></label>
        <label>Email pengguna<div className="input-wrap"><ShieldCheck size={17} /><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} placeholder="nama@sekolah.id" autoComplete="username" required /></div></label>
        <label>Kata sandi<div className="input-wrap"><LockKeyhole size={17} /><input type={showPassword ? 'text' : 'password'} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="Masukkan kata sandi" autoComplete="current-password" required /><button type="button" className="field-action" onClick={() => setShowPassword(!showPassword)} aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}>{showPassword ? <EyeOff size={17} /> : <Eye size={17} />}</button></div></label>
        {(initializationError || error) && <div className="form-alert" role="alert">{initializationError || error}</div>}
        {initializationError && <button type="button" className="secondary-button retry-button" onClick={() => void retryInitialization()}>Coba lagi</button>}
        <button className="primary-button login-button" disabled={loading}>{loading ? 'Memeriksa aksesâ€¦' : <>Masuk ke EasySchool <ArrowRight size={18} /></>}</button>
      </form>
      <div className="login-footer"><span className="mode-pill"><span className="status-dot" />{environment}</span><span>v0.1.4-dev</span></div>
    </section>
    <aside className="login-aside"><div className="aside-quote"><span className="quote-mark">â€œ</span><p>Data sekolah tetap teratur, bahkan ketika internet sedang tidak bersahabat.</p><small>Prinsip local-first EasySchool</small></div><div className="aside-stats"><div><strong>3</strong><span>modul inti</span></div><div><strong>1</strong><span>ruang kerja sekolah</span></div><div><strong>âˆž</strong><span>siap dikembangkan</span></div></div></aside>
  </main>
}
