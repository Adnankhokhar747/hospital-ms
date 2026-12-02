import { useQuery } from '@tanstack/react-query'
import { Download, Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Empty, PageHeader, Stat } from '../../components/ui'
import { api, money, today } from '../../lib/api'
import { downloadCsv } from '../../lib/csv'
import type { Sale } from '../../lib/pharmacy'

export default function Sales() {
  const [from, setFrom] = useState(today())
  const [to, setTo] = useState(today())
  const [search, setSearch] = useState('')

  const { data, isSuccess } = useQuery({
    queryKey: ['pharmacy-sales', from, to, search],
    queryFn: () => api.get<Sale[]>('/pharmacy/sales', { params: { from, to, search: search || undefined } }).then((r) => r.data),
  })
  const rows = data ?? []
  const net = rows.reduce((a, s) => a + Number(s.net_amount), 0)
  const returned = rows.reduce((a, s) => a + Number(s.returned_amount), 0)
  const due = rows.reduce((a, s) => a + Number(s.net_amount) - Number(s.paid_amount), 0)

  return (
    <>
      <PageHeader title="Medicine Sales" subtitle="Bills issued from the medical store"
        actions={<Link to="/app/pharmacy/pos" className="btn-primary btn"><Plus size={16} /> New sale</Link>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="text-sm text-slate-500">to</span>
        <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        <input className="input w-60" placeholder="Bill # / customer / phone" value={search} onChange={(e) => setSearch(e.target.value)} />
        <button className="btn-light btn ml-auto" onClick={() => downloadCsv(`pharmacy-sales-${from}-${to}`, ['Bill', 'Date', 'Customer', 'MR', 'Items', 'Net', 'Paid', 'Returned', 'Method', 'User'],
          rows.map((s) => [s.sale_no, s.sale_date, s.patient?.name ?? s.customer_name ?? 'Walk-in', s.patient?.mr_no, s.items_count, s.net_amount, s.paid_amount, s.returned_amount, s.payment_method, s.creator?.name]))}>
          <Download size={15} /> CSV
        </button>
      </div>
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Bills" value={rows.length} />
        <Stat label="Net sales" value={money(net)} />
        <Stat label="Returned" value={money(returned)} />
        <Stat label="On patient account" value={money(due)} />
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Bill #</th><th>Date</th><th>Customer</th><th className="text-right">Items</th><th className="text-right">Net</th><th className="text-right">Paid</th><th className="text-right">Returned</th><th>Method</th><th>By</th></tr></thead>
          <tbody>
            {rows.map((s) => (
              <tr key={s.id}>
                <td><Link className="font-medium text-brand-700" to={`/app/pharmacy/sales/${s.id}`}>{s.sale_no}</Link></td>
                <td>{s.sale_date}</td>
                <td>{s.patient ? <>{s.patient.name} <span className="text-xs text-slate-500">{s.patient.mr_no}</span></> : s.customer_name || 'Walk-in'}</td>
                <td className="text-right">{s.items_count}</td>
                <td className="text-right font-medium">{money(s.net_amount)}</td>
                <td className="text-right">{money(s.paid_amount)}</td>
                <td className="text-right">{Number(s.returned_amount) ? money(s.returned_amount) : ''}</td>
                <td className="text-xs capitalize">{s.payment_method}</td>
                <td className="text-xs">{s.creator?.name}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {isSuccess && rows.length === 0 && <Empty />}
      </div>
    </>
  )
}
