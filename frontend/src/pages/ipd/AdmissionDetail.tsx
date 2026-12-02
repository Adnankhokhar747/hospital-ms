import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeftRight, FileText, LogOut, Pencil, Plus, Printer, Receipt, Trash2, Wallet } from 'lucide-react'
import { useEffect, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router'
import { DischargeSummary, IpdBill, IpdReceipt } from '../../components/IpdPrints'
import { Alert, Badge, Empty, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { fmtDateTime, type AdmissionView, type IpdMeta, type Payment, type Ward } from '../../lib/ipd'
import type { Doctor } from '../../lib/types'

type Dialog = null | 'charge' | 'pay' | 'transfer' | 'discharge' | 'summary' | 'bill' | 'dsum'

export default function AdmissionDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const qc = useQueryClient()
  const [params, setParams] = useSearchParams()
  const [dialog, setDialog] = useState<Dialog>(null)
  const [receipt, setReceipt] = useState<Payment | null>(null)
  const [error, setError] = useState('')
  const role = user?.role ?? ''
  const desk = ['hospital_admin', 'receptionist', 'accountant'].includes(role)
  const canDiscount = ['hospital_admin', 'accountant'].includes(role)

  const q = useQuery({ queryKey: ['admission', id], queryFn: () => api.get<AdmissionView>(`/ipd/admissions/${id}`).then((r) => r.data) })
  const meta = useQuery({ queryKey: ['ipd-meta'], queryFn: () => api.get<IpdMeta>('/ipd/meta').then((r) => r.data), staleTime: Infinity })
  const refresh = (v: AdmissionView) => {
    qc.setQueryData(['admission', id], v)
    qc.invalidateQueries({ queryKey: ['admissions'] }); qc.invalidateQueries({ queryKey: ['ipd-board'] })
  }

  // right after admission: offer the deposit receipt
  useEffect(() => {
    if (params.get('receipt') && q.data) {
      const dep = q.data.payments.find((p) => p.entry_type === 'payment')
      if (dep) setReceipt(dep)
      setParams({}, { replace: true })
    }
  }, [params, q.data, setParams])

  const removeCharge = useMutation({
    mutationFn: (chargeId: number) => api.delete<AdmissionView>(`/ipd/admissions/${id}/charges/${chargeId}`).then((r) => r.data),
    onSuccess: refresh, onError: (e) => setError(errorMessage(e)),
  })
  const cancel = useMutation({
    mutationFn: (reason: string) => api.post<AdmissionView>(`/ipd/admissions/${id}/cancel`, { reason }).then((r) => r.data),
    onSuccess: refresh, onError: (e) => setError(errorMessage(e)),
  })

  if (q.isError) return <Alert>{errorMessage(q.error)}</Alert>
  if (!q.data) return null
  const v = q.data
  const a = v.admission
  const b = v.bill
  const admitted = a.status === 'admitted'
  const cats = meta.data?.charge_categories ?? {}

  return (
    <>
      <PageHeader
        title={`${a.patient.name} — ${a.admission_no}`}
        subtitle={`${a.patient.mr_no} · ${a.patient.age ?? '—'}/${a.patient.gender ?? '—'} · ${a.bed?.ward?.name ?? ''} bed ${a.bed?.bed_no ?? ''} · ${a.doctor?.name ?? 'no consultant'}`}
        actions={<>
          <Link to="/app/ipd" className="btn-light btn">Admissions</Link>
          <button className="btn-light btn" onClick={() => setDialog('bill')}><Printer size={16} /> {admitted ? 'Interim bill' : 'Final bill'}</button>
          {a.status === 'discharged' && <button className="btn-light btn" onClick={() => setDialog('dsum')}><FileText size={16} /> Discharge summary</button>}
          {admitted && desk && <button className="btn-primary btn" onClick={() => setDialog('discharge')}><LogOut size={16} /> Discharge</button>}
        </>}
      />
      <Alert>{error}</Alert>
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-5">
        <Stat label="Status" value={<Badge value={a.status} />} hint={admitted ? `since ${fmtDateTime(a.admitted_at)}` : `discharged ${fmtDateTime(a.discharged_at)}`} />
        <Stat label="Days" value={b.days} />
        <Stat label={admitted ? 'Bill so far' : 'Net bill'} value={`Rs ${money(b.net)}`} hint={b.discount ? `after Rs ${money(b.discount)} discount` : admitted ? `incl. bed Rs ${money(b.bed_accrued)}` : undefined} />
        <Stat label="Paid / deposits" value={`Rs ${money(b.paid - b.refunded)}`} hint={b.panel_billed ? `Rs ${money(b.panel_billed)} billed to ${a.panel?.name}` : undefined} />
        <Stat label={b.balance >= 0 ? 'Balance due' : 'Advance left'} value={<span className={b.balance > 0 ? 'text-red-600' : 'text-emerald-600'}>Rs {money(Math.abs(b.balance))}</span>} />
      </div>

      <div className="mt-4 grid gap-4 xl:grid-cols-3">
        <div className="space-y-4 xl:col-span-2">
          <div className="card overflow-x-auto">
            <div className="flex items-center justify-between border-b border-slate-200 p-4">
              <h3 className="font-semibold">Charges</h3>
              {admitted && desk && <button className="btn-light btn px-2 py-1 text-sm" onClick={() => setDialog('charge')}><Plus size={14} /> Add charge</button>}
            </div>
            <table className="table">
              <thead><tr><th>Date</th><th>Head</th><th>Description</th><th className="text-right">Qty × Rate</th><th className="text-right">Amount</th><th /></tr></thead>
              <tbody>
                {a.charges?.map((c) => (
                  <tr key={c.id}>
                    <td className="whitespace-nowrap text-xs">{c.charge_date}</td>
                    <td className="text-xs">{c.category === 'bed' ? 'Bed / room' : cats[c.category] ?? c.category}</td>
                    <td>{c.description}<div className="text-[11px] text-slate-400">{c.creator?.name}</div></td>
                    <td className="whitespace-nowrap text-right text-xs">{Number(c.qty)} × {money(c.rate)}</td>
                    <td className="text-right font-medium">{money(c.amount)}</td>
                    <td className="text-right">
                      {admitted && desk && (
                        <button className="p-1 text-slate-400 hover:text-red-600" aria-label="Remove" onClick={() => { if (confirm(`Remove "${c.description}"?`)) removeCharge.mutate(c.id) }}><Trash2 size={14} /></button>
                      )}
                    </td>
                  </tr>
                ))}
                {admitted && b.stays.map((s, i) => (
                  <tr key={`s${i}`} className="text-slate-500">
                    <td className="whitespace-nowrap text-xs">{s.from.slice(0, 10)}</td>
                    <td className="text-xs">Bed / room</td>
                    <td className="italic">Bed {s.bed} — {s.ward} (running, posted at discharge)</td>
                    <td className="whitespace-nowrap text-right text-xs">{s.days} × {money(s.rate)}</td>
                    <td className="text-right">{money(s.amount)}</td>
                    <td />
                  </tr>
                ))}
              </tbody>
            </table>
            {!a.charges?.length && !admitted && <Empty>No charges.</Empty>}
          </div>

          <div className="card overflow-x-auto">
            <div className="flex items-center justify-between border-b border-slate-200 p-4">
              <h3 className="font-semibold">Deposits & payments</h3>
              {desk && a.status !== 'cancelled' && (admitted || b.balance > 0) && <button className="btn-light btn px-2 py-1 text-sm" onClick={() => setDialog('pay')}><Wallet size={14} /> Receive payment</button>}
            </div>
            <table className="table">
              <thead><tr><th>Date</th><th>Details</th><th>Method</th><th className="text-right">Amount</th><th>By</th><th /></tr></thead>
              <tbody>
                {v.payments.map((p) => (
                  <tr key={p.id}>
                    <td className="whitespace-nowrap text-xs">{p.entry_date}</td>
                    <td>{p.description}</td>
                    <td className="text-xs capitalize">{p.payment_method}{p.reference_no ? ` · ${p.reference_no}` : ''}</td>
                    <td className={`text-right font-medium ${p.entry_type === 'refund' ? 'text-red-600' : ''}`}>{p.entry_type === 'refund' ? `-${money(p.debit)}` : money(p.credit)}</td>
                    <td className="text-xs">{p.creator?.name}</td>
                    <td className="text-right"><button className="p-1 text-slate-500 hover:bg-slate-100" title="Print receipt" onClick={() => setReceipt(p)}><Receipt size={14} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {v.payments.length === 0 && <Empty>No deposit yet.</Empty>}
          </div>
        </div>

        <div className="space-y-4">
          <div className="card p-4 text-sm">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-semibold">Admission</h3>
              {a.status !== 'cancelled' && <button className="text-xs font-medium text-brand-700 hover:underline" onClick={() => setDialog('summary')}><Pencil size={12} className="inline" /> {admitted ? 'Edit' : 'Edit summary'}</button>}
            </div>
            <Info k="Bed" v={`${a.bed?.ward?.name ?? ''} · ${a.bed?.bed_no ?? ''} (Rs ${money(a.bed?.daily_rate)}/day)`} />
            <Info k="Consultant" v={a.doctor?.name} />
            <Info k="Referred by" v={a.referred_by?.name} />
            <Info k="Reason" v={a.reason} />
            <Info k="Provisional Dx" v={a.provisional_diagnosis} />
            <Info k="Final Dx" v={a.final_diagnosis} />
            <Info k="Attendant" v={a.attendant_name ? `${a.attendant_name}${a.attendant_relation ? ` (${a.attendant_relation})` : ''} ${a.attendant_phone ?? ''}` : null} />
            <Info k="Panel" v={a.panel?.name ?? (a.patient.panel ? `${a.patient.panel.name} (patient's panel)` : null)} />
            <Info k="Admitted by" v={a.creator?.name} />
            {a.discharger && <Info k="Discharged by" v={a.discharger.name} />}
            <Link to={`/app/patients/${a.patient.id}`} className="mt-2 inline-block text-xs font-medium text-brand-700 hover:underline">Patient file →</Link>
          </div>
          {admitted && desk && (
            <div className="card space-y-2 p-4">
              <button className="btn-light btn w-full" onClick={() => setDialog('transfer')}><ArrowLeftRight size={16} /> Shift to another bed</button>
              {role === 'hospital_admin' && !a.charges?.length && (
                <button className="btn w-full text-red-600 hover:bg-red-50" onClick={() => { const r = prompt('Cancel this admission (entered by mistake)? Deposits will be refunded.\nReason:'); if (r !== null) cancel.mutate(r) }}>
                  Cancel admission
                </button>
              )}
            </div>
          )}
          {Object.keys(b.by_category).length > 0 && (
            <div className="card p-4 text-sm">
              <h3 className="mb-2 font-semibold">Bill by head</h3>
              {Object.entries(b.by_category).map(([k, amt]) => <div key={k} className="flex justify-between"><span>{k === 'bed' ? 'Bed / room' : cats[k] ?? k}</span><span>{money(amt)}</span></div>)}
              {admitted && b.bed_accrued > 0 && <div className="flex justify-between text-slate-500"><span>Bed (running)</span><span>{money(b.bed_accrued)}</span></div>}
            </div>
          )}
        </div>
      </div>

      {dialog === 'charge' && <ChargeForm id={id!} meta={meta.data} onDone={(r) => { refresh(r); setDialog(null) }} onClose={() => setDialog(null)} />}
      {dialog === 'pay' && <PayForm id={id!} due={b.balance} onDone={(r) => { refresh(r); setDialog(null); if (r.receipt) setReceipt(r.receipt) }} onClose={() => setDialog(null)} />}
      {dialog === 'transfer' && <TransferForm id={id!} onDone={(r) => { refresh(r); setDialog(null) }} onClose={() => setDialog(null)} />}
      {(dialog === 'discharge' || dialog === 'summary') && (
        <SummaryForm v={v} meta={meta.data} discharge={dialog === 'discharge'} canDiscount={canDiscount}
          onDone={(r) => { refresh(r); setDialog(dialog === 'discharge' ? 'bill' : null) }} onClose={() => setDialog(null)} />
      )}
      {dialog === 'bill' && <IpdBill v={v} meta={meta.data} onClose={() => setDialog(null)} />}
      {dialog === 'dsum' && <DischargeSummary v={v} meta={meta.data} onClose={() => setDialog(null)} />}
      {receipt && <IpdReceipt v={v} payment={receipt} onClose={() => setReceipt(null)} />}
    </>
  )
}

function Info({ k, v }: { k: string; v?: string | null }) {
  if (!v) return null
  return <div className="flex justify-between gap-3 border-b border-slate-100 py-1 last:border-0"><span className="text-slate-500">{k}</span><span className="text-right">{v}</span></div>
}

function ChargeForm({ id, meta, onDone, onClose }: { id: string; meta?: IpdMeta; onDone: (v: AdmissionView) => void; onClose: () => void }) {
  const [f, setF] = useState({ category: 'doctor_visit', description: '', qty: '1', rate: '', charge_date: today() })
  const [error, setError] = useState('')
  const doctors = useQuery({ queryKey: ['doctors-all'], queryFn: () => api.get<Doctor[]>('/doctors', { params: { active: 1 } }).then((r) => r.data) })
  const save = useMutation({
    mutationFn: () => api.post<AdmissionView>(`/ipd/admissions/${id}/charges`, f).then((r) => r.data),
    onSuccess: onDone, onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }
  return (
    <Modal open title="Add charge" onClose={onClose}>
      <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
        <div className="sm:col-span-2"><Alert>{error}</Alert></div>
        <Field label="Head">
          <select className="input" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
            {Object.entries(meta?.charge_categories ?? {}).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Date"><input type="date" className="input" value={f.charge_date} max={today()} onChange={(e) => setF({ ...f, charge_date: e.target.value })} /></Field>
        <Field label="Description" className="sm:col-span-2">
          <input className="input" list="charge-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} placeholder="e.g. Consultant round, Dressing, IV cannula" />
          <datalist id="charge-desc">
            {f.category === 'doctor_visit' && doctors.data?.filter((d) => d.type === 'internal').map((d) => <option key={d.id} value={`Visit — ${d.name}`} />)}
          </datalist>
        </Field>
        <Field label="Qty"><input type="number" min={0.25} step="0.25" className="input" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value })} required /></Field>
        <Field label="Rate (Rs)"><input type="number" min={1} className="input" value={f.rate} onChange={(e) => setF({ ...f, rate: e.target.value })} required autoFocus /></Field>
        <div className="flex items-center justify-between sm:col-span-2">
          <span className="text-sm">Amount: <b>Rs {money(Number(f.qty || 0) * Number(f.rate || 0))}</b></span>
          <button className="btn-primary btn" disabled={save.isPending}>Add</button>
        </div>
      </form>
    </Modal>
  )
}

function PayForm({ id, due, onDone, onClose }: { id: string; due: number; onDone: (v: AdmissionView) => void; onClose: () => void }) {
  const [f, setF] = useState({ amount: due > 0 ? String(due) : '', payment_method: 'cash', reference_no: '' })
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => api.post<AdmissionView>(`/ipd/admissions/${id}/payments`, f).then((r) => r.data),
    onSuccess: onDone, onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }
  return (
    <Modal open title="Receive deposit / payment" onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Alert>{error}</Alert>
        <Field label={due > 0 ? `Amount (balance Rs ${money(due)})` : 'Amount'}><input type="number" min={1} className="input" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} required autoFocus /></Field>
        <Field label="Method">
          <select className="input" value={f.payment_method} onChange={(e) => setF({ ...f, payment_method: e.target.value })}>
            <option value="cash">Cash</option><option value="card">Card</option><option value="bank">Bank</option><option value="online">Online</option>
          </select>
        </Field>
        {f.payment_method !== 'cash' && <Field label="Reference #"><input className="input" value={f.reference_no} onChange={(e) => setF({ ...f, reference_no: e.target.value })} /></Field>}
        <div className="flex justify-end"><button className="btn-primary btn" disabled={save.isPending}>Save & print receipt</button></div>
      </form>
    </Modal>
  )
}

function TransferForm({ id, onDone, onClose }: { id: string; onDone: (v: AdmissionView) => void; onClose: () => void }) {
  const [bed, setBed] = useState('')
  const [error, setError] = useState('')
  const board = useQuery({ queryKey: ['ipd-board'], queryFn: () => api.get<{ wards: Ward[] }>('/ipd/board').then((r) => r.data) })
  const free = (board.data?.wards ?? []).map((w) => ({ ...w, beds: w.beds.filter((b) => b.status === 'available') })).filter((w) => w.beds.length)
  const save = useMutation({
    mutationFn: () => api.post<AdmissionView>(`/ipd/admissions/${id}/transfer`, { bed_id: Number(bed) }).then((r) => r.data),
    onSuccess: onDone, onError: (e) => setError(errorMessage(e)),
  })
  return (
    <Modal open title="Shift to another bed" onClose={onClose}>
      <Alert>{error}</Alert>
      <Field label="New bed">
        <select className="input" value={bed} onChange={(e) => setBed(e.target.value)}>
          <option value="">— choose —</option>
          {free.map((w) => <optgroup key={w.id} label={w.name}>{w.beds.map((b) => <option key={b.id} value={b.id}>{b.bed_no} · Rs {money(b.daily_rate)}/day</option>)}</optgroup>)}
        </select>
      </Field>
      <p className="mt-2 text-xs text-slate-500">Rent of the old bed stops now; the new bed's rate applies from today.</p>
      <div className="mt-4 flex justify-end"><button className="btn-primary btn" disabled={!bed || save.isPending} onClick={() => { setError(''); save.mutate() }}>Shift</button></div>
    </Modal>
  )
}

function SummaryForm({ v, meta, discharge, canDiscount, onDone, onClose }: {
  v: AdmissionView; meta?: IpdMeta; discharge: boolean; canDiscount: boolean; onDone: (v: AdmissionView) => void; onClose: () => void
}) {
  const a = v.admission
  const [f, setF] = useState({
    discharge_type: a.discharge_type ?? 'normal', final_diagnosis: a.final_diagnosis ?? a.provisional_diagnosis ?? '', investigations: a.investigations ?? '',
    treatment: a.treatment ?? '', condition: a.condition ?? (discharge ? 'Stable' : ''), discharge_medicines: a.discharge_medicines ?? '',
    discharge_advice: a.discharge_advice ?? '', follow_up_date: a.follow_up_date ?? '',
    reason: a.reason ?? '', provisional_diagnosis: a.provisional_diagnosis ?? '', attendant_name: a.attendant_name ?? '', attendant_phone: a.attendant_phone ?? '',
  })
  const [money_, setMoney] = useState({ discount: '', bill_to_panel: !!a.patient.panel, refund_method: 'cash', discharged_at: '' })
  const [error, setError] = useState('')
  const set = (k: keyof typeof f, val: string) => setF((x) => ({ ...x, [k]: val }))
  const clean = (o: Record<string, unknown>) => Object.fromEntries(Object.entries(o).map(([k, val]) => [k, val === '' ? null : val]))

  const save = useMutation({
    mutationFn: () => (discharge
      ? api.post<AdmissionView>(`/ipd/admissions/${a.id}/discharge`, clean({
        ...f, reason: undefined, provisional_diagnosis: undefined, attendant_name: undefined, attendant_phone: undefined,
        discount: canDiscount ? money_.discount : '', bill_to_panel: money_.bill_to_panel, refund_method: money_.refund_method,
        discharged_at: money_.discharged_at ? money_.discharged_at.replace('T', ' ') : '',
      }))
      : api.put<AdmissionView>(`/ipd/admissions/${a.id}`, clean(f))).then((r) => r.data),
    onSuccess: onDone, onError: (e) => setError(errorMessage(e)),
  })
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); save.mutate() }
  const area = (k: keyof typeof f, label: string) => (
    <Field label={label}><textarea className="input min-h-[60px]" value={f[k]} onChange={(e) => set(k, e.target.value)} /></Field>
  )

  return (
    <Modal open wide title={discharge ? 'Discharge patient' : 'Admission details & discharge summary'} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Alert>{error}</Alert>
        {!discharge && a.status === 'admitted' && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Reason"><input className="input" value={f.reason} onChange={(e) => set('reason', e.target.value)} /></Field>
            <Field label="Provisional diagnosis"><input className="input" value={f.provisional_diagnosis} onChange={(e) => set('provisional_diagnosis', e.target.value)} /></Field>
            <Field label="Attendant"><input className="input" value={f.attendant_name} onChange={(e) => set('attendant_name', e.target.value)} /></Field>
            <Field label="Attendant phone"><input className="input" value={f.attendant_phone} onChange={(e) => set('attendant_phone', e.target.value)} /></Field>
          </div>
        )}
        {(discharge || a.status === 'discharged') && (
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type of discharge">
              <select className="input" value={f.discharge_type} onChange={(e) => set('discharge_type', e.target.value)}>
                {Object.entries(meta?.discharge_types ?? {}).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </Field>
            <Field label="Follow-up date"><input type="date" className="input" value={f.follow_up_date} onChange={(e) => set('follow_up_date', e.target.value)} /></Field>
            {area('final_diagnosis', 'Final diagnosis')}
            {area('investigations', 'Investigations (key results)')}
            {area('treatment', 'Treatment given / procedures')}
            {area('condition', 'Condition at discharge')}
            {area('discharge_medicines', 'Medicines on discharge')}
            {area('discharge_advice', 'Advice / diet / precautions')}
          </div>
        )}
        {discharge && (
          <div className="rounded-md border border-slate-200 p-3">
            <div className="mb-2 text-sm font-semibold">Final bill</div>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Discharge time (blank = now)"><input type="datetime-local" className="input" value={money_.discharged_at} onChange={(e) => setMoney({ ...money_, discharged_at: e.target.value })} /></Field>
              <Field label="Discount (Rs)"><input type="number" min={0} className="input" value={money_.discount} disabled={!canDiscount} placeholder={canDiscount ? '0' : 'Admin / accounts only'} onChange={(e) => setMoney({ ...money_, discount: e.target.value })} /></Field>
              <Field label="Refund method (if deposit is more)">
                <select className="input" value={money_.refund_method} onChange={(e) => setMoney({ ...money_, refund_method: e.target.value })}>
                  <option value="cash">Cash</option><option value="bank">Bank</option><option value="online">Online</option>
                </select>
              </Field>
            </div>
            {a.patient.panel && (
              <label className="mt-3 flex items-center gap-2 text-sm text-violet-800">
                <input type="checkbox" checked={money_.bill_to_panel} onChange={(e) => setMoney({ ...money_, bill_to_panel: e.target.checked })} />
                Send the remaining balance to panel <b>{a.patient.panel.name}</b>
              </label>
            )}
            <p className="mt-2 text-xs text-slate-500">
              Bill so far Rs {money(v.bill.total)} (bed rent is worked out up to the discharge time), deposits Rs {money(v.bill.paid)}.
              Bed is freed and the final bill opens for printing.
            </p>
          </div>
        )}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>{save.isPending ? 'Saving…' : discharge ? 'Discharge & print bill' : 'Save'}</button>
        </div>
      </form>
    </Modal>
  )
}
