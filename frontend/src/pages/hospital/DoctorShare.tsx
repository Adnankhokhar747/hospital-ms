import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, FileText, Printer, Wallet } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { PayoutForm } from '../../components/PayoutForm'
import { PayoutVoucher } from '../../components/PayoutVoucher'
import { Badge, Empty, PageHeader, Stat } from '../../components/ui'
import { api, money, today } from '../../lib/api'
import { downloadCsv } from '../../lib/csv'
import { monthStart, payoutTypeLabel, type Payout, type SummaryRow } from '../../lib/doctorShare'
import { printDoc } from '../../lib/print'

type Summary = { rows: SummaryRow[]; totals: Record<string, number> }

export default function DoctorShare() {
  const qc = useQueryClient()
  const [tab, setTab] = useState<'summary' | 'payouts'>('summary')
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(today())
  const [kind, setKind] = useState<'' | 'internal' | 'external'>('')
  const [paying, setPaying] = useState<SummaryRow | null>(null)
  const [voucher, setVoucher] = useState<Payout | null>(null)

  const summary = useQuery({
    queryKey: ['ds-summary', from, to],
    queryFn: () => api.get<Summary>('/doctor-share/summary', { params: { from, to } }).then((r) => r.data),
  })
  const payouts = useQuery({
    queryKey: ['ds-payouts', from, to],
    queryFn: () => api.get<Payout[]>('/doctor-share/payouts', { params: { from, to } }).then((r) => r.data),
    enabled: tab === 'payouts',
  })

  const rows = (summary.data?.rows ?? []).filter((r) => !kind || r.doctor.type === kind)
  const t = summary.data?.totals

  return (
    <>
      <PageHeader title="Doctor Share & Payouts" subtitle="Doctor OPD share + referral commission, payments and payable balance" />
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
          <button onClick={() => setTab('summary')} className={`rounded-md px-4 py-1.5 ${tab === 'summary' ? 'bg-white font-medium shadow-sm' : 'text-slate-600'}`}>Payable summary</button>
          <button onClick={() => setTab('payouts')} className={`rounded-md px-4 py-1.5 ${tab === 'payouts' ? 'bg-white font-medium shadow-sm' : 'text-slate-600'}`}>Payment history</button>
        </div>
        <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="text-sm text-slate-500">to</span>
        <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        <button className="btn-light btn" onClick={() => printDoc('page')}><Printer size={15} /> Print</button>
      </div>

      {tab === 'summary' && (
        <>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-4 print:hidden">
            <Stat label="Earned in period" value={`Rs ${money((t?.opd_share ?? 0) + (t?.referral_share ?? 0) + (t?.lab_share ?? 0))}`} hint={`OPD ${money(t?.opd_share)} · Referral ${money(t?.referral_share)} · Lab ${money(t?.lab_share)}`} />
            <Stat label="Paid in period" value={`Rs ${money(t?.paid)}`} />
            <Stat label="Bonus / deductions" value={`+${money(t?.bonus)} / −${money(t?.deduction)}`} />
            <Stat label="Total payable now" value={<span className="text-red-600">Rs {money(t?.closing)}</span>} hint={`as of ${to}`} />
          </div>

          <div className="card print-area mt-4 overflow-x-auto">
            <div className="flex flex-wrap items-center justify-between gap-2 p-3 print:hidden">
              <select className="input w-auto" value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
                <option value="">All doctors</option><option value="internal">Hospital doctors</option><option value="external">Outside referring doctors</option>
              </select>
              <button className="btn-light btn" onClick={() => downloadCsv(`doctor-payable-${from}-${to}`,
                ['Doctor', 'Type', 'Opening', 'OPD patients', 'OPD share', 'Referred', 'Referral', 'Lab orders', 'Lab commission', 'Bonus', 'Deduction', 'Paid', 'Payable'],
                rows.map((r) => [r.doctor.name, r.doctor.type, r.opening, r.opd_count, r.opd_share, r.referral_count, r.referral_share, r.lab_count, r.lab_share, r.bonus, r.deduction, r.paid, r.closing]))}>
                <Download size={15} /> Excel (CSV)
              </button>
            </div>
            <div className="hidden p-3 font-semibold print:block">Doctor payable summary {from} to {to}</div>
            <table className="table">
              <thead>
                <tr>
                  <th>Doctor</th><th className="text-right">Opening</th><th className="text-right">OPD share</th><th className="text-right">Referral</th><th className="text-right">Lab</th>
                  <th className="text-right">Bonus</th><th className="text-right">Deduction</th><th className="text-right">Paid</th><th className="text-right">Payable</th><th className="print:hidden" />
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.doctor.id}>
                    <td>
                      <Link to={`/app/doctor-share/${r.doctor.id}`} className="font-medium hover:text-brand-700">{r.doctor.name}</Link>
                      <div className="text-xs text-slate-500">{r.doctor.type === 'external' ? 'Outside doctor' : r.doctor.specialization}</div>
                    </td>
                    <td className="text-right">{money(r.opening)}</td>
                    <td className="text-right">{money(r.opd_share)} <span className="text-xs text-slate-400">({r.opd_count})</span></td>
                    <td className="text-right">{money(r.referral_share)} <span className="text-xs text-slate-400">({r.referral_count})</span></td>
                    <td className="text-right">{money(r.lab_share)} <span className="text-xs text-slate-400">({r.lab_count})</span></td>
                    <td className="text-right">{money(r.bonus)}</td>
                    <td className="text-right">{money(r.deduction)}</td>
                    <td className="text-right">{money(r.paid)}</td>
                    <td className={`text-right font-semibold ${r.closing < 0 ? 'text-amber-600' : r.closing > 0 ? 'text-red-600' : ''}`}>
                      {money(r.closing)}{r.closing < 0 && <div className="text-[10px] font-normal">advance</div>}
                    </td>
                    <td className="whitespace-nowrap text-right print:hidden">
                      <button className="btn-primary btn px-2 py-1 text-xs" onClick={() => setPaying(r)}><Wallet size={13} /> Pay</button>
                      <Link to={`/app/doctor-share/${r.doctor.id}`} className="btn px-2 py-1 text-xs text-slate-600 hover:bg-slate-100"><FileText size={13} /> Statement</Link>
                    </td>
                  </tr>
                ))}
              </tbody>
              {t && (
                <tfoot>
                  <tr className="font-semibold">
                    <td className="px-3 py-2">Total</td>
                    <td className="px-3 py-2 text-right">{money(t.opening)}</td>
                    <td className="px-3 py-2 text-right">{money(t.opd_share)}</td>
                    <td className="px-3 py-2 text-right">{money(t.referral_share)}</td>
                    <td className="px-3 py-2 text-right">{money(t.lab_share)}</td>
                    <td className="px-3 py-2 text-right">{money(t.bonus)}</td>
                    <td className="px-3 py-2 text-right">{money(t.deduction)}</td>
                    <td className="px-3 py-2 text-right">{money(t.paid)}</td>
                    <td className="px-3 py-2 text-right">{money(t.closing)}</td>
                    <td />
                  </tr>
                </tfoot>
              )}
            </table>
            {summary.isSuccess && rows.length === 0 && <Empty>No doctor earnings yet. Shares are created when OPD tokens are booked.</Empty>}
          </div>
        </>
      )}

      {tab === 'payouts' && (
        <div className="card print-area overflow-x-auto">
          <table className="table">
            <thead><tr><th>Voucher</th><th>Date</th><th>Doctor</th><th>Type</th><th>Method / Ref</th><th className="text-right">Amount</th><th>By</th><th className="print:hidden" /></tr></thead>
            <tbody>
              {payouts.data?.map((p) => (
                <tr key={p.id}>
                  <td className="font-mono text-xs">{p.voucher_no}</td>
                  <td>{p.payout_date}</td>
                  <td><Link to={`/app/doctor-share/${p.doctor.id}`} className="hover:text-brand-700">{p.doctor.name}</Link></td>
                  <td><Badge value={payoutTypeLabel[p.type]} /></td>
                  <td className="text-xs capitalize">{p.payment_method ?? '—'} {p.reference_no && `· ${p.reference_no}`}</td>
                  <td className="text-right font-medium">{money(p.amount)}</td>
                  <td className="text-xs">{p.creator?.name}</td>
                  <td className="text-right print:hidden"><button className="btn px-2 py-1 text-slate-500 hover:bg-slate-100" title="Voucher" onClick={() => setVoucher(p)}><Printer size={14} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {payouts.isSuccess && payouts.data.length === 0 && <Empty>No payments in this period.</Empty>}
        </div>
      )}

      {paying && (
        <PayoutForm
          doctor={paying.doctor}
          balance={paying.closing}
          from={from}
          to={to}
          onClose={() => setPaying(null)}
          onSaved={(p) => {
            setPaying(null)
            setVoucher(p)
            qc.invalidateQueries({ queryKey: ['ds-summary'] })
            qc.invalidateQueries({ queryKey: ['ds-payouts'] })
          }}
        />
      )}
      {voucher && <PayoutVoucher payout={voucher} onClose={() => setVoucher(null)} />}
    </>
  )
}
