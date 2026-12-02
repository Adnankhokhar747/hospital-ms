import { useQuery } from '@tanstack/react-query'
import { Pencil } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router'
import { PayslipPrint } from '../../components/PayslipPrint'
import { Badge, Empty, PageHeader, Stat } from '../../components/ui'
import { api, money } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { attendanceCodes, canManageHr, monthLabel, type Employee, type LeaveBalance, type LeaveRequest, type Payslip } from '../../lib/hrm'
import { EmployeeForm, useHrMeta } from './Employees'

type Detail = Employee & {
  user: { name: string; email: string; role: string } | null
  doctor: { name: string } | null
  leave_balance: LeaveBalance[]
  advance_outstanding: number
  next_installment: number
  this_month: { month: string; present_days: number; late_days: number; half_days: number; absent_days: number; paid_leave_days: number; unpaid_leave_days: number; unmarked_days: number }
  recent_attendance: { id: number; date: string; status: string; check_in: string | null; check_out: string | null; note: string | null }[]
  leave_requests: LeaveRequest[]
  advances: { id: number; voucher_no: string; advance_date: string; amount: string; installment: string; payment_method: string; notes: string | null }[]
  payslips: Payslip[]
}

export default function EmployeeDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const meta = useHrMeta()
  const [editing, setEditing] = useState(false)
  const [slip, setSlip] = useState<Payslip | null>(null)
  const { data: e } = useQuery({ queryKey: ['employee', id], queryFn: () => api.get<Detail>(`/hrm/employees/${id}`).then((r) => r.data) })
  if (!e) return null
  const tm = e.this_month

  const openSlip = (s: Payslip) => api.get<Payslip>(`/hrm/payslips/${s.id}`).then((r) => setSlip(r.data))

  return (
    <>
      <PageHeader title={`${e.name} · ${e.emp_code}`} subtitle={[e.designation, e.department?.name, e.employment_type.replace('_', ' ')].filter(Boolean).join(' · ')}
        actions={canManageHr(user?.role) && meta.data && <button className="btn-light btn" onClick={() => setEditing(true)}><Pencil size={15} /> Edit</button>} />
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Status" value={<Badge value={e.status} />} hint={`Joined ${e.join_date}${e.leave_date ? ` · left ${e.leave_date}` : ''}`} />
        <Stat label="Monthly gross" value={money(e.monthly_gross)} hint={`Basic ${money(e.basic_salary)}`} />
        <Stat label="Advance outstanding" value={money(e.advance_outstanding)} hint={e.next_installment ? `Next cut ${money(e.next_installment)}` : undefined} />
        <Stat label={`${monthLabel(tm.month)}`} value={`${tm.present_days} present`} hint={`${tm.late_days} late · ${tm.absent_days} absent · ${tm.paid_leave_days + tm.unpaid_leave_days} leave`} />
        <Stat label="Duty time" value={e.duty_start ? `${e.duty_start}–${e.duty_end ?? ''}` : '—'} hint={e.user ? `Login: ${e.user.email}` : undefined} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-4">
          <h3 className="mb-2 text-sm font-semibold">Profile</h3>
          {[['Father / husband', e.father_name], ['CNIC', e.cnic], ['Phone', e.phone], ['Email', e.email], ['Gender', e.gender], ['Date of birth', e.dob],
            ['Address', e.address], ['Emergency contact', e.emergency_contact], ['Bank', [e.bank_name, e.account_no].filter(Boolean).join(' · ')], ['Doctor link', e.doctor?.name], ['Notes', e.notes]]
            .filter(([, v]) => v).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-3 border-b border-slate-100 py-1 text-sm last:border-0"><span className="text-slate-500">{k}</span><span className="text-right">{v}</span></div>
            ))}
        </div>
        <div className="card p-4">
          <h3 className="mb-2 text-sm font-semibold">Salary structure</h3>
          <div className="flex justify-between border-b border-slate-100 py-1 text-sm"><span>Basic</span><span>{money(e.basic_salary)}</span></div>
          {e.components.map((c) => (
            <div key={c.id} className="flex justify-between border-b border-slate-100 py-1 text-sm">
              <span>{c.name} <span className="text-xs text-slate-400">{c.type}</span></span>
              <span className={c.type === 'deduction' ? 'text-red-600' : ''}>{c.type === 'deduction' ? '−' : ''}{money(c.amount)}</span>
            </div>
          ))}
        </div>
        <div className="card p-4">
          <h3 className="mb-2 text-sm font-semibold">Leave balance ({new Date().getFullYear()})</h3>
          <table className="w-full text-sm">
            <thead><tr className="text-left text-xs text-slate-500"><th>Type</th><th className="text-right">Quota</th><th className="text-right">Used</th><th className="text-right">Left</th></tr></thead>
            <tbody>
              {e.leave_balance.map((b) => (
                <tr key={b.leave_type_id} className="border-t border-slate-100">
                  <td className="py-1">{b.name}{!b.is_paid && <span className="text-xs text-slate-400"> (unpaid)</span>}</td>
                  <td className="text-right">{b.quota || '—'}</td><td className="text-right">{b.used}</td>
                  <td className={`text-right font-medium ${b.remaining !== null && b.remaining < 0 ? 'text-red-600' : ''}`}>{b.remaining ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="card mt-4 overflow-x-auto">
        <h3 className="px-4 pt-3 text-sm font-semibold">Payslips</h3>
        <table className="table">
          <thead><tr><th>Month</th><th>Slip</th><th className="text-right">Gross</th><th className="text-right">Deductions</th><th className="text-right">Net</th><th>Status</th><th /></tr></thead>
          <tbody>
            {[...e.payslips].sort((a, b) => b.month.localeCompare(a.month)).map((s) => (
              <tr key={s.id}>
                <td>{monthLabel(s.month)}</td><td className="font-mono text-xs">{s.slip_no}</td>
                <td className="text-right">{money(s.gross)}</td><td className="text-right">{money(s.total_deductions)}</td><td className="text-right font-medium">{money(s.net)}</td>
                <td><Badge value={s.run?.status === 'draft' ? 'draft' : s.status} /></td>
                <td className="text-right"><button className="text-sm text-brand-700" onClick={() => openSlip(s)}>View</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {e.payslips.length === 0 && <Empty>No payroll yet.</Empty>}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-2">
        <div className="card overflow-x-auto">
          <h3 className="px-4 pt-3 text-sm font-semibold">Recent attendance</h3>
          <table className="table">
            <thead><tr><th>Date</th><th>Status</th><th>In</th><th>Out</th><th>Note</th></tr></thead>
            <tbody>
              {e.recent_attendance.map((a) => (
                <tr key={a.id}>
                  <td>{a.date}</td>
                  <td><span className={`rounded px-1.5 py-0.5 text-xs ${attendanceCodes[a.status]?.cls}`}>{attendanceCodes[a.status]?.label ?? a.status}</span></td>
                  <td>{a.check_in}</td><td>{a.check_out}</td><td className="text-xs">{a.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {e.recent_attendance.length === 0 && <Empty>No attendance marked.</Empty>}
        </div>
        <div className="space-y-4">
          <div className="card overflow-x-auto">
            <h3 className="px-4 pt-3 text-sm font-semibold">Leaves</h3>
            <table className="table">
              <thead><tr><th>Type</th><th>From</th><th>To</th><th className="text-right">Days</th><th>Status</th></tr></thead>
              <tbody>
                {e.leave_requests.map((l) => (
                  <tr key={l.id}><td>{l.leave_type?.name}</td><td>{l.from_date}</td><td>{l.to_date}</td><td className="text-right">{l.days}</td><td><Badge value={l.status} /></td></tr>
                ))}
              </tbody>
            </table>
            {e.leave_requests.length === 0 && <Empty>No leave taken.</Empty>}
          </div>
          <div className="card overflow-x-auto">
            <h3 className="px-4 pt-3 text-sm font-semibold">Advances / loans</h3>
            <table className="table">
              <thead><tr><th>Voucher</th><th>Date</th><th className="text-right">Amount</th><th className="text-right">Monthly cut</th></tr></thead>
              <tbody>
                {e.advances.map((a) => (
                  <tr key={a.id}><td className="font-mono text-xs">{a.voucher_no}</td><td>{a.advance_date}</td><td className="text-right">{money(a.amount)}</td><td className="text-right">{money(a.installment)}</td></tr>
                ))}
              </tbody>
            </table>
            {e.advances.length === 0 && <Empty>No advances.</Empty>}
          </div>
        </div>
      </div>
      {editing && meta.data && <EmployeeForm employee={e} meta={meta.data} onClose={() => setEditing(false)} />}
      {slip && <PayslipPrint slip={slip} onClose={() => setSlip(null)} />}
    </>
  )
}
