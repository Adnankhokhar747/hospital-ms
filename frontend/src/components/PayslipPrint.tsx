import { FileDown, Printer } from 'lucide-react'
import { money } from '../lib/api'
import { useAuth } from '../lib/auth'
import { monthLabel, type Payslip } from '../lib/hrm'
import { downloadPdf } from '../lib/pdf'
import { Modal } from './ui'
import { printDoc } from '../lib/print'

/** Salary slip (A4 / half page). */
export function PayslipPrint({ slip, onClose }: { slip: Payslip; onClose: () => void }) {
  const { user } = useAuth()
  const h = user?.hospital
  const e = slip.employee
  const row = (label: string, value: string | number) => (
    <div className="flex justify-between border-b border-slate-100 py-1"><span>{label}</span><span>{value}</span></div>
  )
  const earnings: [string, number][] = [['Basic salary', Number(slip.basic)], ...(slip.allowances ?? []).map((a) => [a.name, a.amount] as [string, number])]
  if (Number(slip.bonus)) earnings.push(['Bonus / incentive', Number(slip.bonus)])
  const deductions: [string, number][] = []
  if (Number(slip.attendance_deduction)) deductions.push(['Absent / unpaid days', Number(slip.attendance_deduction)])
  if (Number(slip.late_deduction)) deductions.push(['Late coming', Number(slip.late_deduction)])
  for (const d of slip.fixed_deductions ?? []) deductions.push([d.name, d.amount])
  if (Number(slip.advance_deduction)) deductions.push(['Advance recovery', Number(slip.advance_deduction)])
  if (Number(slip.other_deduction)) deductions.push(['Other deduction', Number(slip.other_deduction)])

  return (
    <Modal open wide title={`Salary slip ${slip.slip_no}`} onClose={onClose}>
      <div className="card print-area-a4 paper p-6 text-sm text-black">
        <div className="mb-4 flex items-start justify-between border-b-2 border-slate-800 pb-3">
          <div>
            <div className="text-xl font-bold">{h?.name}</div>
            <div className="text-xs">{h?.address} {h?.phone && `· ${h.phone}`}</div>
          </div>
          <div className="text-right">
            <div className="text-base font-semibold">SALARY SLIP</div>
            <div>{monthLabel(slip.month)}</div>
            <div className="text-xs">{slip.slip_no}</div>
          </div>
        </div>
        <div className="mb-4 grid grid-cols-2 gap-x-8">
          <div>
            {row('Employee', `${e?.name} (${e?.emp_code})`)}
            {e?.father_name && row('Father name', e.father_name)}
            {row('Designation', e?.designation ?? '—')}
            {row('Department', e?.department?.name ?? '—')}
          </div>
          <div>
            {e?.cnic && row('CNIC', e.cnic)}
            {e?.join_date && row('Joining date', e.join_date)}
            {e?.bank_name && row('Bank', `${e.bank_name} ${e.account_no ?? ''}`)}
            {row('Days payable', `${slip.payable_days} / ${slip.days_in_month}`)}
          </div>
        </div>
        <div className="mb-4 grid grid-cols-3 gap-2 rounded bg-slate-50 p-2 text-center text-xs md:grid-cols-6">
          <div>Present<br /><b>{slip.present_days}</b></div>
          <div>Late<br /><b>{slip.late_days}</b></div>
          <div>Half day<br /><b>{slip.half_days}</b></div>
          <div>Absent<br /><b>{slip.absent_days}</b></div>
          <div>Paid leave<br /><b>{slip.paid_leave_days}</b></div>
          <div>Unpaid leave<br /><b>{slip.unpaid_leave_days}</b></div>
        </div>
        {slip.not_employed_days > 0 && <p className="mb-2 text-xs">Not employed for {slip.not_employed_days} day(s) of this month (joined / left mid-month).</p>}
        <div className="grid grid-cols-2 gap-8">
          <div>
            <div className="mb-1 font-semibold">Earnings</div>
            {earnings.map(([k, v]) => row(k, money(v)))}
            <div className="flex justify-between py-1 font-semibold"><span>Gross</span><span>{money(slip.gross)}</span></div>
          </div>
          <div>
            <div className="mb-1 font-semibold">Deductions</div>
            {deductions.length ? deductions.map(([k, v]) => row(k, money(v))) : <div className="py-1 text-slate-500">—</div>}
            <div className="flex justify-between py-1 font-semibold"><span>Total deductions</span><span>{money(slip.total_deductions)}</span></div>
          </div>
        </div>
        <div className="mt-4 flex items-center justify-between rounded border-2 border-slate-800 px-4 py-2 text-base font-bold">
          <span>Net salary</span><span>Rs {money(slip.net)}</span>
        </div>
        <div className="mt-2 text-xs">
          {slip.status === 'paid'
            ? <>Paid on {slip.paid_date} by {slip.payment_method}{slip.reference_no ? ` (ref ${slip.reference_no})` : ''}</>
            : 'Not paid yet'}
          {slip.remarks && <> · Remarks: {slip.remarks}</>}
        </div>
        <div className="mt-12 grid grid-cols-2 gap-16 text-center text-xs">
          <div className="border-t border-slate-500 pt-1">Employee signature</div>
          <div className="border-t border-slate-500 pt-1">Authorized signature</div>
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Close</button>
        <button className="btn-light btn" onClick={() => downloadPdf(`/hrm/payslips/${slip.id}/pdf`, {}, `salary-slip-${slip.slip_no}`)}><FileDown size={16} /> PDF</button>
        <button className="btn-primary btn" onClick={() => printDoc('a4')} autoFocus><Printer size={16} /> Print</button>
      </div>
    </Modal>
  )
}
