import { useQuery } from '@tanstack/react-query'
import { Download, FileDown, Printer } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Empty, PageHeader, Stat } from '../../components/ui'
import { api, money, today } from '../../lib/api'
import { downloadCsv } from '../../lib/csv'
import { downloadPdf } from '../../lib/pdf'
import { printDoc } from '../../lib/print'

const reports = [
  { key: 'daily-cash', label: 'Daily cash / collection' },
  { key: 'doctor-opd', label: 'Doctor-wise OPD & share' },
  { key: 'referrals', label: 'Referral commission' },
  { key: 'lab-tests', label: 'Laboratory income' },
  { key: 'dues', label: 'Patient dues (receivable)' },
] as const
type Key = (typeof reports)[number]['key']


export default function Reports() {
  const [active, setActive] = useState<Key>('daily-cash')
  const [from, setFrom] = useState(today())
  const [to, setTo] = useState(today())

  return (
    <>
      <PageHeader title="Reports" subtitle="All amounts in Rs" />
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        {reports.map((r) => (
          <button key={r.key} onClick={() => setActive(r.key)} className={active === r.key ? 'btn-primary btn' : 'btn-light btn'}>{r.label}</button>
        ))}
      </div>
      {active !== 'dues' && (
        <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
          <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="text-sm text-slate-500">to</span>
          <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
          <button className="btn-light btn" onClick={() => printDoc('page', { title: `${reports.find((r) => r.key === active)?.label} · ${from} to ${to}` })}><Printer size={15} /> Print</button>
        </div>
      )}
      <div className="print-area">
        {active === 'daily-cash' && <DailyCash from={from} to={to} />}
        {active === 'doctor-opd' && <DoctorOpd from={from} to={to} />}
        {active === 'referrals' && <Referrals from={from} to={to} />}
        {active === 'lab-tests' && <LabIncome from={from} to={to} />}
        {active === 'dues' && <Dues />}
      </div>
    </>
  )
}

type Cash = {
  received: number; refunded: number; net: number
  doctor_payouts: number; doctor_payouts_cash: number; supplier_payments: number; supplier_payments_cash: number; salaries: number; salaries_cash: number; advances: number; advances_cash: number; expenses: number; expenses_cash: number; asset_purchases?: number; asset_purchases_cash?: number; cash_in_hand: number
  by_method: Record<string, number>; by_user: Record<string, number>; by_module: Record<string, number>
  entries: { key: string; date: string; module: string; patient: { id: number; mr_no: string; name: string } | null; party: string | null; description: string; method: string | null; reference_no: string | null; in: number; out: number; user: string | null }[]
}

function DailyCash({ from, to }: { from: string; to: string }) {
  const { data } = useQuery({ queryKey: ['r-cash', from, to], queryFn: () => api.get<Cash>('/reports/daily-cash', { params: { from, to } }).then((r) => r.data) })
  if (!data) return null
  const Breakdown = ({ title, obj }: { title: string; obj: Record<string, number> }) => (
    <div className="card p-4">
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      {Object.entries(obj).map(([k, v]) => (
        <div key={k} className="flex justify-between border-b border-slate-100 py-1 text-sm last:border-0"><span className="capitalize">{k}</span><span>{money(v)}</span></div>
      ))}
      {Object.keys(obj).length === 0 && <div className="text-sm text-slate-400">—</div>}
    </div>
  )
  return (
    <>
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
        <Stat label="Received" value={money(data.received)} />
        <Stat label="Refunded" value={money(data.refunded)} />
        <Stat label="Net collection" value={money(data.net)} />
        <Stat label="Doctor payouts" value={money(data.doctor_payouts)} hint={`${money(data.doctor_payouts_cash)} in cash`} />
        <Stat label="Supplier payments" value={money(data.supplier_payments)} hint={`${money(data.supplier_payments_cash)} in cash`} />
        <Stat label="Salaries & advances" value={money(data.salaries + data.advances)} hint={`${money(data.salaries_cash + data.advances_cash)} in cash`} />
        <Stat label="Expenses" value={money(data.expenses)} hint={`${money(data.expenses_cash)} in cash${data.asset_purchases ? ` · assets bought ${money(data.asset_purchases)} (${money(data.asset_purchases_cash)} cash)` : ''}`} />
        <Stat label="Cash in hand" value={money(data.cash_in_hand)} hint="Net cash after all cash payouts" />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Breakdown title="By payment method" obj={data.by_method} />
        <Breakdown title="By user (cash closing)" obj={data.by_user} />
        <Breakdown title="By module" obj={data.by_module} />
      </div>
      <div className="card mt-4 overflow-x-auto">
        <div className="flex justify-end gap-2 p-2 print:hidden">
          <button className="btn-light btn" onClick={() => downloadPdf('/reports/daily-cash/pdf', { from, to }, `cash-${from}-${to}`)}><FileDown size={15} /> PDF</button>
          <button className="btn-light btn" onClick={() => downloadCsv(`cash-${from}-${to}`, ['Date', 'Module', 'MR', 'Patient / customer', 'Description', 'Method', 'Reference', 'Received', 'Refunded', 'User'],
            data.entries.map((e) => [e.date, e.module, e.patient?.mr_no, e.party, e.description, e.method, e.reference_no, e.in, e.out, e.user]))}>
            <Download size={15} /> Excel (CSV)
          </button>
        </div>
        <table className="table">
          <thead><tr><th>Date</th><th>Patient / customer</th><th>Description</th><th>Method / Ref</th><th className="text-right">Received</th><th className="text-right">Refunded</th><th>User</th></tr></thead>
          <tbody>
            {data.entries.map((e) => (
              <tr key={e.key}>
                <td>{e.date}</td>
                <td>{e.patient ? <><Link to={`/app/patients/${e.patient.id}`}>{e.patient.name}</Link> <span className="text-xs text-slate-500">{e.patient.mr_no}</span></> : e.party}</td>
                <td>{e.description} <span className="text-xs capitalize text-slate-400">· {e.module}</span></td>
                <td className="text-xs">{e.method} {e.reference_no && `· ${e.reference_no}`}</td>
                <td className="text-right">{Number(e.in) ? money(e.in) : ''}</td>
                <td className="text-right">{Number(e.out) ? money(e.out) : ''}</td>
                <td className="text-xs">{e.user}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.entries.length === 0 && <Empty />}
      </div>
    </>
  )
}

type DocRow = { doctor: { id: number; name: string; specialization: string | null }; tokens: number; new: number; followup: number; gross: number; discount: number; net: number; received: number; doctor_share: number; referral_share: number; hospital_share: number }

function DoctorOpd({ from, to }: { from: string; to: string }) {
  const { data } = useQuery({ queryKey: ['r-doc', from, to], queryFn: () => api.get<{ rows: DocRow[]; totals: Record<string, number> }>('/reports/doctor-opd', { params: { from, to } }).then((r) => r.data) })
  if (!data) return null
  return (
    <div className="card overflow-x-auto">
      <div className="flex justify-end p-2 print:hidden">
        <button className="btn-light btn" onClick={() => downloadCsv(`doctor-opd-${from}-${to}`, ['Doctor', 'Tokens', 'New', 'Follow-up', 'Gross', 'Discount', 'Net', 'Received', 'Doctor share', 'Referral', 'Hospital'],
          data.rows.map((r) => [r.doctor.name, r.tokens, r.new, r.followup, r.gross, r.discount, r.net, r.received, r.doctor_share, r.referral_share, r.hospital_share]))}>
          <Download size={15} /> Excel (CSV)
        </button>
      </div>
      <table className="table">
        <thead><tr><th>Doctor</th><th className="text-right">Tokens</th><th className="text-right">New / F-up</th><th className="text-right">Gross</th><th className="text-right">Discount</th><th className="text-right">Net</th><th className="text-right">Received</th><th className="text-right">Doctor share</th><th className="text-right">Referral</th><th className="text-right">Hospital</th></tr></thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.doctor.id}>
              <td className="font-medium">{r.doctor.name}</td>
              <td className="text-right">{r.tokens}</td>
              <td className="text-right">{r.new} / {r.followup}</td>
              <td className="text-right">{money(r.gross)}</td>
              <td className="text-right">{money(r.discount)}</td>
              <td className="text-right">{money(r.net)}</td>
              <td className="text-right">{money(r.received)}</td>
              <td className="text-right font-medium">{money(r.doctor_share)}</td>
              <td className="text-right">{money(r.referral_share)}</td>
              <td className="text-right font-medium">{money(r.hospital_share)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-semibold">
            <td className="px-3 py-2">Total</td><td className="px-3 py-2 text-right">{data.totals.tokens}</td><td /><td /><td />
            <td className="px-3 py-2 text-right">{money(data.totals.net)}</td><td />
            <td className="px-3 py-2 text-right">{money(data.totals.doctor_share)}</td>
            <td className="px-3 py-2 text-right">{money(data.totals.referral_share)}</td>
            <td className="px-3 py-2 text-right">{money(data.totals.hospital_share)}</td>
          </tr>
        </tfoot>
      </table>
      {data.rows.length === 0 && <Empty />}
    </div>
  )
}

function Referrals({ from, to }: { from: string; to: string }) {
  type Row = { doctor: { id: number; name: string; type: string }; patients: number; visits: number; business: number; commission: number }
  const { data } = useQuery({ queryKey: ['r-ref', from, to], queryFn: () => api.get<{ rows: Row[] }>('/reports/referrals', { params: { from, to } }).then((r) => r.data) })
  if (!data) return null
  return (
    <div className="card overflow-x-auto">
      <table className="table">
        <thead><tr><th>Referring doctor</th><th>Type</th><th className="text-right">Patients</th><th className="text-right">Visits</th><th className="text-right">Business</th><th className="text-right">Commission</th></tr></thead>
        <tbody>
          {data.rows.map((r) => (
            <tr key={r.doctor.id}>
              <td className="font-medium">{r.doctor.name}</td>
              <td className="capitalize">{r.doctor.type === 'external' ? 'Outside' : 'Hospital'}</td>
              <td className="text-right">{r.patients}</td>
              <td className="text-right">{r.visits}</td>
              <td className="text-right">{money(r.business)}</td>
              <td className="text-right font-medium">{money(r.commission)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {data.rows.length === 0 && <Empty />}
    </div>
  )
}

type Lab = {
  orders: number; tests_count: number; gross: number; discount: number; net: number; received: number; due: number; doctor_commission: number
  tests: { test: string; category: string; count: number; amount: number }[]
  categories: Record<string, { count: number; amount: number }>
  by_doctor: { doctor: string; orders: number; business: number; commission: number }[]
}

function LabIncome({ from, to }: { from: string; to: string }) {
  const { data } = useQuery({ queryKey: ['r-lab', from, to], queryFn: () => api.get<Lab>('/reports/lab-tests', { params: { from, to } }).then((r) => r.data) })
  if (!data) return null
  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Orders / tests" value={`${data.orders} / ${data.tests_count}`} />
        <Stat label="Net billed" value={money(data.net)} hint={`Gross ${money(data.gross)} − discount ${money(data.discount)}`} />
        <Stat label="Received" value={money(data.received)} />
        <Stat label="Due" value={money(data.due)} />
        <Stat label="Doctor commission" value={money(data.doctor_commission)} hint={`Lab net after commission ${money(data.net - data.doctor_commission)}`} />
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="card overflow-x-auto lg:col-span-2">
          <div className="flex items-center justify-between p-3">
            <h3 className="text-sm font-semibold">Test-wise</h3>
            <button className="btn-light btn print:hidden" onClick={() => downloadCsv(`lab-tests-${from}-${to}`, ['Test', 'Category', 'Count', 'Amount'], data.tests.map((t) => [t.test, t.category, t.count, t.amount]))}>
              <Download size={15} /> CSV
            </button>
          </div>
          <table className="table">
            <thead><tr><th>Test</th><th>Category</th><th className="text-right">Count</th><th className="text-right">Amount</th></tr></thead>
            <tbody>
              {data.tests.map((t) => (
                <tr key={t.test}><td>{t.test}</td><td className="text-xs">{t.category}</td><td className="text-right">{t.count}</td><td className="text-right">{money(t.amount)}</td></tr>
              ))}
            </tbody>
          </table>
          {data.tests.length === 0 && <Empty />}
        </div>
        <div className="space-y-4">
          <div className="card p-4">
            <h3 className="mb-2 text-sm font-semibold">By category</h3>
            {Object.entries(data.categories).map(([k, v]) => (
              <div key={k} className="flex justify-between border-b border-slate-100 py-1 text-sm last:border-0"><span>{k} <span className="text-xs text-slate-400">({v.count})</span></span><span>{money(v.amount)}</span></div>
            ))}
          </div>
          <div className="card p-4">
            <h3 className="mb-2 text-sm font-semibold">Referring doctors</h3>
            {data.by_doctor.map((d) => (
              <div key={d.doctor} className="flex justify-between border-b border-slate-100 py-1 text-sm last:border-0">
                <span>{d.doctor} <span className="text-xs text-slate-400">({d.orders})</span></span><span>{money(d.commission)}</span>
              </div>
            ))}
            {data.by_doctor.length === 0 && <div className="text-sm text-slate-400">—</div>}
          </div>
        </div>
      </div>
    </>
  )
}

function Dues() {
  type Row = { patient_id: number; balance: number; last_entry: string; patient: { id: number; mr_no: string; name: string; phone: string | null } }
  const { data } = useQuery({ queryKey: ['r-dues'], queryFn: () => api.get<Row[]>('/reports/dues').then((r) => r.data) })
  if (!data) return null
  return (
    <div className="card overflow-x-auto">
      <table className="table">
        <thead><tr><th>MR #</th><th>Patient</th><th>Phone</th><th>Last entry</th><th className="text-right">Balance due</th></tr></thead>
        <tbody>
          {data.map((r) => (
            <tr key={r.patient_id}>
              <td className="font-mono text-xs">{r.patient.mr_no}</td>
              <td><Link className="font-medium hover:text-brand-700" to={`/app/patients/${r.patient.id}`}>{r.patient.name}</Link></td>
              <td>{r.patient.phone ?? '—'}</td>
              <td>{r.last_entry}</td>
              <td className="text-right font-medium text-red-600">{money(r.balance)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot><tr className="font-semibold"><td colSpan={4} className="px-3 py-2">Total receivable</td><td className="px-3 py-2 text-right">{money(data.reduce((s, r) => s + Number(r.balance), 0))}</td></tr></tfoot>
      </table>
      {data.length === 0 && <Empty>No dues. 🎉</Empty>}
    </div>
  )
}
