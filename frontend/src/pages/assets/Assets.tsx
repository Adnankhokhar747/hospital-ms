import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Download, Plus, Printer, Settings2, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Alert, Badge, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { alertLabel, typeLabel, type Asset, type AssetMeta } from '../../lib/assets'
import { downloadCsv } from '../../lib/csv'
import { printDoc } from '../../lib/print'

type Summary = {
  count: number; items: number; cost: number; book_value: number; depreciation_this_month: number; under_maintenance: number; disposed: number
  maintenance_cost_this_year: number
  by_category: { category: string; count: number; items: number; cost: number; book_value: number }[]
  attention: { id: number; asset_code: string; name: string; location: string | null; alerts: string[]; next_service_date: string | null; warranty_until: string | null; amc_until: string | null }[]
}

export function AlertChips({ alerts }: { alerts: string[] }) {
  return <>{alerts.map((a) => <span key={a} className={`mr-1 inline-block rounded-full px-2 py-0.5 text-[11px] font-medium ${alertLabel[a]?.tone ?? ''}`}>{alertLabel[a]?.text ?? a}</span>)}</>
}

export default function Assets() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [dept, setDept] = useState('')
  const [status, setStatus] = useState('')
  const [adding, setAdding] = useState(false)
  const [cats, setCats] = useState(false)

  const meta = useQuery({ queryKey: ['asset-meta'], queryFn: () => api.get<AssetMeta>('/assets/meta').then((r) => r.data) })
  const summary = useQuery({ queryKey: ['asset-summary'], queryFn: () => api.get<Summary>('/assets/summary').then((r) => r.data) })
  const list = useQuery({
    queryKey: ['assets', search, category, dept, status],
    queryFn: () => api.get<Asset[]>('/assets', { params: { search: search || undefined, category_id: category || undefined, department_id: dept || undefined, status: status || undefined } }).then((r) => r.data),
  })
  const refresh = () => ['assets', 'asset-summary', 'asset-meta'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
  const s = summary.data

  return (
    <>
      <PageHeader
        title="Assets & Equipment"
        subtitle="Furniture, machines, computers and vehicles — where they are, what they cost, their service and value"
        actions={<>
          <button className="btn-light btn" onClick={() => setCats(true)}><Settings2 size={15} /> Categories</button>
          <button className="btn-light btn" onClick={() => printDoc('page', { title: 'Asset register', landscape: true })}><Printer size={15} /> Print</button>
          <button className="btn-light btn" disabled={!list.data?.length} onClick={() => downloadCsv(`assets-${today()}`,
            ['Code', 'Name', 'Category', 'Department', 'Location', 'Qty', 'Brand', 'Model', 'Serial', 'Purchase date', 'Cost', 'Accumulated dep.', 'Book value', 'Warranty', 'Next service', 'Condition', 'Status'],
            list.data!.map((a) => [a.asset_code, a.name, a.category?.name ?? '', a.department?.name ?? '', a.location ?? '', a.quantity, a.brand ?? '', a.model ?? '', a.serial_no ?? '',
              a.purchase_date, a.purchase_cost, a.accumulated_depreciation, a.book_value, a.warranty_until ?? '', a.next_service_date ?? '', a.condition, a.status]))}>
            <Download size={15} /> Excel (CSV)
          </button>
          <button className="btn-primary btn" onClick={() => setAdding(true)} disabled={!meta.data?.categories.length}><Plus size={16} /> Add asset</button>
        </>}
      />
      {meta.isSuccess && meta.data.categories.length === 0 && (
        <Alert tone="info">No asset categories yet. Open <b>Categories</b> and click “Load standard categories” (furniture, medical equipment, IT …).</Alert>
      )}

      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Assets in use" value={s?.count ?? '—'} hint={`${s?.items ?? 0} items · ${s?.under_maintenance ?? 0} under repair`} />
        <Stat label="Purchase cost" value={money(s?.cost)} />
        <Stat label="Current book value" value={money(s?.book_value)} hint="After depreciation" />
        <Stat label="Depreciation this month" value={money(s?.depreciation_this_month)} hint="Goes to Profit & Loss" />
        <Stat label="Maintenance this year" value={money(s?.maintenance_cost_this_year)} hint={`${s?.disposed ?? 0} disposed assets`} />
      </div>

      {!!s?.attention.length && (
        <div className="card mb-4 border-amber-200">
          <div className="border-b border-slate-200 px-4 py-2.5 text-sm font-semibold">Needs attention ({s.attention.length})</div>
          {s.attention.map((a) => (
            <Link key={a.id} to={`/app/assets/${a.id}`} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2 text-sm last:border-0 hover:bg-slate-50">
              <span><span className="font-mono text-xs">{a.asset_code}</span> · <b>{a.name}</b>{a.location ? ` · ${a.location}` : ''}</span>
              <span className="flex items-center gap-2 text-xs text-slate-500">
                {a.next_service_date && `Service ${a.next_service_date}`}{a.warranty_until && ` · Warranty ${a.warranty_until}`}{a.amc_until && ` · AMC ${a.amc_until}`}
                <AlertChips alerts={a.alerts} />
              </span>
            </Link>
          ))}
        </div>
      )}

      <div className="mb-3 flex flex-wrap items-center gap-2 print:hidden">
        <input className="input max-w-xs" placeholder="Search name, code, serial, location…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input w-auto" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {meta.data?.categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <select className="input w-auto" value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">All departments</option>
          {meta.data?.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Active (not disposed)</option>
          <option value="in_use">In use</option><option value="in_store">In store</option><option value="under_maintenance">Under maintenance</option><option value="disposed">Disposed</option>
        </select>
      </div>

      <div className="card print-area overflow-x-auto">
        <table className="table">
          <thead><tr><th>Code</th><th>Asset</th><th>Category</th><th>Department / location</th><th className="text-right">Qty</th><th>Purchased</th><th className="text-right">Cost</th><th className="text-right">Book value</th><th>Next service</th><th>Status</th></tr></thead>
          <tbody>
            {list.data?.map((a) => (
              <tr key={a.id} className="hover:bg-slate-50">
                <td><Link to={`/app/assets/${a.id}`} className="whitespace-nowrap font-mono text-xs font-medium hover:text-brand-700">{a.asset_code}</Link></td>
                <td>
                  <Link to={`/app/assets/${a.id}`} className="font-medium hover:text-brand-700">{a.name}</Link>
                  <div className="text-xs text-slate-500">{[a.brand, a.model, a.serial_no && `S/N ${a.serial_no}`].filter(Boolean).join(' · ')}</div>
                  {!!a.alerts.length && <div className="mt-0.5 print:hidden"><AlertChips alerts={a.alerts} /></div>}
                </td>
                <td className="text-xs">{a.category?.name}</td>
                <td className="text-xs">{[a.department?.name, a.location].filter(Boolean).join(' · ') || '—'}</td>
                <td className="text-right">{a.quantity}</td>
                <td className="whitespace-nowrap text-xs">{a.purchase_date}</td>
                <td className="text-right">{money(a.purchase_cost)}</td>
                <td className="text-right font-medium">{money(a.book_value)}</td>
                <td className="whitespace-nowrap text-xs">{a.next_service_date ?? '—'}</td>
                <td><Badge value={a.status} /></td>
              </tr>
            ))}
          </tbody>
          {!!list.data?.length && (
            <tfoot>
              <tr className="font-semibold">
                <td colSpan={4} className="px-3 py-2">Total ({list.data.length})</td>
                <td className="px-3 py-2 text-right">{list.data.reduce((t, a) => t + a.quantity, 0)}</td>
                <td />
                <td className="px-3 py-2 text-right">{money(list.data.reduce((t, a) => t + Number(a.purchase_cost), 0))}</td>
                <td className="px-3 py-2 text-right">{money(list.data.reduce((t, a) => t + a.book_value, 0))}</td>
                <td colSpan={2} />
              </tr>
            </tfoot>
          )}
        </table>
        {list.isSuccess && list.data.length === 0 && <Empty>No assets found.</Empty>}
      </div>

      {!!s?.by_category.length && (
        <div className="card print-area mt-4 overflow-x-auto">
          <div className="border-b border-slate-200 p-4 font-semibold">Summary by category</div>
          <table className="table">
            <thead><tr><th>Category</th><th className="text-right">Assets</th><th className="text-right">Items</th><th className="text-right">Cost</th><th className="text-right">Book value</th></tr></thead>
            <tbody>
              {s.by_category.map((c) => (
                <tr key={c.category}><td>{c.category}</td><td className="text-right">{c.count}</td><td className="text-right">{c.items}</td><td className="text-right">{money(c.cost)}</td><td className="text-right">{money(c.book_value)}</td></tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {adding && meta.data && <AssetForm meta={meta.data} onClose={() => setAdding(false)} onSaved={() => { setAdding(false); refresh() }} />}
      {cats && meta.data && <CategoryManager meta={meta.data} onClose={() => setCats(false)} onChanged={refresh} />}
    </>
  )
}

export function AssetForm({ meta, asset, onClose, onSaved }: { meta: AssetMeta; asset?: Asset; onClose: () => void; onSaved: (a: Asset) => void }) {
  const v = (x: string | number | null | undefined) => (x === null || x === undefined ? '' : String(x))
  const [f, setF] = useState({
    asset_code: v(asset?.asset_code), name: v(asset?.name), asset_category_id: v(asset?.asset_category_id), department_id: v(asset?.department_id),
    location: v(asset?.location), assigned_to: v(asset?.assigned_to), quantity: v(asset?.quantity ?? 1), brand: v(asset?.brand), model: v(asset?.model),
    serial_no: v(asset?.serial_no), vendor: v(asset?.vendor), vendor_phone: v(asset?.vendor_phone), invoice_no: v(asset?.invoice_no),
    purchase_date: v(asset?.purchase_date ?? today()), purchase_cost: asset ? String(Number(asset.purchase_cost)) : '', payment_method: asset ? v(asset.payment_method) : 'cash',
    reference_no: v(asset?.reference_no), useful_life_years: v(asset?.useful_life_years), salvage_value: asset ? String(Number(asset.salvage_value)) : '',
    warranty_until: v(asset?.warranty_until), amc_until: v(asset?.amc_until), next_service_date: v(asset?.next_service_date),
    condition: v(asset?.condition ?? 'new'), status: v(asset?.status ?? 'in_use'), notes: v(asset?.notes),
  })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f, val: string) => setF((x) => ({ ...x, [k]: val }))
  const cat = meta.categories.find((c) => String(c.id) === f.asset_category_id)
  const n = (x: string) => (x === '' ? null : x)

  const save = useMutation({
    mutationFn: () => {
      const body = {
        ...Object.fromEntries(Object.entries(f).map(([k, x]) => [k, n(x)])),
        quantity: Number(f.quantity), purchase_cost: Number(f.purchase_cost), asset_category_id: Number(f.asset_category_id),
        department_id: f.department_id ? Number(f.department_id) : null, useful_life_years: f.useful_life_years ? Number(f.useful_life_years) : null,
        salvage_value: f.salvage_value ? Number(f.salvage_value) : 0,
      }
      return (asset ? api.put<Asset>(`/assets/${asset.id}`, body) : api.post<Asset>('/assets', body)).then((r) => r.data)
    },
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })

  return (
    <Modal open title={asset ? `Edit ${asset.asset_code}` : 'Add asset'} onClose={onClose} wide>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }} className="space-y-4">
        <Alert>{error}</Alert>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Asset name *" className="sm:col-span-2"><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Ultrasound machine, Patient bed, Office chair" required autoFocus /></Field>
          <Field label="Code (empty = auto)"><input className="input" value={f.asset_code} onChange={(e) => set('asset_code', e.target.value)} placeholder={asset ? '' : meta.next_code} /></Field>
          <Field label="Category *">
            <select className="input" value={f.asset_category_id} onChange={(e) => set('asset_category_id', e.target.value)} required>
              <option value="">Select…</option>
              {meta.categories.filter((c) => c.is_active || String(c.id) === f.asset_category_id).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </Field>
          <Field label="Department">
            <select className="input" value={f.department_id} onChange={(e) => set('department_id', e.target.value)}>
              <option value="">—</option>
              {meta.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Location (room / ward)"><input className="input" value={f.location} onChange={(e) => set('location', e.target.value)} /></Field>
          <Field label="Quantity *"><input className="input" type="number" min={1} value={f.quantity} onChange={(e) => set('quantity', e.target.value)} required /></Field>
          <Field label="Responsible person"><input className="input" value={f.assigned_to} onChange={(e) => set('assigned_to', e.target.value)} /></Field>
          <Field label="Condition">
            <select className="input" value={f.condition} onChange={(e) => set('condition', e.target.value)}>
              {meta.conditions.map((c) => <option key={c} value={c} className="capitalize">{c}</option>)}
            </select>
          </Field>
        </div>

        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Make & purchase</div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Brand / make"><input className="input" value={f.brand} onChange={(e) => set('brand', e.target.value)} /></Field>
            <Field label="Model"><input className="input" value={f.model} onChange={(e) => set('model', e.target.value)} /></Field>
            <Field label="Serial no."><input className="input" value={f.serial_no} onChange={(e) => set('serial_no', e.target.value)} /></Field>
            <Field label="Vendor / supplier"><input className="input" value={f.vendor} onChange={(e) => set('vendor', e.target.value)} /></Field>
            <Field label="Vendor phone"><input className="input" value={f.vendor_phone} onChange={(e) => set('vendor_phone', e.target.value)} /></Field>
            <Field label="Bill / invoice no."><input className="input" value={f.invoice_no} onChange={(e) => set('invoice_no', e.target.value)} /></Field>
            <Field label="Purchase date *"><input className="input" type="date" max={today()} value={f.purchase_date} onChange={(e) => set('purchase_date', e.target.value)} required /></Field>
            <Field label="Total cost (Rs) *"><input className="input" type="number" min={0} step="0.01" value={f.purchase_cost} onChange={(e) => set('purchase_cost', e.target.value)} required /></Field>
            <Field label="Paid by">
              <select className="input" value={f.payment_method} onChange={(e) => set('payment_method', e.target.value)}>
                <option value="cash">Cash</option><option value="bank">Bank</option><option value="card">Card</option><option value="online">Online</option>
                <option value="">Not paid now (donated / old asset)</option>
              </select>
            </Field>
            {f.payment_method && f.payment_method !== 'cash' && <Field label="Reference / transaction # *"><input className="input" value={f.reference_no} onChange={(e) => set('reference_no', e.target.value)} required /></Field>}
          </div>
        </div>

        <div>
          <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Depreciation, warranty & service</div>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label={`Useful life (years)${cat ? ` — default ${cat.useful_life_years}` : ''}`}><input className="input" type="number" min={1} max={50} placeholder={cat ? String(cat.useful_life_years) : ''} value={f.useful_life_years} onChange={(e) => set('useful_life_years', e.target.value)} /></Field>
            <Field label="Scrap / salvage value (Rs)"><input className="input" type="number" min={0} step="0.01" value={f.salvage_value} onChange={(e) => set('salvage_value', e.target.value)} /></Field>
            <Field label="Warranty until"><input className="input" type="date" value={f.warranty_until} onChange={(e) => set('warranty_until', e.target.value)} /></Field>
            <Field label="Maintenance contract (AMC) until"><input className="input" type="date" value={f.amc_until} onChange={(e) => set('amc_until', e.target.value)} /></Field>
            <Field label="Next service / calibration"><input className="input" type="date" value={f.next_service_date} onChange={(e) => set('next_service_date', e.target.value)} /></Field>
            <Field label="Status">
              <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>
                <option value="in_use">In use</option><option value="in_store">In store</option><option value="under_maintenance">Under maintenance</option>
              </select>
            </Field>
          </div>
        </div>
        <Field label="Notes"><textarea className="input" rows={2} value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save asset'}</button>
        </div>
      </form>
    </Modal>
  )
}

function CategoryManager({ meta, onClose, onChanged }: { meta: AssetMeta; onClose: () => void; onChanged: () => void }) {
  const [f, setF] = useState({ name: '', type: 'equipment', useful_life_years: '5' })
  const [error, setError] = useState('')
  const ok = () => { setError(''); onChanged() }
  const err = (e: unknown) => setError(errorMessage(e))
  const add = useMutation({ mutationFn: () => api.post('/assets/categories', { ...f, useful_life_years: Number(f.useful_life_years) }), onSuccess: () => { setF({ ...f, name: '' }); ok() }, onError: err })
  const defaults = useMutation({ mutationFn: () => api.post('/assets/categories/defaults'), onSuccess: ok, onError: err })
  const update = useMutation({ mutationFn: (c: AssetMeta['categories'][number]) => api.put(`/assets/categories/${c.id}`, c), onSuccess: ok, onError: err })
  const remove = useMutation({ mutationFn: (id: number) => api.delete(`/assets/categories/${id}`), onSuccess: ok, onError: err })

  return (
    <Modal open title="Asset categories" onClose={onClose} wide>
      <Alert>{error}</Alert>
      <div className="mb-3 flex justify-end"><button className="btn-light btn" onClick={() => defaults.mutate()} disabled={defaults.isPending}>Load standard categories</button></div>
      <table className="table">
        <thead><tr><th>Name</th><th>Type</th><th>Life (years)</th><th>Active</th><th /></tr></thead>
        <tbody>
          {meta.categories.map((c) => (
            <tr key={c.id}>
              <td>{c.name}</td>
              <td>
                <select className="input py-1" value={c.type} onChange={(e) => update.mutate({ ...c, type: e.target.value })}>
                  {meta.types.map((t) => <option key={t} value={t}>{typeLabel(t)}</option>)}
                </select>
              </td>
              <td><input className="input w-20 py-1" type="number" min={1} max={50} defaultValue={c.useful_life_years} onBlur={(e) => Number(e.target.value) !== c.useful_life_years && update.mutate({ ...c, useful_life_years: Number(e.target.value) })} /></td>
              <td><input type="checkbox" className="accent-brand-600" checked={c.is_active} onChange={(e) => update.mutate({ ...c, is_active: e.target.checked })} /></td>
              <td><button className="rounded p-1 text-red-600 hover:bg-red-50" onClick={() => confirm(`Delete ${c.name}?`) && remove.mutate(c.id)} title="Delete"><Trash2 size={14} /></button></td>
            </tr>
          ))}
        </tbody>
      </table>
      <form className="mt-4 flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); add.mutate() }}>
        <Field label="New category"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
        <Field label="Type">
          <select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            {meta.types.map((t) => <option key={t} value={t}>{typeLabel(t)}</option>)}
          </select>
        </Field>
        <Field label="Life (years)"><input className="input w-24" type="number" min={1} max={50} value={f.useful_life_years} onChange={(e) => setF({ ...f, useful_life_years: e.target.value })} /></Field>
        <button className="btn-primary btn" disabled={add.isPending}><Plus size={15} /> Add</button>
      </form>
    </Modal>
  )
}
