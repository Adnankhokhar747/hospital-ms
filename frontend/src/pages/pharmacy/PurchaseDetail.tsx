import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { Link, useParams } from 'react-router'
import { PageHeader, Stat } from '../../components/ui'
import { api, money } from '../../lib/api'
import type { Purchase } from '../../lib/pharmacy'
import { printDoc } from '../../lib/print'

export default function PurchaseDetail() {
  const { id } = useParams()
  const { data: p } = useQuery({ queryKey: ['purchase', id], queryFn: () => api.get<Purchase>(`/pharmacy/purchases/${id}`).then((r) => r.data) })
  if (!p) return null

  return (
    <div className="card print-area p-5">
      <PageHeader title={`Purchase ${p.purchase_no}`} subtitle={`${p.purchase_date} · entered by ${p.creator?.name ?? '—'}`}
        actions={<button className="btn-light btn print:hidden" onClick={() => printDoc('page')}><Printer size={15} /> Print</button>} />
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Supplier" value={<Link className="text-brand-700" to={`/app/pharmacy/suppliers/${p.supplier.id}`}>{p.supplier.name}</Link>} hint={p.supplier.phone ?? undefined} />
        <Stat label="Supplier bill #" value={p.invoice_no || '—'} />
        <Stat label="Gross / discount" value={money(p.gross)} hint={`Discount ${money(p.discount)}`} />
        <Stat label="Net amount" value={money(p.net_amount)} />
      </div>
      <table className="table">
        <thead><tr><th>Medicine</th><th>Batch</th><th>Expiry</th><th className="text-right">Qty</th><th className="text-right">Bonus</th><th className="text-right">Cost</th><th className="text-right">Sale</th><th className="text-right">Amount</th></tr></thead>
        <tbody>
          {p.items?.map((i) => (
            <tr key={i.id}>
              <td><Link to={`/app/pharmacy/medicines/${i.medicine.id}`}>{i.medicine.name} {i.medicine.strength}</Link></td>
              <td>{i.batch_no}</td><td>{i.expiry_date ?? '—'}</td>
              <td className="text-right">{i.qty}</td><td className="text-right">{i.bonus_qty || ''}</td>
              <td className="text-right">{money(i.purchase_price)}</td><td className="text-right">{money(i.sale_price)}</td>
              <td className="text-right">{money(i.line_total)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {p.notes && <p className="mt-3 text-sm text-slate-600">Notes: {p.notes}</p>}
    </div>
  )
}
