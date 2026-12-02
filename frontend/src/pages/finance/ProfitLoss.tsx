import { useQuery } from '@tanstack/react-query'
import { FileDown, Printer } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { PageHeader, Stat } from '../../components/ui'
import { api, money, today } from '../../lib/api'
import { monthLabel } from '../../lib/hrm'
import { downloadPdf } from '../../lib/pdf'
import { printDoc } from '../../lib/print'

type PL = {
  from: string; to: string
  income: { opd: number; ipd?: number; laboratory: number; pharmacy: number; panel_deductions?: number; total: number }
  direct_costs: { doctor_opd_share: number; referral_commission: number; doctor_bonus_less_deductions: number; medicine_cost: number; total: number }
  gross_profit: number
  operating_expenses: { salaries: number; payroll_months: string[]; by_category: Record<string, number>; depreciation?: number; total: number }
  net_profit: number
  margin: number | null
}
type CashFlow = { in: { collections: number }; out: Record<string, number>; net_cash_flow: number; cash_in_hand: number }
type Trend = { month: string; income: number; costs: number; net: number }[]

const iso = (d: Date) => d.toLocaleDateString('en-CA')
function preset(p: string): [string, string] {
  const now = new Date()
  if (p === 'this_month') return [iso(new Date(now.getFullYear(), now.getMonth(), 1)), today()]
  if (p === 'last_month') return [iso(new Date(now.getFullYear(), now.getMonth() - 1, 1)), iso(new Date(now.getFullYear(), now.getMonth(), 0))]
  if (p === 'this_year') return [iso(new Date(now.getFullYear(), 0, 1)), today()]
  if (p === 'last_year') return [iso(new Date(now.getFullYear() - 1, 0, 1)), iso(new Date(now.getFullYear() - 1, 11, 31))]
  return [today(), today()]
}

export default function ProfitLoss() {
  const [p, setP] = useState('this_month')
  const [[from, to], setRange] = useState(preset('this_month'))
  const pick = (k: string) => { setP(k); if (k !== 'custom') setRange(preset(k)) }

  const pl = useQuery({ queryKey: ['profit-loss', from, to], queryFn: () => api.get<PL>('/finance/profit-loss', { params: { from, to } }).then((r) => r.data) })
  const cf = useQuery({ queryKey: ['cash-flow', from, to], queryFn: () => api.get<CashFlow>('/finance/cash-flow', { params: { from, to } }).then((r) => r.data) })
  const trend = useQuery({ queryKey: ['pl-trend'], queryFn: () => api.get<Trend>('/finance/trend', { params: { months: 6 } }).then((r) => r.data) })
  const d = pl.data

  return (
    <>
      <PageHeader title="Profit & Loss" subtitle="Income, doctor shares, medicine cost, salaries and expenses — accrual basis" />
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        {[['this_month', 'This month'], ['last_month', 'Last month'], ['this_year', 'This year'], ['last_year', 'Last year'], ['custom', 'Custom']].map(([k, l]) => (
          <button key={k} className={p === k ? 'btn-primary btn' : 'btn-light btn'} onClick={() => pick(k)}>{l}</button>
        ))}
        {p === 'custom' && <>
          <input type="date" className="input w-auto" value={from} onChange={(e) => setRange([e.target.value, to])} />
          <span className="text-sm text-slate-500">to</span>
          <input type="date" className="input w-auto" value={to} onChange={(e) => setRange([from, e.target.value])} />
        </>}
        <div className="ml-auto flex gap-2">
          <button className="btn-light btn" onClick={() => printDoc('page')}><Printer size={15} /> Print</button>
          <button className="btn-primary btn" onClick={() => downloadPdf('/finance/pdf/profit-loss', { from, to }, `profit-loss-${from}-${to}`)}><FileDown size={15} /> PDF</button>
        </div>
      </div>

      {d && (
        <div className="print-area">
          <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Total income" value={money(d.income.total)} />
            <Stat label="Gross profit" value={money(d.gross_profit)} hint="After doctor shares & medicine cost" />
            <Stat label="Operating expenses" value={money(d.operating_expenses.total)} hint="Salaries + expenses" />
            <Stat label={d.net_profit >= 0 ? 'Net profit' : 'Net loss'} value={<span className={d.net_profit >= 0 ? 'text-emerald-600' : 'text-red-600'}>{money(Math.abs(d.net_profit))}</span>} hint={d.margin !== null ? `${d.margin}% of income` : undefined} />
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <div className="card p-5 lg:col-span-2">
              <h3 className="mb-1 font-semibold">Statement · {d.from} to {d.to}</h3>
              <Section title="Income">
                <Line label="OPD consultation fees" value={d.income.opd} />
                {!!d.income.ipd && <Line label="Indoor (IPD) bills" value={d.income.ipd} />}
                <Line label="Laboratory" value={d.income.laboratory} />
                <Line label="Medical store sales (net of returns)" value={d.income.pharmacy} />
                {!!d.income.panel_deductions && <Line label="Less: amounts panels did not pay (write-off)" value={d.income.panel_deductions} />}
                <Line label="Total income" value={d.income.total} total />
              </Section>
              <Section title="Direct costs">
                <Line label="Doctor OPD share" value={d.direct_costs.doctor_opd_share} />
                <Line label="Referral commission (OPD + lab)" value={d.direct_costs.referral_commission} />
                {d.direct_costs.doctor_bonus_less_deductions !== 0 && <Line label="Doctor bonus less deductions" value={d.direct_costs.doctor_bonus_less_deductions} />}
                <Line label="Cost of medicines sold" value={d.direct_costs.medicine_cost} />
                <Line label="Total direct costs" value={d.direct_costs.total} total />
              </Section>
              <div className="my-2 flex justify-between rounded bg-slate-50 px-2 py-1.5 font-semibold"><span>Gross profit</span><span>{money(d.gross_profit)}</span></div>
              <Section title="Operating expenses">
                <Line label={`Salaries${d.operating_expenses.payroll_months.length ? ` (${d.operating_expenses.payroll_months.map(monthLabel).join(', ')})` : ''}`} value={d.operating_expenses.salaries} />
                {Object.entries(d.operating_expenses.by_category).map(([k, v]) => <Line key={k} label={k} value={v} />)}
                {!!d.operating_expenses.depreciation && <Line label="Depreciation of fixed assets" value={d.operating_expenses.depreciation} />}
                <Line label="Total operating expenses" value={d.operating_expenses.total} total />
              </Section>
              <div className={`mt-3 flex justify-between rounded-md border-2 px-3 py-2 text-lg font-bold ${d.net_profit >= 0 ? 'border-emerald-600 text-emerald-700' : 'border-red-600 text-red-700'}`}>
                <span>Net {d.net_profit >= 0 ? 'profit' : 'loss'}</span><span>Rs {money(Math.abs(d.net_profit))}</span>
              </div>
              <p className="mt-3 text-xs text-slate-500">
                Salaries are counted for <b>finalized</b> payroll months that start inside the period. Medicine purchases become a cost only when sold.
                Doctor shares are counted when earned (paid or not).
              </p>
            </div>

            <div className="space-y-4">
              {cf.data && (
                <div className="card p-4">
                  <h3 className="mb-2 text-sm font-semibold">Cash flow (money actually moved)</h3>
                  <Line label="Collections (net of refunds)" value={cf.data.in.collections} />
                  <Line label="Doctor payouts" value={-cf.data.out.doctor_payouts} />
                  <Line label="Supplier payments" value={-cf.data.out.supplier_payments} />
                  <Line label="Salaries paid" value={-cf.data.out.salaries} />
                  <Line label="Advances given" value={-cf.data.out.advances} />
                  <Line label="Expenses" value={-cf.data.out.expenses} />
                  {!!cf.data.out.asset_purchases && <Line label="Assets bought" value={-cf.data.out.asset_purchases} />}
                  <Line label="Net cash flow" value={cf.data.net_cash_flow} total />
                  <p className="mt-2 text-xs text-slate-500">Cash in hand (cash only): <b>Rs {money(cf.data.cash_in_hand)}</b></p>
                </div>
              )}
              {trend.data && <TrendChart data={trend.data} />}
            </div>
          </div>
        </div>
      )}
    </>
  )
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <div className="mt-3"><div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{title}</div>{children}</div>
}

function Line({ label, value: raw, total }: { label: string; value: number; total?: boolean }) {
  const value = raw || 0 // avoid showing -0
  return (
    <div className={`flex justify-between border-b border-slate-100 py-1 text-sm ${total ? 'font-semibold' : ''}`}>
      <span>{label}</span><span className={value < 0 ? 'text-red-600' : ''}>{value < 0 ? `(${money(-value)})` : money(value)}</span>
    </div>
  )
}

function TrendChart({ data }: { data: Trend }) {
  const max = Math.max(1, ...data.flatMap((m) => [m.income, m.costs]))
  return (
    <div className="card p-4">
      <h3 className="mb-1 text-sm font-semibold">Last 6 months</h3>
      <div className="mb-3 flex gap-3 text-[11px] text-slate-500">
        <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm bg-brand-500" /> Income</span>
        <span className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-sm bg-slate-300" /> Costs</span>
      </div>
      <div className="flex h-36 items-end gap-2">
        {data.map((m) => (
          <div key={m.month} className="flex flex-1 flex-col items-center gap-1" title={`${monthLabel(m.month)}: income ${money(m.income)}, costs ${money(m.costs)}, net ${money(m.net)}`}>
            <div className="flex h-28 w-full items-end justify-center gap-0.5">
              <div className="w-1/3 rounded-t bg-brand-500" style={{ height: `${(m.income / max) * 100}%` }} />
              <div className="w-1/3 rounded-t bg-slate-300" style={{ height: `${(m.costs / max) * 100}%` }} />
            </div>
            <div className={`text-[10px] font-medium ${m.net >= 0 ? 'text-emerald-700' : 'text-red-600'}`}>{money(m.net)}</div>
            <div className="text-[10px] text-slate-500">{m.month.slice(5)}/{m.month.slice(2, 4)}</div>
          </div>
        ))}
      </div>
    </div>
  )
}
