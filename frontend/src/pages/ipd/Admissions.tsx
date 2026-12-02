import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BedDouble, Plus } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { PatientPicker } from '../../components/PatientPicker'
import { Alert, Badge, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { fmtDateTime, type Admission, type Ward } from '../../lib/ipd'
import type { Doctor, Patient } from '../../lib/types'

type Board = { wards: Ward[]; stats: { beds: number; occupied: number; available: number; maintenance: number; admitted_today: number; discharged_today: number } }

export default function Admissions() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState<'admitted' | 'discharged' | 'all'>('admitted')
  const [from, setFrom] = useState(() => { const d = new Date(); d.setDate(d.getDate() - 30); return d.toLocaleDateString('en-CA') })
  const [to, setTo] = useState(today())
  const admitBed = params.get('admit')
  const [admitting, setAdmitting] = useState(!!admitBed)
  useEffect(() => { if (admitBed) setAdmitting(true) }, [admitBed])
  const canAdmit = ['hospital_admin', 'receptionist', 'accountant'].includes(user?.role ?? '')

  const board = useQuery({ queryKey: ['ipd-board'], queryFn: () => api.get<Board>('/ipd/board').then((r) => r.data) })
  const list = useQuery({
    queryKey: ['admissions', status, from, to],
    queryFn: () => api.get<Admission[]>('/ipd/admissions', { params: { status, from, to } }).then((r) => r.data),
    refetchInterval: 30000,
  })
  const rows = list.data ?? []
  const st = board.data?.stats

  return (
    <>
      <PageHeader title="Indoor Patients (IPD)" subtitle="Admitted patients, running bills and discharges"
        actions={<>
          <Link to="/app/ipd/beds" className="btn-light btn"><BedDouble size={16} /> Bed board</Link>
          {canAdmit && <button className="btn-primary btn" onClick={() => setAdmitting(true)}><Plus size={16} /> Admit patient</button>}
        </>} />
      {st && (
        <div className="mb-4 grid grid-cols-2 gap-4 lg:grid-cols-4">
          <Stat label="Admitted now" value={st.occupied} hint={`${st.admitted_today} admitted today`} />
          <Stat label="Beds free" value={st.available} hint={`${st.beds} beds total${st.maintenance ? ` · ${st.maintenance} under maintenance` : ''}`} />
          <Stat label="Discharged today" value={st.discharged_today} />
          <Stat label="Occupancy" value={st.beds ? `${Math.round((st.occupied / st.beds) * 100)}%` : '—'} />
        </div>
      )}
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
          {(['admitted', 'discharged', 'all'] as const).map((s) => (
            <button key={s} onClick={() => setStatus(s)} className={`rounded-md px-3 py-1 capitalize ${status === s ? 'bg-[var(--color-white)] font-medium shadow-sm' : 'text-slate-600'}`}>{s}</button>
          ))}
        </div>
        {status !== 'admitted' && <>
          <input type="date" className="input w-auto" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
          <input type="date" className="input w-auto" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        </>}
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>Adm #</th><th>Patient</th><th>Ward / bed</th><th>Consultant</th><th>Admitted</th><th className="text-right">Days</th><th className="text-right">Bill</th><th className="text-right">Paid</th><th className="text-right">Balance</th><th>Status</th></tr></thead>
          <tbody>
            {rows.map((a) => (
              <tr key={a.id}>
                <td className="whitespace-nowrap font-mono text-xs"><Link to={`/app/ipd/${a.id}`} className="text-brand-700 hover:underline">{a.admission_no}</Link></td>
                <td>
                  <Link to={`/app/ipd/${a.id}`} className="font-medium hover:text-brand-700">{a.patient.name}</Link>
                  <div className="text-xs text-slate-500">{a.patient.mr_no} · {a.patient.age ?? '—'}/{a.patient.gender?.[0]?.toUpperCase() ?? '—'}{a.patient.panel ? ` · ${a.patient.panel.name}` : ''}</div>
                </td>
                <td className="whitespace-nowrap text-sm">{a.bed?.ward?.name} · <b>{a.bed?.bed_no}</b></td>
                <td className="text-sm">{a.doctor?.name ?? '—'}</td>
                <td className="whitespace-nowrap text-xs">{fmtDateTime(a.admitted_at)}{a.discharged_at ? <div className="text-slate-500">→ {fmtDateTime(a.discharged_at)}</div> : null}</td>
                <td className="text-right">{a.bill?.days}</td>
                <td className="text-right">{money(a.bill?.net)}</td>
                <td className="text-right">{money(a.bill?.paid)}</td>
                <td className={`text-right font-medium ${(a.bill?.balance ?? 0) > 0 ? 'text-red-600' : ''}`}>{money(a.bill?.balance)}</td>
                <td><Badge value={a.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
        {list.isSuccess && rows.length === 0 && <Empty>{status === 'admitted' ? 'No patient is admitted right now.' : 'No admissions in this period.'}</Empty>}
      </div>
      {admitting && (
        <AdmitModal wards={board.data?.wards ?? []} bedId={admitBed ? Number(admitBed) : null}
          onClose={() => { setAdmitting(false); if (admitBed) setParams({}, { replace: true }) }} />
      )}
    </>
  )
}

function AdmitModal({ wards, bedId, onClose }: { wards: Ward[]; bedId: number | null; onClose: () => void }) {
  const qc = useQueryClient()
  const navigate = useNavigate()
  const [patient, setPatient] = useState<Patient | null>(null)
  const [f, setF] = useState({ bed_id: bedId ? String(bedId) : '', doctor_id: '', referred_by_id: '', reason: '', provisional_diagnosis: '',
    attendant_name: '', attendant_relation: '', attendant_phone: '', admission_fee: '', deposit: '', payment_method: 'cash', reference_no: '' })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f, v: string) => setF((x) => ({ ...x, [k]: v }))
  const doctors = useQuery({ queryKey: ['doctors-all'], queryFn: () => api.get<Doctor[]>('/doctors', { params: { active: 1 } }).then((r) => r.data) })
  const free = wards.map((w) => ({ ...w, beds: w.beds.filter((b) => b.status === 'available') })).filter((w) => w.beds.length)

  const save = useMutation({
    mutationFn: () => api.post<Admission>('/ipd/admissions', {
      ...Object.fromEntries(Object.entries(f).map(([k, v]) => [k, v === '' ? null : v])), patient_id: patient?.id,
    }).then((r) => r.data),
    onSuccess: (a) => {
      qc.invalidateQueries({ queryKey: ['admissions'] }); qc.invalidateQueries({ queryKey: ['ipd-board'] })
      navigate(`/app/ipd/${a.id}?receipt=1`)
    },
    onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }

  return (
    <Modal open wide title="Admit patient" onClose={onClose}>
      <form onSubmit={submit}>
        <Alert>{error}</Alert>
        <div className="mb-3"><PatientPicker patient={patient} onChange={setPatient} /></div>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Bed *">
            <select className="input" value={f.bed_id} onChange={(e) => set('bed_id', e.target.value)} required>
              <option value="">— choose a free bed —</option>
              {free.map((w) => (
                <optgroup key={w.id} label={w.name}>
                  {w.beds.map((b) => <option key={b.id} value={b.id}>{b.bed_no} · Rs {money(b.daily_rate)}/day</option>)}
                </optgroup>
              ))}
            </select>
          </Field>
          <Field label="Consultant (in charge)">
            <select className="input" value={f.doctor_id} onChange={(e) => set('doctor_id', e.target.value)}>
              <option value="">—</option>
              {doctors.data?.filter((d) => d.type === 'internal').map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>
          <Field label="Referred by">
            <select className="input" value={f.referred_by_id} onChange={(e) => set('referred_by_id', e.target.value)}>
              <option value="">— self —</option>
              {doctors.data?.map((d) => <option key={d.id} value={d.id}>{d.name}{d.type === 'external' ? ' (outside)' : ''}</option>)}
            </select>
          </Field>
          <Field label="Provisional diagnosis"><input className="input" value={f.provisional_diagnosis} onChange={(e) => set('provisional_diagnosis', e.target.value)} /></Field>
          <Field label="Reason for admission" className="sm:col-span-2"><input className="input" value={f.reason} onChange={(e) => set('reason', e.target.value)} /></Field>
          <Field label="Attendant name"><input className="input" value={f.attendant_name} onChange={(e) => set('attendant_name', e.target.value)} /></Field>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Relation"><input className="input" value={f.attendant_relation} onChange={(e) => set('attendant_relation', e.target.value)} placeholder="Son, wife…" /></Field>
            <Field label="Attendant phone"><input className="input" value={f.attendant_phone} onChange={(e) => set('attendant_phone', e.target.value)} /></Field>
          </div>
          <Field label="Admission fee (Rs)"><input className="input" type="number" min={0} value={f.admission_fee} onChange={(e) => set('admission_fee', e.target.value)} /></Field>
          <Field label="Advance deposit (Rs)"><input className="input" type="number" min={0} value={f.deposit} onChange={(e) => set('deposit', e.target.value)} /></Field>
          {Number(f.deposit) > 0 && <>
            <Field label="Deposit method">
              <select className="input" value={f.payment_method} onChange={(e) => set('payment_method', e.target.value)}>
                <option value="cash">Cash</option><option value="card">Card</option><option value="bank">Bank</option><option value="online">Online</option>
              </select>
            </Field>
            {f.payment_method !== 'cash' && <Field label="Reference #"><input className="input" value={f.reference_no} onChange={(e) => set('reference_no', e.target.value)} /></Field>}
          </>}
        </div>
        {free.length === 0 && <p className="mt-2 text-sm text-red-600">No free bed. Discharge a patient or add beds in IPD setup.</p>}
        <div className="mt-4 flex justify-end gap-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={!patient || !f.bed_id || save.isPending}>{save.isPending ? 'Admitting…' : 'Admit'}</button>
        </div>
      </form>
    </Modal>
  )
}
