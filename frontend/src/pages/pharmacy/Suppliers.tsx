import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Banknote, Pencil, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Alert, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { Supplier } from '../../lib/pharmacy'

export default function Suppliers() {
  const { user } = useAuth()
  const canEdit = user?.role === 'hospital_admin' || user?.role === 'pharmacist'
  const canPay = canEdit || user?.role === 'accountant'
  const [editing, setEditing] = useState<Supplier | 'new' | null>(null)
  const [paying, setPaying] = useState<Supplier | null>(null)
  const { data, isSuccess } = useQuery({ queryKey: ['suppliers'], queryFn: () => api.get<Supplier[]>('/pharmacy/suppliers').then((r) => r.data) })
  const rows = data ?? []

  return (
    <>
      <PageHeader title="Suppliers" subtitle="Balance = amount we owe (opening + purchases − payments − returns)"
        actions={canEdit && <button className="btn-primary btn" onClick={() => setEditing('new')}><Plus size={16} /> Add supplier</button>} />
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-3">
        <Stat label="Suppliers" value={rows.length} />
        <Stat label="Total payable" value={money(rows.reduce((a, s) => a + Number(s.balance ?? 0), 0))} />
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Supplier</th><th>Contact</th><th>Phone</th><th className="text-right">Balance</th><th /></tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id} className={s.is_active ? '' : 'opacity-50'}>
                <td><Link className="font-medium text-brand-700" to={`/app/pharmacy/suppliers/${s.id}`}>{s.name}</Link></td>
                <td>{s.contact_person}</td><td>{s.phone}</td>
                <td className={`text-right font-medium ${Number(s.balance) > 0 ? 'text-red-600' : ''}`}>{money(s.balance)}</td>
                <td className="whitespace-nowrap text-right">
                  {canPay && <button className="btn-light btn mr-1 py-1 text-xs" onClick={() => setPaying(s)}><Banknote size={13} /> Pay</button>}
                  {canEdit && <button className="p-1 text-slate-500 hover:text-brand-700" onClick={() => setEditing(s)} aria-label="Edit"><Pencil size={15} /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isSuccess && rows.length === 0 && <Empty />}
      </div>
      {editing && <SupplierForm supplier={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {paying && <SupplierPayForm supplier={paying} onClose={() => setPaying(null)} />}
    </>
  )
}

function SupplierForm({ supplier, onClose }: { supplier: Supplier | null; onClose: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({
    name: supplier?.name ?? '', contact_person: supplier?.contact_person ?? '', phone: supplier?.phone ?? '', address: supplier?.address ?? '',
    opening_balance: supplier?.opening_balance ?? '0', is_active: supplier?.is_active ?? true,
  })
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => {
      const payload = { ...f, opening_balance: Number(f.opening_balance || 0) }
      return supplier ? api.put(`/pharmacy/suppliers/${supplier.id}`, payload) : api.post('/pharmacy/suppliers', payload)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['suppliers'] }); qc.invalidateQueries({ queryKey: ['supplier-ledger'] }); onClose() },
    onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }
  return (
    <Modal open title={supplier ? `Edit ${supplier.name}` : 'Add supplier'} onClose={onClose}>
      <form onSubmit={submit} className="grid grid-cols-2 gap-3">
        <Field label="Name *" className="col-span-2"><input className="input" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} autoFocus /></Field>
        <Field label="Contact person"><input className="input" value={f.contact_person} onChange={(e) => setF({ ...f, contact_person: e.target.value })} /></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} /></Field>
        <Field label="Address" className="col-span-2"><input className="input" value={f.address} onChange={(e) => setF({ ...f, address: e.target.value })} /></Field>
        <Field label="Opening balance (we owe)"><input className="input" type="number" step="0.01" value={f.opening_balance} onChange={(e) => setF({ ...f, opening_balance: e.target.value })} /></Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Active</label>
        <div className="col-span-2"><Alert>{error}</Alert></div>
        <div className="col-span-2 flex justify-end gap-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Modal>
  )
}

export function SupplierPayForm({ supplier, onClose }: { supplier: Supplier; onClose: () => void }) {
  const qc = useQueryClient()
  const [amount, setAmount] = useState(Number(supplier.balance ?? 0) > 0 ? String(supplier.balance) : '')
  const [method, setMethod] = useState('cash')
  const [reference, setReference] = useState('')
  const [date, setDate] = useState(today())
  const [notes, setNotes] = useState('')
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => api.post('/pharmacy/supplier-payments', { supplier_id: supplier.id, amount: Number(amount), payment_method: method, reference_no: reference || null, payment_date: date, notes: notes || null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['suppliers'] }); qc.invalidateQueries({ queryKey: ['supplier-ledger'] }); onClose() },
    onError: (e) => setError(errorMessage(e)),
  })
  return (
    <Modal open title={`Pay ${supplier.name}`} onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">Current balance: <b>Rs {money(supplier.balance)}</b></p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Amount *"><input className="input" type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} autoFocus /></Field>
        <Field label="Date"><input className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label="Method">
          <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="cash">Cash</option><option value="bank">Bank</option><option value="online">Online</option><option value="card">Card</option>
          </select>
        </Field>
        <Field label={method === 'cash' ? 'Reference' : 'Reference / cheque # *'}><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
        <Field label="Notes" className="col-span-2"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
      </div>
      <div className="mt-3"><Alert>{error}</Alert></div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Cancel</button>
        <button className="btn-primary btn" disabled={!(Number(amount) > 0) || save.isPending} onClick={() => { setError(''); save.mutate() }}>Save payment</button>
      </div>
    </Modal>
  )
}
