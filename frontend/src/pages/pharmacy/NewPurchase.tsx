import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Alert, Field, PageHeader } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { medLabel, type Medicine, type Purchase, type Supplier } from '../../lib/pharmacy'
import { MedicineForm } from './Medicines'

type Row = { key: number; medicine: Medicine; batch_no: string; expiry_date: string; qty: string; bonus_qty: string; purchase_price: string; sale_price: string }

let seq = 0

export default function NewPurchase() {
  const nav = useNavigate()
  const qc = useQueryClient()
  const [supplierId, setSupplierId] = useState('')
  const [invoiceNo, setInvoiceNo] = useState('')
  const [date, setDate] = useState(today())
  const [discount, setDiscount] = useState('')
  const [notes, setNotes] = useState('')
  const [paid, setPaid] = useState('')
  const [method, setMethod] = useState('cash')
  const [reference, setReference] = useState('')
  const [rows, setRows] = useState<Row[]>([])
  const [q, setQ] = useState('')
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')

  const suppliers = useQuery({ queryKey: ['suppliers'], queryFn: () => api.get<Supplier[]>('/pharmacy/suppliers').then((r) => r.data) })
  const medicines = useQuery({ queryKey: ['medicines', '', false], queryFn: () => api.get<Medicine[]>('/pharmacy/medicines').then((r) => r.data) })

  const matches = useMemo(() => {
    const t = q.trim().toLowerCase()
    if (!t) return []
    return (medicines.data ?? []).filter((m) => m.is_active && (m.name.toLowerCase().includes(t) || m.generic_name?.toLowerCase().includes(t) || m.barcode === q.trim())).slice(0, 10)
  }, [q, medicines.data])

  const addRow = (m: Medicine) => {
    setRows((r) => [...r, { key: ++seq, medicine: m, batch_no: '', expiry_date: '', qty: '', bonus_qty: '', purchase_price: m.purchase_price, sale_price: m.sale_price }])
    setQ('')
  }
  const update = (key: number, k: keyof Row, v: string) => setRows((r) => r.map((x) => (x.key === key ? { ...x, [k]: v } : x)))

  const gross = rows.reduce((a, r) => a + Number(r.qty || 0) * Number(r.purchase_price || 0), 0)
  const net = Math.max(0, gross - Number(discount || 0))

  const save = useMutation({
    mutationFn: () => api.post<Purchase>('/pharmacy/purchases', {
      supplier_id: Number(supplierId), invoice_no: invoiceNo || null, purchase_date: date, discount: Number(discount || 0), notes: notes || null,
      paid_amount: Number(paid || 0) || null, payment_method: Number(paid) ? method : null, reference_no: reference || null,
      items: rows.map((r) => ({
        medicine_id: r.medicine.id, batch_no: r.batch_no.trim(), expiry_date: r.expiry_date || null, qty: Number(r.qty), bonus_qty: Number(r.bonus_qty || 0),
        purchase_price: Number(r.purchase_price), sale_price: Number(r.sale_price),
      })),
    }).then((r) => r.data),
    onSuccess: (p) => {
      for (const k of ['purchases', 'medicines', 'suppliers', 'pharmacy-dashboard']) qc.invalidateQueries({ queryKey: [k] })
      nav(`/app/pharmacy/purchases/${p.id}`)
    },
    onError: (e) => setError(errorMessage(e)),
  })

  const valid = supplierId && rows.length > 0 && rows.every((r) => r.batch_no.trim() && Number(r.qty) > 0 && r.sale_price !== '' && r.purchase_price !== '')

  return (
    <>
      <PageHeader title="New purchase" subtitle="Enter the supplier bill. Each line is a batch; stock is added immediately." />
      <div className="card mb-4 grid gap-3 p-4 md:grid-cols-4">
        <Field label="Supplier *">
          <select className="input" value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
            <option value="">Select…</option>
            {suppliers.data?.filter((s) => s.is_active).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          {suppliers.isSuccess && suppliers.data.length === 0 && <Link className="text-xs text-brand-700" to="/app/pharmacy/suppliers">Add a supplier first</Link>}
        </Field>
        <Field label="Supplier bill #"><input className="input" value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} /></Field>
        <Field label="Date"><input className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Notes"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>

      <div className="card overflow-x-auto p-4">
        <div className="relative mb-3 flex gap-2">
          <input className="input max-w-md" placeholder="Type medicine name / barcode to add a line" value={q} onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && matches[0]) { e.preventDefault(); addRow(matches[0]) } }} />
          <button className="btn-light btn" onClick={() => setAdding(true)}><Plus size={15} /> New medicine</button>
          {matches.length > 0 && (
            <div className="absolute top-10 z-10 w-full max-w-md rounded-md border border-slate-200 bg-white shadow-lg">
              {matches.map((m) => (
                <button key={m.id} className="block w-full border-b border-slate-100 px-3 py-2 text-left text-sm hover:bg-brand-50" onClick={() => addRow(m)}>
                  {medLabel(m)} <span className="text-xs text-slate-500">{m.manufacturer} · stock {m.stock}</span>
                </button>
              ))}
            </div>
          )}
        </div>
        <table className="table">
          <thead><tr><th>Medicine</th><th>Batch *</th><th>Expiry</th><th>Qty *</th><th>Bonus</th><th>Cost/unit</th><th>Sale/unit</th><th className="text-right">Amount</th><th /></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td className="min-w-44 font-medium">{medLabel(r.medicine)}</td>
                <td><input className="input w-28 py-1" value={r.batch_no} onChange={(e) => update(r.key, 'batch_no', e.target.value)} /></td>
                <td><input className="input w-36 py-1" type="date" value={r.expiry_date} onChange={(e) => update(r.key, 'expiry_date', e.target.value)} /></td>
                <td><input className="input w-20 py-1" type="number" min={1} value={r.qty} onChange={(e) => update(r.key, 'qty', e.target.value)} /></td>
                <td><input className="input w-16 py-1" type="number" min={0} value={r.bonus_qty} onChange={(e) => update(r.key, 'bonus_qty', e.target.value)} /></td>
                <td><input className="input w-24 py-1" type="number" step="0.01" min={0} value={r.purchase_price} onChange={(e) => update(r.key, 'purchase_price', e.target.value)} /></td>
                <td><input className="input w-24 py-1" type="number" step="0.01" min={0} value={r.sale_price} onChange={(e) => update(r.key, 'sale_price', e.target.value)} /></td>
                <td className="text-right">{money(Number(r.qty || 0) * Number(r.purchase_price || 0))}</td>
                <td><button className="p-1 text-slate-400 hover:text-red-600" onClick={() => setRows((x) => x.filter((y) => y.key !== r.key))} aria-label="Remove"><Trash2 size={15} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && <div className="p-6 text-center text-sm text-slate-400">No lines yet</div>}
        <p className="mt-2 text-xs text-slate-500">Quantities are in units (tablets / bottles). Bonus units are added to stock free; the bill discount is spread into the unit cost.</p>
      </div>

      <div className="mt-4 grid gap-4 md:grid-cols-2">
        <div className="card grid grid-cols-2 gap-3 p-4">
          <Field label="Paid now (optional)"><input className="input" type="number" min={0} value={paid} onChange={(e) => setPaid(e.target.value)} /></Field>
          <Field label="Method">
            <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
              <option value="cash">Cash</option><option value="bank">Bank</option><option value="online">Online</option><option value="card">Card</option>
            </select>
          </Field>
          {Number(paid) > 0 && method !== 'cash' && <Field label="Reference *" className="col-span-2"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>}
          <p className="col-span-2 text-xs text-slate-500">Anything not paid is added to the supplier's payable balance.</p>
        </div>
        <div className="card space-y-2 p-4 text-sm">
          <div className="flex justify-between"><span>Gross</span><span>Rs {money(gross)}</span></div>
          <div className="flex items-center justify-between gap-3"><span>Bill discount</span><input className="input w-32 py-1 text-right" type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} /></div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold"><span>Net payable</span><span>Rs {money(net)}</span></div>
          <Alert>{error}</Alert>
          <button className="btn-primary btn w-full py-2.5" disabled={!valid || save.isPending} onClick={() => { setError(''); save.mutate() }}>{save.isPending ? 'Saving…' : 'Save purchase & add stock'}</button>
        </div>
      </div>
      {adding && <MedicineForm medicine={null} onClose={() => setAdding(false)} />}
    </>
  )
}
