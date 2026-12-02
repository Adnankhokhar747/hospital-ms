import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Copy, FileUp, KeyRound } from 'lucide-react'
import { useState, type ChangeEvent, type FormEvent } from 'react'
import { api, errorMessage } from '../lib/api'
import type { LicenseStatus } from '../lib/license'
import { Alert } from './ui'

type Offline = Extract<LicenseStatus, { mode: 'offline' }>

const STATE: Record<string, { label: string }> = {
  valid: { label: 'Valid' },
  grace: { label: 'Expired — grace days' },
  expired: { label: 'Expired' },
  missing: { label: 'Not activated' },
  clock: { label: 'Wrong PC date' },
}
const MODULE: Record<string, string> = { opd: 'OPD', ipd: 'IPD', doctor_share: 'Doctor share', hrm: 'HR & payroll' }

/** The server PC's Install ID — the provider can lock a license to it. */
export function InstallId({ id }: { id: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex flex-wrap items-center gap-2">
      <code className="rounded-md bg-slate-100 px-3 py-1.5 font-mono text-base tracking-wider text-slate-900">{id}</code>
      <button type="button" className="btn-light btn px-2 py-1 text-xs" onClick={() => { navigator.clipboard?.writeText(id).then(() => setCopied(true), () => {}) }}>
        <Copy size={13} /> {copied ? 'Copied' : 'Copy'}
      </button>
    </div>
  )
}

/** Paste the key or load the .key file the provider sent. */
export function KeyInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const load = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    if (f) f.text().then((t) => onChange(t.trim()))
    e.target.value = ''
  }
  return (
    <div>
      <div className="mb-1 flex items-center justify-between">
        <span className="label mb-0">License key</span>
        <label className="btn-light btn cursor-pointer px-2 py-1 text-xs">
          <FileUp size={13} /> Load .key file
          <input type="file" accept=".key,.txt" className="sr-only" onChange={load} />
        </label>
      </div>
      <textarea className="input h-28 font-mono text-[11px] leading-snug" value={value} onChange={(e) => onChange(e.target.value)}
        placeholder="HMS1.eyJ2IjoxLC…" spellCheck={false} required />
    </div>
  )
}

export function LicenseDetails({ s }: { s: Offline }) {
  const l = s.license
  const lim = (v: number | null | undefined) => (v ? v.toLocaleString() : 'Unlimited')
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <span className={`inline-block size-2.5 rounded-full ${s.status === 'valid' ? 'bg-emerald-500' : s.status === 'grace' ? 'bg-amber-500' : 'bg-red-500'}`} />
        <span className="font-medium">{STATE[s.status]?.label}</span>
        {s.status === 'valid' && s.days_left !== null && <span className="text-slate-500">· {s.days_left} days left</span>}
      </div>
      {s.message && s.status !== 'valid' && <Alert tone={s.status === 'grace' ? 'info' : 'error'}>{s.message}</Alert>}
      {l && (
        <table className="w-full text-sm">
          <tbody className="[&_td]:py-1 [&_td:first-child]:w-36 [&_td:first-child]:text-slate-500">
            <tr><td>Hospital</td><td>{l.hospital.name} ({l.hospital.code})</td></tr>
            <tr><td>Valid till</td><td className="font-medium">{l.expires}</td></tr>
            <tr><td>Issued</td><td>{l.issued ?? '—'}</td></tr>
            <tr><td>Locked to PC</td><td>{l.install_id ?? 'No (any computer)'}</td></tr>
            <tr><td>Modules</td><td className="capitalize">{l.modules.map((m) => MODULE[m] ?? m.replace('_', ' ')).join(', ')}</td></tr>
            <tr><td>Limits</td><td>Doctors {lim(l.limits.doctors)} · Patients {lim(l.limits.patients)} · Employees {lim(l.limits.employees)} · Logins {lim(l.limits.users)}</td></tr>
          </tbody>
        </table>
      )}
    </div>
  )
}

/** Renewal / upgrade: a new key from the provider replaces the installed one. */
export function RenewForm({ onDone }: { onDone?: () => void }) {
  const qc = useQueryClient()
  const [key, setKey] = useState('')
  const [error, setError] = useState('')
  const [ok, setOk] = useState('')
  const save = useMutation({
    mutationFn: () => api.post<Offline>('/license/renew', { license: key }).then((r) => r.data),
    onSuccess: (d) => { setOk(`License installed. Valid till ${d.license?.expires}.`); setKey(''); qc.setQueryData(['license-status'], d); onDone?.() },
    onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); setOk(''); save.mutate() }
  return (
    <form onSubmit={submit} className="space-y-3">
      <Alert>{error}</Alert>
      <Alert tone="success">{ok}</Alert>
      <KeyInput value={key} onChange={setKey} />
      <button className="btn-primary btn" disabled={save.isPending || !key.trim()}><KeyRound size={15} /> {save.isPending ? 'Checking…' : 'Install new key'}</button>
    </form>
  )
}
