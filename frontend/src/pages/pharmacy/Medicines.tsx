import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Pencil, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Alert, Badge, Empty, Field, Modal, PageHeader } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { downloadCsv } from '../../lib/csv'
import type { Medicine } from '../../lib/pharmacy'

const FORMS = ['Tablet', 'Capsule', 'Syrup', 'Suspension', 'Injection', 'Drip', 'Cream', 'Ointment', 'Drops', 'Inhaler', 'Sachet', 'Surgical', 'Other']

export default function Medicines() {
  const { user } = useAuth()
  const canEdit = user?.role === 'hospital_admin' || user?.role === 'pharmacist'
  const [search, setSearch] = useState('')
  const [low, setLow] = useState(false)
  const [editing, setEditing] = useState<Medicine | 'new' | null>(null)

  const { data, isSuccess } = useQuery({
    queryKey: ['medicines', search, low],
    queryFn: () => api.get<Medicine[]>('/pharmacy/medicines', { params: { search: search || undefined, low: low ? 1 : undefined } }).then((r) => r.data),
  })
  const rows = data ?? []

  return (
    <>
      <PageHeader title="Medicines & Stock" subtitle="Stock = sellable (not expired) units across all batches"
        actions={canEdit && <button className="btn-primary btn" onClick={() => setEditing('new')}><Plus size={16} /> Add medicine</button>} />
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <input className="input w-72" placeholder="Search name / generic / company / barcode" value={search} onChange={(e) => setSearch(e.target.value)} />
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={low} onChange={(e) => setLow(e.target.checked)} /> Low stock only</label>
        <button className="btn-light btn ml-auto" onClick={() => downloadCsv('medicines', ['Name', 'Generic', 'Form', 'Strength', 'Company', 'Rack', 'Stock', 'Expired', 'Reorder', 'Cost', 'Sale'],
          rows.map((m) => [m.name, m.generic_name, m.form, m.strength, m.manufacturer, m.rack, m.stock, m.expired_stock, m.reorder_level, m.purchase_price, m.sale_price]))}>
          <Download size={15} /> CSV
        </button>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Medicine</th><th>Generic</th><th>Company</th><th>Rack</th><th className="text-right">Stock</th><th className="text-right">Expired</th><th className="text-right">Cost</th><th className="text-right">Sale</th><th /></tr></thead>
          <tbody>
            {rows.map((m) => (
              <tr key={m.id} className={m.is_active ? '' : 'opacity-50'}>
                <td>
                  <Link className="font-medium text-brand-700" to={`/app/pharmacy/medicines/${m.id}`}>{m.name}</Link>
                  <div className="text-xs text-slate-500">{[m.strength, m.form].filter(Boolean).join(' · ')}{m.barcode ? ` · ${m.barcode}` : ''}</div>
                </td>
                <td className="text-sm">{m.generic_name}</td>
                <td className="text-sm">{m.manufacturer}</td>
                <td>{m.rack}</td>
                <td className="text-right">
                  <span className={(m.stock ?? 0) <= m.reorder_level ? 'font-semibold text-red-600' : 'font-medium'}>{m.stock}</span>
                  {(m.stock ?? 0) <= m.reorder_level && <div className="text-[10px] uppercase text-red-500">reorder ≤ {m.reorder_level}</div>}
                </td>
                <td className="text-right">{m.expired_stock ? <span className="text-amber-600">{m.expired_stock}</span> : ''}</td>
                <td className="text-right">{money(m.purchase_price)}</td>
                <td className="text-right">{money(m.sale_price)}</td>
                <td className="text-right">
                  {!m.is_active && <Badge value="inactive" />}
                  {canEdit && <button className="p-1 text-slate-500 hover:text-brand-700" onClick={() => setEditing(m)} aria-label="Edit"><Pencil size={15} /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isSuccess && rows.length === 0 && <Empty />}
      </div>
      {editing && <MedicineForm medicine={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
    </>
  )
}

export function MedicineForm({ medicine, onClose }: { medicine: Medicine | null; onClose: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({
    name: medicine?.name ?? '', generic_name: medicine?.generic_name ?? '', form: medicine?.form ?? 'Tablet', strength: medicine?.strength ?? '',
    manufacturer: medicine?.manufacturer ?? '', barcode: medicine?.barcode ?? '', rack: medicine?.rack ?? '',
    pack_size: String(medicine?.pack_size ?? 1), reorder_level: String(medicine?.reorder_level ?? 10),
    purchase_price: medicine?.purchase_price ?? '', sale_price: medicine?.sale_price ?? '', is_active: medicine?.is_active ?? true,
  })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  const save = useMutation({
    mutationFn: () => {
      const payload = { ...f, pack_size: Number(f.pack_size) || 1, reorder_level: Number(f.reorder_level) || 0,
        purchase_price: Number(f.purchase_price) || 0, sale_price: Number(f.sale_price) || 0 }
      for (const k of ['generic_name', 'strength', 'manufacturer', 'barcode', 'rack'] as const) if (!payload[k]) (payload as Record<string, unknown>)[k] = null
      return medicine ? api.put(`/pharmacy/medicines/${medicine.id}`, payload) : api.post('/pharmacy/medicines', payload)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['medicines'] }); qc.invalidateQueries({ queryKey: ['medicine'] }); onClose() },
    onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }

  return (
    <Modal open wide title={medicine ? `Edit ${medicine.name}` : 'Add medicine'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-3">
        <Field label="Brand name *" className="sm:col-span-2"><input className="input" required value={f.name} onChange={set('name')} autoFocus /></Field>
        <Field label="Form"><select className="input" value={f.form} onChange={set('form')}>{FORMS.map((x) => <option key={x}>{x}</option>)}</select></Field>
        <Field label="Generic / formula" className="sm:col-span-2"><input className="input" value={f.generic_name} onChange={set('generic_name')} /></Field>
        <Field label="Strength"><input className="input" placeholder="500mg" value={f.strength} onChange={set('strength')} /></Field>
        <Field label="Company"><input className="input" value={f.manufacturer} onChange={set('manufacturer')} /></Field>
        <Field label="Barcode"><input className="input" value={f.barcode} onChange={set('barcode')} /></Field>
        <Field label="Rack / shelf"><input className="input" value={f.rack} onChange={set('rack')} /></Field>
        <Field label="Units per pack"><input className="input" type="number" min={1} value={f.pack_size} onChange={set('pack_size')} /></Field>
        <Field label="Reorder level (units)"><input className="input" type="number" min={0} value={f.reorder_level} onChange={set('reorder_level')} /></Field>
        <div />
        <Field label="Cost per unit (Rs)"><input className="input" type="number" step="0.01" min={0} value={f.purchase_price} onChange={set('purchase_price')} /></Field>
        <Field label="Sale price per unit (Rs)"><input className="input" type="number" step="0.01" min={0} value={f.sale_price} onChange={set('sale_price')} /></Field>
        <label className="flex items-center gap-2 self-end pb-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Active</label>
        <p className="text-xs text-slate-500 sm:col-span-3">Prices are defaults; each purchase batch keeps its own cost and sale price and updates these.</p>
        <div className="sm:col-span-3"><Alert>{error}</Alert></div>
        <div className="flex justify-end gap-2 sm:col-span-3">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Modal>
  )
}
