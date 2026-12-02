import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Alert, Field, PageHeader } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import type { PlatformSettings } from '../../lib/billing'

export default function PlatformSettingsPage() {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['platform-settings'], queryFn: () => api.get<PlatformSettings>('/platform/settings').then((r) => r.data) })
  const [f, setF] = useState<PlatformSettings | null>(null)
  const [msg, setMsg] = useState('')
  const [error, setError] = useState('')
  useEffect(() => { if (q.data) setF(q.data) }, [q.data])
  const save = useMutation({
    mutationFn: () => api.put<PlatformSettings>('/platform/settings', f).then((r) => r.data),
    onSuccess: (d) => { qc.setQueryData(['platform-settings'], d); setMsg('Settings saved.') },
    onError: (e) => setError(errorMessage(e)),
  })
  if (!f) return null
  const set = (k: keyof PlatformSettings, v: string) => setF({ ...f, [k]: v })

  return (
    <>
      <PageHeader title="Settings" subtitle="Company details for invoices and the public website, tax, due days and reminders" />
      <form className="card max-w-3xl space-y-3 p-5" onSubmit={(e) => { e.preventDefault(); setMsg(''); setError(''); save.mutate() }}>
        <Alert>{error}</Alert>
        <Alert tone="success">{msg}</Alert>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Company name *"><input className="input" value={f.company_name ?? ''} onChange={(e) => set('company_name', e.target.value)} required /></Field>
          <Field label="NTN / tax number"><input className="input" value={f.tax_number ?? ''} onChange={(e) => set('tax_number', e.target.value)} /></Field>
          <Field label="Phone"><input className="input" value={f.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="Email"><input className="input" type="email" value={f.email ?? ''} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="Address" className="sm:col-span-2"><input className="input" value={f.address ?? ''} onChange={(e) => set('address', e.target.value)} /></Field>
          <Field label="Bank / payment details (shown on unpaid invoices)" className="sm:col-span-2">
            <textarea className="input" rows={3} value={f.bank_details ?? ''} onChange={(e) => set('bank_details', e.target.value)} />
          </Field>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Default tax %"><input className="input" type="number" min={0} max={100} step="0.01" value={f.tax_percent ?? ''} onChange={(e) => set('tax_percent', e.target.value)} /></Field>
          <Field label="Invoice due in (days)"><input className="input" type="number" min={0} max={90} value={f.invoice_due_days ?? ''} onChange={(e) => set('invoice_due_days', e.target.value)} /></Field>
          <Field label="Renewal invoice / alert before expiry (days)"><input className="input" type="number" min={1} max={90} value={f.reminder_days ?? ''} onChange={(e) => set('reminder_days', e.target.value)} /></Field>
        </div>
        <Field label="Invoice footer"><input className="input" value={f.invoice_footer ?? ''} onChange={(e) => set('invoice_footer', e.target.value)} /></Field>
        <fieldset className="space-y-3 border-t border-slate-200 pt-4">
          <legend className="pr-2 text-sm font-semibold text-slate-900">Public website</legend>
          <p className="text-xs text-slate-500">Company name, phone, email and address above are also shown on the website. Bank and tax details are never shown there.</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="WhatsApp number (chat button on the website)"><input className="input" value={f.whatsapp ?? ''} onChange={(e) => set('whatsapp', e.target.value)} placeholder="0300-1234567" /></Field>
            <Field label="Main heading (empty = default)"><input className="input" maxLength={200} value={f.site_tagline ?? ''} onChange={(e) => set('site_tagline', e.target.value)} /></Field>
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-700">
            <input type="checkbox" className="accent-brand-600" checked={f.show_prices === true || f.show_prices === '1'}
              onChange={(e) => setF({ ...f, show_prices: e.target.checked ? '1' : '0' })} />
            Show plan prices on the website (otherwise visitors are asked to contact you)
          </label>
        </fieldset>
        <p className="text-xs text-slate-500">Renewal invoices are also created automatically every morning (06:00) by the scheduler for hospitals inside the reminder window.</p>
        <div className="flex justify-end"><button className="btn-primary btn" disabled={save.isPending}>Save settings</button></div>
      </form>
    </>
  )
}
