import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, UserPlus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { PatientForm } from '../../components/PatientForm'
import { TokenSlip } from '../../components/TokenSlip'
import { Alert, Field, Modal, PageHeader } from '../../components/ui'
import { api, errorMessage, money, type Paginated } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { Doctor, Patient, Visit } from '../../lib/types'

type Quote = { visit_type: 'new' | 'followup'; fee: number; last_visit: string | null; next_token: number }

export default function TokenDesk() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const canDiscount = user?.role === 'hospital_admin' || user?.role === 'accountant'

  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [patient, setPatient] = useState<Patient | null>(null)
  const [registering, setRegistering] = useState(false)
  const [doctorId, setDoctorId] = useState<number | null>(null)
  const [referredBy, setReferredBy] = useState('')
  const [discount, setDiscount] = useState('')
  const [paid, setPaid] = useState('')
  const [method, setMethod] = useState('cash')
  const [reference, setReference] = useState('')
  const [complaint, setComplaint] = useState('')
  const [error, setError] = useState('')
  const [slip, setSlip] = useState<Visit | null>(null)
  const [toPanel, setToPanel] = useState(false)
  const pickPatient = (p: Patient | null) => { setPatient(p); setToPanel(!!p?.panel) }

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const results = useQuery({
    queryKey: ['patient-search', term],
    queryFn: () => api.get<Paginated<Patient>>('/patients', { params: { search: term, per_page: 8 } }).then((r) => r.data.data),
    enabled: term.length >= 2 && !patient,
  })
  const doctors = useQuery({ queryKey: ['doctors-all'], queryFn: () => api.get<Doctor[]>('/doctors', { params: { active: 1 } }).then((r) => r.data) })
  const internal = doctors.data?.filter((d) => d.type === 'internal') ?? []

  const quote = useQuery({
    queryKey: ['quote', doctorId, patient?.id],
    queryFn: () => api.get<Quote>('/visits/quote', { params: { doctor_id: doctorId, patient_id: patient!.id } }).then((r) => r.data),
    enabled: !!doctorId && !!patient,
  })

  const panelPct = toPanel && patient?.panel ? Number(patient.panel.discount_percent ?? 0) : 0
  // panel discount is applied by the server when no discount is typed; shown here as a preview
  const autoDiscount = panelPct && !discount ? Math.round((quote.data?.fee ?? 0) * panelPct) / 100 : 0
  const net = Math.max(0, (quote.data?.fee ?? 0) - Number(discount || 0) - autoDiscount)
  useEffect(() => setPaid(toPanel ? '0' : String(net)), [net, toPanel])

  const book = useMutation({
    mutationFn: () =>
      api.post<Visit>('/visits', {
        patient_id: patient!.id,
        doctor_id: doctorId,
        referred_by_id: referredBy || null,
        discount: canDiscount ? Number(discount || 0) : 0,
        paid_amount: Number(paid || 0),
        payment_method: method,
        reference_no: reference || null,
        complaint: complaint || null,
        bill_to_panel: toPanel,
      }).then((r) => r.data),
    onSuccess: (v) => {
      setSlip(v)
      qc.invalidateQueries({ queryKey: ['visits'] })
      qc.invalidateQueries({ queryKey: ['doctors-all'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (e) => setError(errorMessage(e)),
  })

  function resetAll() {
    setPatient(null); setToPanel(false); setSearch(''); setDoctorId(null); setReferredBy(''); setDiscount(''); setReference(''); setComplaint(''); setError('')
  }

  return (
    <>
      <PageHeader title="New OPD Token" subtitle="Find or register the patient, pick the doctor, collect the fee" />
      <div className="grid gap-4 lg:grid-cols-5">
        {/* Patient */}
        <div className="card p-4 lg:col-span-2">
          <h2 className="mb-3 text-sm font-semibold">1. Patient</h2>
          {patient ? (
            <div className="rounded-md border border-brand-100 bg-brand-50 p-3">
              <div className="flex items-start justify-between">
                <div>
                  <div className="font-semibold">{patient.name}</div>
                  <div className="text-xs text-slate-600">
                    {patient.mr_no} · {patient.phone || 'no phone'} · {patient.gender ?? ''} {patient.age ? `${patient.age}y` : ''}
                  </div>
                  {patient.guardian_name && <div className="text-xs text-slate-600">S/o, W/o: {patient.guardian_name}</div>}
                  {patient.panel && <div className="text-xs font-medium text-violet-700">Panel: {patient.panel.name}{patient.panel_member_no ? ` · #${patient.panel_member_no}` : ''}</div>}
                </div>
                <button className="rounded p-1 hover:bg-white" onClick={() => { pickPatient(null); setDoctorId(null) }} aria-label="Change patient">
                  <X size={16} />
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="relative">
                <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
                <input className="input pl-9" placeholder="Phone, MR #, name or CNIC" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
              </div>
              <div className="mt-2 divide-y divide-slate-100">
                {results.data?.map((p) => (
                  <button key={p.id} className="block w-full px-2 py-2 text-left text-sm hover:bg-slate-50" onClick={() => pickPatient(p)}>
                    <div className="font-medium">{p.name}</div>
                    <div className="text-xs text-slate-500">{p.mr_no} · {p.phone || '—'} {p.guardian_name ? `· ${p.guardian_name}` : ''}</div>
                  </button>
                ))}
                {term.length >= 2 && results.data?.length === 0 && <div className="px-2 py-3 text-sm text-slate-500">No patient found.</div>}
              </div>
              <button className="btn-light btn mt-3 w-full" onClick={() => setRegistering(true)}>
                <UserPlus size={16} /> Register new patient
              </button>
            </>
          )}
        </div>

        {/* Doctor + payment */}
        <div className="card p-4 lg:col-span-3">
          <h2 className="mb-3 text-sm font-semibold">2. Doctor</h2>
          <div className="grid gap-2 sm:grid-cols-2">
            {internal.map((d) => (
              <button
                key={d.id}
                disabled={!patient}
                onClick={() => setDoctorId(d.id)}
                className={`rounded-md border p-3 text-left text-sm transition disabled:opacity-50 ${doctorId === d.id ? 'border-brand-500 bg-brand-50 ring-2 ring-brand-100' : 'border-slate-200 hover:bg-slate-50'}`}
              >
                <div className="font-medium">{d.name}</div>
                <div className="text-xs text-slate-500">{d.specialization} {d.room_no && `· Room ${d.room_no}`}</div>
                <div className="mt-1 flex justify-between text-xs">
                  <span>Rs {money(d.consultation_fee)}</span>
                  <span className="text-slate-500">
                    {d.today_tokens ?? 0}{d.daily_token_limit ? ` / ${d.daily_token_limit}` : ''} today
                  </span>
                </div>
              </button>
            ))}
            {doctors.isSuccess && internal.length === 0 && <p className="text-sm text-slate-500">No doctors yet. Admin can add them in Doctors.</p>}
          </div>
          {!patient && <p className="mt-2 text-xs text-slate-500">Select a patient first.</p>}

          {patient && doctorId && quote.data && (
            <div className="mt-5 border-t border-slate-200 pt-4">
              <h2 className="mb-3 text-sm font-semibold">3. Fee & payment</h2>
              <Alert>{error}</Alert>
              <Alert tone="info">
                Next token: <b>#{quote.data.next_token}</b> · {quote.data.visit_type === 'followup' ? `Follow-up (last visit ${quote.data.last_visit})` : 'New visit'} · Fee <b>Rs {money(quote.data.fee)}</b>
              </Alert>
              {patient.panel && (
                <label className="mb-3 flex items-center gap-2 rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-800">
                  <input type="checkbox" checked={toPanel} onChange={(e) => setToPanel(e.target.checked)} />
                  Bill to panel <b>{patient.panel.name}</b>{panelPct ? ` — ${panelPct}% panel discount` : ''}; patient pays nothing now
                </label>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Referred by (doctor)">
                  <select className="input" value={referredBy} onChange={(e) => setReferredBy(e.target.value)}>
                    <option value="">— none / self —</option>
                    {doctors.data?.filter((d) => d.id !== doctorId).map((d) => (
                      <option key={d.id} value={d.id}>{d.name}{d.type === 'external' ? ' (outside)' : ''}</option>
                    ))}
                  </select>
                </Field>
                <Field label="Discount">
                  <input className="input" type="number" min={0} value={discount} onChange={(e) => setDiscount(e.target.value)} disabled={!canDiscount} placeholder={canDiscount ? '0' : 'Admin only'} />
                </Field>
                <Field label={toPanel ? `Paid by patient now (net Rs ${money(net)}, rest to panel)` : `Amount received (net Rs ${money(net)})`}>
                  <input className="input" type="number" min={0} max={net} value={paid} onChange={(e) => setPaid(e.target.value)} />
                </Field>
                <Field label="Payment method">
                  <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
                    <option value="cash">Cash</option><option value="card">Card</option><option value="bank">Bank transfer</option><option value="online">Online (JazzCash/Easypaisa)</option>
                  </select>
                </Field>
                {method !== 'cash' && (
                  <Field label="Payment reference / transaction #"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>
                )}
                <Field label="Complaint / note" className="sm:col-span-2"><input className="input" value={complaint} onChange={(e) => setComplaint(e.target.value)} /></Field>
              </div>
              <div className="mt-4 flex justify-end">
                <button className="btn-primary btn px-6" disabled={book.isPending} onClick={() => { setError(''); book.mutate() }}>
                  {book.isPending ? 'Booking…' : 'Book token & print'}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>

      <Modal open={registering} title="Register patient" onClose={() => setRegistering(false)} wide>
        <PatientForm
          initialName={search}
          onCancel={() => setRegistering(false)}
          onSaved={(p) => { pickPatient(p); setRegistering(false) }}
        />
      </Modal>
      {slip && <TokenSlip visit={slip} onClose={() => { setSlip(null); resetAll() }} />}
    </>
  )
}
