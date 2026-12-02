import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Activity, ArrowLeft } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, Navigate, useNavigate } from 'react-router'
import { InstallId, KeyInput, LicenseDetails, RenewForm } from '../components/LicensePanel'
import { Alert, Field } from '../components/ui'
import { api, errorMessage } from '../lib/api'
import { useLicenseStatus, type LicenseStatus } from '../lib/license'

/**
 * Offline (LAN) install, no login needed:
 *  - first run: enter the license key + create the hospital admin login
 *  - later: install a renewal key when the license has expired
 */
export default function Activate() {
  const q = useLicenseStatus()
  const s = q.data
  if (q.isLoading) return null
  if (!s || s.mode !== 'offline') return <Navigate to="/login" replace />

  return (
    <div className="min-h-full bg-gradient-to-br from-brand-50 to-slate-100 p-4">
      <div className="mx-auto max-w-xl py-8">
        <div className="mb-4 flex items-center gap-2 text-lg font-semibold text-brand-700"><Activity /> Hospital Management — {s.activated ? 'License' : 'Activation'}</div>
        <div className="card space-y-5 p-6">
          <div>
            <div className="label">This server's Install ID</div>
            <InstallId id={s.install_id} />
            <p className="mt-1 text-xs text-slate-500">Send this ID to your software provider. They make a license key for this computer.</p>
          </div>
          {s.activated ? (
            <>
              <LicenseDetails s={s} />
              <hr className="border-slate-200" />
              <RenewForm />
              <Link to="/login" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700"><ArrowLeft size={14} /> Back to login</Link>
            </>
          ) : <ActivateForm />}
        </div>
      </div>
    </div>
  )
}

function ActivateForm() {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [f, setF] = useState({ license: '', admin_name: '', admin_email: '', admin_password: '', admin_password_confirmation: '' })
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => api.post<LicenseStatus>('/license/activate', f).then((r) => r.data),
    onSuccess: (d) => { qc.setQueryData(['license-status'], d); navigate('/login?activated=1', { replace: true }) },
    onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => {
    e.preventDefault(); setError('')
    if (f.admin_password !== f.admin_password_confirmation) { setError('Passwords do not match.'); return }
    save.mutate()
  }
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  return (
    <form onSubmit={submit} className="space-y-3">
      <Alert>{error}</Alert>
      <KeyInput value={f.license} onChange={(v) => setF({ ...f, license: v })} />
      <div className="border-t border-slate-200 pt-3 text-sm font-semibold">Hospital admin login</div>
      <Field label="Name"><input className="input" value={f.admin_name} onChange={set('admin_name')} required /></Field>
      <Field label="Email (used to log in)"><input type="email" className="input" value={f.admin_email} onChange={set('admin_email')} required /></Field>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Password (min 8)"><input type="password" className="input" minLength={8} autoComplete="new-password" value={f.admin_password} onChange={set('admin_password')} required /></Field>
        <Field label="Repeat password"><input type="password" className="input" minLength={8} autoComplete="new-password" value={f.admin_password_confirmation} onChange={set('admin_password_confirmation')} required /></Field>
      </div>
      <button className="btn-primary btn w-full justify-center" disabled={save.isPending}>{save.isPending ? 'Activating…' : 'Activate'}</button>
      <p className="text-xs text-slate-500">Activation creates the hospital with the modules and limits in the key, standard lab tests, HR, expense and asset lists.</p>
    </form>
  )
}
