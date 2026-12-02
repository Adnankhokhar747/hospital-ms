import { useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Badge, Empty, PageHeader } from '../../components/ui'
import { api, money, today } from '../../lib/api'
import { labStatusLabel, type LabOrder } from '../../lib/lab'

export default function LabOrders() {
  const navigate = useNavigate()
  const [from, setFrom] = useState(today())
  const [to, setTo] = useState(today())
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const { data, isSuccess } = useQuery({
    queryKey: ['lab-orders', from, to, status, term],
    queryFn: () => api.get<LabOrder[]>('/lab/orders', { params: { from, to, status: status || undefined, search: term || undefined } }).then((r) => r.data),
    refetchInterval: 20000,
  })

  const rows = data ?? []
  const active = rows.filter((o) => o.status !== 'cancelled')

  return (
    <>
      <PageHeader
        title="Lab Worklist"
        subtitle={`${active.length} orders · Rs ${money(active.reduce((a, o) => a + Number(o.net_amount), 0))} billed`}
        actions={<Link to="/app/lab/new" className="btn-primary btn"><Plus size={16} /> New booking</Link>}
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
        <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All status</option>
          {['pending', 'collected', 'in_progress', 'completed', 'cancelled'].map((s) => <option key={s} value={s}>{labStatusLabel[s]}</option>)}
        </select>
        <input className="input max-w-xs" placeholder="Order #, patient, MR, phone" value={search} onChange={(e) => setSearch(e.target.value)} />
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Order</th><th>Patient</th><th>Tests</th><th>Ref by</th><th className="text-right">Net</th><th className="text-right">Due</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((o) => {
              const due = Number(o.net_amount) - Number(o.paid_amount)
              return (
                <tr key={o.id} className={`cursor-pointer hover:bg-slate-50 ${o.status === 'cancelled' ? 'opacity-50' : ''}`} onClick={() => navigate(`/app/lab/orders/${o.id}`)}>
                  <td><div className="font-mono text-xs font-medium">{o.order_no}</div><div className="text-xs text-slate-500">{o.order_date}</div></td>
                  <td><div className="font-medium">{o.patient.name}</div><div className="text-xs text-slate-500">{o.patient.mr_no} · {o.patient.phone}</div></td>
                  <td className="max-w-xs">
                    <div className="flex flex-wrap gap-1">
                      {o.items.map((i) => (
                        <span key={i.id} className={`rounded px-1.5 py-0.5 text-[11px] ${i.status === 'verified' ? 'bg-emerald-100 text-emerald-700' : i.status === 'resulted' ? 'bg-sky-100 text-sky-700' : 'bg-slate-100 text-slate-600'}`}>
                          {i.test_name}
                        </span>
                      ))}
                    </div>
                  </td>
                  <td className="text-xs">{o.referred_by?.name ?? 'Self'}</td>
                  <td className="text-right">{money(o.net_amount)}</td>
                  <td className={`text-right ${due > 0 && o.status !== 'cancelled' ? 'font-medium text-red-600' : ''}`}>{o.status === 'cancelled' ? '—' : money(due)}</td>
                  <td><Badge value={o.status === 'completed' ? 'completed' : o.status} /></td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {isSuccess && rows.length === 0 && <Empty>No lab orders.</Empty>}
      </div>
    </>
  )
}
