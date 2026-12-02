import { useQuery } from '@tanstack/react-query'
import { Download, Printer } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Empty, PageHeader, Stat } from '../../components/ui'
import { api, money, today } from '../../lib/api'
import { downloadCsv } from '../../lib/csv'
import type { Batch } from '../../lib/pharmacy'
import { printDoc } from '../../lib/print'

const tabs = [
  { key: 'sales', label: 'Sales & profit' },
  { key: 'stock', label: 'Stock valuation' },
  { key: 'expiry', label: 'Expiry' },
  { key: 'purchases', label: 'Purchases' },
  { key: 'payables', label: 'Supplier payables' },
] as const
type Key = (typeof tabs)[number]['key']

export default function PharmacyReports() {
  const [active, setActive] = useState<Key>('sales')
  const [from, setFrom] = useState(today())
  const [to, setTo] = useState(today())
  const ranged = active === 'sales' || active === 'purchases'

  return (
    <>
      <PageHeader title="Medical Store Reports" subtitle="All amounts in Rs" />
      <div className="mb-4 flex flex-wrap gap-2 print:hidden">
        {tabs.map((t) => <button key={t.key} onClick={() => setActive(t.key)} className={active === t.key ? 'btn-primary btn' : 'btn-light btn'}>{t.label}</button>)}
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        {ranged && <>
          <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="text-sm text-slate-500">to</span>
          <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        </>}
        <button className="btn-light btn" onClick={() => printDoc('page')}><Printer size={15} /> Print</button>
      </div>
      <div className="print-area">
        {active === 'sales' && <SalesReport from={from} to={to} />}
        {active === 'stock' && <StockReport />}
        {active === 'expiry' && <ExpiryReport />}
        {active === 'purchases' && <PurchasesReport from={from} to={to} />}
        {active === 'payables' && <Payables />}
      </div>
    </>
  )
}

const Breakdown = ({ title, obj }: { title: string; obj: Record<string, number> }) => (
  <div className="card p-4">
    <h3 className="mb-2 text-sm font-semibold">{title}</h3>
    {Object.entries(obj).map(([k, v]) => <div key={k} className="flex justify-between border-b border-slate-100 py-1 text-sm last:border-0"><span className="capitalize">{k}</span><span>{money(v)}</span></div>)}
    {Object.keys(obj).length === 0 && <div className="text-sm text-slate-400">—</div>}
  </div>
)

type SalesData = {
  bills: number; gross: number; discount: number; net: number; returns: number; net_sales: number; cost: number; profit: number; credit: number; walk_in: number; patients: number
  by_method: Record<string, number>; by_user: Record<string, number>
  top_medicines: { medicine_id: number; medicine_name: string; qty: number; amount: number; margin: number }[]
}

function SalesReport({ from, to }: { from: string; to: string }) {
  const { data } = useQuery({ queryKey: ['ph-r-sales', from, to], queryFn: () => api.get<SalesData>('/pharmacy/reports/sales', { params: { from, to } }).then((r) => r.data) })
  if (!data) return null
  const margin = data.net_sales > 0 ? (data.profit / data.net_sales) * 100 : 0
  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-6">
        <Stat label="Bills" value={data.bills} />
        <Stat label="Gross" value={money(data.gross)} hint={`Discount ${money(data.discount)}`} />
        <Stat label="Returns" value={money(data.returns)} />
        <Stat label="Net sales" value={money(data.net_sales)} />
        <Stat label="Cost of goods" value={money(data.cost)} />
        <Stat label="Gross profit" value={money(data.profit)} hint={`${margin.toFixed(1)}% margin`} />
      </div>
      <div className="mt-4 grid gap-4 md:grid-cols-3">
        <Breakdown title="Collected by method" obj={data.by_method} />
        <Breakdown title="Sales by user" obj={data.by_user} />
        <Breakdown title="Customer type" obj={{ 'walk-in': data.walk_in, 'hospital patients': data.patients, 'on patient account (credit)': data.credit }} />
      </div>
      <div className="card mt-4 overflow-x-auto">
        <div className="flex items-center justify-between p-3">
          <h3 className="text-sm font-semibold">Medicine-wise sales</h3>
          <button className="btn-light btn print:hidden" onClick={() => downloadCsv(`medicine-sales-${from}-${to}`, ['Medicine', 'Qty', 'Amount', 'Margin'], data.top_medicines.map((m) => [m.medicine_name, m.qty, m.amount, m.margin]))}><Download size={15} /> CSV</button>
        </div>
        <table className="table">
          <thead><tr><th>Medicine</th><th className="text-right">Qty sold</th><th className="text-right">Amount</th><th className="text-right">Margin</th></tr></thead>
          <tbody>
            {data.top_medicines.map((m) => (
              <tr key={`${m.medicine_id}-${m.medicine_name}`}><td><Link to={`/app/pharmacy/medicines/${m.medicine_id}`}>{m.medicine_name}</Link></td><td className="text-right">{m.qty}</td><td className="text-right">{money(m.amount)}</td><td className="text-right">{money(m.margin)}</td></tr>
            ))}
          </tbody>
        </table>
        {data.top_medicines.length === 0 && <Empty />}
      </div>
    </>
  )
}

type StockData = { cost_value: number; sale_value: number; items: number; rows: { medicine: { id: number; name: string; strength: string | null; rack: string | null; reorder_level: number }; stock: number; expired: number; cost_value: number; sale_value: number; batches: number; low: boolean }[] }

function StockReport() {
  const { data } = useQuery({ queryKey: ['ph-r-stock'], queryFn: () => api.get<StockData>('/pharmacy/reports/stock').then((r) => r.data) })
  if (!data) return null
  return (
    <>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Medicines in stock" value={data.items} />
        <Stat label="Stock value (cost)" value={money(data.cost_value)} />
        <Stat label="Stock value (sale)" value={money(data.sale_value)} />
        <Stat label="Expected margin" value={money(data.sale_value - data.cost_value)} />
      </div>
      <div className="card mt-4 overflow-x-auto">
        <div className="flex justify-end p-2 print:hidden">
          <button className="btn-light btn" onClick={() => downloadCsv('stock-valuation', ['Medicine', 'Rack', 'Stock', 'Expired', 'Batches', 'Cost value', 'Sale value'],
            data.rows.map((r) => [`${r.medicine.name} ${r.medicine.strength ?? ''}`, r.medicine.rack, r.stock, r.expired, r.batches, r.cost_value, r.sale_value]))}><Download size={15} /> CSV</button>
        </div>
        <table className="table">
          <thead><tr><th>Medicine</th><th>Rack</th><th className="text-right">Stock</th><th className="text-right">Expired</th><th className="text-right">Batches</th><th className="text-right">Cost value</th><th className="text-right">Sale value</th></tr></thead>
          <tbody>
            {data.rows.map((r) => (
              <tr key={r.medicine.id}>
                <td><Link to={`/app/pharmacy/medicines/${r.medicine.id}`}>{r.medicine.name} {r.medicine.strength}</Link> {r.low && <span className="text-[10px] font-semibold uppercase text-red-600">low</span>}</td>
                <td>{r.medicine.rack}</td><td className="text-right">{r.stock}</td><td className="text-right">{r.expired || ''}</td><td className="text-right">{r.batches}</td>
                <td className="text-right">{money(r.cost_value)}</td><td className="text-right">{money(r.sale_value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data.rows.length === 0 && <Empty />}
      </div>
    </>
  )
}

type ExpiryRow = Batch & { expired: boolean; days_left: number; cost_value: number }

function ExpiryReport() {
  const [days, setDays] = useState(90)
  const { data } = useQuery({ queryKey: ['ph-r-expiry', days], queryFn: () => api.get<ExpiryRow[]>('/pharmacy/reports/expiry', { params: { days } }).then((r) => r.data) })
  const rows = data ?? []
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2 print:hidden">
        <span className="text-sm">Expiring within</span>
        <select className="input w-auto" value={days} onChange={(e) => setDays(Number(e.target.value))}>
          {[30, 60, 90, 180, 365].map((d) => <option key={d} value={d}>{d} days</option>)}
        </select>
        <span className="text-sm text-slate-500">(already expired stock is always listed)</span>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-3">
        <Stat label="Expired batches" value={rows.filter((r) => r.expired).length} hint={`Rs ${money(rows.filter((r) => r.expired).reduce((a, r) => a + r.cost_value, 0))} at cost`} />
        <Stat label="Expiring soon" value={rows.filter((r) => !r.expired).length} hint={`Rs ${money(rows.filter((r) => !r.expired).reduce((a, r) => a + r.cost_value, 0))} at cost`} />
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Medicine</th><th>Batch</th><th>Rack</th><th>Expiry</th><th className="text-right">Days left</th><th className="text-right">Qty</th><th className="text-right">Cost value</th></tr></thead>
          <tbody>
            {rows.map((b) => (
              <tr key={b.id} className={b.expired ? 'bg-red-50' : b.days_left <= 30 ? 'bg-amber-50' : ''}>
                <td><Link to={`/app/pharmacy/medicines/${b.medicine_id}`}>{b.medicine?.name} {b.medicine?.strength}</Link></td>
                <td>{b.batch_no}</td><td>{b.medicine?.rack}</td><td>{b.expiry_date}</td>
                <td className="text-right">{b.expired ? <span className="font-semibold text-red-600">EXPIRED</span> : b.days_left}</td>
                <td className="text-right">{b.qty}</td><td className="text-right">{money(b.cost_value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {data && rows.length === 0 && <Empty>Nothing expiring in this window.</Empty>}
      </div>
    </>
  )
}

type PurchasesData = { count: number; net: number; by_supplier: { supplier: string; bills: number; amount: number }[] }

function PurchasesReport({ from, to }: { from: string; to: string }) {
  const { data } = useQuery({ queryKey: ['ph-r-purchases', from, to], queryFn: () => api.get<PurchasesData>('/pharmacy/reports/purchases', { params: { from, to } }).then((r) => r.data) })
  if (!data) return null
  return (
    <>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
        <Stat label="Purchase bills" value={data.count} />
        <Stat label="Purchase value" value={money(data.net)} />
      </div>
      <div className="card mt-4 overflow-x-auto">
        <table className="table">
          <thead><tr><th>Supplier</th><th className="text-right">Bills</th><th className="text-right">Amount</th></tr></thead>
          <tbody>{data.by_supplier.map((r) => <tr key={r.supplier}><td>{r.supplier}</td><td className="text-right">{r.bills}</td><td className="text-right">{money(r.amount)}</td></tr>)}</tbody>
        </table>
        {data.by_supplier.length === 0 && <Empty />}
      </div>
    </>
  )
}

function Payables() {
  const { data } = useQuery({ queryKey: ['ph-r-payables'], queryFn: () => api.get<{ total: number; rows: { supplier: { id: number; name: string; phone: string | null }; balance: number }[] }>('/pharmacy/reports/payables').then((r) => r.data) })
  if (!data) return null
  return (
    <>
      <div className="grid grid-cols-2 gap-4 md:grid-cols-3"><Stat label="Total payable to suppliers" value={money(data.total)} /></div>
      <div className="card mt-4 overflow-x-auto">
        <table className="table">
          <thead><tr><th>Supplier</th><th>Phone</th><th className="text-right">Balance</th></tr></thead>
          <tbody>{data.rows.map((r) => <tr key={r.supplier.id}><td><Link className="text-brand-700" to={`/app/pharmacy/suppliers/${r.supplier.id}`}>{r.supplier.name}</Link></td><td>{r.supplier.phone}</td><td className="text-right font-medium">{money(r.balance)}</td></tr>)}</tbody>
        </table>
        {data.rows.length === 0 && <Empty>No outstanding balances.</Empty>}
      </div>
    </>
  )
}
