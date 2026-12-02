import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Alert, Empty, PageHeader } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { canManageHr, type LeaveType } from '../../lib/hrm'

type Setup = {
  departments: { id: number; name: string; employees_count: number }[]
  leave_types: LeaveType[]
  holidays: { id: number; date: string; name: string }[]
}

export default function HrSetup() {
  const { user } = useAuth()
  const canEdit = canManageHr(user?.role)
  const qc = useQueryClient()
  const [error, setError] = useState('')
  const [dept, setDept] = useState('')
  const [lt, setLt] = useState({ name: '', days_per_year: '', is_paid: true })
  const [hol, setHol] = useState({ date: '', name: '' })

  const { data } = useQuery({ queryKey: ['hrm-setup'], queryFn: () => api.get<Setup>('/hrm/setup').then((r) => r.data) })
  const run = useMutation({
    mutationFn: (fn: () => Promise<unknown>) => fn(),
    onSuccess: () => { setError(''); for (const k of ['hrm-setup', 'hrm-meta', 'attendance-day', 'attendance-sheet']) qc.invalidateQueries({ queryKey: [k] }) },
    onError: (e) => setError(errorMessage(e)),
  })

  if (!data) return null
  const empty = data.departments.length === 0 && data.leave_types.length === 0

  return (
    <>
      <PageHeader title="HR setup" subtitle="Departments, leave types and holidays"
        actions={canEdit && empty && <button className="btn-primary btn" onClick={() => run.mutate(() => api.post('/hrm/setup/defaults'))}>Load standard setup</button>} />
      <div className="mb-3"><Alert>{error}</Alert></div>
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold">Departments</h3>
          {canEdit && (
            <form className="mb-3 flex gap-2" onSubmit={(e) => { e.preventDefault(); if (dept.trim()) run.mutate(() => api.post('/hrm/departments', { name: dept.trim() }).then(() => setDept(''))) }}>
              <input className="input" placeholder="New department" value={dept} onChange={(e) => setDept(e.target.value)} />
              <button className="btn-primary btn" aria-label="Add"><Plus size={15} /></button>
            </form>
          )}
          {data.departments.map((d) => (
            <div key={d.id} className="flex items-center justify-between border-b border-slate-100 py-1.5 text-sm last:border-0">
              <span>{d.name} <span className="text-xs text-slate-400">{d.employees_count} staff</span></span>
              {canEdit && <button className="p-1 text-slate-400 hover:text-red-600" onClick={() => run.mutate(() => api.delete(`/hrm/departments/${d.id}`))} aria-label="Delete"><Trash2 size={14} /></button>}
            </div>
          ))}
          {data.departments.length === 0 && <Empty />}
        </div>

        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold">Leave types (yearly quota)</h3>
          {canEdit && (
            <form className="mb-3 grid grid-cols-6 gap-2" onSubmit={(e) => {
              e.preventDefault()
              if (lt.name.trim()) run.mutate(() => api.post('/hrm/leave-types', { name: lt.name.trim(), days_per_year: Number(lt.days_per_year || 0), is_paid: lt.is_paid }).then(() => setLt({ name: '', days_per_year: '', is_paid: true })))
            }}>
              <input className="input col-span-3" placeholder="Name" value={lt.name} onChange={(e) => setLt({ ...lt, name: e.target.value })} />
              <input className="input col-span-2" type="number" min={0} placeholder="Days" value={lt.days_per_year} onChange={(e) => setLt({ ...lt, days_per_year: e.target.value })} />
              <button className="btn-primary btn" aria-label="Add"><Plus size={15} /></button>
              <label className="col-span-6 flex items-center gap-2 text-xs"><input type="checkbox" checked={lt.is_paid} onChange={(e) => setLt({ ...lt, is_paid: e.target.checked })} /> Paid leave</label>
            </form>
          )}
          {data.leave_types.map((t) => (
            <div key={t.id} className={`flex items-center justify-between border-b border-slate-100 py-1.5 text-sm last:border-0 ${t.is_active ? '' : 'opacity-50'}`}>
              <span>{t.name} <span className="text-xs text-slate-500">{t.days_per_year ? `${t.days_per_year} days/yr` : 'no quota'} · {t.is_paid ? 'paid' : 'unpaid'}</span></span>
              {canEdit && t.is_active && <button className="p-1 text-slate-400 hover:text-red-600" onClick={() => run.mutate(() => api.delete(`/hrm/leave-types/${t.id}`))} aria-label="Delete"><Trash2 size={14} /></button>}
            </div>
          ))}
          {data.leave_types.length === 0 && <Empty />}
        </div>

        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold">Holidays ({new Date().getFullYear()})</h3>
          {canEdit && (
            <form className="mb-3 grid grid-cols-6 gap-2" onSubmit={(e) => {
              e.preventDefault()
              if (hol.date && hol.name.trim()) run.mutate(() => api.post('/hrm/holidays', { date: hol.date, name: hol.name.trim() }).then(() => setHol({ date: '', name: '' })))
            }}>
              <input className="input col-span-2" type="date" value={hol.date} onChange={(e) => setHol({ ...hol, date: e.target.value })} />
              <input className="input col-span-3" placeholder="e.g. Eid ul Fitr" value={hol.name} onChange={(e) => setHol({ ...hol, name: e.target.value })} />
              <button className="btn-primary btn" aria-label="Add"><Plus size={15} /></button>
            </form>
          )}
          {data.holidays.map((h) => (
            <div key={h.id} className="flex items-center justify-between border-b border-slate-100 py-1.5 text-sm last:border-0">
              <span>{h.date} · {h.name}</span>
              {canEdit && <button className="p-1 text-slate-400 hover:text-red-600" onClick={() => run.mutate(() => api.delete(`/hrm/holidays/${h.id}`))} aria-label="Delete"><Trash2 size={14} /></button>}
            </div>
          ))}
          {data.holidays.length === 0 && <Empty>No holidays added.</Empty>}
          <p className="mt-2 text-xs text-slate-500">Unmarked staff are paid on holidays. Staff on duty can still be marked present.</p>
        </div>
      </div>
    </>
  )
}
