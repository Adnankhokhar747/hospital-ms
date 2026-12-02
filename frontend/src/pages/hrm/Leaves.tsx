import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Plus, X } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Alert, Badge, Empty, Field, Modal, PageHeader } from '../../components/ui'
import { api, errorMessage, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { canManageHr, type Employee, type LeaveBalance, type LeaveRequest, type LeaveType } from '../../lib/hrm'

export default function Leaves() {
  const { user } = useAuth()
  const canEdit = canManageHr(user?.role)
  const qc = useQueryClient()
  const [status, setStatus] = useState('pending')
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const [applying, setApplying] = useState(false)
  const [error, setError] = useState('')

  const { data, isSuccess } = useQuery({
    queryKey: ['leaves', status, year],
    queryFn: () => api.get<LeaveRequest[]>('/hrm/leaves', { params: { status: status || undefined, year } }).then((r) => r.data),
  })

  const act = useMutation({
    mutationFn: ({ id, action, force }: { id: number; action: 'approve' | 'reject' | 'cancel'; force?: boolean }) =>
      api.post(`/hrm/leaves/${id}/${action}`, { force }),
    onSuccess: () => { setError(''); for (const k of ['leaves', 'attendance-day', 'attendance-sheet', 'employee', 'hrm-dashboard']) qc.invalidateQueries({ queryKey: [k] }) },
    onError: (e, v) => {
      const m = errorMessage(e)
      if (v.action === 'approve' && !v.force && m.includes('quota') && window.confirm(`${m}\n\nApprove anyway?`)) act.mutate({ ...v, force: true })
      else setError(m)
    },
  })

  return (
    <>
      <PageHeader title="Leave management" subtitle="Approved leave is marked in attendance automatically; unpaid leave is deducted in payroll"
        actions={canEdit && <button className="btn-primary btn" onClick={() => setApplying(true)}><Plus size={16} /> New leave</button>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        {['pending', 'approved', 'rejected', 'cancelled', ''].map((s) => (
          <button key={s} className={status === s ? 'btn-primary btn' : 'btn-light btn'} onClick={() => setStatus(s)}>{s ? s[0].toUpperCase() + s.slice(1) : 'All'}</button>
        ))}
        <select className="input ml-auto w-auto" value={year} onChange={(e) => setYear(e.target.value)}>
          {[0, 1, 2].map((i) => { const y = String(new Date().getFullYear() - i); return <option key={y}>{y}</option> })}
        </select>
      </div>
      <div className="mb-3"><Alert>{error}</Alert></div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Employee</th><th>Type</th><th>From</th><th>To</th><th className="text-right">Days</th><th>Reason</th><th>Status</th><th /></tr></thead>
          <tbody>
            {data?.map((l) => (
              <tr key={l.id}>
                <td><Link className="font-medium text-brand-700" to={`/app/hrm/employees/${l.employee_id}`}>{l.employee?.name}</Link><div className="text-xs text-slate-500">{l.employee?.emp_code} · {l.employee?.designation}</div></td>
                <td>{l.leave_type?.name}{l.leave_type?.is_paid === false && <span className="text-xs text-red-500"> unpaid</span>}</td>
                <td>{l.from_date}</td><td>{l.to_date}</td><td className="text-right">{l.days}</td>
                <td className="text-sm">{l.reason}{l.decision_note && <div className="text-xs text-slate-500">Note: {l.decision_note}</div>}</td>
                <td><Badge value={l.status} />{l.decider && <div className="text-[11px] text-slate-500">by {l.decider.name}</div>}</td>
                <td className="whitespace-nowrap text-right">
                  {canEdit && l.status === 'pending' && <>
                    <button className="btn-primary btn mr-1 px-2 py-1 text-xs" disabled={act.isPending} onClick={() => act.mutate({ id: l.id, action: 'approve' })}><Check size={13} /> Approve</button>
                    <button className="btn-light btn px-2 py-1 text-xs" disabled={act.isPending} onClick={() => act.mutate({ id: l.id, action: 'reject' })}><X size={13} /> Reject</button>
                  </>}
                  {canEdit && l.status === 'approved' && (
                    <button className="btn-light btn px-2 py-1 text-xs" disabled={act.isPending} onClick={() => window.confirm('Cancel this approved leave? Its attendance marks will be removed.') && act.mutate({ id: l.id, action: 'cancel' })}>Cancel</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isSuccess && data.length === 0 && <Empty />}
      </div>
      {applying && <LeaveForm onClose={() => setApplying(false)} />}
    </>
  )
}

function LeaveForm({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const [employeeId, setEmployeeId] = useState('')
  const [typeId, setTypeId] = useState('')
  const [from, setFrom] = useState(today())
  const [to, setTo] = useState(today())
  const [reason, setReason] = useState('')
  const [approve, setApprove] = useState(true)
  const [force, setForce] = useState(false)
  const [error, setError] = useState('')

  const employees = useQuery({ queryKey: ['employees', '', 'active', ''], queryFn: () => api.get<Employee[]>('/hrm/employees').then((r) => r.data) })
  const setup = useQuery({ queryKey: ['hrm-setup'], queryFn: () => api.get<{ leave_types: LeaveType[] }>('/hrm/setup').then((r) => r.data) })
  const balance = useQuery({
    queryKey: ['leave-balance', employeeId, from.slice(0, 4)],
    queryFn: () => api.get<LeaveBalance[]>(`/hrm/employees/${employeeId}/leave-balance`, { params: { year: from.slice(0, 4) } }).then((r) => r.data),
    enabled: !!employeeId,
  })
  const days = from && to && to >= from ? Math.round((new Date(to).getTime() - new Date(from).getTime()) / 86400000) + 1 : 0

  const save = useMutation({
    mutationFn: () => api.post('/hrm/leaves', { employee_id: Number(employeeId), leave_type_id: Number(typeId), from_date: from, to_date: to, reason: reason || null, approve, force }),
    onSuccess: () => { for (const k of ['leaves', 'attendance-day', 'attendance-sheet', 'employee', 'hrm-dashboard']) qc.invalidateQueries({ queryKey: [k] }); onClose() },
    onError: (e) => setError(errorMessage(e)),
  })

  return (
    <Modal open title="New leave" onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Employee *" className="col-span-2">
          <select className="input" value={employeeId} onChange={(e) => setEmployeeId(e.target.value)}>
            <option value="">Select…</option>
            {employees.data?.map((e) => <option key={e.id} value={e.id}>{e.name} ({e.emp_code})</option>)}
          </select>
        </Field>
        <Field label="Leave type *" className="col-span-2">
          <select className="input" value={typeId} onChange={(e) => setTypeId(e.target.value)}>
            <option value="">Select…</option>
            {setup.data?.leave_types.filter((t) => t.is_active).map((t) => {
              const b = balance.data?.find((x) => x.leave_type_id === t.id)
              return <option key={t.id} value={t.id}>{t.name}{!t.is_paid ? ' (unpaid)' : ''}{b && b.remaining !== null ? ` — ${b.remaining} left` : ''}</option>
            })}
          </select>
        </Field>
        <Field label="From"><input className="input" type="date" value={from} onChange={(e) => { setFrom(e.target.value); if (to < e.target.value) setTo(e.target.value) }} /></Field>
        <Field label="To"><input className="input" type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} /></Field>
        <Field label="Reason" className="col-span-2"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
        <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={approve} onChange={(e) => setApprove(e.target.checked)} /> Approve now (marks attendance as leave)</label>
        {approve && <label className="col-span-2 flex items-center gap-2 text-sm"><input type="checkbox" checked={force} onChange={(e) => setForce(e.target.checked)} /> Allow even if the yearly quota is exceeded</label>}
      </div>
      <p className="mt-2 text-sm text-slate-600">{days} day(s)</p>
      <div className="mt-2"><Alert>{error}</Alert></div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Cancel</button>
        <button className="btn-primary btn" disabled={!employeeId || !typeId || days < 1 || save.isPending} onClick={() => { setError(''); save.mutate() }}>Save</button>
      </div>
    </Modal>
  )
}
