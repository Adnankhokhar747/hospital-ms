import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Play } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Alert, Badge, Empty, PageHeader } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { canManageHr, lastMonth, monthLabel, thisMonth, type PayrollRun } from '../../lib/hrm'

export default function Payroll() {
  const { user } = useAuth()
  const canEdit = canManageHr(user?.role)
  const nav = useNavigate()
  const qc = useQueryClient()
  const [month, setMonth] = useState(lastMonth())
  const [error, setError] = useState('')
  const { data, isSuccess } = useQuery({ queryKey: ['payroll-runs'], queryFn: () => api.get<PayrollRun[]>('/hrm/payroll').then((r) => r.data) })

  const generate = useMutation({
    mutationFn: () => api.post<PayrollRun>('/hrm/payroll/generate', { month }).then((r) => r.data),
    onSuccess: (run) => { qc.invalidateQueries({ queryKey: ['payroll-runs'] }); nav(`/app/hrm/payroll/${run.id}`) },
    onError: (e) => setError(errorMessage(e)),
  })
  const existing = data?.find((r) => r.month === month)

  return (
    <>
      <PageHeader title="Payroll" subtitle="Monthly salaries from attendance, leave, advances and fixed allowances / deductions" />
      {canEdit && (
        <div className="card mb-4 flex flex-wrap items-end gap-3 p-4">
          <label className="block"><span className="label">Month</span><input type="month" className="input w-auto" max={thisMonth()} value={month} onChange={(e) => setMonth(e.target.value)} /></label>
          <button className="btn-primary btn" disabled={generate.isPending || existing?.status === 'finalized'} onClick={() => { setError(''); generate.mutate() }}>
            <Play size={15} /> {existing ? 'Recalculate draft' : 'Generate payroll'}
          </button>
          {existing?.status === 'finalized' && <span className="text-sm text-slate-500">{monthLabel(month)} is finalized — open it to view or pay.</span>}
          <p className="w-full text-xs text-slate-500">
            Per-day salary = (basic + allowances) ÷ days in month. Deducted: absent days, unpaid leave, half days (½), days before joining / after leaving,
            and late coming (every few lates = 1 day, set by the platform). Unmarked working days, holidays, offs and paid leave are paid. Advance installments are recovered automatically.
          </p>
          <div className="w-full"><Alert>{error}</Alert></div>
        </div>
      )}
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Month</th><th>Status</th><th className="text-right">Employees</th><th className="text-right">Gross</th><th className="text-right">Deductions</th><th className="text-right">Net payable</th><th className="text-right">Paid</th><th>Prepared by</th></tr></thead>
          <tbody>
            {data?.map((r) => (
              <tr key={r.id}>
                <td><Link className="font-medium text-brand-700" to={`/app/hrm/payroll/${r.id}`}>{monthLabel(r.month)}</Link></td>
                <td><Badge value={r.status} /></td>
                <td className="text-right">{r.payslips_count}</td>
                <td className="text-right">{money(r.gross)}</td><td className="text-right">{money(r.deductions)}</td>
                <td className="text-right font-medium">{money(r.net)}</td>
                <td className="text-right">{r.paid_count}/{r.payslips_count} · {money(r.paid_amount ?? 0)}</td>
                <td className="text-xs">{r.creator?.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {isSuccess && data.length === 0 && <Empty>No payroll yet. Pick a month and generate.</Empty>}
      </div>
    </>
  )
}
