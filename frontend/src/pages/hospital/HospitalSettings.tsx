import { useMutation, useQuery } from '@tanstack/react-query'
import { useEffect, useState, type FormEvent } from 'react'
import { Alert, Field, PageHeader } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { Ur } from '../../lib/slip'

type S = { phone: string | null; email: string | null; address: string | null; slip_language: 'en' | 'ur' | 'both'; slip_footer: string | null; idle_minutes: number }

/** Hospital admin: details printed on slips, slip language, automatic logout. */
export default function HospitalSettings() {
  const { refresh } = useAuth()
  const q = useQuery({ queryKey: ['hospital-settings'], queryFn: () => api.get<S>('/settings').then((r) => r.data) })
  const [f, setF] = useState<S | null>(null)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { if (q.data && !f) setF(q.data) }, [q.data, f])

  const save = useMutation({
    mutationFn: () => api.put<S>('/settings', f).then((r) => r.data),
    onSuccess: async (d) => { setF(d); setMsg('Saved. New slips use these settings.'); await refresh() },
    onError: (e) => setError(errorMessage(e)),
  })
  if (!f) return null
  const set = <K extends keyof S>(k: K, v: S[K]) => setF({ ...f, [k]: v })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); setMsg(''); save.mutate() }

  return (
    <>
      <PageHeader title="Hospital Settings" subtitle="What is printed on slips and reports, and security" />
      <form onSubmit={submit} className="grid max-w-4xl gap-4 lg:grid-cols-2">
        <div className="card space-y-3 p-4">
          <h3 className="text-sm font-semibold">Contact details (printed on every slip / report)</h3>
          <Field label="Phone"><input className="input" value={f.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="Email"><input type="email" className="input" value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="Address"><input className="input" value={f.address ?? ''} onChange={(e) => set('address', e.target.value)} /></Field>
        </div>

        <div className="card space-y-3 p-4">
          <h3 className="text-sm font-semibold">Thermal slips</h3>
          <div>
            <span className="label">Slip language</span>
            <div className="grid grid-cols-3 gap-2">
              {([['en', 'English', 'Patient'], ['ur', 'Urdu', null], ['both', 'Both', 'Patient']] as const).map(([k, l, en]) => (
                <label key={k} className={`cursor-pointer rounded-md border p-2 text-center text-sm ${f.slip_language === k ? 'border-brand-600 bg-brand-50 font-medium' : 'border-slate-300'}`}>
                  <input type="radio" name="lang" className="sr-only" checked={f.slip_language === k} onChange={() => set('slip_language', k)} />
                  {l}
                  <div className="mt-1 text-xs font-normal text-slate-500">{en}{k !== 'en' && <> <Ur>مریض</Ur></>}</div>
                </label>
              ))}
            </div>
            <p className="mt-1 text-xs text-slate-500">Token, lab receipt, medicine bill and IPD receipts. Prescriptions also show dose timings in Urdu.</p>
          </div>
          <Field label="Footer line on slips (e.g. dua / timings)">
            <input className="input" value={f.slip_footer ?? ''} onChange={(e) => set('slip_footer', e.target.value)} placeholder="اللہ آپ کو صحت دے — OPD 9am to 9pm" />
          </Field>
        </div>

        <div className="card space-y-3 p-4">
          <h3 className="text-sm font-semibold">Security</h3>
          <Field label="Automatic logout when nobody uses the screen">
            <select className="input" value={f.idle_minutes} onChange={(e) => set('idle_minutes', Number(e.target.value))}>
              <option value={0}>Never</option>
              {[5, 10, 15, 30, 60, 120, 240].map((m) => <option key={m} value={m}>after {m < 60 ? `${m} minutes` : `${m / 60} hour${m > 60 ? 's' : ''}`}</option>)}
            </select>
          </Field>
          <p className="text-xs text-slate-500">Protects patient data on shared counters. A warning appears one minute before logout. The TV queue screen is not affected.</p>
        </div>

        <div className="lg:col-span-2">
          <Alert>{error}</Alert>
          <Alert tone="success">{msg}</Alert>
          <button className="btn-primary btn" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save settings'}</button>
        </div>
      </form>
    </>
  )
}
