import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Alert, Badge, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'

export type Panel = {
  id: number; name: string; type: string; contact_person: string | null; phone: string | null; email: string | null; address: string | null
  discount_percent: string; credit_limit: string | null; is_active: boolean; notes: string | null
  balance?: number; this_month?: number; patients_count?: number
}

export const PANEL_TYPES: Record<string, string> = { company: 'Company / Corporate', insurance: 'Insurance', government: 'Government / Sehat card', other: 'Other' }

/** Companies / insurers whose patients are treated on credit and billed monthly. */
export default function Panels() {
  const [editing, setEditing] = useState<Partial<Panel> | null>(null)
  const q = useQuery({ queryKey: ['panels'], queryFn: () => api.get<Panel[]>('/panels').then((r) => r.data) })
  const rows = q.data ?? []
  const totalDue = rows.reduce((a, p) => a + (p.balance ?? 0), 0)
  const month = rows.reduce((a, p) => a + (p.this_month ?? 0), 0)

  return (
    <>
      <PageHeader title="Panels & Insurance" subtitle="Credit patients of companies / insurers — bill them, send statements, receive cheques"
        actions={<button className="btn-primary btn" onClick={() => setEditing({ type: 'company', is_active: true, discount_percent: '0' })}><Plus size={16} /> Add panel</button>} />
      <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-3">
        <Stat label="Receivable from panels" value={`Rs ${money(totalDue)}`} />
        <Stat label="Billed this month" value={`Rs ${money(month)}`} />
        <Stat label="Active panels" value={rows.filter((p) => p.is_active).length} />
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Panel</th><th>Type</th><th>Contact</th><th className="text-right">Discount</th><th className="text-right">Patients</th><th className="text-right">This month</th><th className="text-right">Balance due</th><th /></tr></thead>
          <tbody>
            {rows.map((p) => (
              <tr key={p.id} className={p.is_active ? '' : 'opacity-60'}>
                <td><Link to={`/app/panels/${p.id}`} className="font-medium hover:text-brand-700">{p.name}</Link>{!p.is_active && <> <Badge value="inactive" /></>}</td>
                <td className="text-xs">{PANEL_TYPES[p.type] ?? p.type}</td>
                <td className="text-xs">{p.contact_person}{p.phone ? <div className="text-slate-500">{p.phone}</div> : null}</td>
                <td className="text-right">{Number(p.discount_percent)}%</td>
                <td className="text-right">{p.patients_count}</td>
                <td className="text-right">{money(p.this_month)}</td>
                <td className={`text-right font-semibold ${(p.balance ?? 0) > 0 ? 'text-red-600' : ''}`}>{money(p.balance)}</td>
                <td className="whitespace-nowrap text-right">
                  <Link to={`/app/panels/${p.id}`} className="btn-light btn px-2 py-1 text-xs">Statement</Link>
                  <button className="btn px-2 py-1 text-xs text-slate-600 hover:bg-slate-100" onClick={() => setEditing(p)}>Edit</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {q.isSuccess && rows.length === 0 && <Empty>No panels yet. Add the companies / insurers you have agreements with.</Empty>}
      </div>
      {editing && <PanelForm panel={editing} onClose={() => setEditing(null)} />}
    </>
  )
}

export function PanelForm({ panel, onClose }: { panel: Partial<Panel>; onClose: () => void }) {
  const qc = useQueryClient()
  const [f, setF] = useState({
    name: panel.name ?? '', type: panel.type ?? 'company', contact_person: panel.contact_person ?? '', phone: panel.phone ?? '', email: panel.email ?? '',
    address: panel.address ?? '', discount_percent: panel.discount_percent ?? '0', credit_limit: panel.credit_limit ?? '', is_active: panel.is_active ?? true, notes: panel.notes ?? '',
  })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f, v: string | boolean) => setF((x) => ({ ...x, [k]: v }))
  const save = useMutation({
    mutationFn: () => {
      const body = Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v === '' ? null : v]))
      return panel.id ? api.put(`/panels/${panel.id}`, body) : api.post('/panels', body)
    },
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['panels'] }); qc.invalidateQueries({ queryKey: ['panel'] }); qc.invalidateQueries({ queryKey: ['panel-options'] }); onClose() },
    onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }
  return (
    <Modal open wide title={panel.id ? `Edit ${panel.name}` : 'Add panel'} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Alert>{error}</Alert></div>
        <Field label="Name *"><input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} required autoFocus /></Field>
        <Field label="Type">
          <select className="input" value={f.type} onChange={(e) => set('type', e.target.value)}>
            {Object.entries(PANEL_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Contact person"><input className="input" value={f.contact_person} onChange={(e) => set('contact_person', e.target.value)} /></Field>
        <Field label="Phone"><input className="input" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <Field label="Email (statements)"><input type="email" className="input" value={f.email} onChange={(e) => set('email', e.target.value)} /></Field>
        <Field label="Address"><input className="input" value={f.address} onChange={(e) => set('address', e.target.value)} /></Field>
        <Field label="Agreed discount % (auto on panel bills)"><input type="number" min={0} max={100} step="0.5" className="input" value={f.discount_percent} onChange={(e) => set('discount_percent', e.target.value)} /></Field>
        <Field label="Credit limit (Rs, blank = none)"><input type="number" min={0} className="input" value={f.credit_limit} onChange={(e) => set('credit_limit', e.target.value)} /></Field>
        <Field label="Notes (agreement, billing day…)" className="sm:col-span-2"><input className="input" value={f.notes} onChange={(e) => set('notes', e.target.value)} /></Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => set('is_active', e.target.checked)} /> Active (new bills allowed)</label>
        <div className="flex justify-end gap-2 sm:col-span-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Modal>
  )
}
