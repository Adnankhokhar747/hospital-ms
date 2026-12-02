import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCheck, Download, Printer, Save } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link } from 'react-router'
import { Alert, Empty, PageHeader } from '../../components/ui'
import { api, errorMessage, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { downloadCsv } from '../../lib/csv'
import { attendanceCodes, canManageHr, monthLabel, thisMonth } from '../../lib/hrm'
import { useHrMeta } from './Employees'
import { printDoc } from '../../lib/print'

type DayData = {
  date: string
  holiday: { name: string } | null
  rows: { employee: { id: number; emp_code: string; name: string; designation: string | null; duty_start: string | null; department?: { name: string } | null }; attendance: { status: string; check_in: string | null; check_out: string | null; note: string | null; leave_request_id: number | null } | null }[]
}
type Edit = { status: string; check_in: string; check_out: string; note: string; locked: boolean }

const markable = ['present', 'late', 'half_day', 'absent', 'off'] as const

export default function Attendance() {
  const [tab, setTab] = useState<'day' | 'sheet'>('day')
  return (
    <>
      <PageHeader title="Attendance" subtitle="Late is set automatically when check-in is after duty start + grace time" />
      <div className="mb-4 flex gap-2 print:hidden">
        <button className={tab === 'day' ? 'btn-primary btn' : 'btn-light btn'} onClick={() => setTab('day')}>Daily marking</button>
        <button className={tab === 'sheet' ? 'btn-primary btn' : 'btn-light btn'} onClick={() => setTab('sheet')}>Monthly sheet</button>
      </div>
      {tab === 'day' ? <DailyMarking /> : <MonthlySheet />}
    </>
  )
}

function DailyMarking() {
  const { user } = useAuth()
  const canEdit = canManageHr(user?.role)
  const qc = useQueryClient()
  const meta = useHrMeta()
  const [date, setDate] = useState(today())
  const [dept, setDept] = useState('')
  const [edits, setEdits] = useState<Record<number, Edit>>({})
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  const { data } = useQuery({
    queryKey: ['attendance-day', date, dept],
    queryFn: () => api.get<DayData>('/hrm/attendance', { params: { date, department_id: dept || undefined } }).then((r) => r.data),
  })

  useEffect(() => {
    if (!data) return
    const next: Record<number, Edit> = {}
    for (const r of data.rows) {
      next[r.employee.id] = {
        status: r.attendance?.status ?? '', check_in: r.attendance?.check_in ?? '', check_out: r.attendance?.check_out ?? '',
        note: r.attendance?.note ?? '', locked: !!r.attendance?.leave_request_id,
      }
    }
    setEdits(next)
    setMsg(null)
  }, [data])

  const set = (id: number, patch: Partial<Edit>) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }))
  const allPresent = () => setEdits((e) => Object.fromEntries(Object.entries(e).map(([k, v]) => [k, v.locked || v.status ? v : { ...v, status: 'present' }])))

  const save = useMutation({
    mutationFn: () => api.post<{ saved: number; skipped: string[] }>('/hrm/attendance', {
      date,
      rows: Object.entries(edits).filter(([, v]) => !v.locked).map(([id, v]) => ({
        employee_id: Number(id), status: v.status || null, check_in: v.check_in || null, check_out: v.check_out || null, note: v.note || null,
      })),
    }).then((r) => r.data),
    onSuccess: (r) => {
      setMsg({ tone: 'success', text: `Saved ${r.saved} record(s).${r.skipped.length ? ` Skipped: ${r.skipped.join(', ')}` : ''}` })
      qc.invalidateQueries({ queryKey: ['attendance-day'] }); qc.invalidateQueries({ queryKey: ['attendance-sheet'] }); qc.invalidateQueries({ queryKey: ['hrm-dashboard'] })
    },
    onError: (e) => setMsg({ tone: 'error', text: errorMessage(e) }),
  })

  const counts = Object.values(edits).reduce<Record<string, number>>((a, v) => { const k = v.locked ? 'leave' : v.status || 'unmarked'; a[k] = (a[k] ?? 0) + 1; return a }, {})

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="date" className="input w-auto" max={today()} value={date} onChange={(e) => setDate(e.target.value)} />
        <select className="input w-auto" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">All departments</option>
          {meta.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        {canEdit && <button className="btn-light btn" onClick={allPresent}><CheckCheck size={15} /> Mark unmarked as present</button>}
        <div className="ml-auto flex flex-wrap gap-2 text-xs">
          {Object.entries(counts).map(([k, v]) => <span key={k} className={`rounded px-2 py-1 ${attendanceCodes[k]?.cls ?? 'bg-slate-100'}`}>{attendanceCodes[k]?.label ?? k}: {v}</span>)}
        </div>
      </div>
      {data?.holiday && <div className="mb-3"><Alert tone="info">{date} is a holiday: {data.holiday.name}. Unmarked staff are paid for this day.</Alert></div>}
      {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Employee</th><th>Duty</th><th>Status</th><th>Check in</th><th>Check out</th><th>Note</th></tr></thead>
          <tbody>
            {data?.rows.map((r) => {
              const v = edits[r.employee.id]
              if (!v) return null
              return (
                <tr key={r.employee.id}>
                  <td><Link className="font-medium text-brand-700" to={`/app/hrm/employees/${r.employee.id}`}>{r.employee.name}</Link><div className="text-xs text-slate-500">{r.employee.emp_code} · {r.employee.designation}</div></td>
                  <td className="text-xs">{r.employee.duty_start ?? '—'}</td>
                  <td>
                    {v.locked ? <span className={`rounded px-2 py-1 text-xs ${attendanceCodes.leave.cls}`}>On leave{v.note ? ` · ${v.note}` : ''}</span> : (
                      <div className="flex flex-wrap gap-1">
                        {markable.map((s) => (
                          <button key={s} disabled={!canEdit} onClick={() => set(r.employee.id, { status: v.status === s ? '' : s })}
                            className={`rounded px-2 py-1 text-xs font-medium ${v.status === s ? attendanceCodes[s].cls + ' ring-1 ring-current' : 'bg-slate-50 text-slate-500 hover:bg-slate-100'}`}>
                            {attendanceCodes[s].label}
                          </button>
                        ))}
                      </div>
                    )}
                  </td>
                  <td><input className="input w-28 py-1" type="time" disabled={!canEdit || v.locked} value={v.check_in} onChange={(e) => set(r.employee.id, { check_in: e.target.value, status: v.status || 'present' })} /></td>
                  <td><input className="input w-28 py-1" type="time" disabled={!canEdit || v.locked} value={v.check_out} onChange={(e) => set(r.employee.id, { check_out: e.target.value })} /></td>
                  <td><input className="input py-1" disabled={!canEdit || v.locked} value={v.locked ? '' : v.note} onChange={(e) => set(r.employee.id, { note: e.target.value })} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {data && data.rows.length === 0 && <Empty>No employees working on this date.</Empty>}
      </div>
      {canEdit && data && data.rows.length > 0 && (
        <div className="mt-4 flex justify-end">
          <button className="btn-primary btn" disabled={save.isPending} onClick={() => save.mutate()}><Save size={15} /> Save attendance</button>
        </div>
      )}
    </>
  )
}

type Sheet = {
  month: string; days: number; holidays: { date: string; name: string }[]
  rows: { employee: { id: number; emp_code: string; name: string; designation: string | null; department: string | null }; marks: Record<string, string> | []; summary: { present_days: number; late_days: number; half_days: number; absent_days: number; paid_leave_days: number; unpaid_leave_days: number; off_days: number; holidays: number; unmarked_days: number; not_employed_days: number } }[]
}

function MonthlySheet() {
  const meta = useHrMeta()
  const [month, setMonth] = useState(thisMonth())
  const [dept, setDept] = useState('')
  const { data } = useQuery({
    queryKey: ['attendance-sheet', month, dept],
    queryFn: () => api.get<Sheet>('/hrm/attendance/sheet', { params: { month, department_id: dept || undefined } }).then((r) => r.data),
  })
  const days = Array.from({ length: data?.days ?? 0 }, (_, i) => i + 1)
  const holidayDays = new Set((data?.holidays ?? []).map((h) => Number(h.date.slice(8, 10))))
  const isSunday = (d: number) => new Date(`${month}-${String(d).padStart(2, '0')}T00:00:00`).getDay() === 0
  const mark = (marks: Record<string, string> | [], d: number) => (Array.isArray(marks) ? undefined : marks[String(d)])

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <input type="month" className="input w-auto" value={month} onChange={(e) => setMonth(e.target.value)} />
        <select className="input w-auto" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">All departments</option>
          {meta.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <button className="btn-light btn" onClick={() => printDoc('page', { landscape: true })}><Printer size={15} /> Print</button>
        {data && <button className="btn-light btn" onClick={() => downloadCsv(`attendance-${month}`, ['Code', 'Name', ...days.map(String), 'Present', 'Late', 'Half', 'Absent', 'Paid leave', 'Unpaid leave'],
          data.rows.map((r) => [r.employee.emp_code, r.employee.name, ...days.map((d) => attendanceCodes[mark(r.marks, d) ?? '']?.short ?? ''), r.summary.present_days, r.summary.late_days, r.summary.half_days, r.summary.absent_days, r.summary.paid_leave_days, r.summary.unpaid_leave_days]))}>
          <Download size={15} /> CSV
        </button>}
        <div className="ml-auto flex flex-wrap gap-1 text-[11px]">
          {Object.entries(attendanceCodes).map(([k, v]) => <span key={k} className={`rounded px-1.5 py-0.5 ${v.cls}`}>{v.short} = {v.label}</span>)}
        </div>
      </div>
      <div className="card print-area overflow-x-auto">
        <div className="px-3 pt-3 text-sm font-semibold">Attendance sheet — {monthLabel(month)}</div>
        <table className="w-full border-collapse text-[11px]">
          <thead>
            <tr className="bg-slate-50">
              <th className="sticky left-0 bg-slate-50 px-2 py-1 text-left">Employee</th>
              {days.map((d) => <th key={d} className={`w-6 px-0.5 py-1 text-center ${isSunday(d) ? 'text-red-500' : ''} ${holidayDays.has(d) ? 'bg-sky-50' : ''}`}>{d}</th>)}
              <th className="px-1">P</th><th className="px-1">L</th><th className="px-1">H</th><th className="px-1">A</th><th className="px-1">LV</th>
            </tr>
          </thead>
          <tbody>
            {data?.rows.map((r) => (
              <tr key={r.employee.id} className="border-t border-slate-100">
                <td className="sticky left-0 whitespace-nowrap bg-white px-2 py-1"><span className="font-medium">{r.employee.name}</span> <span className="text-slate-400">{r.employee.emp_code}</span></td>
                {days.map((d) => {
                  const m = mark(r.marks, d)
                  const c = m ? attendanceCodes[m] : undefined
                  return <td key={d} className={`px-0.5 py-1 text-center ${holidayDays.has(d) && !m ? 'bg-sky-50' : ''}`}>{c ? <span className={`block rounded ${c.cls}`}>{c.short}</span> : <span className="text-slate-300">·</span>}</td>
                })}
                <td className="px-1 text-center font-medium">{r.summary.present_days}</td>
                <td className="px-1 text-center">{r.summary.late_days}</td>
                <td className="px-1 text-center">{r.summary.half_days}</td>
                <td className="px-1 text-center text-red-600">{r.summary.absent_days}</td>
                <td className="px-1 text-center">{r.summary.paid_leave_days + r.summary.unpaid_leave_days}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.rows.length === 0 && <Empty />}
        <p className="p-3 text-xs text-slate-500">P counts present + late days. Unmarked working days are paid in payroll (treated as present); blue columns are holidays.</p>
      </div>
    </>
  )
}
