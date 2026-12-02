import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Empty, PageHeader, Stat } from '../../components/ui'
import { api, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { Purchase } from '../../lib/pharmacy'

type PurchaseReturn = { id: number; return_no: string; return_date: string; amount: string; notes: string | null; supplier: { id: number; name: string }; creator: { name: string } | null; items: { id: number; qty: number; medicine: { name: string }; batch: { batch_no: string } }[] }

export default function Purchases() {
  const { user } = useAuth()
  const canEdit = user?.role === 'hospital_admin' || user?.role === 'pharmacist'
  const [tab, setTab] = useState<'purchases' | 'returns'>('purchases')
  const [from, setFrom] = useState(() => today().slice(0, 8) + '01')
  const [to, setTo] = useState(today())

  const purchases = useQuery({ queryKey: ['purchases', from, to], queryFn: () => api.get<Purchase[]>('/pharmacy/purchases', { params: { from, to } }).then((r) => r.data), enabled: tab === 'purchases' })
  const returns = useQuery({ queryKey: ['purchase-returns', from, to], queryFn: () => api.get<PurchaseReturn[]>('/pharmacy/purchase-returns', { params: { from, to } }).then((r) => r.data), enabled: tab === 'returns' })
  const rows = purchases.data ?? []

  return (
    <>
      <PageHeader title="Purchases" subtitle="Stock received from suppliers"
        actions={canEdit && <Link to="/app/pharmacy/purchases/new" className="btn-primary btn"><Plus size={16} /> New purchase</Link>} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <button className={tab === 'purchases' ? 'btn-primary btn' : 'btn-light btn'} onClick={() => setTab('purchases')}>Purchases</button>
        <button className={tab === 'returns' ? 'btn-primary btn' : 'btn-light btn'} onClick={() => setTab('returns')}>Returns to supplier</button>
        <input type="date" className="input ml-auto w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        <span className="text-sm text-slate-500">to</span>
        <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>

      {tab === 'purchases' ? (
        <>
          <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-3">
            <Stat label="Bills" value={rows.length} />
            <Stat label="Purchase value" value={money(rows.reduce((a, p) => a + Number(p.net_amount), 0))} />
          </div>
          <div className="card overflow-x-auto">
            <table className="table">
              <thead><tr><th>Purchase #</th><th>Date</th><th>Supplier</th><th>Supplier bill</th><th className="text-right">Items</th><th className="text-right">Discount</th><th className="text-right">Net</th><th>By</th></tr></thead>
              <tbody>
                {rows.map((p) => (
                  <tr key={p.id}>
                    <td><Link className="font-medium text-brand-700" to={`/app/pharmacy/purchases/${p.id}`}>{p.purchase_no}</Link></td>
                    <td>{p.purchase_date}</td>
                    <td><Link to={`/app/pharmacy/suppliers/${p.supplier.id}`}>{p.supplier.name}</Link></td>
                    <td>{p.invoice_no}</td>
                    <td className="text-right">{p.items_count}</td>
                    <td className="text-right">{Number(p.discount) ? money(p.discount) : ''}</td>
                    <td className="text-right font-medium">{money(p.net_amount)}</td>
                    <td className="text-xs">{p.creator?.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {purchases.isSuccess && rows.length === 0 && <Empty />}
          </div>
        </>
      ) : (
        <div className="card overflow-x-auto">
          <table className="table">
            <thead><tr><th>Return #</th><th>Date</th><th>Supplier</th><th>Items</th><th className="text-right">Value</th><th>By</th></tr></thead>
            <tbody>
              {returns.data?.map((r) => (
                <tr key={r.id}>
                  <td className="font-medium">{r.return_no}</td><td>{r.return_date}</td>
                  <td><Link to={`/app/pharmacy/suppliers/${r.supplier.id}`}>{r.supplier.name}</Link></td>
                  <td className="text-sm">{r.items.map((i) => `${i.medicine?.name} (${i.batch?.batch_no}) × ${i.qty}`).join(', ')}{r.notes ? ` — ${r.notes}` : ''}</td>
                  <td className="text-right font-medium">{money(r.amount)}</td>
                  <td className="text-xs">{r.creator?.name}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {returns.isSuccess && returns.data.length === 0 && <Empty />}
        </div>
      )}
    </>
  )
}
