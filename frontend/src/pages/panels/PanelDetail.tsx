import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Printer, Trash2, Wallet } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { Alert, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { downloadCsv } from '../../lib/csv'
import { printDoc } from '../../lib/print'
import { PANEL_TYPES, PanelForm, type Panel } from './Panels'

type Row = {
  id: number; entry_date: string; entry_type: 'charge' | 'reversal' | 'payment' | 'writeoff'; module: string | null; description: string
  debit: string; credit: string; payment_method: string | null; reference_no: string | null; balance: number
  patient: { id: number; mr_no: string; name: string; panel_member_no: string | null } | null
}
type Statement = { panel: Panel; from: string; to: string; opening: number; rows: Row[]; billed: number; reversed: number; received: number; written_off: number; closing: number; by_module: Record<string, number>; patients: number }
type PanelShow = Panel & { balance: number; patients: { id: number; mr_no: string; name: string; phone: string | null; panel_member_no: string | null }[] }

const MODULE: Record<string, string> = { opd: 'OPD', laboratory: 'Lab', pharmacy: 'Medicines', ipd: 'Indoor' }
const monthStart = () => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1).toLocaleDateString('en-CA') }

export default function PanelDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const qc = useQueryClient()
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(today())
  const [paying, setPaying] = useState(false)
  const [editing, setEditing] = useState(false)
  const [error, setError] = useState('')

  const panel = useQuery({ queryKey: ['panel', id], queryFn: () => api.get<PanelShow>(`/panels/${id}`).then((r) => r.data) })
  const st = useQuery({ queryKey: ['panel-statement', id, from, to], queryFn: () => api.get<Statement>(`/panels/${id}/statement`, { params: { from, to } }).then((r) => r.data) })
  const reload = () => { qc.invalidateQueries({ queryKey: ['panel', id] }); qc.invalidateQueries({ queryKey: ['panel-statement', id] }); qc.invalidateQueries({ queryKey: ['panels'] }) }
  const delEntry = useMutation({ mutationFn: (eid: number) => api.delete(`/panels/${id}/entries/${eid}`), onSuccess: reload, onError: (e) => setError(errorMessage(e)) })

  if (!panel.data) return null
  const p = panel.data
  const s = st.data

  const csv = () => {
    if (!s) return
    downloadCsv(`panel-${p.name}-${from}-${to}`, ['Date', 'Patient', 'Member #', 'Dept', 'Description', 'Billed', 'Received/Less', 'Balance'],
      s.rows.map((r) => [r.entry_date, r.patient?.name ?? '', r.patient?.panel_member_no ?? '', MODULE[r.module ?? ''] ?? '', r.description, r.debit, r.credit, r.balance]))
  }

  return (
    <>
      <PageHeader title={p.name} subtitle={`${PANEL_TYPES[p.type] ?? p.type} · ${Number(p.discount_percent)}% discount${p.credit_limit ? ` · limit Rs ${money(p.credit_limit)}` : ''}${p.contact_person ? ` · ${p.contact_person}` : ''} ${p.phone ?? ''}`}
        actions={<>
          <Link to="/app/panels" className="btn-light btn">All panels</Link>
          <button className="btn-light btn" onClick={() => setEditing(true)}>Edit</button>
          <button className="btn-primary btn" onClick={() => setPaying(true)}><Wallet size={16} /> Receive payment</button>
        </>} />
      <Alert>{error}</Alert>
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Balance due (all time)" value={<span className={p.balance > 0 ? 'text-red-600' : ''}>Rs {money(p.balance)}</span>} />
        <Stat label="Billed in period" value={`Rs ${money((s?.billed ?? 0) - (s?.reversed ?? 0))}`} hint={s ? `${s.patients} patients` : undefined} />
        <Stat label="Received in period" value={`Rs ${money(s?.received)}`} hint={s?.written_off ? `Rs ${money(s.written_off)} deducted by panel` : undefined} />
        <Stat label="Registered patients" value={p.patients.length} />
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
        <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        <button className="btn-light btn" onClick={() => printDoc('page', { title: `Statement — ${p.name} (${from} to ${to})` })}><Printer size={16} /> Print statement</button>
        <button className="btn-light btn" onClick={csv}>Excel (CSV)</button>
      </div>

      <div className="print-area card overflow-x-auto">
        <div className="hidden p-3 text-sm print:block">
          <b>To:</b> {p.name}{p.contact_person ? `, Attn: ${p.contact_person}` : ''}{p.address ? ` — ${p.address}` : ''}<br />
          <b>Period:</b> {from} to {to}
        </div>
        <table className="table">
          <thead><tr><th>Date</th><th>Patient</th><th>Dept</th><th>Description</th><th className="text-right">Billed</th><th className="text-right">Received / less</th><th className="text-right">Balance</th><th className="print:hidden" /></tr></thead>
          <tbody>
            {s && <tr className="bg-slate-50"><td colSpan={6} className="font-medium">Opening balance</td><td className="text-right font-medium">{money(s.opening)}</td><td className="print:hidden" /></tr>}
            {s?.rows.map((r) => (
              <tr key={r.id}>
                <td className="whitespace-nowrap text-xs">{r.entry_date}</td>
                <td className="text-sm">{r.patient ? <>{r.patient.name}<div className="text-[11px] text-slate-500">{r.patient.mr_no}{r.patient.panel_member_no ? ` · #${r.patient.panel_member_no}` : ''}</div></> : '—'}</td>
                <td className="text-xs">{MODULE[r.module ?? ''] ?? ''}</td>
                <td className="text-sm">{r.description}{r.reference_no ? <span className="text-xs text-slate-500"> · {r.payment_method} {r.reference_no}</span> : null}</td>
                <td className="text-right">{Number(r.debit) ? money(r.debit) : ''}</td>
                <td className="text-right">{Number(r.credit) ? money(r.credit) : ''}</td>
                <td className="text-right font-medium">{money(r.balance)}</td>
                <td className="text-right print:hidden">
                  {user?.role === 'hospital_admin' && ['payment', 'writeoff'].includes(r.entry_type) && (
                    <button className="p-1 text-slate-400 hover:text-red-600" aria-label="Remove" onClick={() => { if (confirm('Remove this payment entry?')) delEntry.mutate(r.id) }}><Trash2 size={14} /></button>
                  )}
                </td>
              </tr>
            ))}
            {s && <tr className="font-semibold"><td colSpan={4}>Closing balance</td><td className="text-right">{money(s.billed)}</td><td className="text-right">{money(s.received + s.written_off + s.reversed)}</td><td className="text-right">{money(s.closing)}</td><td className="print:hidden" /></tr>}
          </tbody>
        </table>
        {s && s.rows.length === 0 && <Empty>Nothing billed or received in this period.</Empty>}
        {s && Object.keys(s.by_module).length > 0 && (
          <div className="border-t border-slate-200 p-3 text-xs text-slate-600">
            Billed by department: {Object.entries(s.by_module).map(([m, v]) => `${MODULE[m] ?? m} Rs ${money(v)}`).join(' · ')}
          </div>
        )}
      </div>

      <div className="card mt-4 overflow-x-auto">
        <div className="border-b border-slate-200 p-4 font-semibold">Patients on this panel</div>
        <table className="table">
          <thead><tr><th>MR #</th><th>Name</th><th>Member / card #</th><th>Phone</th></tr></thead>
          <tbody>
            {p.patients.map((pt) => (
              <tr key={pt.id}><td className="font-mono text-xs">{pt.mr_no}</td><td><Link to={`/app/patients/${pt.id}`} className="hover:text-brand-700">{pt.name}</Link></td><td>{pt.panel_member_no ?? '—'}</td><td>{pt.phone ?? '—'}</td></tr>
            ))}
          </tbody>
        </table>
        {p.patients.length === 0 && <Empty>No patient is linked yet. Choose this panel in the patient's profile.</Empty>}
      </div>

      {paying && <PayForm id={id!} balance={p.balance} onClose={() => setPaying(false)} onDone={() => { reload(); setPaying(false) }} />}
      {editing && <PanelForm panel={p} onClose={() => setEditing(false)} />}
    </>
  )
}

function PayForm({ id, balance, onClose, onDone }: { id: string; balance: number; onClose: () => void; onDone: () => void }) {
  const [f, setF] = useState({ amount: balance > 0 ? String(balance) : '', writeoff: '', payment_method: 'bank', reference_no: '', date: today(), notes: '' })
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => api.post(`/panels/${id}/payments`, { ...f, amount: Number(f.amount || 0), writeoff: Number(f.writeoff || 0) }),
    onSuccess: onDone, onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }
  return (
    <Modal open title="Payment from panel" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Alert>{error}</Alert></div>
        <Field label={`Amount received (due Rs ${money(balance)})`}><input type="number" min={0} className="input" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} autoFocus /></Field>
        <Field label="Deducted by panel / write-off"><input type="number" min={0} className="input" value={f.writeoff} onChange={(e) => setF({ ...f, writeoff: e.target.value })} placeholder="0" /></Field>
        <Field label="Method">
          <select className="input" value={f.payment_method} onChange={(e) => setF({ ...f, payment_method: e.target.value })}>
            <option value="bank">Bank / cheque</option><option value="online">Online</option><option value="cash">Cash</option><option value="card">Card</option>
          </select>
        </Field>
        <Field label="Cheque / transaction #"><input className="input" value={f.reference_no} onChange={(e) => setF({ ...f, reference_no: e.target.value })} /></Field>
        <Field label="Date"><input type="date" className="input" max={today()} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></Field>
        <Field label="Note"><input className="input" value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} placeholder="e.g. November bill" /></Field>
        <p className="text-xs text-slate-500 sm:col-span-2">The deduction lowers this panel's balance and is shown as "panel deductions" in Profit & Loss.</p>
        <div className="flex justify-end sm:col-span-2"><button className="btn-primary btn" disabled={save.isPending}>Save</button></div>
      </form>
    </Modal>
  )
}
