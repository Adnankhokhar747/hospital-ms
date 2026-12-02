import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Archive, Pencil, Printer, Trash2, Wrench } from 'lucide-react'
import { useState, type FormEvent, type ReactNode } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Alert, Badge, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import type { Asset, AssetMeta } from '../../lib/assets'
import { useAuth } from '../../lib/auth'
import { printDoc } from '../../lib/print'
import { AlertChips, AssetForm } from './Assets'

export default function AssetDetail() {
  const { id } = useParams()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const { user } = useAuth()
  const [editing, setEditing] = useState(false)
  const [servicing, setServicing] = useState(false)
  const [disposing, setDisposing] = useState(false)
  const [error, setError] = useState('')

  const meta = useQuery({ queryKey: ['asset-meta'], queryFn: () => api.get<AssetMeta>('/assets/meta').then((r) => r.data) })
  const q = useQuery({ queryKey: ['asset', id], queryFn: () => api.get<Asset>(`/assets/${id}`).then((r) => r.data) })
  const set = (a: Asset) => { qc.setQueryData(['asset', id], a); ['assets', 'asset-summary'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })) }
  const removeService = useMutation({
    mutationFn: (mid: number) => api.delete<Asset>(`/assets/${id}/maintenance/${mid}`).then((r) => r.data),
    onSuccess: set, onError: (e) => setError(errorMessage(e)),
  })
  const remove = useMutation({
    mutationFn: () => api.delete(`/assets/${id}`),
    onSuccess: () => { ['assets', 'asset-summary'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); navigate('/app/assets') },
    onError: (e) => setError(errorMessage(e)),
  })

  const a = q.data
  if (!a) return null
  const disposed = a.status === 'disposed'

  return (
    <>
      <PageHeader
        title={a.name}
        subtitle={`${a.asset_code} · ${a.category?.name ?? ''}${a.department ? ` · ${a.department.name}` : ''}${a.location ? ` · ${a.location}` : ''}`}
        actions={<>
          <button className="btn-light btn" onClick={() => printDoc('page', { title: `Asset card · ${a.asset_code}` })}><Printer size={15} /> Print card</button>
          {!disposed && <>
            <button className="btn-light btn" onClick={() => setEditing(true)}><Pencil size={15} /> Edit</button>
            <button className="btn-light btn" onClick={() => setDisposing(true)}><Archive size={15} /> Dispose</button>
            <button className="btn-primary btn" onClick={() => setServicing(true)}><Wrench size={15} /> Add service / repair</button>
          </>}
          {user?.role === 'hospital_admin' && !a.maintenances?.length && (
            <button className="btn-light btn text-red-600" onClick={() => confirm('Delete this asset permanently? (Use Dispose for sold / scrapped items.)') && remove.mutate()}><Trash2 size={15} /></button>
          )}
        </>}
      />
      <Alert>{error}</Alert>
      {disposed && <Alert tone="info">Disposed on {a.disposed_on} for Rs {money(a.disposal_value)}{a.disposal_note ? ` — ${a.disposal_note}` : ''}. Book value at disposal: Rs {money(a.book_value)}.</Alert>}
      {!!a.alerts.length && <div className="mb-3"><AlertChips alerts={a.alerts} /></div>}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Purchase cost" value={money(a.purchase_cost)} hint={`${a.quantity} item(s) · ${a.purchase_date}`} />
        <Stat label="Depreciation" value={money(a.accumulated_depreciation)} hint={`Rs ${money(a.monthly_depreciation)} / month · ${a.useful_life_years} yrs`} />
        <Stat label="Book value" value={money(a.book_value)} hint={`Salvage Rs ${money(a.salvage_value)}`} />
        <Stat label="Status" value={<Badge value={a.status} />} hint={<span className="capitalize">Condition: {a.condition}</span>} />
      </div>

      <div className="card print-area mt-4 p-5">
        <h3 className="mb-3 font-semibold">Asset details</h3>
        <div className="grid gap-x-8 gap-y-1.5 text-sm sm:grid-cols-2 lg:grid-cols-3">
          <Info k="Code" v={a.asset_code} /><Info k="Name" v={a.name} /><Info k="Category" v={a.category?.name} />
          <Info k="Department" v={a.department?.name} /><Info k="Location" v={a.location} /><Info k="Responsible" v={a.assigned_to} />
          <Info k="Quantity" v={a.quantity} /><Info k="Brand / model" v={[a.brand, a.model].filter(Boolean).join(' ')} /><Info k="Serial no." v={a.serial_no} />
          <Info k="Vendor" v={[a.vendor, a.vendor_phone].filter(Boolean).join(' · ')} /><Info k="Bill no." v={a.invoice_no} />
          <Info k="Paid" v={a.payment_method ? `${a.payment_method}${a.reference_no ? ` · ${a.reference_no}` : ''}` : 'Not a cash purchase'} />
          <Info k="Purchase date" v={a.purchase_date} /><Info k="Cost" v={`Rs ${money(a.purchase_cost)}`} /><Info k="Book value today" v={`Rs ${money(a.book_value)}`} />
          <Info k="Warranty until" v={a.warranty_until} /><Info k="AMC until" v={a.amc_until} /><Info k="Next service" v={a.next_service_date} />
        </div>
        {a.notes && <p className="mt-3 text-sm"><b>Notes:</b> {a.notes}</p>}
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="card print-area overflow-x-auto lg:col-span-2">
          <div className="border-b border-slate-200 p-4 font-semibold">Service & repair history</div>
          <table className="table">
            <thead><tr><th>Date</th><th>Type</th><th>Work done</th><th>Vendor</th><th className="text-right">Cost</th><th>Next due</th><th className="print:hidden" /></tr></thead>
            <tbody>
              {a.maintenances?.map((m) => (
                <tr key={m.id}>
                  <td className="whitespace-nowrap">{m.service_date}</td>
                  <td className="capitalize">{m.type}</td>
                  <td>{m.description}<div className="text-xs text-slate-500">by {m.creator?.name}{m.expense_id ? ' · booked in Expenses' : ''}</div></td>
                  <td className="text-xs">{m.vendor}</td>
                  <td className="text-right">{Number(m.cost) ? money(m.cost) : '—'}</td>
                  <td className="whitespace-nowrap text-xs">{m.next_due_date ?? ''}</td>
                  <td className="print:hidden">
                    {!disposed && <button className="rounded p-1 text-red-600 hover:bg-red-50" title="Delete (also removes its expense)" onClick={() => confirm('Delete this entry? Its expense will be removed too.') && removeService.mutate(m.id)}><Trash2 size={14} /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
            {!!a.maintenances?.length && (
              <tfoot><tr className="font-semibold"><td colSpan={4} className="px-3 py-2">Total maintenance cost</td><td className="px-3 py-2 text-right">{money(a.maintenances.reduce((t, m) => t + Number(m.cost), 0))}</td><td colSpan={2} /></tr></tfoot>
            )}
          </table>
          {!a.maintenances?.length && <Empty>No service or repair recorded.</Empty>}
        </div>

        <div className="card print-area overflow-x-auto">
          <div className="border-b border-slate-200 p-4 font-semibold">Depreciation schedule</div>
          <table className="table">
            <thead><tr><th>Year</th><th className="text-right">Depreciation</th><th className="text-right">Value at year end</th></tr></thead>
            <tbody>
              {a.schedule?.map((r) => (
                <tr key={r.year} className={r.year === new Date().getFullYear() ? 'bg-brand-50 font-medium' : ''}>
                  <td>{r.year}</td><td className="text-right">{money(r.depreciation)}</td><td className="text-right">{money(r.book_value_end)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="p-3 text-xs text-slate-500">Straight-line: (cost − salvage) ÷ life, charged monthly from the purchase month.</p>
        </div>
      </div>

      {editing && meta.data && <AssetForm meta={meta.data} asset={a} onClose={() => setEditing(false)} onSaved={(x) => { setEditing(false); qc.invalidateQueries({ queryKey: ['asset', id] }); set(x) }} />}
      {servicing && <ServiceForm asset={a} types={meta.data?.service_types ?? ['repair']} onClose={() => setServicing(false)} onSaved={(x) => { setServicing(false); set(x) }} />}
      {disposing && <DisposeForm asset={a} onClose={() => setDisposing(false)} onSaved={() => { setDisposing(false); qc.invalidateQueries({ queryKey: ['asset', id] }); ['assets', 'asset-summary'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })) }} />}
    </>
  )
}

function Info({ k, v }: { k: string; v: ReactNode }) {
  return <div className="flex justify-between gap-3 border-b border-slate-100 py-1"><span className="text-slate-500">{k}</span><span className="text-right font-medium">{v || '—'}</span></div>
}

function ServiceForm({ asset, types, onClose, onSaved }: { asset: Asset; types: string[]; onClose: () => void; onSaved: (a: Asset) => void }) {
  const [f, setF] = useState({ service_date: today(), type: 'preventive', description: '', vendor: asset.vendor ?? '', cost: '', payment_method: 'cash', reference_no: '', next_due_date: '', asset_status: '' })
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => api.post<Asset>(`/assets/${asset.id}/maintenance`, {
      ...f, cost: f.cost ? Number(f.cost) : 0, vendor: f.vendor || null, reference_no: f.reference_no || null, next_due_date: f.next_due_date || null, asset_status: f.asset_status || null,
    }).then((r) => r.data),
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })
  return (
    <Modal open title={`Service / repair · ${asset.asset_code}`} onClose={onClose}>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }} className="space-y-3">
        <Alert>{error}</Alert>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date *"><input className="input" type="date" max={today()} value={f.service_date} onChange={(e) => setF({ ...f, service_date: e.target.value })} required /></Field>
          <Field label="Type">
            <select className="input capitalize" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
              {types.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Work done *"><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} required autoFocus placeholder="e.g. Probe replaced, quarterly calibration" /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Vendor / technician"><input className="input" value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })} /></Field>
          <Field label="Cost (Rs)"><input className="input" type="number" min={0} step="0.01" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} /></Field>
        </div>
        {Number(f.cost) > 0 && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Paid by">
              <select className="input" value={f.payment_method} onChange={(e) => setF({ ...f, payment_method: e.target.value })}>
                <option value="cash">Cash</option><option value="bank">Bank</option><option value="card">Card</option><option value="online">Online</option>
              </select>
            </Field>
            {f.payment_method !== 'cash' && <Field label="Reference # *"><input className="input" value={f.reference_no} onChange={(e) => setF({ ...f, reference_no: e.target.value })} required /></Field>}
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Next service due"><input className="input" type="date" value={f.next_due_date} onChange={(e) => setF({ ...f, next_due_date: e.target.value })} /></Field>
          <Field label="Asset status now">
            <select className="input" value={f.asset_status} onChange={(e) => setF({ ...f, asset_status: e.target.value })}>
              <option value="">No change</option><option value="in_use">Back in use</option><option value="under_maintenance">Still under maintenance</option><option value="in_store">In store</option>
            </select>
          </Field>
        </div>
        {Number(f.cost) > 0 && <p className="text-xs text-slate-500">The cost is also saved in Expenses (Repair & Maintenance), so it shows in the cash book and profit & loss.</p>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Modal>
  )
}

function DisposeForm({ asset, onClose, onSaved }: { asset: Asset; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ disposed_on: today(), disposal_value: '', disposal_note: '' })
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => api.post(`/assets/${asset.id}/dispose`, { ...f, disposal_value: f.disposal_value ? Number(f.disposal_value) : 0, disposal_note: f.disposal_note || null }),
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })
  const gain = (Number(f.disposal_value) || 0) - asset.book_value
  return (
    <Modal open title={`Dispose ${asset.asset_code}`} onClose={onClose}>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }} className="space-y-3">
        <Alert>{error}</Alert>
        <p className="text-sm text-slate-600">Sold, scrapped, lost or written off. Depreciation stops and it leaves the active register (history is kept).</p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date *"><input className="input" type="date" max={today()} value={f.disposed_on} onChange={(e) => setF({ ...f, disposed_on: e.target.value })} required /></Field>
          <Field label="Sold for (Rs)"><input className="input" type="number" min={0} step="0.01" value={f.disposal_value} onChange={(e) => setF({ ...f, disposal_value: e.target.value })} /></Field>
        </div>
        <Field label="Reason / note"><input className="input" value={f.disposal_note} onChange={(e) => setF({ ...f, disposal_note: e.target.value })} placeholder="e.g. Sold as scrap, beyond repair" /></Field>
        <p className="text-sm">Book value today Rs {money(asset.book_value)} → <b className={gain >= 0 ? 'text-emerald-600' : 'text-red-600'}>{gain >= 0 ? 'gain' : 'loss'} Rs {money(Math.abs(gain))}</b></p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-danger btn" disabled={save.isPending}>Dispose asset</button>
        </div>
      </form>
    </Modal>
  )
}
