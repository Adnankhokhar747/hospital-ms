import { useQuery } from '@tanstack/react-query'
import { FileText, ShoppingCart } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { PrescriptionModal } from '../../components/PrescriptionPrint'
import { Badge, Empty, PageHeader } from '../../components/ui'
import { api, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { Prescription } from '../../lib/clinical'

/** Medical store: doctors' prescriptions waiting to be dispensed. */
export default function Prescriptions({ opd = false }: { opd?: boolean }) {
  const { user } = useAuth()
  const [date, setDate] = useState(today())
  const [pending, setPending] = useState(!opd)
  const [search, setSearch] = useState('')
  const [view, setView] = useState<Prescription | null>(null)
  const canSell = !opd && ['hospital_admin', 'pharmacist'].includes(user?.role ?? '')

  const q = useQuery({
    queryKey: ['pharmacy-rx', opd, date, pending, search],
    queryFn: () => api.get<Prescription[]>(opd ? '/prescriptions' : '/pharmacy/prescriptions', { params: { date, pending: pending ? 1 : undefined, search: search || undefined } }).then((r) => r.data),
    refetchInterval: 20000,
  })
  const rows = q.data ?? []

  return (
    <>
      <PageHeader title="Prescriptions" subtitle={opd ? 'Prescriptions written in OPD — view and reprint' : 'Written by doctors in OPD. Dispense to load the medicines into the POS.'} />
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="date" className="input w-auto" value={date} onChange={(e) => setDate(e.target.value)} />
        <input className="input w-60" placeholder="Rx #, patient, MR #, phone" value={search} onChange={(e) => setSearch(e.target.value)} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={pending} onChange={(e) => setPending(e.target.checked)} /> Not dispensed only</label>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Rx #</th><th>Time</th><th>Patient</th><th>Doctor</th><th>Medicines</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.map((rx) => (
              <tr key={rx.id}>
                <td className="whitespace-nowrap font-mono text-xs">{rx.rx_no}</td>
                <td className="whitespace-nowrap text-xs">{new Date(rx.created_at).toLocaleTimeString('en-GB', { timeStyle: 'short' })}{rx.visit ? ` · T#${rx.visit.token_no}` : ''}</td>
                <td>
                  <div className="font-medium">{rx.patient.name}</div>
                  <div className="text-xs text-slate-500">{rx.patient.mr_no}{rx.patient.panel ? ` · ${rx.patient.panel.name}` : ''}</div>
                </td>
                <td className="text-sm">{rx.doctor?.name}</td>
                <td className="max-w-xs text-xs">{rx.items.map((i) => i.name).join(', ') || '—'}</td>
                <td>{rx.sale ? <span className="text-xs text-emerald-700">Sold · {rx.sale.sale_no} (Rs {money(rx.sale.net_amount)})</span> : <Badge value="waiting" />}</td>
                <td className="whitespace-nowrap text-right">
                  <button className="btn-light btn px-2 py-1 text-xs" onClick={() => setView(rx)}><FileText size={13} /> View</button>
                  {canSell && !rx.sale && rx.items.length > 0 && (
                    <Link to={`/app/pharmacy/pos?rx=${rx.id}`} className="btn-primary btn ml-1 px-2 py-1 text-xs"><ShoppingCart size={13} /> Dispense</Link>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {q.isSuccess && rows.length === 0 && <Empty>No prescriptions{pending ? ' waiting' : ''} for this day.</Empty>}
      </div>
      {view && <PrescriptionModal rx={view} onClose={() => setView(null)} />}
    </>
  )
}
