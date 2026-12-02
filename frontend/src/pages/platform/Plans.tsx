import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Alert, Empty, Field, Modal, PageHeader } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'
import { cycleLabel, type Plan } from '../../lib/billing'

type Meta = { modules: { key: string; label: string }[] }

export default function Plans() {
  const qc = useQueryClient()
  const [editing, setEditing] = useState<Plan | 'new' | null>(null)
  const [error, setError] = useState('')
  const meta = useQuery({ queryKey: ['platform-meta'], queryFn: () => api.get<Meta>('/platform/meta').then((r) => r.data) })
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api.get<Plan[]>('/platform/plans').then((r) => r.data) })
  const label = (k: string) => meta.data?.modules.find((m) => m.key === k)?.label ?? k
  const remove = useMutation({
    mutationFn: (id: number) => api.delete(`/platform/plans/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['plans'] }),
    onError: (e) => setError(errorMessage(e)),
  })

  return (
    <>
      <PageHeader title="Plans" subtitle="Packages you sell: price, billing cycle, modules and limits. Apply a plan to a hospital from Hospitals."
        actions={<button className="btn-primary btn" onClick={() => setEditing('new')}><Plus size={16} /> New plan</button>} />
      <Alert>{error}</Alert>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {plans.data?.map((p) => (
          <div key={p.id} className={`card flex flex-col p-5 ${p.is_active ? '' : 'opacity-60'}`}>
            <div className="flex items-start justify-between">
              <div>
                <div className="text-lg font-semibold">{p.name}</div>
                <div className="text-xs text-slate-500">{p.hospitals_count ?? 0} hospital(s){p.is_active ? '' : ' · inactive'}</div>
              </div>
              <div className="text-right">
                <div className="text-2xl font-bold text-brand-700">Rs {money(p.price)}</div>
                <div className="text-xs text-slate-500">{cycleLabel(p.billing_months)}</div>
              </div>
            </div>
            {p.description && <p className="mt-2 text-sm text-slate-600">{p.description}</p>}
            <div className="mt-3 flex flex-wrap gap-1">
              {p.modules.map((m) => <span key={m} className="rounded bg-brand-50 px-2 py-0.5 text-xs text-brand-700">{label(m)}</span>)}
            </div>
            <div className="mt-3 grid grid-cols-2 gap-1 text-xs text-slate-600">
              <span>Doctors: <b>{p.max_doctors ?? '∞'}</b></span><span>Patients: <b>{p.max_patients ?? '∞'}</b></span>
              <span>Employees: <b>{p.max_employees ?? '∞'}</b></span><span>User logins: <b>{p.max_users ?? '∞'}</b></span>
            </div>
            <div className="mt-auto flex gap-2 pt-4">
              <button className="btn-light btn" onClick={() => setEditing(p)}><Pencil size={14} /> Edit</button>
              {!p.hospitals_count && <button className="btn-light btn text-red-600" onClick={() => confirm(`Delete plan ${p.name}?`) && remove.mutate(p.id)}><Trash2 size={14} /></button>}
            </div>
          </div>
        ))}
      </div>
      {plans.isSuccess && plans.data.length === 0 && <div className="card"><Empty>No plans yet.</Empty></div>}
      {editing && <PlanForm plan={editing === 'new' ? null : editing} modules={meta.data?.modules ?? []} onClose={() => setEditing(null)}
        onSaved={() => { setEditing(null); qc.invalidateQueries({ queryKey: ['plans'] }) }} />}
    </>
  )
}

function PlanForm({ plan, modules, onClose, onSaved }: { plan: Plan | null; modules: Meta['modules']; onClose: () => void; onSaved: () => void }) {
  const s = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(v))
  const [f, setF] = useState({
    name: plan?.name ?? '', description: plan?.description ?? '', price: plan ? String(Number(plan.price)) : '', billing_months: String(plan?.billing_months ?? 1),
    modules: plan?.modules ?? ['opd', 'reports'], max_doctors: s(plan?.max_doctors), max_patients: s(plan?.max_patients),
    max_employees: s(plan?.max_employees), max_users: s(plan?.max_users), is_active: plan?.is_active ?? true,
  })
  const [error, setError] = useState('')
  const num = (v: string) => (v === '' ? null : Number(v))
  const save = useMutation({
    mutationFn: () => {
      const body = { ...f, price: Number(f.price), billing_months: Number(f.billing_months), max_doctors: num(f.max_doctors), max_patients: num(f.max_patients), max_employees: num(f.max_employees), max_users: num(f.max_users) }
      return plan ? api.put(`/platform/plans/${plan.id}`, body) : api.post('/platform/plans', body)
    },
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })
  return (
    <Modal open title={plan ? `Edit ${plan.name}` : 'New plan'} onClose={onClose} wide>
      <form onSubmit={(e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }} className="space-y-3">
        <Alert>{error}</Alert>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Name *"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></Field>
          <Field label="Price (Rs) per cycle *"><input className="input" type="number" min={0} step="0.01" value={f.price} onChange={(e) => setF({ ...f, price: e.target.value })} required /></Field>
          <Field label="Billing cycle">
            <select className="input" value={f.billing_months} onChange={(e) => setF({ ...f, billing_months: e.target.value })}>
              {[1, 3, 6, 12].map((m) => <option key={m} value={m}>{cycleLabel(m)}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Description"><input className="input" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></Field>
        <div>
          <span className="label">Modules</span>
          <div className="grid gap-2 sm:grid-cols-2">
            {modules.map((m) => (
              <label key={m.key} className="flex items-center gap-2 rounded-md border border-slate-200 px-3 py-1.5 text-sm">
                <input type="checkbox" className="accent-brand-600" checked={f.modules.includes(m.key)}
                  onChange={(e) => setF({ ...f, modules: e.target.checked ? [...f.modules, m.key] : f.modules.filter((x) => x !== m.key) })} />
                {m.label}
              </label>
            ))}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Max doctors"><input className="input" type="number" min={0} placeholder="∞" value={f.max_doctors} onChange={(e) => setF({ ...f, max_doctors: e.target.value })} /></Field>
          <Field label="Max patients"><input className="input" type="number" min={0} placeholder="∞" value={f.max_patients} onChange={(e) => setF({ ...f, max_patients: e.target.value })} /></Field>
          <Field label="Max employees"><input className="input" type="number" min={0} placeholder="∞" value={f.max_employees} onChange={(e) => setF({ ...f, max_employees: e.target.value })} /></Field>
          <Field label="Max user logins"><input className="input" type="number" min={0} placeholder="∞" value={f.max_users} onChange={(e) => setF({ ...f, max_users: e.target.value })} /></Field>
        </div>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-600" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Active (can be chosen for hospitals)</label>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Modal>
  )
}
