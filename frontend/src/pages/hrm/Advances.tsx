import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Alert, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { canPayHr, type Employee } from '../../lib/hrm'

type Data = {
  total_outstanding: number
  outstanding: { employee: { id: number; emp_code: string; name: string; status: string }; outstanding: number; installment: number }[]
  rows: { id: number; voucher_no: string; advance_date: string; amount: string; installment: string; payment_method: string; reference_no: string | null; notes: string | null; employee: { id: number; emp_code: string; name: string }; creator: { name: string } | null }[]
}

export default function Advances() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState('')
  const { data } = useQuery({ queryKey: ['advances'], queryFn: () => api.get<Data>('/hrm/advances').then((r) => r.data) })
  const del = useMutation({
    mutationFn: (id: number) => api.delete(`/hrm/advances/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['advances'] }),
    onError: (e) => setError(errorMessage(e)),
  })

  return (
    <>
      <PageHeader title="Advances & loans" subtitle="Given to staff and recovered in monthly installments through payroll"
        actions={canPayHr(user?.role) && <button className="btn-primary btn" onClick={() => setAdding(true)}><Plus size={16} /> Give advance</button>} />
      <Alert>{error}</Alert>
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-3">
        <Stat label="Total outstanding" value={money(data?.total_outstanding)} />
        <Stat label="Staff with balance" value={data?.outstanding.filter((o) => o.outstanding > 0).length ?? '—'} />
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card overflow-x-auto">
          <h3 className="px-4 pt-3 text-sm font-semibold">Outstanding by employee</h3>
          <table className="table">
            <thead><tr><th>Employee</th><th className="text-right">Balance</th><th className="text-right">Next cut</th></tr></thead>
            <tbody>
              {data?.outstanding.map((o) => (
                <tr key={o.employee.id}>
                  <td><Link className="text-brand-700" to={`/app/hrm/employees/${o.employee.id}`}>{o.employee.name}</Link></td>
                  <td className="text-right font-medium">{money(o.outstanding)}</td><td className="text-right">{money(o.installment)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data && data.outstanding.length === 0 && <Empty />}
        </div>
        <div className="card overflow-x-auto lg:col-span-2">
          <h3 className="px-4 pt-3 text-sm font-semibold">Advances given</h3>
          <table className="table">
            <thead><tr><th>Voucher</th><th>Date</th><th>Employee</th><th className="text-right">Amount</th><th className="text-right">Monthly cut</th><th>Paid by</th><th /></tr></thead>
            <tbody>
              {data?.rows.map((r) => (
                <tr key={r.id}>
                  <td className="font-mono text-xs">{r.voucher_no}</td><td>{r.advance_date}</td>
                  <td>{r.employee.name}<div className="text-xs text-slate-500">{r.notes}</div></td>
                  <td className="text-right">{money(r.amount)}</td><td className="text-right">{money(r.installment)}</td>
                  <td className="text-xs">{r.payment_method}{r.reference_no ? ` · ${r.reference_no}` : ''}<div className="text-slate-500">{r.creator?.name}</div></td>
                  <td>{user?.role === 'hospital_admin' && <button className="p-1 text-slate-400 hover:text-red-600" onClick={() => window.confirm('Delete this advance?') && del.mutate(r.id)} aria-label="Delete"><Trash2 size={14} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {data && data.rows.length === 0 && <Empty />}
        </div>
      </div>
      {adding && <AdvanceForm onClose={() => setAdding(false)} />}
    </>
  )
}

function AdvanceForm({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({ employee_id: '', amount: '', installment: '', advance_date: today(), payment_method: 'cash', reference_no: '', notes: '' })
  const [error, setError] = useState('')
  const employees = useQuery({ queryKey: ['employees', '', 'active', ''], queryFn: () => api.get<Employee[]>('/hrm/employees').then((r) => r.data) })
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })
  const save = useMutation({
    mutationFn: () => api.post('/hrm/advances', { ...f, employee_id: Number(f.employee_id), amount: Number(f.amount), installment: Number(f.installment || f.amount), reference_no: f.reference_no || null, notes: f.notes || null }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['advances'] }); qc.invalidateQueries({ queryKey: ['employee'] }); onClose() },
    onError: (e) => setError(errorMessage(e)),
  })
  const months = Number(f.amount) && Number(f.installment) ? Math.ceil(Number(f.amount) / Number(f.installment)) : 1
  return (
    <Modal open title="Give advance / loan" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Employee *" className="col-span-2">
          <select className="input" value={f.employee_id} onChange={set('employee_id')}>
            <option value="">Select…</option>
            {employees.data?.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.emp_code})</option>)}
          </select>
        </Field>
        <Field label="Amount *"><input className="input" type="number" min={1} value={f.amount} onChange={set('amount')} /></Field>
        <Field label="Monthly installment"><input className="input" type="number" min={1} placeholder="Full in next salary" value={f.installment} onChange={set('installment')} /></Field>
        <Field label="Date"><input className="input" type="date" max={today()} value={f.advance_date} onChange={set('advance_date')} /></Field>
        <Field label="Method">
          <select className="input" value={f.payment_method} onChange={set('payment_method')}>
            <option value="cash">Cash</option><option value="bank">Bank</option><option value="online">Online</option><option value="card">Card</option>
          </select>
        </Field>
        {f.payment_method !== 'cash' && <Field label="Reference *" className="col-span-2"><input className="input" value={f.reference_no} onChange={set('reference_no')} /></Field>}
        <Field label="Notes" className="col-span-2"><input className="input" value={f.notes} onChange={set('notes')} /></Field>
      </div>
      <p className="mt-2 text-sm text-slate-600">Recovered in about {months} salary(ies).</p>
      <div className="mt-2"><Alert>{error}</Alert></div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Cancel</button>
        <button className="btn-primary btn" disabled={!f.employee_id || !(Number(f.amount) > 0) || save.isPending} onClick={() => { setError(''); save.mutate() }}>Save</button>
      </div>
    </Modal>
  )
}
