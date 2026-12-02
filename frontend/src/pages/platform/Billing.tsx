import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Ban, FileText, Plus, Printer, RefreshCw, Trash2, Wallet } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router'
import { InvoiceDocument } from '../../components/InvoiceDocument'
import { Alert, Badge, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { invoiceStatus, type Invoice } from '../../lib/billing'
import { printDoc } from '../../lib/print'
import type { Hospital } from '../../lib/types'

type Summary = { mrr: number; outstanding: number; overdue_count: number; collected_this_month: number; collected_this_year: number }

export default function Billing() {
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const hospitalId = params.get('hospital') ?? ''
  const [status, setStatus] = useState(params.get('status') ?? 'open')
  const [creating, setCreating] = useState(params.get('new') === '1')
  const [viewing, setViewing] = useState<number | null>(null)
  const [msg, setMsg] = useState('')

  const hospitals = useQuery({ queryKey: ['hospitals', ''], queryFn: () => api.get<Hospital[]>('/platform/hospitals').then((r) => r.data) })
  const summary = useQuery({ queryKey: ['billing-summary'], queryFn: () => api.get<Summary>('/platform/billing/summary').then((r) => r.data) })
  const list = useQuery({
    queryKey: ['invoices', hospitalId, status],
    queryFn: () => api.get<Invoice[]>('/platform/invoices', { params: { hospital_id: hospitalId || undefined, status: status || undefined } }).then((r) => r.data),
  })
  const refresh = () => ['invoices', 'billing-summary', 'hospitals', 'platform-dashboard'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))

  const generate = useMutation({
    mutationFn: () => api.post<{ created: string[] }>('/platform/invoices/generate-due').then((r) => r.data),
    onSuccess: (d) => { setMsg(d.created.length ? `Created ${d.created.length} renewal invoice(s): ${d.created.join(', ')}` : 'No renewal invoices are due right now.'); refresh() },
  })

  const s = summary.data
  return (
    <>
      <PageHeader
        title="Billing & Invoices"
        subtitle="Subscription invoices to hospitals. A fully paid subscription invoice extends the hospital's expiry automatically."
        actions={<>
          <button className="btn-light btn" onClick={() => generate.mutate()} disabled={generate.isPending}><RefreshCw size={15} /> Create due renewals</button>
          <button className="btn-primary btn" onClick={() => setCreating(true)}><Plus size={16} /> New invoice</button>
        </>}
      />
      <Alert tone="info">{msg}</Alert>
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Monthly revenue (MRR)" value={money(s?.mrr)} hint="Active hospitals' price per month" />
        <Stat label="Outstanding" value={<span className={s?.outstanding ? 'text-red-600' : ''}>{money(s?.outstanding)}</span>} />
        <Stat label="Overdue invoices" value={<span className={s?.overdue_count ? 'text-red-600' : ''}>{s?.overdue_count ?? '—'}</span>} />
        <Stat label="Collected this month" value={money(s?.collected_this_month)} />
        <Stat label="Collected this year" value={money(s?.collected_this_year)} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <select className="input w-auto" value={hospitalId} onChange={(e) => { const p = new URLSearchParams(params); if (e.target.value) p.set('hospital', e.target.value); else p.delete('hospital'); setParams(p) }}>
          <option value="">All hospitals</option>
          {hospitals.data?.map((h) => <option key={h.id} value={h.id}>{h.name}</option>)}
        </select>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="open">Open (unpaid + partial)</option>
          <option value="overdue">Overdue</option>
          <option value="paid">Paid</option>
          <option value="cancelled">Cancelled</option>
          <option value="">All</option>
        </select>
      </div>

      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Invoice</th><th>Hospital</th><th>Date</th><th>Due</th><th>Period</th><th className="text-right">Total</th><th className="text-right">Paid</th><th className="text-right">Balance</th><th>Status</th><th /></tr></thead>
          <tbody>
            {list.data?.map((i) => (
              <tr key={i.id} className="hover:bg-slate-50">
                <td className="font-mono text-xs font-medium">{i.invoice_no}</td>
                <td>{i.hospital?.name}</td>
                <td className="whitespace-nowrap">{i.invoice_date}</td>
                <td className={`whitespace-nowrap ${i.is_overdue ? 'font-medium text-red-600' : ''}`}>{i.due_date}</td>
                <td className="whitespace-nowrap text-xs">{i.period_from ? `${i.period_from} → ${i.period_to}` : '—'}</td>
                <td className="text-right">{money(i.total)}</td>
                <td className="text-right">{money(i.paid_amount)}</td>
                <td className="text-right font-medium">{money(i.balance)}</td>
                <td><Badge value={invoiceStatus(i)} /></td>
                <td><button className="btn-light btn px-2 py-1" onClick={() => setViewing(i.id)}><FileText size={14} /> Open</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.isSuccess && list.data.length === 0 && <Empty>No invoices.</Empty>}
      </div>

      {creating && (
        <NewInvoice
          hospitals={hospitals.data ?? []}
          defaultHospital={hospitalId}
          onClose={() => setCreating(false)}
          onSaved={(inv) => { setCreating(false); refresh(); setViewing(inv.id) }}
        />
      )}
      {viewing && <InvoiceModal id={viewing} onClose={() => setViewing(null)} onChanged={refresh} />}
    </>
  )
}

function NewInvoice({ hospitals, defaultHospital, onClose, onSaved }: { hospitals: Hospital[]; defaultHospital: string; onClose: () => void; onSaved: (i: Invoice) => void }) {
  const [hospitalId, setHospitalId] = useState(defaultHospital)
  const [type, setType] = useState<'subscription' | 'other'>('subscription')
  const [months, setMonths] = useState('')
  const [f, setF] = useState({ description: '', amount: '', discount: '', tax_percent: '', period_from: '', period_to: '', invoice_date: today(), due_date: '', notes: '' })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }))
  const hospital = hospitals.find((h) => String(h.id) === hospitalId)

  const quote = useQuery({
    queryKey: ['invoice-quote', hospitalId, months],
    enabled: !!hospitalId && type === 'subscription',
    queryFn: () => api.get<{ period_from: string; period_to: string; months: number; amount: number; tax_percent: number }>(`/platform/hospitals/${hospitalId}/invoice-quote`, { params: { months: months || undefined } }).then((r) => r.data),
  })
  useEffect(() => {
    if (quote.data) setF((x) => ({ ...x, amount: String(quote.data.amount), period_from: quote.data.period_from, period_to: quote.data.period_to, tax_percent: String(quote.data.tax_percent) }))
  }, [quote.data])

  const save = useMutation({
    mutationFn: () => api.post<Invoice>('/platform/invoices', {
      hospital_id: Number(hospitalId), type, months: months ? Number(months) : undefined,
      description: f.description || undefined, amount: f.amount === '' ? undefined : Number(f.amount),
      discount: f.discount === '' ? 0 : Number(f.discount), tax_percent: f.tax_percent === '' ? undefined : Number(f.tax_percent),
      period_from: type === 'subscription' ? f.period_from || undefined : undefined, period_to: type === 'subscription' ? f.period_to || undefined : undefined,
      invoice_date: f.invoice_date, due_date: f.due_date || undefined, notes: f.notes || undefined,
    }).then((r) => r.data),
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })
  const net = (Number(f.amount) || 0) - (Number(f.discount) || 0)
  const total = net + (net * (Number(f.tax_percent) || 0)) / 100

  return (
    <Modal open title="New invoice" onClose={onClose} wide>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }} className="space-y-3">
        <Alert>{error}</Alert>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Hospital *">
            <select className="input" value={hospitalId} onChange={(e) => setHospitalId(e.target.value)} required>
              <option value="">Select…</option>
              {hospitals.map((h) => <option key={h.id} value={h.id}>{h.name} ({h.code})</option>)}
            </select>
          </Field>
          <Field label="Type">
            <select className="input" value={type} onChange={(e) => setType(e.target.value as 'subscription' | 'other')}>
              <option value="subscription">Subscription renewal (extends expiry when paid)</option>
              <option value="other">Other charges (setup, training, SMS…)</option>
            </select>
          </Field>
        </div>
        {hospital && (
          <p className="text-xs text-slate-500">
            {hospital.plan?.name ?? 'No plan'} · Rs {money(hospital.cycle_price)} per {hospital.billing_months} month(s) · expires {hospital.subscription_expires_at ?? 'never'}
          </p>
        )}
        {type === 'subscription' && (
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Months"><input className="input" type="number" min={1} max={36} placeholder={String(hospital?.billing_months ?? 1)} value={months} onChange={(e) => setMonths(e.target.value)} /></Field>
            <Field label="Period from"><input className="input" type="date" value={f.period_from} onChange={(e) => set('period_from', e.target.value)} /></Field>
            <Field label="Period to"><input className="input" type="date" value={f.period_to} onChange={(e) => set('period_to', e.target.value)} /></Field>
          </div>
        )}
        <Field label={type === 'subscription' ? 'Description (empty = automatic)' : 'Description *'}>
          <input className="input" value={f.description} onChange={(e) => set('description', e.target.value)} required={type === 'other'} />
        </Field>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Amount (Rs) *"><input className="input" type="number" min={0} step="0.01" value={f.amount} onChange={(e) => set('amount', e.target.value)} required /></Field>
          <Field label="Discount"><input className="input" type="number" min={0} step="0.01" value={f.discount} onChange={(e) => set('discount', e.target.value)} /></Field>
          <Field label="Tax %"><input className="input" type="number" min={0} max={100} step="0.01" value={f.tax_percent} onChange={(e) => set('tax_percent', e.target.value)} /></Field>
          <div><span className="label">Total</span><div className="py-2 text-lg font-semibold">Rs {money(total)}</div></div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Invoice date"><input className="input" type="date" value={f.invoice_date} onChange={(e) => set('invoice_date', e.target.value)} /></Field>
          <Field label="Due date (empty = from settings)"><input className="input" type="date" value={f.due_date} onChange={(e) => set('due_date', e.target.value)} /></Field>
        </div>
        <Field label="Notes"><input className="input" value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending || !hospitalId}>Create invoice</button>
        </div>
      </form>
    </Modal>
  )
}

export function InvoiceModal({ id, onClose, onChanged, readOnly, url }: { id: number; onClose: () => void; onChanged?: () => void; readOnly?: boolean; url?: string }) {
  const qc = useQueryClient()
  const key = ['invoice', id, url]
  const inv = useQuery({ queryKey: key, queryFn: () => api.get<Invoice>(url ?? `/platform/invoices/${id}`).then((r) => r.data) })
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState('')
  const done = (d: Invoice) => { qc.setQueryData(key, d); onChanged?.() }

  const cancel = useMutation({
    mutationFn: () => api.post(`/platform/invoices/${id}/cancel`),
    onSuccess: () => { qc.invalidateQueries({ queryKey: key }); onChanged?.() },
    onError: (e) => setError(errorMessage(e)),
  })
  const removePayment = useMutation({
    mutationFn: (pid: number) => api.delete<Invoice>(`/platform/payments/${pid}`).then((r) => r.data),
    onSuccess: done,
    onError: (e) => setError(errorMessage(e)),
  })

  const i = inv.data
  return (
    <Modal open title={i ? `Invoice ${i.invoice_no}` : 'Invoice'} onClose={onClose} wide>
      <Alert>{error}</Alert>
      {i && <InvoiceDocument invoice={i} />}
      {i && !readOnly && !!i.payments?.length && (
        <div className="mt-3 text-sm">
          <div className="mb-1 font-medium">Payments</div>
          {i.payments.map((p) => (
            <div key={p.id} className="flex items-center justify-between border-b border-slate-100 py-1">
              <span>{p.payment_date} · {p.receipt_no} · <span className="capitalize">{p.payment_method}</span>{p.reference_no ? ` · ${p.reference_no}` : ''} · by {p.creator?.name}</span>
              <span className="flex items-center gap-2">Rs {money(p.amount)}
                <button className="rounded p-1 text-red-600 hover:bg-red-50" title="Remove payment" onClick={() => confirm('Remove this payment? The subscription extension will be rolled back.') && removePayment.mutate(p.id)}><Trash2 size={14} /></button>
              </span>
            </div>
          ))}
        </div>
      )}
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        {i && !readOnly && i.status !== 'cancelled' && Number(i.paid_amount) === 0 && (
          <button className="btn-light btn text-red-600" onClick={() => confirm('Cancel this invoice?') && cancel.mutate()}><Ban size={15} /> Cancel invoice</button>
        )}
        <button className="btn-light btn" onClick={onClose}>Close</button>
        <button className="btn-light btn" onClick={() => printDoc('a4')} disabled={!i}><Printer size={15} /> Print</button>
        {i && !readOnly && (i.status === 'unpaid' || i.status === 'partial') && (
          <button className="btn-primary btn" onClick={() => setPaying(true)}><Wallet size={15} /> Record payment</button>
        )}
      </div>
      {paying && i && <PaymentForm invoice={i} onClose={() => setPaying(false)} onSaved={(d) => { setPaying(false); done(d) }} />}
    </Modal>
  )
}

function PaymentForm({ invoice, onClose, onSaved }: { invoice: Invoice; onClose: () => void; onSaved: (i: Invoice) => void }) {
  const [f, setF] = useState({ amount: String(invoice.balance), payment_date: today(), payment_method: 'bank', reference_no: '', notes: '' })
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => api.post<Invoice>(`/platform/invoices/${invoice.id}/payments`, { ...f, amount: Number(f.amount), reference_no: f.reference_no || null, notes: f.notes || null }).then((r) => r.data),
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })
  return (
    <Modal open title={`Payment for ${invoice.invoice_no}`} onClose={onClose}>
      <form onSubmit={(e) => { e.preventDefault(); setError(''); save.mutate() }} className="space-y-3">
        <Alert>{error}</Alert>
        <Field label={`Amount (balance Rs ${money(invoice.balance)})`}><input className="input" type="number" min={1} step="0.01" max={invoice.balance} value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required autoFocus /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date"><input className="input" type="date" value={f.payment_date} onChange={(e) => setF({ ...f, payment_date: e.target.value })} /></Field>
          <Field label="Method">
            <select className="input" value={f.payment_method} onChange={(e) => setF({ ...f, payment_method: e.target.value })}>
              <option value="bank">Bank transfer</option><option value="online">Online / wallet</option><option value="cash">Cash</option><option value="card">Card</option>
            </select>
          </Field>
        </div>
        {f.payment_method !== 'cash' && <Field label="Reference / transaction # *"><input className="input" value={f.reference_no} onChange={(e) => setF({ ...f, reference_no: e.target.value })} required /></Field>}
        <Field label="Note"><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} /></Field>
        {invoice.period_to && Number(f.amount) + 0.001 >= invoice.balance && (
          <Alert tone="success">Full payment — subscription will be extended to {invoice.period_to}.</Alert>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>Save payment</button>
        </div>
      </form>
    </Modal>
  )
}
