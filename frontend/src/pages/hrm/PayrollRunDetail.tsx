import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Banknote, Download, Lock, Pencil, Printer, RefreshCw, Trash2, Unlock } from 'lucide-react'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PayslipPrint } from '../../components/PayslipPrint'
import { Alert, Badge, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { downloadCsv } from '../../lib/csv'
import { canManageHr, canPayHr, monthLabel, type PayrollRun, type Payslip } from '../../lib/hrm'
import { printDoc } from '../../lib/print'

export default function PayrollRunDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const canEdit = canManageHr(user?.role)
  const canPay = canPayHr(user?.role)
  const nav = useNavigate()
  const qc = useQueryClient()
  const [selected, setSelected] = useState<number[]>([])
  const [paying, setPaying] = useState<number[] | 'all' | null>(null)
  const [editing, setEditing] = useState<Payslip | null>(null)
  const [printing, setPrinting] = useState<Payslip | null>(null)
  const [msg, setMsg] = useState<{ tone: 'success' | 'error'; text: string } | null>(null)

  const { data: run } = useQuery({ queryKey: ['payroll-run', id], queryFn: () => api.get<PayrollRun>(`/hrm/payroll/${id}`).then((r) => r.data) })
  const refresh = (r?: PayrollRun) => {
    if (r) qc.setQueryData(['payroll-run', id], r)
    for (const k of ['payroll-runs', 'payroll-run', 'hrm-dashboard', 'employee']) qc.invalidateQueries({ queryKey: [k] })
  }
  const action = useMutation({
    mutationFn: (a: 'finalize' | 'reopen' | 'recalc' | 'delete') => {
      if (a === 'recalc') return api.post<PayrollRun>('/hrm/payroll/generate', { month: run!.month }).then((r) => r.data)
      if (a === 'delete') return api.delete(`/hrm/payroll/${id}`).then(() => null)
      return api.post<PayrollRun>(`/hrm/payroll/${id}/${a}`).then((r) => r.data)
    },
    onSuccess: (r, a) => {
      if (a === 'delete') { qc.invalidateQueries({ queryKey: ['payroll-runs'] }); nav('/app/hrm/payroll'); return }
      refresh(r ?? undefined)
      setMsg({ tone: 'success', text: a === 'finalize' ? 'Payroll finalized. Salaries can now be paid.' : a === 'reopen' ? 'Payroll reopened as draft.' : 'Recalculated from latest attendance.' })
    },
    onError: (e) => setMsg({ tone: 'error', text: errorMessage(e) }),
  })

  if (!run) return null
  const slips = run.payslips ?? []
  const draft = run.status === 'draft'
  const unpaid = slips.filter((s) => s.status === 'unpaid')
  const paidTotal = slips.filter((s) => s.status === 'paid').reduce((a, s) => a + Number(s.net), 0)
  const toggle = (sid: number) => setSelected((x) => (x.includes(sid) ? x.filter((y) => y !== sid) : [...x, sid]))
  const openSlip = (s: Payslip) => api.get<Payslip>(`/hrm/payslips/${s.id}`).then((r) => setPrinting(r.data))

  return (
    <>
      <PageHeader title={`Payroll — ${monthLabel(run.month)}`} subtitle={`${run.days_in_month} days · prepared by ${run.creator?.name ?? '—'}${run.finalizer ? ` · finalized by ${run.finalizer.name}` : ''}`}
        actions={<div className="flex flex-wrap gap-2 print:hidden">
          {canEdit && draft && <>
            <button className="btn-light btn" disabled={action.isPending} onClick={() => action.mutate('recalc')}><RefreshCw size={15} /> Recalculate</button>
            <button className="btn-light btn text-red-600" disabled={action.isPending} onClick={() => window.confirm('Delete this draft payroll?') && action.mutate('delete')}><Trash2 size={15} /></button>
            <button className="btn-primary btn" disabled={action.isPending || !slips.length} onClick={() => window.confirm('Finalize? Slips are locked after this and can be paid.') && action.mutate('finalize')}><Lock size={15} /> Finalize</button>
          </>}
          {canEdit && !draft && !slips.some((s) => s.status === 'paid') && <button className="btn-light btn" onClick={() => action.mutate('reopen')}><Unlock size={15} /> Reopen</button>}
          {canPay && !draft && unpaid.length > 0 && <>
            {selected.length > 0 && <button className="btn-light btn" onClick={() => setPaying(selected)}><Banknote size={15} /> Pay selected ({selected.length})</button>}
            <button className="btn-primary btn" onClick={() => setPaying('all')}><Banknote size={15} /> Pay all unpaid</button>
          </>}
          <button className="btn-light btn" onClick={() => printDoc('page', { landscape: true })}><Printer size={15} /></button>
          <button className="btn-light btn" onClick={() => downloadCsv(`payroll-${run.month}`, ['Slip', 'Code', 'Name', 'Department', 'Designation', 'Payable days', 'Basic', 'Allowances', 'Bonus', 'Gross', 'Attendance cut', 'Late cut', 'Fixed deductions', 'Advance', 'Other', 'Total deductions', 'Net', 'Bank', 'Account', 'Status', 'Paid on', 'Method', 'Reference'],
            slips.map((s) => [s.slip_no, s.employee?.emp_code, s.employee?.name, s.employee?.department?.name, s.employee?.designation, s.payable_days, s.basic, s.total_allowances, s.bonus, s.gross, s.attendance_deduction, s.late_deduction,
              (s.fixed_deductions ?? []).reduce((a, d) => a + d.amount, 0), s.advance_deduction, s.other_deduction, s.total_deductions, s.net, s.employee?.bank_name, s.employee?.account_no, s.status, s.paid_date, s.payment_method, s.reference_no]))}>
            <Download size={15} />
          </button>
        </div>} />
      {msg && <div className="mb-3"><Alert tone={msg.tone}>{msg.text}</Alert></div>}
      {draft && <div className="mb-3 print:hidden"><Alert tone="info">Draft: attendance or leave changes are picked up when you click Recalculate. Add bonus / other deduction per employee with the pencil.</Alert></div>}
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Status" value={<Badge value={run.status} />} />
        <Stat label="Employees" value={slips.length} />
        <Stat label="Gross" value={money(run.gross)} />
        <Stat label="Net payable" value={money(run.net)} hint={`Deductions ${money(run.deductions)}`} />
        <Stat label="Paid" value={money(paidTotal)} hint={`${slips.length - unpaid.length} of ${slips.length} slips`} />
      </div>
      <div className="card print-area overflow-x-auto">
        <table className="table text-sm">
          <thead>
            <tr>
              {canPay && !draft && <th className="print:hidden" />}
              <th>Employee</th><th className="text-right">Days</th><th className="text-right">Gross</th><th className="text-right">Absent / late cut</th>
              <th className="text-right">Fixed ded.</th><th className="text-right">Advance</th><th className="text-right">Other</th><th className="text-right">Net</th><th>Status</th><th className="print:hidden" />
            </tr>
          </thead>
          <tbody>
            {slips.map((s) => (
              <tr key={s.id}>
                {canPay && !draft && <td className="print:hidden">{s.status === 'unpaid' && <input type="checkbox" checked={selected.includes(s.id)} onChange={() => toggle(s.id)} />}</td>}
                <td>
                  <Link className="font-medium text-brand-700" to={`/app/hrm/employees/${s.employee_id}`}>{s.employee?.name}</Link>
                  <div className="text-xs text-slate-500">{s.employee?.emp_code} · {s.employee?.designation}{s.remarks ? ` · ${s.remarks}` : ''}</div>
                </td>
                <td className="text-right" title={`P ${s.present_days} · L ${s.late_days} · H ${s.half_days} · A ${s.absent_days} · paid leave ${s.paid_leave_days} · unpaid ${s.unpaid_leave_days}`}>
                  {s.payable_days}/{s.days_in_month}
                  <div className="text-[11px] text-slate-500">A{s.absent_days} L{s.late_days} H{s.half_days}{Number(s.unpaid_leave_days) ? ` U${s.unpaid_leave_days}` : ''}</div>
                </td>
                <td className="text-right">{money(s.gross)}{Number(s.bonus) > 0 && <div className="text-[11px] text-emerald-700">+{money(s.bonus)} bonus</div>}</td>
                <td className="text-right">{money(Number(s.attendance_deduction) + Number(s.late_deduction))}</td>
                <td className="text-right">{money((s.fixed_deductions ?? []).reduce((a, d) => a + d.amount, 0))}</td>
                <td className="text-right">{Number(s.advance_deduction) ? money(s.advance_deduction) : ''}</td>
                <td className="text-right">{Number(s.other_deduction) ? money(s.other_deduction) : ''}</td>
                <td className="text-right font-semibold">{money(s.net)}</td>
                <td>{draft ? <Badge value="draft" /> : <Badge value={s.status} />}{s.paid_date && <div className="text-[11px] text-slate-500">{s.paid_date} · {s.payment_method}</div>}</td>
                <td className="whitespace-nowrap text-right print:hidden">
                  {canEdit && draft && <button className="p-1 text-slate-500 hover:text-brand-700" onClick={() => setEditing(s)} aria-label="Edit"><Pencil size={14} /></button>}
                  <button className="p-1 text-slate-500 hover:text-brand-700" onClick={() => openSlip(s)} aria-label="Slip"><Printer size={14} /></button>
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              {canPay && !draft && <td className="print:hidden" />}
              <td>Total</td><td /><td className="text-right">{money(run.gross)}</td>
              <td className="text-right">{money(slips.reduce((a, s) => a + Number(s.attendance_deduction) + Number(s.late_deduction), 0))}</td>
              <td className="text-right">{money(slips.reduce((a, s) => a + (s.fixed_deductions ?? []).reduce((b, d) => b + d.amount, 0), 0))}</td>
              <td className="text-right">{money(slips.reduce((a, s) => a + Number(s.advance_deduction), 0))}</td>
              <td className="text-right">{money(slips.reduce((a, s) => a + Number(s.other_deduction), 0))}</td>
              <td className="text-right">{money(run.net)}</td><td /><td className="print:hidden" />
            </tr>
          </tfoot>
        </table>
      </div>
      {editing && <SlipEdit slip={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); refresh() }} />}
      {paying && (
        <PayForm runId={run.id} slips={paying === 'all' ? unpaid : unpaid.filter((s) => paying.includes(s.id))}
          onClose={() => setPaying(null)} onPaid={(r, n) => { setPaying(null); setSelected([]); refresh(r); setMsg({ tone: 'success', text: `${n} salary payment(s) recorded.` }) }} />
      )}
      {printing && <PayslipPrint slip={printing} onClose={() => setPrinting(null)} />}
    </>
  )
}

function SlipEdit({ slip, onClose, onSaved }: { slip: Payslip; onClose: () => void; onSaved: () => void }) {
  const [bonus, setBonus] = useState(String(Number(slip.bonus) || ''))
  const [other, setOther] = useState(String(Number(slip.other_deduction) || ''))
  const [remarks, setRemarks] = useState(slip.remarks ?? '')
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => api.put(`/hrm/payslips/${slip.id}`, { bonus: Number(bonus || 0), other_deduction: Number(other || 0), remarks: remarks || null }),
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })
  return (
    <Modal open title={`${slip.employee?.name} — ${slip.slip_no}`} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Bonus / incentive / overtime"><input className="input" type="number" min={0} value={bonus} onChange={(e) => setBonus(e.target.value)} autoFocus /></Field>
        <Field label="Other deduction (fine, damage…)"><input className="input" type="number" min={0} value={other} onChange={(e) => setOther(e.target.value)} /></Field>
        <Field label="Remarks (shown on slip)" className="col-span-2"><input className="input" value={remarks} onChange={(e) => setRemarks(e.target.value)} /></Field>
      </div>
      <div className="mt-3"><Alert>{error}</Alert></div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Cancel</button>
        <button className="btn-primary btn" disabled={save.isPending} onClick={() => { setError(''); save.mutate() }}>Save</button>
      </div>
    </Modal>
  )
}

function PayForm({ runId, slips, onClose, onPaid }: { runId: number; slips: Payslip[]; onClose: () => void; onPaid: (r: PayrollRun, n: number) => void }) {
  const [method, setMethod] = useState('cash')
  const [reference, setReference] = useState('')
  const [date, setDate] = useState(today())
  const [error, setError] = useState('')
  const total = slips.reduce((a, s) => a + Number(s.net), 0)
  const save = useMutation({
    mutationFn: () => api.post<{ paid: number; run: PayrollRun }>(`/hrm/payroll/${runId}/pay`, { slip_ids: slips.map((s) => s.id), payment_method: method, reference_no: reference || null, paid_date: date }).then((r) => r.data),
    onSuccess: (d) => onPaid(d.run, d.paid),
    onError: (e) => setError(errorMessage(e)),
  })
  return (
    <Modal open title={`Pay ${slips.length} salary slip(s)`} onClose={onClose}>
      <p className="mb-3 text-sm">Total: <b>Rs {money(total)}</b></p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Method">
          <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="cash">Cash</option><option value="bank">Bank transfer</option><option value="online">Online</option><option value="card">Card</option>
          </select>
        </Field>
        <Field label="Date"><input className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        <Field label={method === 'cash' ? 'Reference (optional)' : 'Reference / cheque / batch # *'} className="col-span-2"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
      </div>
      <div className="mt-3"><Alert>{error}</Alert></div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Cancel</button>
        <button className="btn-primary btn" disabled={save.isPending || !slips.length} onClick={() => { setError(''); save.mutate() }}>Record payment</button>
      </div>
    </Modal>
  )
}
