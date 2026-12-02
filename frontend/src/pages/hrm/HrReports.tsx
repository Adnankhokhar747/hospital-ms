import { useQuery } from '@tanstack/react-query'
import { Download, Printer } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Empty, PageHeader, Stat } from '../../components/ui'
import { api, money, today } from '../../lib/api'
import { downloadCsv } from '../../lib/csv'
import { lastMonth, monthLabel, type LeaveBalance, type Payslip } from '../../lib/hrm'
import { printDoc } from '../../lib/print'

const tabs = [
  { key: 'payments', label: 'Salary & advance payments' },
  { key: 'department', label: 'Department-wise salary cost' },
  { key: 'leave', label: 'Leave balances' },
] as const
type Key = (typeof tabs)[number]['key']

export default function HrReports() {
  const [active, setActive] = useState<Key>('payments')
  return (
    <>
      <PageHeader title="HR Reports" subtitle="Attendance sheet is under Attendance; payroll register under Payroll" />
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        {tabs.map((t) => <button key={t.key} onClick={() => setActive(t.key)} className={active === t.key ? 'btn-primary btn' : 'btn-light btn'}>{t.label}</button>)}
        <button className="btn-light btn ml-auto" onClick={() => printDoc('page')}><Printer size={15} /> Print</button>
      </div>
      <div className="print-area">
        {active === 'payments' && <Payments />}
        {active === 'department' && <DepartmentCost />}
        {active === 'leave' && <LeaveBalances />}
      </div>
    </>
  )
}

type PaymentsData = {
  salaries: number; advances: number; by_method: Record<string, number>
  slips: Payslip[]
  advance_rows: { id: number; voucher_no: string; advance_date: string; amount: string; payment_method: string; reference_no: string | null; employee: { name: string; emp_code: string } }[]
}

function Payments() {
  const [from, setFrom] = useState(() => today().slice(0, 8) + '01')
  const [to, setTo] = useState(today())
  const { data } = useQuery({ queryKey: ['hr-r-payments', from, to], queryFn: () => api.get<PaymentsData>('/hrm/reports/payments', { params: { from, to } }).then((r) => r.data) })
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="text-sm text-slate-500">to</span>
        <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        {data && <button className="btn-light btn" onClick={() => downloadCsv(`salary-payments-${from}-${to}`, ['Date', 'Type', 'Ref', 'Employee', 'Amount', 'Method', 'Reference'],
          [...data.slips.map((s) => [s.paid_date, 'Salary', s.slip_no, s.employee?.name, s.net, s.payment_method, s.reference_no]),
            ...data.advance_rows.map((a) => [a.advance_date, 'Advance', a.voucher_no, a.employee.name, a.amount, a.payment_method, a.reference_no])])}><Download size={15} /> CSV</button>}
      </div>
      {data && (
        <>
          <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Salaries paid" value={money(data.salaries)} />
            <Stat label="Advances given" value={money(data.advances)} />
            {Object.entries(data.by_method).map(([k, v]) => <Stat key={k} label={`Salaries by ${k}`} value={money(v)} />)}
          </div>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>Date</th><th>Type</th><th>Ref</th><th>Employee</th><th>Method / ref</th><th className="text-right">Amount</th></tr></thead>
              <tbody>
                {data.slips.map((s) => (
                  <tr key={`s${s.id}`}><td>{s.paid_date}</td><td>Salary {s.month}</td><td className="font-mono text-xs">{s.slip_no}</td><td>{s.employee?.name}</td><td className="text-xs">{s.payment_method}{s.reference_no ? ` · ${s.reference_no}` : ''}</td><td className="text-right">{money(s.net)}</td></tr>
                ))}
                {data.advance_rows.map((a) => (
                  <tr key={`a${a.id}`}><td>{a.advance_date}</td><td>Advance</td><td className="font-mono text-xs">{a.voucher_no}</td><td>{a.employee.name}</td><td className="text-xs">{a.payment_method}{a.reference_no ? ` · ${a.reference_no}` : ''}</td><td className="text-right">{money(a.amount)}</td></tr>
                ))}
              </tbody>
            </table>
            {data.slips.length + data.advance_rows.length === 0 && <Empty />}
          </div>
        </>
      )}
    </>
  )
}

type DeptData = { month: string; run: { id: number; status: string } | null; gross: number; deductions: number; net: number; rows: { department: string; employees: number; gross: number; deductions: number; net: number }[] }

function DepartmentCost() {
  const [month, setMonth] = useState(lastMonth())
  const { data } = useQuery({ queryKey: ['hr-r-dept', month], queryFn: () => api.get<DeptData>('/hrm/reports/department-cost', { params: { month } }).then((r) => r.data) })
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden"><input type="month" className="input w-auto" value={month} onChange={(e) => setMonth(e.target.value)} /></div>
      {data && (
        <>
          {!data.run && <Empty>No payroll for {monthLabel(month)} yet.</Empty>}
          {data.run && (
            <>
              <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
                <Stat label="Payroll" value={<Link className="text-brand-700" to={`/app/hrm/payroll/${data.run.id}`}>{monthLabel(month)}</Link>} hint={data.run.status} />
                <Stat label="Gross" value={money(data.gross)} />
                <Stat label="Deductions" value={money(data.deductions)} />
                <Stat label="Net salary cost" value={money(data.net)} />
              </div>
              <div className="card overflow-x-auto">
                <table className="table">
                  <thead><tr><th>Department</th><th className="text-right">Staff</th><th className="text-right">Gross</th><th className="text-right">Deductions</th><th className="text-right">Net</th><th className="text-right">Share</th></tr></thead>
                  <tbody>
                    {data.rows.map((r) => (
                      <tr key={r.department}><td>{r.department}</td><td className="text-right">{r.employees}</td><td className="text-right">{money(r.gross)}</td><td className="text-right">{money(r.deductions)}</td><td className="text-right font-medium">{money(r.net)}</td><td className="text-right">{data.net ? ((r.net / data.net) * 100).toFixed(1) : 0}%</td></tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </>
  )
}

function LeaveBalances() {
  const [year, setYear] = useState(String(new Date().getFullYear()))
  const { data } = useQuery({ queryKey: ['hr-r-leave', year], queryFn: () => api.get<{ employee: { id: number; emp_code: string; name: string; designation: string | null }; balance: LeaveBalance[] }[]>('/hrm/reports/leave-balances', { params: { year } }).then((r) => r.data) })
  const types = data?.[0]?.balance ?? []
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <select className="input w-auto" value={year} onChange={(e) => setYear(e.target.value)}>
          {[0, 1, 2].map((i) => { const y = String(new Date().getFullYear() - i); return <option key={y}>{y}</option> })}
        </select>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Employee</th>{types.map((t) => <th key={t.leave_type_id} className="text-center">{t.name}<div className="text-[10px] font-normal text-slate-500">used / quota</div></th>)}</tr></thead>
          <tbody>
            {data?.map((r) => (
              <tr key={r.employee.id}>
                <td><Link className="text-brand-700" to={`/app/hrm/employees/${r.employee.id}`}>{r.employee.name}</Link> <span className="text-xs text-slate-500">{r.employee.emp_code}</span></td>
                {r.balance.map((b) => <td key={b.leave_type_id} className={`text-center ${b.remaining !== null && b.remaining < 0 ? 'text-red-600' : ''}`}>{b.used} / {b.quota || '—'}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
        {data && data.length === 0 && <Empty />}
      </div>
    </>
  )
}
