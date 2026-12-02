import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Copy, Pill, Plus, Printer, Save, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { PrescriptionDoc, PrescriptionModal } from '../../components/PrescriptionPrint'
import { Alert, Badge, Empty, Field, PageHeader } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { DOSES, doseQty, INSTRUCTIONS, VITALS, type Prescription, type RxItem, type Vitals } from '../../lib/clinical'
import type { Visit } from '../../lib/types'

type VisitRx = { visit: Visit & { patient: Visit['patient'] & { blood_group?: string | null; guardian_name?: string | null } }; prescription: Prescription | null; history: Prescription[]; can_edit: boolean }
type MedHit = { medicine_id: number | null; name: string; form: string | null; generic: string | null; stock: number | null }
type LabTestOpt = { id: number; name: string; category: string; price: string }

const blankItem = (name = '', medicine_id: number | null = null): RxItem => ({ medicine_id, name, dose: '1+0+1', days: 5, instructions: 'After meal', qty: 10 })

const addDays = (n: number) => { const d = new Date(); d.setDate(d.getDate() + n); return d.toLocaleDateString('en-CA') }

/** Doctor's screen for one token: vitals, notes, medicines, tests, advice → prescription. */
export default function Consultation() {
  const { id } = useParams()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const q = useQuery({ queryKey: ['visit-rx', id], queryFn: () => api.get<VisitRx>(`/visits/${id}/prescription`).then((r) => r.data) })
  const labTests = useQuery({ queryKey: ['rx-lab-tests'], queryFn: () => api.get<LabTestOpt[]>('/prescriptions/lab-tests').then((r) => r.data), staleTime: 300000 })

  const [vitals, setVitals] = useState<Vitals>({})
  const [notes, setNotes] = useState({ complaint: '', history: '', examination: '', diagnosis: '', advice: '' })
  const [items, setItems] = useState<RxItem[]>([])
  const [tests, setTests] = useState<number[]>([])
  const [followUp, setFollowUp] = useState('')
  const [error, setError] = useState('')
  const [printing, setPrinting] = useState<Prescription | null>(null)
  const [loadedFor, setLoadedFor] = useState<string | null>(null)

  // fill the form once from the saved prescription (or the token's complaint)
  useEffect(() => {
    if (!q.data || loadedFor === id) return
    const rx = q.data.prescription
    setVitals(rx?.vitals ?? {})
    setNotes({
      complaint: rx?.complaint ?? q.data.visit.complaint ?? '', history: rx?.history ?? '', examination: rx?.examination ?? '',
      diagnosis: rx?.diagnosis ?? '', advice: rx?.advice ?? '',
    })
    setItems(rx?.items.map((i) => ({ ...i })) ?? [])
    setTests(rx?.lab_tests?.map((t) => t.id) ?? [])
    setFollowUp(rx?.follow_up_date ?? '')
    setLoadedFor(id ?? null)
  }, [q.data, id, loadedFor])

  const save = useMutation({
    mutationFn: (opts: { complete?: boolean; print?: boolean }) =>
      api.put<Prescription>(`/visits/${id}/prescription`, {
        vitals, ...notes, follow_up_date: followUp || null, lab_test_ids: tests, complete_visit: !!opts.complete,
        items: items.filter((i) => i.name.trim()).map((i) => ({ ...i, name: i.name.trim() })),
      }).then((r) => ({ rx: r.data, opts })),
    onSuccess: ({ rx, opts }) => {
      setError('')
      qc.invalidateQueries({ queryKey: ['visit-rx', id] })
      qc.invalidateQueries({ queryKey: ['visits'] })
      if (opts.print) setPrinting(rx)
      else if (opts.complete) navigate('/app/queue')
    },
    onError: (e) => setError(errorMessage(e)),
  })

  if (q.isError) return <Alert>{errorMessage(q.error)}</Alert>
  if (!q.data) return null
  const { visit, prescription, history, can_edit } = q.data
  const p = visit.patient
  const locked = !!prescription?.pharmacy_sale_id

  if (!can_edit || locked) {
    return (
      <>
        <PageHeader title={`Prescription — Token #${visit.token_no}`} subtitle={`${p.name} · ${p.mr_no}`}
          actions={<>
            <Link to="/app/queue" className="btn-light btn"><ArrowLeft size={16} /> Tokens</Link>
            {prescription && <button className="btn-primary btn" onClick={() => setPrinting(prescription)}><Printer size={16} /> Print</button>}
          </>} />
        {locked && <Alert tone="info">Medicines of this prescription are already sold ({prescription?.sale?.sale_no}); it can no longer be changed.</Alert>}
        {prescription ? <div className="card p-4"><PrescriptionDoc rx={prescription} /></div> : <div className="card"><Empty>The doctor has not written a prescription for this token yet.</Empty></div>}
        {printing && <PrescriptionModal rx={printing} onClose={() => setPrinting(null)} />}
      </>
    )
  }

  const setItem = (i: number, patch: Partial<RxItem>) => setItems((list) => list.map((it, n) => {
    if (n !== i) return it
    const next = { ...it, ...patch }
    // keep the quantity in step with dose × days unless the doctor typed one
    if (('dose' in patch || 'days' in patch) && !('qty' in patch)) next.qty = doseQty(next.dose, next.days)
    return next
  }))

  const testsByCat = (labTests.data ?? []).reduce<Record<string, LabTestOpt[]>>((a, t) => { (a[t.category] ??= []).push(t); return a }, {})

  return (
    <>
      <PageHeader
        title={`Consultation — Token #${visit.token_no}`}
        subtitle={`${p.name} · ${p.mr_no} · ${p.age ?? '—'} / ${p.gender ?? '—'}${visit.panel ? ` · Panel: ${visit.panel.name}` : ''} · ${visit.doctor.name}`}
        actions={<>
          <Link to="/app/queue" className="btn-light btn"><ArrowLeft size={16} /> Tokens</Link>
          <span className="self-center"><Badge value={visit.status} /></span>
        </>}
      />
      <div className="grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <div className="card p-4">
            <h3 className="mb-2 text-sm font-semibold">Vitals</h3>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-7">
              {VITALS.map((v) => (
                <Field key={v.key} label={`${v.label} (${v.unit})`}>
                  <input className="input" value={vitals[v.key] ?? ''} onChange={(e) => setVitals({ ...vitals, [v.key]: e.target.value })} placeholder={v.key === 'bp' ? '120/80' : ''} />
                </Field>
              ))}
            </div>
          </div>

          <div className="card grid gap-3 p-4 sm:grid-cols-2">
            {(['complaint', 'history', 'examination', 'diagnosis'] as const).map((k) => (
              <Field key={k} label={{ complaint: 'Presenting complaints', history: 'History', examination: 'Examination / findings', diagnosis: 'Diagnosis' }[k]}>
                <textarea className="input min-h-[70px]" value={notes[k]} onChange={(e) => setNotes({ ...notes, [k]: e.target.value })} />
              </Field>
            ))}
          </div>

          <div className="card p-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="text-sm font-semibold">Medicines (℞)</h3>
              <button className="btn-light btn px-2 py-1 text-xs" onClick={() => setItems([...items, blankItem()])}><Plus size={14} /> Empty row</button>
            </div>
            <MedicineSearch onPick={(m) => setItems([...items, { ...blankItem(m.name, m.medicine_id) }])} />
            <div className="mt-3 space-y-2">
              {items.map((it, i) => (
                <div key={i} className="grid grid-cols-2 gap-2 rounded-md border border-slate-200 p-2 sm:grid-cols-12">
                  <div className="col-span-2 sm:col-span-4">
                    <input className="input" value={it.name} onChange={(e) => setItem(i, { name: e.target.value })} placeholder="Medicine" aria-label="Medicine" />
                    {it.medicine_id ? <span className="text-[11px] text-emerald-600">From store</span> : <span className="text-[11px] text-slate-400">Not in store list</span>}
                  </div>
                  <div className="sm:col-span-2">
                    <input className="input" list="rx-doses" value={it.dose ?? ''} onChange={(e) => setItem(i, { dose: e.target.value })} placeholder="1+0+1" aria-label="Dose" />
                  </div>
                  <div className="sm:col-span-2">
                    <input className="input px-2" type="number" min={0} value={it.days ?? ''} onChange={(e) => setItem(i, { days: e.target.value === '' ? null : Number(e.target.value) })} placeholder="Days" aria-label="Days" />
                  </div>
                  <div className="col-span-2 sm:col-span-2">
                    <input className="input" list="rx-instr" value={it.instructions ?? ''} onChange={(e) => setItem(i, { instructions: e.target.value })} placeholder="Instructions" aria-label="Instructions" />
                  </div>
                  <div className="flex items-start gap-1 sm:col-span-2">
                    <input className="input" type="number" min={0} value={it.qty ?? ''} onChange={(e) => setItem(i, { qty: e.target.value === '' ? null : Number(e.target.value) })} placeholder="Qty" aria-label="Quantity" />
                    <button className="p-2 text-slate-400 hover:text-red-600" onClick={() => setItems(items.filter((_, n) => n !== i))} aria-label="Remove"><Trash2 size={15} /></button>
                  </div>
                </div>
              ))}
              {items.length === 0 && <div className="py-3 text-center text-sm text-slate-400">Search a medicine above to add it.</div>}
            </div>
            <datalist id="rx-doses">{DOSES.map((d) => <option key={d} value={d} />)}</datalist>
            <datalist id="rx-instr">{INSTRUCTIONS.map((d) => <option key={d} value={d} />)}</datalist>
          </div>

          {labTests.data && labTests.data.length > 0 && (
            <div className="card p-4">
              <h3 className="mb-2 text-sm font-semibold">Investigations advised {tests.length > 0 && <span className="font-normal text-slate-500">({tests.length})</span>}</h3>
              <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
                {Object.entries(testsByCat).map(([cat, list]) => (
                  <div key={cat}>
                    <div className="text-[11px] font-semibold uppercase text-slate-500">{cat}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {list.map((t) => {
                        const on = tests.includes(t.id)
                        return (
                          <button key={t.id} type="button" onClick={() => setTests(on ? tests.filter((x) => x !== t.id) : [...tests, t.id])}
                            className={`rounded-full border px-2.5 py-0.5 text-xs ${on ? 'border-brand-600 bg-brand-50 font-medium text-brand-700' : 'border-slate-300 text-slate-600 hover:bg-slate-50'}`}>
                            {t.name}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card grid gap-3 p-4 sm:grid-cols-3">
            <Field label="Advice / instructions" className="sm:col-span-2">
              <textarea className="input min-h-[70px]" value={notes.advice} onChange={(e) => setNotes({ ...notes, advice: e.target.value })} />
            </Field>
            <div>
              <Field label="Follow-up date"><input type="date" className="input" value={followUp} onChange={(e) => setFollowUp(e.target.value)} /></Field>
              <div className="mt-1 flex flex-wrap gap-1">
                {[[3, '3 days'], [7, '1 week'], [15, '15 days'], [30, '1 month']].map(([n, l]) => (
                  <button key={n} type="button" className="rounded border border-slate-300 px-1.5 py-0.5 text-[11px] text-slate-600 hover:bg-slate-50" onClick={() => setFollowUp(addDays(n as number))}>{l}</button>
                ))}
              </div>
            </div>
          </div>

          <Alert>{error}</Alert>
          <div className="flex flex-wrap justify-end gap-2">
            <button className="btn-light btn" disabled={save.isPending} onClick={() => save.mutate({})}><Save size={16} /> Save</button>
            <button className="btn-light btn" disabled={save.isPending} onClick={() => save.mutate({ print: true })}><Printer size={16} /> Save & print</button>
            <button className="btn-primary btn" disabled={save.isPending} onClick={() => save.mutate({ complete: true, print: true })}>Save, print & complete token</button>
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-4 text-sm">
            <h3 className="mb-2 font-semibold">Patient</h3>
            <div>{p.name}{visit.patient.guardian_name ? ` (${visit.patient.guardian_name})` : ''}</div>
            <div className="text-slate-500">{p.mr_no} · {p.phone ?? 'no phone'}</div>
            {visit.patient.blood_group && <div className="text-slate-500">Blood group {visit.patient.blood_group}</div>}
            {visit.referred_by && <div className="text-slate-500">Referred by {visit.referred_by.name}</div>}
            <Link to={`/app/patients/${p.id}`} className="mt-2 inline-block text-xs font-medium text-brand-700 hover:underline">Full history →</Link>
          </div>
          <div className="card">
            <div className="border-b border-slate-200 px-4 py-3 text-sm font-semibold">Previous prescriptions</div>
            {history.length === 0 && <Empty>First visit — no earlier prescriptions.</Empty>}
            <div className="divide-y divide-slate-100">
              {history.map((h) => (
                <div key={h.id} className="p-3 text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{h.created_at.slice(0, 10)} · {h.doctor?.name}</span>
                    <button className="inline-flex items-center gap-1 text-brand-700 hover:underline" onClick={() => setItems([...items, ...h.items.map((i) => ({ ...i, id: undefined }))])} title="Add these medicines">
                      <Copy size={12} /> Repeat
                    </button>
                  </div>
                  {h.diagnosis && <div className="text-slate-600">Dx: {h.diagnosis}</div>}
                  <ul className="mt-1 space-y-0.5">
                    {h.items.map((i) => <li key={i.id} className="flex items-center gap-1"><Pill size={11} className="text-slate-400" /> {i.name} <span className="text-slate-500">{i.dose} × {i.days ?? '—'}d</span></li>)}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
      {printing && <PrescriptionModal rx={printing} onClose={() => { setPrinting(null); if (visit.status === 'completed' || save.variables?.complete) navigate('/app/queue') }} />}
    </>
  )
}

function MedicineSearch({ onPick }: { onPick: (m: MedHit) => void }) {
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  useEffect(() => { const t = setTimeout(() => setTerm(q.trim()), 200); return () => clearTimeout(t) }, [q])
  const hits = useQuery({
    queryKey: ['rx-med', term],
    queryFn: () => api.get<MedHit[]>('/prescriptions/medicines', { params: { q: term } }).then((r) => r.data),
    enabled: term.length >= 2,
  })
  const pick = (m: MedHit) => { onPick(m); setQ(''); setTerm('') }

  return (
    <div className="relative">
      <input className="input" placeholder="Search medicine (brand or generic)… Enter adds typed name" value={q} onChange={(e) => setQ(e.target.value)}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' || !q.trim()) return
          e.preventDefault()
          pick(hits.data?.[0] && hits.data[0].name.toLowerCase().startsWith(q.trim().toLowerCase()) ? hits.data[0] : { medicine_id: null, name: q.trim(), form: null, generic: null, stock: null })
        }} />
      {term.length >= 2 && hits.data && hits.data.length > 0 && (
        <div className="absolute z-20 mt-1 max-h-64 w-full overflow-y-auto rounded-md border border-slate-200 bg-[var(--color-white)] shadow-lg">
          {hits.data.map((m) => (
            <button key={`${m.medicine_id}-${m.name}`} className="flex w-full items-center justify-between border-b border-slate-100 px-3 py-2 text-left text-sm last:border-0 hover:bg-brand-50" onClick={() => pick(m)}>
              <span>
                <span className="font-medium">{m.name}</span>
                <span className="block text-xs text-slate-500">{[m.form, m.generic].filter(Boolean).join(' · ') || (m.medicine_id ? '' : 'used before')}</span>
              </span>
              {m.stock !== null && <span className={`text-xs ${m.stock > 0 ? 'text-emerald-600' : 'text-red-600'}`}>{m.stock > 0 ? `${m.stock} in store` : 'out of stock'}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
