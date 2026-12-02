import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, SlidersHorizontal } from 'lucide-react'
import { useState } from 'react'
import { useParams } from 'react-router'
import { Alert, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { medLabel, type Batch, type Medicine } from '../../lib/pharmacy'
import { MedicineForm } from './Medicines'

type Card = {
  opening: number; in: number; out: number; closing: number
  rows: { id: number; movement_date: string; type: string; qty: number; reference: string | null; reason: string | null; balance: number; batch: { batch_no: string; expiry_date: string | null }; creator: { name: string } | null }[]
}

const typeLabel: Record<string, string> = { purchase: 'Purchase', purchase_return: 'Return to supplier', sale: 'Sale', sale_return: 'Customer return', adjustment: 'Adjustment' }

export default function MedicineDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const canEdit = user?.role === 'hospital_admin' || user?.role === 'pharmacist'
  const [from, setFrom] = useState(() => { const d = new Date(); d.setMonth(d.getMonth() - 1); return d.toLocaleDateString('en-CA') })
  const [to, setTo] = useState(today())
  const [adjusting, setAdjusting] = useState<Batch | null>(null)
  const [editing, setEditing] = useState(false)

  const med = useQuery({ queryKey: ['medicine', id], queryFn: () => api.get<Medicine>(`/pharmacy/medicines/${id}`).then((r) => r.data) })
  const card = useQuery({ queryKey: ['stock-card', id, from, to], queryFn: () => api.get<Card>(`/pharmacy/medicines/${id}/stock-card`, { params: { from, to } }).then((r) => r.data) })
  const m = med.data
  if (!m) return null

  const todayStr = today()
  const batches = m.batches ?? []
  const sellable = batches.filter((b) => !b.expiry_date || b.expiry_date > todayStr).reduce((a, b) => a + b.qty, 0)

  return (
    <>
      <PageHeader title={medLabel(m)} subtitle={[m.generic_name, m.manufacturer, m.rack && `Rack ${m.rack}`].filter(Boolean).join(' · ')}
        actions={canEdit && <button className="btn-light btn" onClick={() => setEditing(true)}><Pencil size={15} /> Edit</button>} />
      <div className="mb-4 grid grid-cols-2 gap-4 md:grid-cols-4">
        <Stat label="Sellable stock" value={sellable} hint={`Reorder at ${m.reorder_level}`} />
        <Stat label="Batches" value={batches.length} />
        <Stat label="Default cost" value={money(m.purchase_price)} />
        <Stat label="Default sale price" value={money(m.sale_price)} />
      </div>

      <div className="card overflow-x-auto">
        <h3 className="px-4 pt-3 text-sm font-semibold">Batches (sold earliest expiry first)</h3>
        <table className="table">
          <thead><tr><th>Batch</th><th>Expiry</th><th className="text-right">Qty</th><th className="text-right">Cost</th><th className="text-right">Sale</th><th /></tr></thead>
          <tbody>
            {batches.map((b) => {
              const expired = !!b.expiry_date && b.expiry_date <= todayStr
              return (
                <tr key={b.id} className={expired ? 'bg-red-50' : ''}>
                  <td>{b.batch_no}</td>
                  <td>{b.expiry_date ?? '—'} {expired && <span className="text-xs font-semibold text-red-600">EXPIRED</span>}</td>
                  <td className="text-right font-medium">{b.qty}</td>
                  <td className="text-right">{money(b.purchase_price)}</td>
                  <td className="text-right">{money(b.sale_price)}</td>
                  <td className="text-right">{canEdit && <button className="btn-light btn py-1 text-xs" onClick={() => setAdjusting(b)}><SlidersHorizontal size={13} /> Adjust</button>}</td>
                </tr>
              )
            })}
          </tbody>
        </table>
        {batches.length === 0 && <Empty>No stock. Add a purchase to bring stock in.</Empty>}
      </div>

      <div className="card mt-4 overflow-x-auto">
        <div className="flex flex-wrap items-center gap-2 px-4 pt-3">
          <h3 className="mr-auto text-sm font-semibold">Stock card</h3>
          <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} />
          <span className="text-sm text-slate-500">to</span>
          <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {card.data && (
          <>
            <div className="flex gap-6 px-4 py-2 text-sm">
              <span>Opening <b>{card.data.opening}</b></span><span className="text-green-700">In <b>{card.data.in}</b></span>
              <span className="text-red-700">Out <b>{card.data.out}</b></span><span>Closing <b>{card.data.closing}</b></span>
            </div>
            <table className="table">
              <thead><tr><th>Date</th><th>Type</th><th>Ref / reason</th><th>Batch</th><th className="text-right">In</th><th className="text-right">Out</th><th className="text-right">Balance</th><th>By</th></tr></thead>
              <tbody>
                {card.data.rows.map((r) => (
                  <tr key={r.id}>
                    <td>{r.movement_date}</td><td>{typeLabel[r.type] ?? r.type}</td>
                    <td className="text-sm">{r.reference}{r.reason ? ` ${r.reason}` : ''}</td>
                    <td className="text-sm">{r.batch?.batch_no}</td>
                    <td className="text-right text-green-700">{r.qty > 0 ? r.qty : ''}</td>
                    <td className="text-right text-red-700">{r.qty < 0 ? -r.qty : ''}</td>
                    <td className="text-right font-medium">{r.balance}</td>
                    <td className="text-xs">{r.creator?.name}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {card.data.rows.length === 0 && <Empty>No movement in this period.</Empty>}
          </>
        )}
      </div>

      {adjusting && <AdjustForm batch={adjusting} onClose={() => setAdjusting(null)} />}
      {editing && <MedicineForm medicine={m} onClose={() => setEditing(false)} />}
    </>
  )
}

function AdjustForm({ batch, onClose }: { batch: Batch; onClose: () => void }) {
  const qc = useQueryClient()
  const [dir, setDir] = useState<'out' | 'in'>('out')
  const [qty, setQty] = useState('')
  const [reason, setReason] = useState('')
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => api.post(`/pharmacy/batches/${batch.id}/adjust`, { qty: (dir === 'out' ? -1 : 1) * Number(qty), reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['medicine'] }); qc.invalidateQueries({ queryKey: ['stock-card'] }); qc.invalidateQueries({ queryKey: ['medicines'] })
      onClose()
    },
    onError: (e) => setError(errorMessage(e)),
  })
  return (
    <Modal open title={`Adjust batch ${batch.batch_no}`} onClose={onClose}>
      <p className="mb-3 text-sm text-slate-600">Current qty: <b>{batch.qty}</b>. Use for breakage, expiry write-off, or physical count corrections.</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Type">
          <select className="input" value={dir} onChange={(e) => setDir(e.target.value as 'out' | 'in')}>
            <option value="out">Reduce (damage / write-off)</option><option value="in">Increase (count correction)</option>
          </select>
        </Field>
        <Field label="Quantity"><input className="input" type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} autoFocus /></Field>
        <Field label="Reason *" className="col-span-2"><input className="input" value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
      </div>
      <div className="mt-3"><Alert>{error}</Alert></div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Cancel</button>
        <button className="btn-primary btn" disabled={!Number(qty) || !reason || save.isPending} onClick={() => { setError(''); save.mutate() }}>Save</button>
      </div>
    </Modal>
  )
}
