import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router'
import { Alert, Empty, Field, Modal, PageHeader } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'
import type { Bed, IpdMeta, Ward } from '../../lib/ipd'

/** Admin: wards and beds with daily rent. */
export default function IpdSetup() {
  const qc = useQueryClient()
  const wards = useQuery({ queryKey: ['ipd-wards'], queryFn: () => api.get<Ward[]>('/ipd/wards').then((r) => r.data) })
  const meta = useQuery({ queryKey: ['ipd-meta'], queryFn: () => api.get<IpdMeta>('/ipd/meta').then((r) => r.data), staleTime: Infinity })
  const [wardForm, setWardForm] = useState<Partial<Ward> | null>(null)
  const [bedsFor, setBedsFor] = useState<Ward | null>(null)
  const [bedEdit, setBedEdit] = useState<Bed | null>(null)
  const [error, setError] = useState('')
  const reload = () => { qc.invalidateQueries({ queryKey: ['ipd-wards'] }); qc.invalidateQueries({ queryKey: ['ipd-board'] }) }

  const delWard = useMutation({ mutationFn: (id: number) => api.delete(`/ipd/wards/${id}`), onSuccess: reload, onError: (e) => setError(errorMessage(e)) })
  const delBed = useMutation({ mutationFn: (id: number) => api.delete(`/ipd/beds/${id}`), onSuccess: reload, onError: (e) => setError(errorMessage(e)) })

  return (
    <>
      <PageHeader title="Wards & Beds" subtitle="Daily bed rent is charged per calendar day of stay"
        actions={<>
          <Link to="/app/ipd/beds" className="btn-light btn">Bed board</Link>
          <button className="btn-primary btn" onClick={() => setWardForm({ name: '', type: 'general', is_active: true })}><Plus size={16} /> Add ward</button>
        </>} />
      <Alert>{error}</Alert>
      {wards.isSuccess && wards.data.length === 0 && <div className="card"><Empty>No wards yet. Add e.g. "General Ward", "Private Rooms", "ICU".</Empty></div>}
      <div className="grid gap-4 lg:grid-cols-2">
        {wards.data?.map((w) => (
          <div key={w.id} className="card">
            <div className="flex items-center justify-between border-b border-slate-200 p-4">
              <div>
                <div className="font-semibold">{w.name} {!w.is_active && <span className="text-xs text-red-600">(inactive)</span>}</div>
                <div className="text-xs text-slate-500">{meta.data?.ward_types[w.type] ?? w.type} · {w.beds.length} beds</div>
              </div>
              <div className="flex gap-1">
                <button className="btn-light btn px-2 py-1 text-xs" onClick={() => setBedsFor(w)}><Plus size={13} /> Beds</button>
                <button className="btn-light btn px-2 py-1 text-xs" onClick={() => setWardForm(w)}>Edit</button>
                {w.beds.length === 0 && <button className="btn px-2 py-1 text-xs text-red-600 hover:bg-red-50" onClick={() => delWard.mutate(w.id)}>Delete</button>}
              </div>
            </div>
            <div className="flex flex-wrap gap-2 p-4">
              {w.beds.map((b) => (
                <button key={b.id} onClick={() => setBedEdit(b)} className={`rounded-md border px-2 py-1 text-left text-xs ${b.status === 'occupied' ? 'border-red-200 bg-red-50' : b.status === 'maintenance' ? 'border-slate-300 bg-slate-100 text-slate-500' : 'border-emerald-200 bg-emerald-50'}`}>
                  <b>{b.bed_no}</b> · {money(b.daily_rate)}
                </button>
              ))}
              {w.beds.length === 0 && <span className="text-sm text-slate-500">No beds — click “Beds” to add.</span>}
            </div>
          </div>
        ))}
      </div>

      {wardForm && <WardForm ward={wardForm} meta={meta.data} onClose={() => setWardForm(null)} onSaved={() => { reload(); setWardForm(null) }} />}
      {bedsFor && <BedsForm ward={bedsFor} onClose={() => setBedsFor(null)} onSaved={() => { reload(); setBedsFor(null) }} />}
      {bedEdit && <BedForm bed={bedEdit} onClose={() => setBedEdit(null)} onSaved={() => { reload(); setBedEdit(null) }}
        onDelete={() => { delBed.mutate(bedEdit.id); setBedEdit(null) }} />}
    </>
  )
}

function WardForm({ ward, meta, onClose, onSaved }: { ward: Partial<Ward>; meta?: IpdMeta; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: ward.name ?? '', type: ward.type ?? 'general', is_active: ward.is_active ?? true })
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => (ward.id ? api.put(`/ipd/wards/${ward.id}`, f) : api.post('/ipd/wards', f)),
    onSuccess: onSaved, onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }
  return (
    <Modal open title={ward.id ? 'Edit ward' : 'Add ward'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Alert>{error}</Alert>
        <Field label="Ward name"><input className="input" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required autoFocus /></Field>
        <Field label="Type">
          <select className="input" value={f.type} onChange={(e) => setF({ ...f, type: e.target.value })}>
            {Object.entries(meta?.ward_types ?? {}).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={f.is_active} onChange={(e) => setF({ ...f, is_active: e.target.checked })} /> Active</label>
        <div className="flex justify-end"><button className="btn-primary btn" disabled={save.isPending}>Save</button></div>
      </form>
    </Modal>
  )
}

function BedsForm({ ward, onClose, onSaved }: { ward: Ward; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ prefix: ward.name.slice(0, 1).toUpperCase() + '-', start: String(ward.beds.length + 1), count: '5', daily_rate: '' })
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => api.post('/ipd/beds', { ward_id: ward.id, prefix: f.prefix, start: Number(f.start), count: Number(f.count), daily_rate: Number(f.daily_rate) }),
    onSuccess: onSaved, onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }
  const first = `${f.prefix}${f.start}`
  const last = `${f.prefix}${Number(f.start) + Number(f.count || 1) - 1}`
  return (
    <Modal open title={`Add beds — ${ward.name}`} onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Alert>{error}</Alert></div>
        <Field label="Bed number prefix"><input className="input" value={f.prefix} onChange={(e) => setF({ ...f, prefix: e.target.value })} /></Field>
        <Field label="Start from"><input type="number" min={1} className="input" value={f.start} onChange={(e) => setF({ ...f, start: e.target.value })} /></Field>
        <Field label="How many beds"><input type="number" min={1} max={100} className="input" value={f.count} onChange={(e) => setF({ ...f, count: e.target.value })} /></Field>
        <Field label="Rent per day (Rs)"><input type="number" min={0} className="input" value={f.daily_rate} onChange={(e) => setF({ ...f, daily_rate: e.target.value })} required autoFocus /></Field>
        <p className="text-sm text-slate-600 sm:col-span-2">Creates beds <b>{first}</b>{Number(f.count) > 1 ? <> to <b>{last}</b></> : null}.</p>
        <div className="flex justify-end sm:col-span-2"><button className="btn-primary btn" disabled={save.isPending}>Add beds</button></div>
      </form>
    </Modal>
  )
}

function BedForm({ bed, onClose, onSaved, onDelete }: { bed: Bed; onClose: () => void; onSaved: () => void; onDelete: () => void }) {
  const [f, setF] = useState({ bed_no: bed.bed_no, daily_rate: bed.daily_rate, status: (bed.status === 'occupied' ? 'available' : bed.status) as Bed['status'] })
  const [error, setError] = useState('')
  const save = useMutation({ mutationFn: () => api.put(`/ipd/beds/${bed.id}`, f), onSuccess: onSaved, onError: (e) => setError(errorMessage(e)) })
  return (
    <Modal open title={`Bed ${bed.bed_no}`} onClose={onClose}>
      <Alert>{error}</Alert>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Bed #"><input className="input" value={f.bed_no} onChange={(e) => setF({ ...f, bed_no: e.target.value })} /></Field>
        <Field label="Rent per day"><input type="number" min={0} className="input" value={f.daily_rate} onChange={(e) => setF({ ...f, daily_rate: e.target.value })} /></Field>
        {bed.status !== 'occupied' ? (
          <Field label="Status">
            <select className="input" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value as Bed['status'] })}>
              <option value="available">Available</option><option value="maintenance">Under maintenance</option>
            </select>
          </Field>
        ) : <p className="text-sm text-red-600 sm:col-span-2">Occupied — the new rate applies to the next admission / transfer.</p>}
      </div>
      <div className="mt-4 flex justify-between">
        {bed.status !== 'occupied' ? <button className="btn text-red-600 hover:bg-red-50" onClick={onDelete}><Trash2 size={15} /> Delete</button> : <span />}
        <button className="btn-primary btn" disabled={save.isPending} onClick={() => { setError(''); save.mutate() }}>Save</button>
      </div>
    </Modal>
  )
}
