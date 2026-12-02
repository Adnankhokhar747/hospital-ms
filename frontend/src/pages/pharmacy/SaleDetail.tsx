import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Printer, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { Link, useParams } from 'react-router'
import { PharmacyReceipt } from '../../components/PharmacyReceipt'
import { Alert, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { Sale } from '../../lib/pharmacy'

export default function SaleDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const qc = useQueryClient()
  const [printing, setPrinting] = useState(false)
  const [returning, setReturning] = useState(false)
  const [msg, setMsg] = useState('')

  const { data: sale } = useQuery({ queryKey: ['pharmacy-sale', id], queryFn: () => api.get<Sale>(`/pharmacy/sales/${id}`).then((r) => r.data) })
  if (!sale) return null

  const canReturn = (user?.role === 'hospital_admin' || user?.role === 'pharmacist') && sale.items.some((i) => i.qty > i.returned_qty)
  const due = Number(sale.net_amount) - Number(sale.paid_amount)

  return (
    <>
      <PageHeader title={`Bill ${sale.sale_no}`} subtitle={`${sale.sale_date} · by ${sale.creator?.name ?? '—'}`}
        actions={<>
          {canReturn && <button className="btn-light btn" onClick={() => setReturning(true)}><Undo2 size={16} /> Return items</button>}
          <button className="btn-primary btn" onClick={() => setPrinting(true)}><Printer size={16} /> Reprint</button>
        </>} />
      <Alert tone="success">{msg}</Alert>
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-5">
        <Stat label="Customer" value={sale.patient ? <Link className="text-brand-700" to={`/app/patients/${sale.patient.id}`}>{sale.patient.name}</Link> : sale.customer_name || 'Walk-in'}
          hint={sale.patient?.mr_no ?? sale.customer_phone ?? undefined} />
        <Stat label="Net amount" value={money(sale.net_amount)} hint={Number(sale.discount) ? `Discount ${money(sale.discount)}` : undefined} />
        <Stat label="Paid" value={money(sale.paid_amount)} hint={`${sale.payment_method}${sale.reference_no ? ` · ${sale.reference_no}` : ''}`} />
        <Stat label="On account" value={money(due)} />
        <Stat label="Returned" value={money(sale.returned_amount)} />
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Medicine</th><th>Batch</th><th>Expiry</th><th className="text-right">Qty</th><th className="text-right">Returned</th><th className="text-right">Rate</th><th className="text-right">Total</th></tr></thead>
          <tbody>
            {sale.items.map((i) => (
              <tr key={i.id}>
                <td>{i.medicine_name}</td><td>{i.batch_no}</td><td>{i.expiry_date ?? '—'}</td>
                <td className="text-right">{i.qty}</td><td className="text-right">{i.returned_qty || ''}</td>
                <td className="text-right">{money(i.unit_price)}</td><td className="text-right">{money(i.line_total)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {!!sale.returns?.length && (
        <div className="card mt-4 overflow-x-auto">
          <h3 className="px-4 pt-3 text-sm font-semibold">Returns</h3>
          <table className="table">
            <thead><tr><th>Return #</th><th>Date</th><th>Reason</th><th className="text-right">Value</th><th className="text-right">Cash refunded</th><th>By</th></tr></thead>
            <tbody>
              {sale.returns.map((r) => (
                <tr key={r.id}><td>{r.return_no}</td><td>{r.return_date}</td><td>{r.reason}</td><td className="text-right">{money(r.amount)}</td><td className="text-right">{money(r.refund_amount)}</td><td className="text-xs">{r.creator?.name}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {printing && <PharmacyReceipt sale={sale} onClose={() => setPrinting(false)} />}
      {returning && (
        <ReturnForm sale={sale} onClose={() => setReturning(false)} onDone={(s, refund) => {
          qc.setQueryData(['pharmacy-sale', id], s)
          qc.invalidateQueries({ queryKey: ['pharmacy-sales'] })
          setReturning(false)
          setMsg(refund > 0 ? `Return saved. Give Rs ${money(refund)} cash back to the customer.` : 'Return saved. Amount adjusted against the patient account.')
        }} />
      )}
    </>
  )
}

function ReturnForm({ sale, onClose, onDone }: { sale: Sale; onClose: () => void; onDone: (s: Sale, refund: number) => void }) {
  const [qty, setQty] = useState<Record<number, string>>({})
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const factor = Number(sale.gross) > 0 ? Number(sale.net_amount) / Number(sale.gross) : 1
  const value = sale.items.reduce((a, i) => a + Number(qty[i.id] || 0) * Number(i.unit_price) * factor, 0)

  const save = useMutation({
    mutationFn: () => api.post<{ return: { refund_amount: string }; sale: Sale }>(`/pharmacy/sales/${sale.id}/returns`, {
      reason: reason || null,
      items: sale.items.filter((i) => Number(qty[i.id]) > 0).map((i) => ({ sale_item_id: i.id, qty: Number(qty[i.id]) })),
    }).then((r) => r.data),
    onSuccess: (d) => onDone(d.sale, Number(d.return.refund_amount)),
    onError: (e) => setError(errorMessage(e)),
  })

  return (
    <Modal open wide title={`Return from ${sale.sale_no}`} onClose={onClose}>
      <table className="table">
        <thead><tr><th>Medicine</th><th>Batch</th><th className="text-right">Can return</th><th className="w-28">Return qty</th></tr></thead>
        <tbody>
          {sale.items.map((i) => {
            const left = i.qty - i.returned_qty
            return (
              <tr key={i.id}>
                <td>{i.medicine_name}</td><td>{i.batch_no}</td><td className="text-right">{left}</td>
                <td><input className="input py-1" type="number" min={0} max={left} disabled={left <= 0} value={qty[i.id] ?? ''}
                  onChange={(e) => setQty({ ...qty, [i.id]: String(Math.min(left, Math.max(0, Number(e.target.value)))) })} /></td>
              </tr>
            )
          })}
        </tbody>
      </table>
      <Field label="Reason" className="mt-3"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      <p className="mt-3 text-sm text-slate-600">Return value ≈ <b>Rs {money(value)}</b> (after bill discount). Any amount still due on this bill is settled first; the rest is refunded in cash.</p>
      <div className="mt-2"><Alert>{error}</Alert></div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Cancel</button>
        <button className="btn-danger btn" disabled={value <= 0 || save.isPending} onClick={() => { setError(''); save.mutate() }}>Save return</button>
      </div>
    </Modal>
  )
}
