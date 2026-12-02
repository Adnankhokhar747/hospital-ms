import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Minus, Plus, ScanBarcode, Trash2 } from 'lucide-react'
import { useEffect, useRef, useState, type KeyboardEvent } from 'react'
import { useSearchParams } from 'react-router'
import type { Prescription, RxItem } from '../../lib/clinical'
import { PatientPicker } from '../../components/PatientPicker'
import { PharmacyReceipt } from '../../components/PharmacyReceipt'
import { Alert, Field, PageHeader } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'
import { medLabel, type PosItem, type Sale } from '../../lib/pharmacy'
import type { Doctor, Patient } from '../../lib/types'

type CartLine = PosItem & { qty: number }

export default function Pos() {
  const qc = useQueryClient()
  const searchRef = useRef<HTMLInputElement>(null)
  const [q, setQ] = useState('')
  const [term, setTerm] = useState('')
  const [active, setActive] = useState(0)
  const [cart, setCart] = useState<CartLine[]>([])
  const [mode, setMode] = useState<'walkin' | 'patient'>('walkin')
  const [patient, setPatient] = useState<Patient | null>(null)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [doctorId, setDoctorId] = useState('')
  const [discount, setDiscount] = useState('')
  const [paid, setPaid] = useState<string | null>(null)
  const [method, setMethod] = useState('cash')
  const [reference, setReference] = useState('')
  const [tendered, setTendered] = useState('')
  const [error, setError] = useState('')
  const [receipt, setReceipt] = useState<Sale | null>(null)
  const [params, setParams] = useSearchParams()
  const [rx, setRx] = useState<(Prescription & { lines: { item: RxItem; pos: PosItem | null }[] }) | null>(null)
  const [toPanel, setToPanel] = useState(false)

  // "Dispense" from the prescriptions list: load patient, doctor and medicines into the cart
  const rxId = params.get('rx')
  useEffect(() => {
    if (!rxId) return
    api.get<NonNullable<typeof rx>>(`/pharmacy/prescriptions/${rxId}/pos`).then(({ data }) => {
      setRx(data)
      setMode('patient')
      setPatient(data.patient as unknown as Patient)
      setDoctorId(data.doctor_id ? String(data.doctor_id) : '')
      setCart(data.lines.filter((l) => l.pos && l.pos.stock > 0).map((l) => ({ ...l.pos!, qty: Math.max(1, Math.min(l.item.qty ?? 1, l.pos!.stock)) })))
      setPaid(null)
    }).catch((e) => setError(errorMessage(e)))
  }, [rxId])

  useEffect(() => {
    const t = setTimeout(() => { setTerm(q.trim()); setActive(0) }, 200)
    return () => clearTimeout(t)
  }, [q])

  const results = useQuery({
    queryKey: ['pos-search', term],
    queryFn: () => api.get<PosItem[]>('/pharmacy/pos-search', { params: { q: term } }).then((r) => r.data),
    enabled: term.length >= 1,
  })
  const doctors = useQuery({ queryKey: ['doctors-all'], queryFn: () => api.get<Doctor[]>('/doctors', { params: { active: 1 } }).then((r) => r.data) })

  function add(item: PosItem) {
    setError('')
    if (item.stock <= 0) { setError(`${item.name} is out of stock.`); return }
    setCart((c) => {
      const found = c.find((l) => l.id === item.id)
      if (found) return c.map((l) => (l.id === item.id ? { ...l, qty: Math.min(l.qty + 1, l.stock) } : l))
      return [...c, { ...item, qty: 1 }]
    })
    setQ(''); setTerm(''); setPaid(null)
    searchRef.current?.focus()
  }

  function onKey(e: KeyboardEvent<HTMLInputElement>) {
    const list = results.data ?? []
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(a + 1, list.length - 1)) }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(a - 1, 0)) }
    if (e.key === 'Enter' && list[active]) { e.preventDefault(); add(list[active]) }
  }

  const setQty = (id: number, qty: number) => { setCart((c) => c.map((l) => (l.id === id ? { ...l, qty: Math.max(1, Math.min(qty || 1, l.stock)) } : l))); setPaid(null) }

  // estimate only: the server prices each batch (FEFO), shown total can differ slightly if batches have different prices
  const gross = cart.reduce((a, l) => a + l.qty * l.price, 0)
  const net = Math.max(0, gross - Number(discount || 0))
  const panelBill = mode === 'patient' && toPanel && !!patient?.panel
  const paidValue = mode === 'walkin' ? String(net) : paid ?? (panelBill ? '0' : String(net))
  const change = Number(tendered || 0) - Number(paidValue || 0)

  const save = useMutation({
    mutationFn: () =>
      api.post<Sale>('/pharmacy/sales', {
        patient_id: mode === 'patient' ? patient?.id : null,
        customer_name: mode === 'walkin' ? customerName || null : null,
        customer_phone: mode === 'walkin' ? customerPhone || null : null,
        doctor_id: doctorId || null,
        discount: Number(discount || 0),
        paid_amount: Number(paidValue || 0),
        payment_method: method,
        reference_no: reference || null,
        prescription_id: rx?.id ?? null,
        bill_to_panel: mode === 'patient' && toPanel && !!patient?.panel,
        items: cart.map((l) => ({ medicine_id: l.id, qty: l.qty })),
      }).then((r) => r.data),
    onSuccess: (s) => {
      setReceipt(s)
      qc.invalidateQueries({ queryKey: ['pharmacy-sales'] })
      qc.invalidateQueries({ queryKey: ['pharmacy-dashboard'] })
      qc.invalidateQueries({ queryKey: ['pharmacy-rx'] })
    },
    onError: (e) => setError(errorMessage(e)),
  })

  function reset() {
    setCart([]); setPatient(null); setCustomerName(''); setCustomerPhone(''); setDoctorId(''); setDiscount(''); setPaid(null)
    setReference(''); setTendered(''); setError(''); setRx(null); setToPanel(false)
    if (params.get('rx')) setParams({}, { replace: true })
    setTimeout(() => searchRef.current?.focus(), 50)
  }

  const canSave = cart.length > 0 && (mode === 'walkin' || !!patient)

  return (
    <>
      <PageHeader title="Medical Store — POS" subtitle="Scan barcode or type a name, Enter to add. Earliest-expiry batch is sold first." />
      {rx && (
        <div className="mb-4 rounded-md border border-sky-200 bg-sky-50 px-3 py-2 text-sm text-sky-800">
          <b>Prescription {rx.rx_no}</b> by {rx.doctor?.name} for {rx.patient.name}.
          {rx.lines.some((l) => !l.pos || l.pos.stock <= 0) && (
            <span> Not available here: {rx.lines.filter((l) => !l.pos || l.pos.stock <= 0).map((l) => l.item.name).join(', ')}.</span>
          )}
          {rx.lines.some((l) => l.pos && l.item.qty && l.item.qty > l.pos.stock) && <span> Some quantities are short of the prescribed amount.</span>}
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <div className="card p-4">
            <div className="relative">
              <ScanBarcode size={18} className="absolute left-3 top-2.5 text-slate-400" />
              <input ref={searchRef} className="input pl-10 text-base" placeholder="Barcode / medicine / generic name" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey} autoFocus />
            </div>
            {term && (
              <div className="mt-2 max-h-72 overflow-y-auto rounded-md border border-slate-200">
                {results.data?.map((m, i) => (
                  <button key={m.id} onClick={() => add(m)} onMouseEnter={() => setActive(i)}
                    className={`flex w-full items-center justify-between border-b border-slate-100 px-3 py-2 text-left text-sm last:border-0 ${i === active ? 'bg-brand-50' : ''}`}>
                    <span>
                      <span className="font-medium">{medLabel(m)}</span>
                      <span className="block text-xs text-slate-500">{m.generic_name}{m.rack ? ` · Rack ${m.rack}` : ''}{m.next_expiry ? ` · Exp ${m.next_expiry}` : ''}</span>
                    </span>
                    <span className="text-right">
                      <span className="block font-medium">Rs {money(m.price)}</span>
                      <span className={`text-xs ${m.stock <= 0 ? 'text-red-600' : 'text-slate-500'}`}>{m.stock} in stock</span>
                    </span>
                  </button>
                ))}
                {results.isSuccess && results.data.length === 0 && <div className="p-3 text-sm text-slate-500">No medicine found.</div>}
              </div>
            )}
          </div>

          <div className="card mt-4 overflow-x-auto">
            <table className="table">
              <thead><tr><th>Medicine</th><th className="text-right">Price</th><th className="text-center">Qty</th><th className="text-right">Total</th><th /></tr></thead>
              <tbody>
                {cart.map((l) => (
                  <tr key={l.id}>
                    <td><div className="font-medium">{medLabel(l)}</div><div className="text-xs text-slate-500">{l.stock} available</div></td>
                    <td className="text-right">{money(l.price)}</td>
                    <td>
                      <div className="flex items-center justify-center gap-1">
                        <button className="rounded border border-slate-300 p-1" onClick={() => setQty(l.id, l.qty - 1)} aria-label="Less"><Minus size={12} /></button>
                        <input className="input w-16 py-1 text-center" type="number" min={1} max={l.stock} value={l.qty} onChange={(e) => setQty(l.id, Number(e.target.value))} />
                        <button className="rounded border border-slate-300 p-1" onClick={() => setQty(l.id, l.qty + 1)} aria-label="More"><Plus size={12} /></button>
                      </div>
                    </td>
                    <td className="text-right font-medium">{money(l.qty * l.price)}</td>
                    <td className="text-right"><button className="p-1 text-slate-400 hover:text-red-600" onClick={() => setCart((c) => c.filter((x) => x.id !== l.id))} aria-label="Remove"><Trash2 size={15} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
            {cart.length === 0 && <div className="p-8 text-center text-sm text-slate-400">Cart is empty</div>}
          </div>
        </div>

        <div className="card space-y-3 p-4 lg:col-span-2">
          <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
            <button onClick={() => setMode('walkin')} className={`flex-1 rounded-md px-3 py-1.5 ${mode === 'walkin' ? 'bg-white font-medium shadow-sm' : 'text-slate-600'}`}>Walk-in (cash)</button>
            <button onClick={() => setMode('patient')} className={`flex-1 rounded-md px-3 py-1.5 ${mode === 'patient' ? 'bg-white font-medium shadow-sm' : 'text-slate-600'}`}>Hospital patient</button>
          </div>
          {mode === 'walkin' ? (
            <div className="grid grid-cols-2 gap-2">
              <Field label="Customer name"><input className="input" value={customerName} onChange={(e) => setCustomerName(e.target.value)} /></Field>
              <Field label="Phone"><input className="input" value={customerPhone} onChange={(e) => setCustomerPhone(e.target.value)} /></Field>
            </div>
          ) : (
            <>
              <PatientPicker patient={patient} onChange={(p) => { setPatient(p); setToPanel(!!p?.panel); setPaid(null) }} />
              {patient?.panel && (
                <label className="flex items-center gap-2 rounded-md border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-800">
                  <input type="checkbox" checked={toPanel} onChange={(e) => { setToPanel(e.target.checked); setPaid(null) }} />
                  Bill to panel: <b>{patient.panel.name}</b>{Number(patient.panel.discount_percent) > 0 ? ` (${Number(patient.panel.discount_percent)}% discount applied by server)` : ''}
                </label>
              )}
            </>
          )}
          <Field label="Prescribed by (optional)">
            <select className="input" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
              <option value="">—</option>
              {doctors.data?.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </Field>

          <div className="space-y-1 border-t border-slate-200 pt-3 text-sm">
            <div className="flex justify-between"><span>Items</span><span>{cart.reduce((a, l) => a + l.qty, 0)}</span></div>
            <div className="flex justify-between"><span>Total</span><span>Rs {money(gross)}</span></div>
          </div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Discount (Rs)"><input className="input" type="number" min={0} value={discount} onChange={(e) => { setDiscount(e.target.value); setPaid(null) }} /></Field>
            <Field label="Method">
              <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="cash">Cash</option><option value="card">Card</option><option value="online">Online</option><option value="bank">Bank</option>
              </select>
            </Field>
          </div>
          {method !== 'cash' && <Field label="Reference / transaction #"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} /></Field>}
          <div className="flex items-baseline justify-between rounded-md bg-brand-50 px-3 py-2">
            <span className="text-sm font-medium">Net payable</span>
            <span className="text-2xl font-bold text-brand-700">Rs {money(net)}</span>
          </div>
          {mode === 'patient' ? (
            <Field label={panelBill ? 'Paid by patient now (rest is billed to the panel)' : 'Amount received now (rest goes on patient account)'}>
              <input className="input" type="number" min={0} max={net} value={paidValue} onChange={(e) => setPaid(e.target.value)} />
            </Field>
          ) : method === 'cash' && (
            <div className="grid grid-cols-2 gap-2">
              <Field label="Cash tendered"><input className="input" type="number" min={0} value={tendered} onChange={(e) => setTendered(e.target.value)} /></Field>
              <div><span className="label">Change to return</span><div className={`text-xl font-semibold ${change < 0 ? 'text-red-600' : ''}`}>{tendered ? `Rs ${money(change)}` : '—'}</div></div>
            </div>
          )}
          <Alert>{error}</Alert>
          <button className="btn-primary btn w-full py-3 text-base" disabled={!canSave || save.isPending} onClick={() => { setError(''); save.mutate() }}>
            {save.isPending ? 'Saving…' : 'Save & print bill'}
          </button>
          {mode === 'patient' && !patient && <p className="text-xs text-slate-500">Select the patient first.</p>}
        </div>
      </div>
      {receipt && <PharmacyReceipt sale={receipt} onClose={() => { setReceipt(null); reset() }} />}
    </>
  )
}
