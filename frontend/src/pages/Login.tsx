import { Activity } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate, useSearchParams } from 'react-router'
import { Alert } from '../components/ui'
import { errorMessage } from '../lib/api'
import { useAuth } from '../lib/auth'
import { usableLicense, useLicenseStatus } from '../lib/license'

export default function Login() {
  const { user, login } = useAuth()
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const [idle] = useState(() => {
    let flag = false
    try { flag = sessionStorage.getItem('hms_idle') === '1'; sessionStorage.removeItem('hms_idle') } catch { /* ignore */ }
    return flag || !!params.get('idle')
  })
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const lic = useLicenseStatus().data
  const offline = lic?.mode === 'offline' ? lic : null

  // offline install that was never activated: first-run screen
  if (offline && !offline.activated) return <Navigate to="/activate" replace />
  if (user) return <Navigate to={user.is_super_admin ? '/platform' : '/app'} replace />

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const u = await login(email, password)
      navigate(u.is_super_admin ? '/platform' : '/app', { replace: true })
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex min-h-full flex-col items-center justify-center gap-4 bg-gradient-to-br from-brand-50 to-slate-100 p-4">
      <form onSubmit={submit} className="card w-full max-w-sm p-6">
        <div className="mb-6 flex items-center gap-2 text-lg font-semibold text-brand-700">
          <Activity /> Hospital Management
        </div>
        <Alert>{error}</Alert>
        {offline && params.get('activated') && <Alert tone="success">Activated. Log in with the admin email and password you just made.</Alert>}
        {offline && !usableLicense(offline.status) && (
          <Alert>{offline.message} <Link to="/activate" className="font-semibold underline">Enter license key</Link></Alert>
        )}
        {offline?.status === 'grace' && <Alert tone="info">{offline.message}</Alert>}
        {!error && idle && <Alert tone="info">You were logged out automatically because the screen was not used for a while. Please sign in again.</Alert>}
        <label className="mb-3 block">
          <span className="label">Email</span>
          <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} required autoFocus />
        </label>
        <label className="mb-5 block">
          <span className="label">Password</span>
          <input className="input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required />
        </label>
        <button className="btn-primary btn w-full" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      <p className="text-xs text-slate-500">Powered by <a href="https://taqaantech.com" target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 hover:underline">Taqaan Tech</a></p>
    </div>
  )
}
