import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Search, X } from 'lucide-react'
import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import { LabReceipt } from '../../components/LabPrints'
import { PatientPicker } from '../../components/PatientPicker'
import { Alert, Field, PageHeader } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { LabOrder, LabTest } from '../../lib/lab'
import type { Doctor, Patient } from '../../lib/types'
import type { Prescription } from '../../lib/clinical'

export default function LabBooking() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const navigate = useNavigate()
  const canDiscount = user?.role === 'hospital_admin' || user?.role === 'accountant'

  const [patient, setPatient] = useState<Patient | null>(null)
  const [selected, setSelected] = useState<LabTest[]>([])
  const [search, setSearch] = useState('')
  const [referredBy, setReferredBy] = useState('')
  const [discount, setDiscount] = useState('')
  const [paid, setPaid] = useState<string | null>(null)
  const [method, setMethod] = useState('cash')
  const [reference, setReference] = useState('')
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<LabOrder | null>(null)
  const [toPanel, setToPanel] = useState(false)
  const pickPatient = (p: Patient | null) => { setPatient(p); setToPanel(!!p?.panel); setPaid(null) }

  // tests the doctor advised on this patient's latest prescription (front desk can see OPD prescriptions)
  const advised = useQuery({
    queryKey: ['rx-advised', patient?.id],
    queryFn: () => api.get<Prescription[]>('/prescriptions', { params: { patient_id: patient!.id } }).then((r) => r.data.find((x) => x.lab_tests?.length) ?? null),
    enabled: !!patient && user?.modules.includes('opd') === true,
    retry: false,
  })

  const tests = useQuery({ queryKey: ['lab-tests-active'], queryFn: () => api.get<LabTest[]>('/lab/tests', { params: { active: 1 } }).then((r) => r.data) })
  const doctors = useQuery({ queryKey: ['doctors-all'], queryFn: () => api.get<Doctor[]>('/doctors', { params: { active: 1 } }).then((r) => r.data) })

  const filtered = useMemo(() => {
    const s = search.toLowerCase().trim()
    const list = (tests.data ?? []).filter((t) => !selected.some((x) => x.id === t.id))
    return s ? list.filter((t) => t.name.toLowerCase().includes(s) || (t.code ?? '').toLowerCase().includes(s) || t.category.toLowerCase().includes(s)) : list
  }, [tests.data, search, selected])

  const gross = selected.reduce((a, t) => a + Number(t.price), 0)
  const panelPct = toPanel && patient?.panel ? Number(patient.panel.discount_percent ?? 0) : 0
  const autoDiscount = panelPct && !discount ? Math.round(gross * panelPct) / 100 : 0
  const net = Math.max(0, gross - Number(discount || 0) - autoDiscount)
  const paidValue = paid ?? (toPanel ? '0' : String(net))

  const book = useMutation({
    mutationFn: () =>
      api.post<LabOrder>('/lab/orders', {
        patient_id: patient!.id,
        test_ids: selected.map((t) => t.id),
        referred_by_id: referredBy || null,
        discount: canDiscount ? Number(discount || 0) : 0,
        paid_amount: Number(paidValue || 0),
        payment_method: method,
        reference_no: reference || null,
        bill_to_panel: toPanel,
        visit_id: null,
      }).then((r) => r.data),
    onSuccess: (o) => {
      setReceipt(o)
      qc.invalidateQueries({ queryKey: ['lab-orders'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (e) => setError(errorMessage(e)),
  })

  function reset() {
    setPatient(null); setToPanel(false); setSelected([]); setSearch(''); setReferredBy(''); setDiscount(''); setPaid(null); setReference(''); setError('')
  }

  return (
    <>
      <PageHeader title="Lab Test Booking" subtitle="Select patient, tests and referring doctor; collect payment" />
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="space-y-4 lg:col-span-2">
          <div className="card p-4">
            <h2 className="mb-3 text-sm font-semibold">1. Patient</h2>
            <PatientPicker patient={patient} onChange={pickPatient} />
            {advised.data && (
              <div className="mt-3 rounded-md border border-sky-200 bg-sky-50 p-2 text-xs text-sky-800">
                <div className="font-medium">Advised by {advised.data.doctor?.name} on {advised.data.created_at.slice(0, 10)}:</div>
                <div>{advised.data.lab_tests?.map((t) => t.name).join(', ')}</div>
                <button className="mt-1 font-medium underline" onClick={() => {
                  const ids = new Set(selected.map((x) => x.id))
                  const add = (tests.data ?? []).filter((t) => advised.data?.lab_tests?.some((a) => a.id === t.id) && !ids.has(t.id))
                  setSelected([...selected, ...add]); setPaid(null)
                }}>Add these tests</button>
              </div>
            )}
          </div>
          <div className="card p-4">
            <h2 className="mb-3 text-sm font-semibold">Referred / prescribed by</h2>
            <select className="input" value={referredBy} onChange={(e) => setReferredBy(e.target.value)}>
              <option value="">— Self / walk-in —</option>
              {doctors.data?.map((d) => <option key={d.id} value={d.id}>{d.name}{d.type === 'external' ? ' (outside)' : ''}</option>)}
            </select>
          </div>
        </div>

        <div className="card p-4 lg:col-span-3">
          <h2 className="mb-3 text-sm font-semibold">2. Tests</h2>
          <div className="relative">
            <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
            <input className="input pl-9" placeholder="Search test name, code or category…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </div>
          <div className="mt-2 max-h-56 overflow-y-auto rounded-md border border-slate-200">
            {filtered.map((t) => (
              <button key={t.id} className="flex w-full items-center justify-between border-b border-slate-100 px-3 py-2 text-left text-sm last:border-0 hover:bg-brand-50"
                onClick={() => { setSelected((s) => [...s, t]); setSearch(''); setPaid(null) }}>
                <span><span className="font-medium">{t.name}</span> <span className="text-xs text-slate-500">{t.code} · {t.category}</span></span>
                <span className="text-slate-700">Rs {money(t.price)}</span>
              </button>
            ))}
            {tests.isSuccess && filtered.length === 0 && <div className="p-3 text-sm text-slate-500">{tests.data.length === 0 ? 'No tests in catalog. Admin can import the standard list in Test Catalog.' : 'No match.'}</div>}
          </div>

          <div className="mt-4">
            {selected.map((t) => (
              <div key={t.id} className="flex items-center justify-between border-b border-slate-100 py-1.5 text-sm">
                <span>{t.name}</span>
                <span className="flex flex-wrap items-center gap-2">
                  Rs {money(t.price)}
                  <button className="rounded p-0.5 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => { setSelected((s) => s.filter((x) => x.id !== t.id)); setPaid(null) }} aria-label="Remove">
                    <X size={14} />
                  </button>
                </span>
              </div>
            ))}
            {selected.length > 0 && <div className="flex justify-between py-2 text-sm font-semibold"><span>{selected.length} tests</span><span>Rs {money(gross)}</span></div>}
          </div>

          {selected.length > 0 && patient && (
            <div className="mt-3 border-t border-slate-200 pt-4">
              <h2 className="mb-3 text-sm font-semibold">3. Payment</h2>
              <Alert>{error}</Alert>
              {patient.panel && (
                <label className="mb-3 flex items-center gap-2 rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-800">
                  <input type="checkbox" checked={toPanel} onChange={(e) => { setToPanel(e.target.checked); setPaid(null) }} />
                  Bill to panel <b>{patient.panel.name}</b>{panelPct ? ` — ${panelPct}% discount` : ''}
                </label>
              )}
              <div className="grid gap-3 sm:grid-cols-2">
                <Field label="Discount">
                  <input className="input" type="number" min={0} value={discount} onChange={(e) => { setDiscount(e.target.value); setPaid(null) }} disabled={!canDiscount} placeholder={canDiscount ? '0' : 'Admin only'} />
                </Field>
                <Field label={`Amount received (net Rs ${money(net)})`}>
                  <input className="input" type="number" min={0} max={net} value={paidValue} onChange={(e) => setPaid(e.target.value)} />
                </Field>
                <Field label="Payment method">
                  <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
                    <option value="cash">Cash</option><option value="card">Card</option><option value="bank">Bank transfer</option><option value="online">Online</option>
                  </select>
                </Field>
                {method !== 'cash' && <Field label="Reference / transaction #"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>}
              </div>
              <div className="mt-4 flex justify-end">
                <button className="btn-primary btn px-6" disabled={book.isPending} onClick={() => { setError(''); book.mutate() }}>
                  {book.isPending ? 'Booking…' : 'Book & print receipt'}
                </button>
              </div>
            </div>
          )}
          {selected.length > 0 && !patient && <p className="mt-2 text-xs text-slate-500">Select a patient to continue.</p>}
        </div>
      </div>
      {receipt && (
        <LabReceipt
          order={receipt}
          onClose={() => { const id = receipt.id; setReceipt(null); reset(); if (user?.role === 'lab') navigate(`/app/lab/orders/${id}`) }}
        />
      )}
    </>
  )
}
