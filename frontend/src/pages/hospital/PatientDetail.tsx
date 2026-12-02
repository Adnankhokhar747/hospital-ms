import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Printer, Wallet } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { useAuth } from '../../lib/auth'
import type { LabOrder } from '../../lib/lab'
import type { Sale } from '../../lib/pharmacy'
import type { Prescription } from '../../lib/clinical'
import { fmtDateTime, type Admission } from '../../lib/ipd'
import { PrescriptionModal } from '../../components/PrescriptionPrint'
import { PatientForm } from '../../components/PatientForm'
import { Alert, Badge, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'
import type { LedgerRow, Patient, Visit } from '../../lib/types'
import { printDoc } from '../../lib/print'

type Detail = Patient & { balance: number; visits_count: number; last_visit: { visit_date: string; doctor: { name: string } } | null }
type Ledger = { opening_balance: number; total_debit: number; total_credit: number; closing_balance: number; entries: LedgerRow[] }

export default function PatientDetail() {
  const { id } = useParams()
  const { hasModule } = useAuth()
  const qc = useQueryClient()
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [editing, setEditing] = useState(false)
  const [paying, setPaying] = useState(false)

  const patient = useQuery({ queryKey: ['patient', id], queryFn: () => api.get<Detail>(`/patients/${id}`).then((r) => r.data) })
  const ledger = useQuery({
    queryKey: ['ledger', id, from, to],
    queryFn: () => api.get<Ledger>(`/patients/${id}/ledger`, { params: { from: from || undefined, to: to || undefined } }).then((r) => r.data),
  })
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ['patient', id] })
    qc.invalidateQueries({ queryKey: ['ledger', id] })
  }

  const p = patient.data
  if (!p) return null
  const bal = ledger.data?.closing_balance ?? p.balance

  return (
    <>
      <PageHeader
        title={p.name}
        subtitle={`${p.mr_no} · ${p.phone ?? 'no phone'}${p.guardian_name ? ` · S/o, W/o ${p.guardian_name}` : ''}`}
        actions={
          <>
            <button className="btn-light btn" onClick={() => setEditing(true)}><Pencil size={15} /> Edit</button>
            <button className="btn-light btn" onClick={() => printDoc('page', { title: 'Patient history' })}><Printer size={15} /> Print history</button>
            <button className="btn-primary btn" onClick={() => setPaying(true)}><Wallet size={15} /> Receive payment</button>
          </>
        }
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Balance" value={<span className={p.balance > 0 ? 'text-red-600' : 'text-emerald-600'}>Rs {money(Math.abs(p.balance))}</span>} hint={p.balance > 0 ? 'Patient owes' : p.balance < 0 ? 'Advance' : 'Clear'} />
        <Stat label="Total visits" value={p.visits_count} />
        <Stat label="Last visit" value={p.last_visit?.visit_date ?? '—'} hint={p.last_visit?.doctor.name} />
        <Stat label="Gender / Age" value={<span className="capitalize">{p.gender ?? '—'} {p.age ? `/ ${p.age}` : ''}</span>} hint={p.blood_group ? `Blood ${p.blood_group}` : undefined} />
      </div>

      {/* patient profile — appears only on the printed history */}
      <div className="print-area hidden print:block">
        <table className="w-full text-[12px]">
          <tbody>
            <tr><td><b>Patient:</b> {p.name}</td><td><b>MR #:</b> {p.mr_no}</td><td><b>Registered:</b> {p.created_at.slice(0, 10)}</td></tr>
            <tr><td><b>Guardian:</b> {p.guardian_name ?? '—'}</td><td><b>Gender / Age:</b> <span className="capitalize">{p.gender ?? '—'}</span> / {p.age ?? '—'}</td><td><b>Blood group:</b> {p.blood_group ?? '—'}</td></tr>
            <tr><td><b>Phone:</b> {p.phone ?? '—'}</td><td><b>CNIC:</b> {p.cnic ?? '—'}</td><td><b>Balance:</b> Rs {money(Math.abs(p.balance))} {p.balance > 0 ? '(due)' : p.balance < 0 ? '(advance)' : ''}</td></tr>
            {p.address && <tr><td colSpan={3}><b>Address:</b> {p.address}</td></tr>}
          </tbody>
        </table>
      </div>

      {hasModule('opd') && <PatientVisits patientId={p.id} />}
      {hasModule('opd') && <PatientPrescriptions patientId={p.id} />}
      {hasModule('ipd') && <PatientAdmissions patientId={p.id} />}
      {hasModule('laboratory') && <PatientLabHistory patientId={p.id} />}
      {hasModule('pharmacy') && <PatientMedicineBills patientId={p.id} />}

      <div className="card print-area mt-6">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 p-4">
          <h2 className="font-semibold">Patient ledger — {p.name} ({p.mr_no})</h2>
          <div className="flex gap-2 print:hidden">
            <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
            <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="table">
            <thead>
              <tr><th>Date</th><th>Description</th><th>Type</th><th>Method / Ref</th><th className="text-right">Debit</th><th className="text-right">Credit</th><th className="text-right">Balance</th><th>By</th></tr>
            </thead>
            <tbody>
              {!!ledger.data?.opening_balance && (
                <tr className="bg-slate-50"><td colSpan={6} className="font-medium">Opening balance</td><td className="text-right font-medium">{money(ledger.data.opening_balance)}</td><td /></tr>
              )}
              {ledger.data?.entries.map((e) => (
                <tr key={e.id}>
                  <td className="whitespace-nowrap">{e.entry_date}</td>
                  <td>{e.description}</td>
                  <td><Badge value={e.entry_type} /> <span className="text-xs uppercase text-slate-400">{e.module}</span></td>
                  <td className="text-xs">{e.payment_method ?? ''} {e.reference_no ? `· ${e.reference_no}` : ''}</td>
                  <td className="text-right">{Number(e.debit) ? money(e.debit) : ''}</td>
                  <td className="text-right">{Number(e.credit) ? money(e.credit) : ''}</td>
                  <td className="text-right font-medium">{money(e.balance)}</td>
                  <td className="text-xs text-slate-500">{e.creator?.name}</td>
                </tr>
              ))}
            </tbody>
            {ledger.data && (
              <tfoot>
                <tr className="font-semibold">
                  <td colSpan={4} className="px-3 py-2">Total</td>
                  <td className="px-3 py-2 text-right">{money(ledger.data.total_debit)}</td>
                  <td className="px-3 py-2 text-right">{money(ledger.data.total_credit)}</td>
                  <td className="px-3 py-2 text-right">{money(bal)}</td>
                  <td />
                </tr>
              </tfoot>
            )}
          </table>
          {ledger.isSuccess && ledger.data.entries.length === 0 && <Empty>No ledger entries.</Empty>}
        </div>
      </div>

      <Modal open={editing} title="Edit patient" onClose={() => setEditing(false)} wide>
        <PatientForm patient={p} onCancel={() => setEditing(false)} onSaved={() => { setEditing(false); refresh() }} />
      </Modal>
      {paying && <PaymentForm patientId={p.id} balance={p.balance} onClose={() => setPaying(false)} onSaved={() => { setPaying(false); refresh() }} />}
    </>
  )
}

function PatientVisits({ patientId }: { patientId: number }) {
  const { data } = useQuery({
    queryKey: ['visits', 'patient', patientId],
    queryFn: () => api.get<Visit[]>('/visits', { params: { patient_id: patientId } }).then((r) => r.data),
  })
  if (!data?.length) return null
  return (
    <div className="card print-area mt-6 overflow-x-auto">
      <div className="border-b border-slate-200 p-4 font-semibold">OPD visit history ({data.length})</div>
      <table className="table">
        <thead><tr><th>Date</th><th>Token</th><th>Doctor</th><th>Type</th><th>Complaint</th><th>Referred by</th><th className="text-right">Net fee</th><th className="text-right">Paid</th><th>Status</th></tr></thead>
        <tbody>
          {data.map((v) => (
            <tr key={v.id}>
              <td className="whitespace-nowrap">{v.visit_date}</td>
              <td className="font-mono">#{v.token_no}</td>
              <td>{v.doctor.name}</td>
              <td className="text-xs">{v.visit_type === 'followup' ? 'Follow-up' : 'New'}</td>
              <td className="text-xs">{v.complaint ?? ''}</td>
              <td className="text-xs">{v.referred_by?.name ?? ''}</td>
              <td className="text-right">{money(v.net_amount)}</td>
              <td className="text-right">{money(v.paid_amount)}</td>
              <td><Badge value={v.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PatientLabHistory({ patientId }: { patientId: number }) {
  const { data } = useQuery({
    queryKey: ['lab-orders', 'patient', patientId],
    queryFn: () => api.get<LabOrder[]>('/lab/orders', { params: { patient_id: patientId } }).then((r) => r.data),
  })
  if (!data?.length) return null
  return (
    <div className="card print-area mt-6 overflow-x-auto">
      <div className="border-b border-slate-200 p-4 font-semibold">Lab history</div>
      <table className="table">
        <thead><tr><th>Order</th><th>Date</th><th>Tests</th><th className="text-right">Net</th><th>Status</th></tr></thead>
        <tbody>
          {data.map((o) => (
            <tr key={o.id}>
              <td><Link to={`/app/lab/orders/${o.id}`} className="font-mono text-xs font-medium hover:text-brand-700">{o.order_no}</Link></td>
              <td>{o.order_date}</td>
              <td className="text-xs">{o.items.map((i) => i.test_name).join(', ')}</td>
              <td className="text-right">{money(o.net_amount)}</td>
              <td><Badge value={o.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PatientMedicineBills({ patientId }: { patientId: number }) {
  const { data } = useQuery({
    queryKey: ['pharmacy-sales', 'patient', patientId],
    queryFn: () => api.get<Sale[]>('/pharmacy/sales', { params: { patient_id: patientId } }).then((r) => r.data),
  })
  if (!data?.length) return null
  return (
    <div className="card print-area mt-6 overflow-x-auto">
      <div className="border-b border-slate-200 p-4 font-semibold">Medicine bills</div>
      <table className="table">
        <thead><tr><th>Bill</th><th>Date</th><th className="text-right">Items</th><th className="text-right">Net</th><th className="text-right">Paid</th><th className="text-right">Returned</th></tr></thead>
        <tbody>
          {data.map((s) => (
            <tr key={s.id}>
              <td><Link to={`/app/pharmacy/sales/${s.id}`} className="font-mono text-xs font-medium hover:text-brand-700">{s.sale_no}</Link></td>
              <td>{s.sale_date}</td>
              <td className="text-right">{s.items_count}</td>
              <td className="text-right">{money(s.net_amount)}</td>
              <td className="text-right">{money(s.paid_amount)}</td>
              <td className="text-right">{Number(s.returned_amount) ? money(s.returned_amount) : ''}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

function PaymentForm({ patientId, balance, onClose, onSaved }: { patientId: number; balance: number; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState(balance > 0 ? String(balance) : '')
  const [method, setMethod] = useState('cash')
  const [reference, setReference] = useState('')
  const [description, setDescription] = useState('')
  const [error, setError] = useState('')

  const save = useMutation({
    mutationFn: () => api.post(`/patients/${patientId}/payments`, { amount: Number(amount), payment_method: method, reference_no: reference || null, description: description || null }),
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    save.mutate()
  }

  return (
    <Modal open title="Receive payment" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Alert>{error}</Alert>
        <Field label={`Amount (current balance Rs ${money(balance)})`}><input className="input" type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus /></Field>
        <Field label="Method">
          <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="cash">Cash</option><option value="card">Card</option><option value="bank">Bank transfer</option><option value="online">Online</option>
          </select>
        </Field>
        {method !== 'cash' && <Field label="Reference / transaction # *"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} required /></Field>}
        <Field label="Note"><input className="input" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Payment received" /></Field>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>Save payment</button>
        </div>
      </form>
    </Modal>
  )
}

function PatientPrescriptions({ patientId }: { patientId: number }) {
  const [view, setView] = useState<Prescription | null>(null)
  const { data } = useQuery({
    queryKey: ['prescriptions', 'patient', patientId],
    queryFn: () => api.get<Prescription[]>('/prescriptions', { params: { patient_id: patientId } }).then((r) => r.data),
  })
  if (!data?.length) return null
  return (
    <div className="card print-area mt-6 overflow-x-auto">
      <div className="border-b border-slate-200 p-4 font-semibold">Prescriptions</div>
      <table className="table">
        <thead><tr><th>Rx #</th><th>Date</th><th>Doctor</th><th>Diagnosis</th><th>Medicines</th><th className="print:hidden" /></tr></thead>
        <tbody>
          {data.map((rx) => (
            <tr key={rx.id}>
              <td className="whitespace-nowrap font-mono text-xs">{rx.rx_no}</td>
              <td className="whitespace-nowrap">{rx.created_at.slice(0, 10)}</td>
              <td className="text-sm">{rx.doctor?.name}</td>
              <td className="text-xs">{rx.diagnosis ?? ''}</td>
              <td className="max-w-xs text-xs">{rx.items.map((i) => i.name).join(', ') || '—'}</td>
              <td className="text-right print:hidden"><button className="btn-light btn px-2 py-1 text-xs" onClick={() => setView(rx)}>View</button></td>
            </tr>
          ))}
        </tbody>
      </table>
      {view && <PrescriptionModal rx={view} onClose={() => setView(null)} />}
    </div>
  )
}

function PatientAdmissions({ patientId }: { patientId: number }) {
  const { data } = useQuery({
    queryKey: ['admissions', 'patient', patientId],
    queryFn: () => api.get<Admission[]>('/ipd/admissions', { params: { patient_id: patientId, status: 'all' } }).then((r) => r.data),
  })
  if (!data?.length) return null
  return (
    <div className="card print-area mt-6 overflow-x-auto">
      <div className="border-b border-slate-200 p-4 font-semibold">Admissions (IPD)</div>
      <table className="table">
        <thead><tr><th>Admission</th><th>Admitted</th><th>Discharged</th><th>Ward / bed</th><th>Diagnosis</th><th className="text-right">Bill</th><th>Status</th></tr></thead>
        <tbody>
          {data.map((a) => (
            <tr key={a.id}>
              <td><Link to={`/app/ipd/${a.id}`} className="font-mono text-xs font-medium hover:text-brand-700">{a.admission_no}</Link></td>
              <td className="whitespace-nowrap text-xs">{fmtDateTime(a.admitted_at)}</td>
              <td className="whitespace-nowrap text-xs">{fmtDateTime(a.discharged_at)}</td>
              <td className="text-xs">{a.bed ? `${a.bed.ward?.name ?? ''} · ${a.bed.bed_no}` : '—'}</td>
              <td className="text-xs">{a.final_diagnosis ?? a.provisional_diagnosis ?? ''}</td>
              <td className="text-right">{a.bill ? money(a.bill.net) : ''}</td>
              <td><Badge value={a.status} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}
