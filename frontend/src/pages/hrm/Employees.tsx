import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Alert, Badge, Empty, Field, Modal, PageHeader, UsageBar } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { downloadCsv } from '../../lib/csv'
import { canManageHr, type Component, type Employee } from '../../lib/hrm'

export type HrMeta = {
  next_code: string
  departments: { id: number; name: string }[]
  users: { id: number; name: string; role: string }[]
  doctors: { id: number; name: string }[]
  usage: { used: number; limit: number | null }
  rules: { late_grace_minutes: number; lates_per_day_deduction: number }
}

export const useHrMeta = () => useQuery({ queryKey: ['hrm-meta'], queryFn: () => api.get<HrMeta>('/hrm/meta').then((r) => r.data) })

export default function Employees() {
  const { user } = useAuth()
  const canEdit = canManageHr(user?.role)
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('active')
  const [dept, setDept] = useState('')
  const [editing, setEditing] = useState<Employee | 'new' | null>(null)
  const meta = useHrMeta()

  const { data, isSuccess } = useQuery({
    queryKey: ['employees', search, status, dept],
    queryFn: () => api.get<Employee[]>('/hrm/employees', { params: { search: search || undefined, status, department_id: dept || undefined } }).then((r) => r.data),
  })
  const rows = data ?? []

  return (
    <>
      <PageHeader title="Employees" subtitle="Staff records and salary structure"
        actions={canEdit && <button className="btn-primary btn" onClick={() => setEditing('new')}><Plus size={16} /> Add employee</button>} />
      {meta.data && <div className="card mb-4 max-w-md p-4"><UsageBar label="Active employees (plan limit)" used={meta.data.usage.used} limit={meta.data.usage.limit} /></div>}
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input className="input w-64" placeholder="Name / code / phone / CNIC" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input w-auto" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">All departments</option>
          {meta.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="active">Active</option><option value="resigned">Resigned</option><option value="terminated">Terminated</option><option value="all">All</option>
        </select>
        <button className="btn-light btn ml-auto" onClick={() => downloadCsv('employees', ['Code', 'Name', 'Department', 'Designation', 'Phone', 'CNIC', 'Joined', 'Status', 'Basic', 'Monthly gross'],
          rows.map((e) => [e.emp_code, e.name, e.department?.name, e.designation, e.phone, e.cnic, e.join_date, e.status, e.basic_salary, e.monthly_gross]))}>
          <Download size={15} /> CSV
        </button>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Code</th><th>Name</th><th>Department</th><th>Designation</th><th>Phone</th><th>Joined</th><th className="text-right">Monthly gross</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.map((e) => (
              <tr key={e.id}>
                <td className="font-mono text-xs">{e.emp_code}</td>
                <td><Link className="font-medium text-brand-700" to={`/app/hrm/employees/${e.id}`}>{e.name}</Link></td>
                <td>{e.department?.name}</td><td>{e.designation}</td><td>{e.phone}</td><td>{e.join_date}</td>
                <td className="text-right">{money(e.monthly_gross)}</td>
                <td><Badge value={e.status} /></td>
                <td className="text-right">{canEdit && <button className="p-1 text-slate-500 hover:text-brand-700" onClick={() => setEditing(e)} aria-label="Edit"><Pencil size={15} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {isSuccess && rows.length === 0 && <Empty />}
      </div>
      {editing && meta.data && <EmployeeForm employee={editing === 'new' ? null : editing} meta={meta.data} onClose={() => setEditing(null)} />}
    </>
  )
}

const blankComponents: Component[] = [
  { name: 'House Rent', type: 'allowance', amount: '' },
  { name: 'Medical', type: 'allowance', amount: '' },
]

export function EmployeeForm({ employee, meta, onClose }: { employee: Employee | null; meta: HrMeta; onClose: () => void }) {
  const qc = useQueryClient()
  const s = (v: string | number | null | undefined) => (v === null || v === undefined ? '' : String(v))
  const [f, setF] = useState({
    emp_code: s(employee?.emp_code ?? meta.next_code), name: s(employee?.name), father_name: s(employee?.father_name), cnic: s(employee?.cnic),
    phone: s(employee?.phone), email: s(employee?.email), address: s(employee?.address), gender: s(employee?.gender), dob: s(employee?.dob),
    department_id: s(employee?.department_id), designation: s(employee?.designation), employment_type: employee?.employment_type ?? 'permanent',
    join_date: employee?.join_date ?? today(), leave_date: s(employee?.leave_date), status: employee?.status ?? 'active',
    user_id: s(employee?.user_id), doctor_id: s(employee?.doctor_id), basic_salary: s(employee?.basic_salary),
    duty_start: s(employee?.duty_start), duty_end: s(employee?.duty_end), bank_name: s(employee?.bank_name), account_no: s(employee?.account_no),
    emergency_contact: s(employee?.emergency_contact), notes: s(employee?.notes),
  })
  const [components, setComponents] = useState<Component[]>(employee ? employee.components.map((c) => ({ ...c, amount: String(Number(c.amount)) })) : blankComponents)
  const [error, setError] = useState('')
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  const allow = components.filter((c) => c.type === 'allowance').reduce((a, c) => a + Number(c.amount || 0), 0)
  const ded = components.filter((c) => c.type === 'deduction').reduce((a, c) => a + Number(c.amount || 0), 0)

  const save = useMutation({
    mutationFn: () => {
      const payload: Record<string, unknown> = { ...f }
      for (const [k, v] of Object.entries(payload)) if (v === '') payload[k] = null
      payload.basic_salary = Number(f.basic_salary || 0)
      payload.components = components.filter((c) => c.name.trim() && Number(c.amount) > 0).map((c) => ({ name: c.name.trim(), type: c.type, amount: Number(c.amount) }))
      return employee ? api.put(`/hrm/employees/${employee.id}`, payload) : api.post('/hrm/employees', payload)
    },
    onSuccess: () => {
      for (const k of ['employees', 'employee', 'hrm-meta', 'hrm-dashboard']) qc.invalidateQueries({ queryKey: [k] })
      onClose()
    },
    onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }

  return (
    <Modal open wide title={employee ? `Edit ${employee.name}` : 'Add employee'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Code"><input className="input" value={f.emp_code} onChange={set('emp_code')} /></Field>
          <Field label="Full name *" className="sm:col-span-2"><input className="input" required value={f.name} onChange={set('name')} autoFocus /></Field>
          <Field label="Father / husband name"><input className="input" value={f.father_name} onChange={set('father_name')} /></Field>
          <Field label="CNIC"><input className="input" placeholder="35202-1234567-1" value={f.cnic} onChange={set('cnic')} /></Field>
          <Field label="Phone"><input className="input" value={f.phone} onChange={set('phone')} /></Field>
          <Field label="Gender">
            <select className="input" value={f.gender} onChange={set('gender')}><option value="">—</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option></select>
          </Field>
          <Field label="Date of birth"><input className="input" type="date" value={f.dob} onChange={set('dob')} /></Field>
          <Field label="Email"><input className="input" type="email" value={f.email} onChange={set('email')} /></Field>
          <Field label="Address" className="sm:col-span-2"><input className="input" value={f.address} onChange={set('address')} /></Field>
          <Field label="Emergency contact"><input className="input" value={f.emergency_contact} onChange={set('emergency_contact')} /></Field>
        </div>

        <div className="grid gap-3 border-t border-slate-200 pt-4 sm:grid-cols-4">
          <Field label="Department">
            <select className="input" value={f.department_id} onChange={set('department_id')}>
              <option value="">—</option>{meta.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Designation"><input className="input" value={f.designation} onChange={set('designation')} /></Field>
          <Field label="Employment type">
            <select className="input" value={f.employment_type} onChange={set('employment_type')}>
              <option value="permanent">Permanent</option><option value="contract">Contract</option><option value="probation">Probation</option><option value="part_time">Part time</option>
            </select>
          </Field>
          <Field label="Joining date *"><input className="input" type="date" required value={f.join_date} onChange={set('join_date')} /></Field>
          <Field label="Duty start"><input className="input" type="time" value={f.duty_start} onChange={set('duty_start')} /></Field>
          <Field label="Duty end"><input className="input" type="time" value={f.duty_end} onChange={set('duty_end')} /></Field>
          <Field label="Status">
            <select className="input" value={f.status} onChange={set('status')}>
              <option value="active">Active</option><option value="resigned">Resigned</option><option value="terminated">Terminated</option>
            </select>
          </Field>
          {f.status !== 'active' && <Field label="Leaving date *"><input className="input" type="date" value={f.leave_date} onChange={set('leave_date')} /></Field>}
          <Field label="Linked login (optional)">
            <select className="input" value={f.user_id} onChange={set('user_id')}>
              <option value="">—</option>{meta.users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role})</option>)}
            </select>
          </Field>
          <Field label="Salaried doctor (optional)">
            <select className="input" value={f.doctor_id} onChange={set('doctor_id')}>
              <option value="">—</option>{meta.doctors.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
        </div>

        <div className="border-t border-slate-200 pt-4">
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Basic salary (monthly) *"><input className="input" type="number" min={0} required value={f.basic_salary} onChange={set('basic_salary')} /></Field>
            <Field label="Bank name"><input className="input" value={f.bank_name} onChange={set('bank_name')} /></Field>
            <Field label="Account / IBAN"><input className="input" value={f.account_no} onChange={set('account_no')} /></Field>
          </div>
          <div className="mt-3 text-sm font-medium">Fixed monthly allowances & deductions</div>
          <div className="mt-2 space-y-2">
            {components.map((c, i) => (
              <div key={i} className="flex gap-2">
                <select className="input w-36" value={c.type} onChange={(e) => setComponents(components.map((x, j) => (j === i ? { ...x, type: e.target.value as Component['type'] } : x)))}>
                  <option value="allowance">Allowance</option><option value="deduction">Deduction</option>
                </select>
                <input className="input" placeholder="Name (e.g. House Rent, EOBI, Tax)" value={c.name} onChange={(e) => setComponents(components.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                <input className="input w-32" type="number" min={0} placeholder="Amount" value={c.amount} onChange={(e) => setComponents(components.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
                <button type="button" className="p-2 text-slate-400 hover:text-red-600" onClick={() => setComponents(components.filter((_, j) => j !== i))} aria-label="Remove"><Trash2 size={15} /></button>
              </div>
            ))}
            <button type="button" className="btn-light btn py-1 text-xs" onClick={() => setComponents([...components, { name: '', type: 'allowance', amount: '' }])}><Plus size={13} /> Add line</button>
          </div>
          <div className="mt-3 flex flex-wrap gap-6 rounded-md bg-slate-50 p-3 text-sm">
            <span>Gross <b>Rs {money(Number(f.basic_salary || 0) + allow)}</b></span>
            <span>Fixed deductions <b>Rs {money(ded)}</b></span>
            <span>Net (full attendance) <b>Rs {money(Number(f.basic_salary || 0) + allow - ded)}</b></span>
          </div>
        </div>
        <Field label="Notes"><input className="input" value={f.notes} onChange={set('notes')} /></Field>
        <Alert>{error}</Alert>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Modal>
  )
}
