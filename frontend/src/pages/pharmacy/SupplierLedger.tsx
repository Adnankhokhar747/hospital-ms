import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Banknote, PackageMinus, Printer } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { Alert, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { medLabel, type Batch, type Medicine, type Supplier } from '../../lib/pharmacy'
import { SupplierPayForm } from './Suppliers'
import { printDoc } from '../../lib/print'

type Ledger = {
  supplier: Supplier; opening: number; closing: number; balance_now: number
  rows: { date: string; type: 'purchase' | 'payment' | 'return'; ref: string; id: number; description: string; credit: number; debit: number; balance: number }[]
}

export default function SupplierLedger() {
  const { id } = useParams()
  const { user } = useAuth()
  const canEdit = user?.role === 'hospital_admin' || user?.role === 'pharmacist'
  const canPay = canEdit || user?.role === 'accountant'
  const [from, setFrom] = useState(() => today().slice(0, 8) + '01')
  const [to, setTo] = useState(today())
  const [paying, setPaying] = useState(false)
  const [returning, setReturning] = useState(false)

  const { data } = useQuery({ queryKey: ['supplier-ledger', id, from, to], queryFn: () => api.get<Ledger>(`/pharmacy/suppliers/${id}/ledger`, { params: { from, to } }).then((r) => r.data) })
  if (!data) return null
  const s = data.supplier

  return (
    <div className="print-area">
      <PageHeader title={s.name} subtitle={[s.contact_person, s.phone, s.address].filter(Boolean).join(' · ') || 'Supplier ledger'}
        actions={<div className="flex gap-2 print:hidden">
          {canEdit && <button className="btn-light btn" onClick={() => setReturning(true)}><PackageMinus size={15} /> Return goods</button>}
          {canPay && <button className="btn-primary btn" onClick={() => setPaying(true)}><Banknote size={15} /> Pay</button>}
          <button className="btn-light btn" onClick={() => printDoc('page')}><Printer size={15} /></button>
        </div>} />
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="text-sm text-slate-500">to</span>
        <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-3">
        <Stat label={`Opening (${from})`} value={money(data.opening)} />
        <Stat label={`Closing (${to})`} value={money(data.closing)} />
        <Stat label="Balance today (we owe)" value={money(data.balance_now)} />
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Date</th><th>Ref</th><th>Description</th><th className="text-right">Bill (+)</th><th className="text-right">Paid / returned (−)</th><th className="text-right">Balance</th></tr></thead>
          <tbody>
            <tr className="bg-slate-50"><td colSpan={5} className="font-medium">Opening balance</td><td className="text-right font-medium">{money(data.opening)}</td></tr>
            {data.rows.map((r) => (
              <tr key={`${r.type}-${r.id}`}>
                <td>{r.date}</td>
                <td>{r.type === 'purchase' ? <Link className="text-brand-700" to={`/app/pharmacy/purchases/${r.id}`}>{r.ref}</Link> : r.ref}</td>
                <td>{r.description}</td>
                <td className="text-right">{r.credit ? money(r.credit) : ''}</td>
                <td className="text-right">{r.debit ? money(r.debit) : ''}</td>
                <td className="text-right font-medium">{money(r.balance)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.rows.length === 0 && <Empty>No transactions in this period.</Empty>}
      </div>
      {paying && <SupplierPayForm supplier={{ ...s, balance: data.balance_now }} onClose={() => setPaying(false)} />}
      {returning && <ReturnToSupplier supplier={s} onClose={() => setReturning(false)} />}
    </div>
  )
}

type Line = { batch: Batch; medicine: Medicine; qty: string }

function ReturnToSupplier({ supplier, onClose }: { supplier: Supplier; onClose: () => void }) {
  const qc = useQueryClient()
  const [medId, setMedId] = useState('')
  const [lines, setLines] = useState<Line[]>([])
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const meds = useQuery({ queryKey: ['medicines', '', false], queryFn: () => api.get<Medicine[]>('/pharmacy/medicines').then((r) => r.data) })
  const med = useQuery({ queryKey: ['medicine', medId], queryFn: () => api.get<Medicine>(`/pharmacy/medicines/${medId}`).then((r) => r.data), enabled: !!medId })

  const save = useMutation({
    mutationFn: () => api.post('/pharmacy/purchase-returns', { supplier_id: supplier.id, notes: notes || null, items: lines.map((l) => ({ batch_id: l.batch.id, qty: Number(l.qty) })) }),
    onSuccess: () => {
      for (const k of ['supplier-ledger', 'suppliers', 'medicines', 'medicine', 'purchase-returns']) qc.invalidateQueries({ queryKey: [k] })
      onClose()
    },
    onError: (e) => setError(errorMessage(e)),
  })
  const value = lines.reduce((a, l) => a + Number(l.qty || 0) * Number(l.batch.purchase_price), 0)

  return (
    <Modal open wide title={`Return goods to ${supplier.name}`} onClose={onClose}>
      <div className="grid gap-3 md:grid-cols-2">
        <Field label="Medicine">
          <select className="input" value={medId} onChange={(e) => setMedId(e.target.value)}>
            <option value="">Select…</option>
            {meds.data?.filter((m) => (m.stock ?? 0) + (m.expired_stock ?? 0) > 0).map((m) => <option key={m.id} value={m.id}>{medLabel(m)}</option>)}
          </select>
        </Field>
        <Field label="Batch (click to add)">
          <div className="flex flex-wrap gap-1">
            {med.data?.batches?.filter((b) => b.qty > 0 && !lines.some((l) => l.batch.id === b.id)).map((b) => (
              <button key={b.id} className="btn-light btn py-1 text-xs" onClick={() => setLines([...lines, { batch: b, medicine: med.data!, qty: String(b.qty) }])}>
                {b.batch_no} · {b.qty} · exp {b.expiry_date ?? '—'}
              </button>
            ))}
          </div>
        </Field>
      </div>
      {lines.length > 0 && (
        <table className="table mt-3">
          <thead><tr><th>Medicine</th><th>Batch</th><th className="text-right">Cost</th><th className="w-28">Qty</th><th /></tr></thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.batch.id}>
                <td>{medLabel(l.medicine)}</td><td>{l.batch.batch_no}</td><td className="text-right">{money(l.batch.purchase_price)}</td>
                <td><input className="input py-1" type="number" min={1} max={l.batch.qty} value={l.qty} onChange={(e) => setLines(lines.map((x) => (x.batch.id === l.batch.id ? { ...x, qty: e.target.value } : x)))} /></td>
                <td><button className="text-xs text-red-600" onClick={() => setLines(lines.filter((x) => x.batch.id !== l.batch.id))}>remove</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Field label="Notes" className="mt-3"><input className="input" placeholder="e.g. expired / near expiry" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      <p className="mt-2 text-sm text-slate-600">Return value at cost: <b>Rs {money(value)}</b> — reduces the supplier balance and stock.</p>
      <div className="mt-2"><Alert>{error}</Alert></div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Cancel</button>
        <button className="btn-danger btn" disabled={!lines.length || lines.some((l) => !(Number(l.qty) > 0)) || save.isPending} onClick={() => { setError(''); save.mutate() }}>Save return</button>
      </div>
    </Modal>
  )
}
