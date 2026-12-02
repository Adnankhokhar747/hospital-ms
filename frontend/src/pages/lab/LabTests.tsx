import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowDown, ArrowUp, Download, Pencil, Plus, Trash2 } from 'lucide-react'
import { useMemo, useState, type FormEvent } from 'react'
import { Alert, Badge, Empty, Field, Modal, PageHeader } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { LabParameter, LabTest } from '../../lib/lab'

export default function LabTests() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'hospital_admin'
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [category, setCategory] = useState('')
  const [editing, setEditing] = useState<LabTest | null | undefined>(undefined)
  const [msg, setMsg] = useState('')

  const tests = useQuery({ queryKey: ['lab-tests'], queryFn: () => api.get<LabTest[]>('/lab/tests').then((r) => r.data) })
  const categories = useMemo(() => [...new Set((tests.data ?? []).map((t) => t.category))].sort(), [tests.data])
  const rows = (tests.data ?? []).filter((t) =>
    (!category || t.category === category) &&
    (!search || t.name.toLowerCase().includes(search.toLowerCase()) || (t.code ?? '').toLowerCase().includes(search.toLowerCase())))

  const importDefaults = useMutation({
    mutationFn: () => api.post<{ imported: number }>('/lab/tests/import-defaults').then((r) => r.data),
    onSuccess: (d) => {
      setMsg(d.imported ? `${d.imported} standard tests imported. Review prices and ranges before use.` : 'All standard tests are already in your catalog.')
      qc.invalidateQueries({ queryKey: ['lab-tests'] })
      qc.invalidateQueries({ queryKey: ['lab-tests-active'] })
    },
  })

  const openEdit = async (t: LabTest) => {
    const { data } = await api.get<LabTest>(`/lab/tests/${t.id}`)
    setEditing(data)
  }

  return (
    <>
      <PageHeader
        title="Lab Test Catalog"
        subtitle="Price list, parameters and normal ranges"
        actions={isAdmin && (
          <>
            <button className="btn-light btn" disabled={importDefaults.isPending} onClick={() => importDefaults.mutate()}><Download size={16} /> Import standard tests</button>
            <button className="btn-primary btn" onClick={() => setEditing(null)}><Plus size={16} /> Add test</button>
          </>
        )}
      />
      <Alert tone="success">{msg}</Alert>
      <div className="mb-4 flex flex-wrap gap-2">
        <input className="input max-w-xs" placeholder="Search name or code…" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select className="input w-auto" value={category} onChange={(e) => setCategory(e.target.value)}>
          <option value="">All categories</option>
          {categories.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Code</th><th>Test</th><th>Category</th><th>Sample</th><th className="text-right">Parameters</th><th className="text-right">Price</th><th>Status</th><th /></tr></thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className={t.is_active ? '' : 'opacity-50'}>
                <td className="font-mono text-xs">{t.code}</td>
                <td className="font-medium">{t.name}</td>
                <td>{t.category}</td>
                <td className="text-xs">{t.sample_type}</td>
                <td className="text-right">{t.parameters_count}</td>
                <td className="text-right">{money(t.price)}</td>
                <td><Badge value={t.is_active ? 'active' : 'suspended'} /></td>
                <td className="text-right">{isAdmin && <button className="btn px-2 py-1 text-slate-500 hover:bg-slate-100" onClick={() => openEdit(t)}><Pencil size={14} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {tests.isSuccess && rows.length === 0 && <Empty>{isAdmin ? 'No tests yet. Click “Import standard tests” to start with a ready list.' : 'No tests.'}</Empty>}
      </div>
      {editing !== undefined && (
        <TestForm test={editing} categories={categories} onClose={() => setEditing(undefined)} onSaved={() => {
          setEditing(undefined)
          qc.invalidateQueries({ queryKey: ['lab-tests'] })
          qc.invalidateQueries({ queryKey: ['lab-tests-active'] })
        }} />
      )}
    </>
  )
}

type ParamRow = Omit<LabParameter, 'min_value' | 'max_value' | 'female_min' | 'female_max'> & {
  min_value: string; max_value: string; female_min: string; female_max: string; _key: number
}

let keySeq = 1
const toRow = (p?: LabParameter): ParamRow => ({
  _key: keySeq++,
  id: p?.id,
  name: p?.name ?? '',
  unit: p?.unit ?? '',
  result_type: p?.result_type ?? 'numeric',
  min_value: p?.min_value?.toString() ?? '',
  max_value: p?.max_value?.toString() ?? '',
  female_min: p?.female_min?.toString() ?? '',
  female_max: p?.female_max?.toString() ?? '',
  normal_text: p?.normal_text ?? '',
  options: p?.options ?? '',
})

function TestForm({ test, categories, onClose, onSaved }: { test: LabTest | null; categories: string[]; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState({
    code: test?.code ?? '', name: test?.name ?? '', category: test?.category ?? 'General', sample_type: test?.sample_type ?? '',
    price: test?.price ?? '', turnaround_hours: test?.turnaround_hours?.toString() ?? '', notes: test?.notes ?? '', is_active: test?.is_active ?? true,
  })
  const [params, setParams] = useState<ParamRow[]>(() => (test?.parameters?.length ? test.parameters.map(toRow) : [toRow()]))
  const [error, setError] = useState('')

  const setP = (key: number, patch: Partial<ParamRow>) => setParams((ps) => ps.map((p) => (p._key === key ? { ...p, ...patch } : p)))
  const move = (i: number, d: number) => setParams((ps) => {
    const n = [...ps]; const j = i + d
    if (j < 0 || j >= n.length) return ps
    ;[n[i], n[j]] = [n[j], n[i]]
    return n
  })

  const save = useMutation({
    mutationFn: () => {
      const nul = (v: string) => (v === '' ? null : v)
      const payload = {
        ...form, code: nul(form.code), sample_type: nul(form.sample_type), turnaround_hours: nul(form.turnaround_hours), notes: nul(form.notes),
        parameters: params.map((p) => ({
          id: p.id, name: p.name, unit: nul(p.unit ?? ''), result_type: p.result_type,
          min_value: nul(p.min_value), max_value: nul(p.max_value), female_min: nul(p.female_min), female_max: nul(p.female_max),
          normal_text: nul(p.normal_text ?? ''), options: nul(p.options ?? ''),
        })),
      }
      return test ? api.put(`/lab/tests/${test.id}`, payload) : api.post('/lab/tests', payload)
    },
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })

  const remove = useMutation({
    mutationFn: () => api.delete(`/lab/tests/${test!.id}`),
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    save.mutate()
  }

  return (
    <Modal open title={test ? `Edit ${test.name}` : 'Add lab test'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <Alert>{error}</Alert>
        <div className="grid gap-3 sm:grid-cols-4">
          <Field label="Code"><input className="input" value={form.code} onChange={(e) => setForm({ ...form, code: e.target.value.toUpperCase() })} /></Field>
          <Field label="Test name *" className="sm:col-span-3"><input className="input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required /></Field>
          <Field label="Category *">
            <input className="input" list="lab-cats" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} required />
            <datalist id="lab-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
          </Field>
          <Field label="Sample"><input className="input" value={form.sample_type} onChange={(e) => setForm({ ...form, sample_type: e.target.value })} placeholder="Serum, Urine…" /></Field>
          <Field label="Price (Rs) *"><input className="input" type="number" min={0} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} required /></Field>
          <Field label="Report time (hours)"><input className="input" type="number" min={0} value={form.turnaround_hours} onChange={(e) => setForm({ ...form, turnaround_hours: e.target.value })} /></Field>
        </div>

        <div className="mb-2 mt-5 flex items-center justify-between">
          <h3 className="text-sm font-semibold">Parameters & normal ranges</h3>
          <button type="button" className="btn-light btn py-1 text-xs" onClick={() => setParams((ps) => [...ps, toRow()])}><Plus size={14} /> Add parameter</button>
        </div>
        <p className="mb-2 text-xs text-slate-500">Female min/max are optional; if empty the general range is used. For text results, write the normal value (e.g. Negative) and options separated by commas.</p>
        <div className="overflow-x-auto">
          <table className="table min-w-[760px]">
            <thead><tr><th>Name</th><th>Unit</th><th>Type</th><th>Min</th><th>Max</th><th>F min</th><th>F max</th><th>Normal text / options</th><th /></tr></thead>
            <tbody>
              {params.map((p, i) => (
                <tr key={p._key}>
                  <td><input className="input py-1" value={p.name} onChange={(e) => setP(p._key, { name: e.target.value })} required /></td>
                  <td><input className="input w-20 py-1" value={p.unit ?? ''} onChange={(e) => setP(p._key, { unit: e.target.value })} /></td>
                  <td>
                    <select className="input w-24 py-1" value={p.result_type} onChange={(e) => setP(p._key, { result_type: e.target.value as 'numeric' | 'text' })}>
                      <option value="numeric">Number</option><option value="text">Text</option>
                    </select>
                  </td>
                  {(['min_value', 'max_value', 'female_min', 'female_max'] as const).map((k) => (
                    <td key={k}><input className="input w-20 py-1" type="number" step="any" value={p[k]} disabled={p.result_type === 'text'} onChange={(e) => setP(p._key, { [k]: e.target.value })} /></td>
                  ))}
                  <td>
                    <input className="input mb-1 py-1" placeholder="Normal text" value={p.normal_text ?? ''} onChange={(e) => setP(p._key, { normal_text: e.target.value })} />
                    {p.result_type === 'text' && <input className="input py-1" placeholder="Options: Negative,Positive" value={p.options ?? ''} onChange={(e) => setP(p._key, { options: e.target.value })} />}
                  </td>
                  <td className="whitespace-nowrap">
                    <button type="button" className="p-1 text-slate-400 hover:text-slate-700" onClick={() => move(i, -1)} aria-label="Up"><ArrowUp size={14} /></button>
                    <button type="button" className="p-1 text-slate-400 hover:text-slate-700" onClick={() => move(i, 1)} aria-label="Down"><ArrowDown size={14} /></button>
                    {params.length > 1 && <button type="button" className="p-1 text-red-400 hover:text-red-600" onClick={() => setParams((ps) => ps.filter((x) => x._key !== p._key))} aria-label="Remove"><Trash2 size={14} /></button>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <Field label="Notes printed on report (method / interpretation)" className="mt-3">
          <textarea className="input" rows={2} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} />
        </Field>
        <label className="mt-3 flex items-center gap-2 text-sm">
          <input type="checkbox" className="accent-brand-600" checked={form.is_active} onChange={(e) => setForm({ ...form, is_active: e.target.checked })} /> Active (available for booking)
        </label>

        <div className="mt-5 flex justify-between gap-2">
          {test ? <button type="button" className="btn px-3 text-red-600 hover:bg-red-50" onClick={() => confirm(`Delete ${test.name}?`) && remove.mutate()}><Trash2 size={15} /> Delete</button> : <span />}
          <div className="flex gap-2">
            <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
            <button className="btn-primary btn" disabled={save.isPending}>Save</button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
