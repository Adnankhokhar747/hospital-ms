import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, CheckCircle2, FileText, Printer, TestTube, Wallet, XCircle } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useParams } from 'react-router'
import { LabReceipt, LabReport } from '../../components/LabPrints'
import { Alert, Badge, Field, Modal, PageHeader, Stat } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { flagFor, labStatusLabel, rangeText, type LabItem, type LabOrder, type LabParameter } from '../../lib/lab'

export default function LabOrderDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const qc = useQueryClient()
  const bench = user?.role === 'hospital_admin' || user?.role === 'lab'
  const canCancel = ['hospital_admin', 'accountant', 'receptionist'].includes(user?.role ?? '')
  const [print, setPrint] = useState<'receipt' | 'report' | null>(null)
  const [paying, setPaying] = useState(false)
  const [error, setError] = useState('')

  const q = useQuery({ queryKey: ['lab-order', id], queryFn: () => api.get<LabOrder>(`/lab/orders/${id}`).then((r) => r.data) })
  const setOrder = (o: LabOrder) => {
    qc.setQueryData(['lab-order', id], o)
    qc.invalidateQueries({ queryKey: ['lab-orders'] })
  }

  const collect = useMutation({
    mutationFn: () => api.post<LabOrder>(`/lab/orders/${id}/collect`).then((r) => r.data),
    onSuccess: setOrder,
    onError: (e) => setError(errorMessage(e)),
  })
  const cancel = useMutation({
    mutationFn: (reason: string) => api.post(`/lab/orders/${id}/cancel`, { reason }),
    onSuccess: () => q.refetch(),
    onError: (e) => setError(errorMessage(e)),
  })

  const o = q.data
  if (!o) return null
  const due = Number(o.net_amount) - Number(o.paid_amount)
  const cancelled = o.status === 'cancelled'

  return (
    <>
      <Link to="/app/lab" className="mb-3 inline-flex items-center gap-1 text-sm text-slate-500 hover:text-brand-700"><ArrowLeft size={14} /> Worklist</Link>
      <PageHeader
        title={`${o.order_no} — ${o.patient.name}`}
        subtitle={`${o.patient.mr_no} · ${o.patient.gender ?? ''} ${o.patient.age ? `${o.patient.age}y` : ''} · ${o.order_date} · Ref: ${o.referred_by?.name ?? 'Self'}`}
        actions={
          <>
            <button className="btn-light btn" onClick={() => setPrint('receipt')}><Printer size={15} /> Receipt</button>
            <button className="btn-primary btn" onClick={() => setPrint('report')} disabled={!o.items.some((i) => i.status === 'verified')}><FileText size={15} /> Print report</button>
          </>
        }
      />
      <Alert>{error}</Alert>
      {cancelled && <Alert>This order is cancelled.</Alert>}
      {due > 0 && !cancelled && <Alert tone="info">Patient has Rs {money(due)} due on this order. Collect it before handing over the report.</Alert>}

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Status" value={<span className="text-lg">{labStatusLabel[o.status]}</span>} />
        <Stat label="Net bill" value={`Rs ${money(o.net_amount)}`} hint={Number(o.discount) ? `Gross ${money(o.gross)} − discount ${money(o.discount)}` : undefined} />
        <Stat label="Paid" value={`Rs ${money(o.paid_amount)}`} />
        <Stat label="Due" value={<span className={due > 0 ? 'text-red-600' : ''}>Rs {money(due)}</span>} />
      </div>

      {!cancelled && (
        <div className="mt-4 flex flex-wrap gap-2">
          {bench && o.items.some((i) => i.status === 'pending') && (
            <button className="btn-light btn" disabled={collect.isPending} onClick={() => collect.mutate()}><TestTube size={15} /> Mark all samples collected</button>
          )}
          {due > 0 && <button className="btn-light btn" onClick={() => setPaying(true)}><Wallet size={15} /> Receive due</button>}
          {canCancel && !o.items.some((i) => i.status === 'verified') && (
            <button className="btn px-3 text-red-600 hover:bg-red-50" onClick={() => {
              const reason = prompt(`Cancel ${o.order_no}? Paid Rs ${money(o.paid_amount)} will be refunded.\nReason:`)
              if (reason !== null) cancel.mutate(reason)
            }}><XCircle size={15} /> Cancel order</button>
          )}
        </div>
      )}

      <div className="mt-4 space-y-4">
        {o.items.map((item) => (
          <ItemCard key={`${item.id}-${item.status}-${item.resulted_at}`} order={o} item={item} bench={bench && !cancelled} isAdmin={user?.role === 'hospital_admin'} onSaved={setOrder} />
        ))}
      </div>

      {print === 'receipt' && <LabReceipt order={o} onClose={() => setPrint(null)} />}
      {print === 'report' && <LabReport order={o} onClose={() => setPrint(null)} />}
      {paying && <DuePayment order={o} due={due} onClose={() => setPaying(false)} onSaved={() => { setPaying(false); q.refetch() }} />}
    </>
  )
}

function ItemCard({ order, item, bench, isAdmin, onSaved }: { order: LabOrder; item: LabItem; bench: boolean; isAdmin: boolean; onSaved: (o: LabOrder) => void }) {
  const params = (item.test?.parameters ?? []) as (LabParameter & { id: number })[]
  const gender = order.patient.gender
  const [values, setValues] = useState<Record<number, string>>(() =>
    Object.fromEntries(params.map((p) => [p.id, item.results?.find((r) => r.lab_test_parameter_id === p.id)?.value ?? ''])),
  )
  const [remarks, setRemarks] = useState(item.remarks ?? '')
  const [error, setError] = useState('')
  const locked = item.status === 'verified' && !isAdmin
  const editable = bench && !locked

  const save = useMutation({
    mutationFn: (verify: boolean) =>
      api.put<LabOrder>(`/lab/orders/${order.id}/items/${item.id}/results`, { values, remarks: remarks || null, verify }).then((r) => r.data),
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })
  const verify = useMutation({
    mutationFn: () => api.post<LabOrder>(`/lab/orders/${order.id}/items/${item.id}/verify`).then((r) => r.data),
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })

  function submit(e: FormEvent, andVerify = false) {
    e.preventDefault()
    setError('')
    save.mutate(andVerify)
  }

  return (
    <form className="card" onSubmit={(e) => submit(e)}>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 px-4 py-3">
        <div>
          <span className="font-semibold">{item.test_name}</span>
          <span className="ml-2 text-xs text-slate-500">{item.category}{item.sample_type ? ` · ${item.sample_type}` : ''} · Rs {money(item.price)}</span>
        </div>
        <div className="flex items-center gap-2 text-xs text-slate-500">
          {item.verified_by_user && <span>Verified by {item.verified_by_user.name}</span>}
          {!item.verified_by_user && item.resulted_by_user && <span>Entered by {item.resulted_by_user.name}</span>}
          <Badge value={item.status === 'verified' ? 'completed' : item.status === 'resulted' ? 'in_progress' : item.status === 'collected' ? 'waiting' : 'new'} />
          <span>{labStatusLabel[item.status]}</span>
        </div>
      </div>
      <div className="p-4">
        {error && <Alert>{error}</Alert>}
        {params.length === 0 ? (
          <p className="text-sm text-slate-500">This test has no parameters in the catalog.</p>
        ) : (
          <table className="table">
            <thead><tr><th>Parameter</th><th className="w-48">Result</th><th>Unit</th><th>Normal range</th><th>Flag</th></tr></thead>
            <tbody>
              {params.map((p) => {
                const v = values[p.id] ?? ''
                const flag = flagFor(p, v, gender)
                const opts = p.options?.split(',').map((s) => s.trim()).filter(Boolean)
                return (
                  <tr key={p.id}>
                    <td>{p.name}</td>
                    <td>
                      {opts?.length ? (
                        <input className="input py-1" list={`opts-${p.id}`} value={v} disabled={!editable} onChange={(e) => setValues({ ...values, [p.id]: e.target.value })} />
                      ) : (
                        <input className={`input py-1 ${flag ? 'border-red-400 font-semibold text-red-700' : ''}`} inputMode={p.result_type === 'numeric' ? 'decimal' : undefined}
                          value={v} disabled={!editable} onChange={(e) => setValues({ ...values, [p.id]: e.target.value })} />
                      )}
                      {opts?.length ? <datalist id={`opts-${p.id}`}>{opts.map((x) => <option key={x} value={x} />)}</datalist> : null}
                    </td>
                    <td className="text-xs">{p.unit}</td>
                    <td className="text-xs">{rangeText(p, gender)}</td>
                    <td>{flag && <span className={`rounded px-1.5 py-0.5 text-xs font-bold ${flag === 'H' ? 'bg-red-100 text-red-700' : 'bg-amber-100 text-amber-700'}`}>{flag === 'H' ? 'High' : 'Low'}</span>}</td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
        <Field label="Remarks / comments" className="mt-3">
          <textarea className="input" rows={2} value={remarks} disabled={!editable} onChange={(e) => setRemarks(e.target.value)} />
        </Field>
        {bench && (
          <div className="mt-3 flex flex-wrap justify-end gap-2">
            {locked && <span className="self-center text-xs text-slate-500">Verified — only the hospital admin can amend.</span>}
            {editable && (
              <>
                <button className="btn-light btn" disabled={save.isPending}>Save result</button>
                <button type="button" className="btn-primary btn" disabled={save.isPending} onClick={(e) => submit(e as unknown as FormEvent, true)}>
                  <CheckCircle2 size={15} /> Save & verify
                </button>
              </>
            )}
            {item.status === 'resulted' && (
              <button type="button" className="btn-light btn" disabled={verify.isPending} onClick={() => verify.mutate()}><CheckCircle2 size={15} /> Verify</button>
            )}
          </div>
        )}
      </div>
    </form>
  )
}

function DuePayment({ order, due, onClose, onSaved }: { order: LabOrder; due: number; onClose: () => void; onSaved: () => void }) {
  const [amount, setAmount] = useState(String(due))
  const [method, setMethod] = useState('cash')
  const [reference, setReference] = useState('')
  const [error, setError] = useState('')
  const save = useMutation({
    mutationFn: () => api.post(`/lab/orders/${order.id}/payments`, { amount: Number(amount), payment_method: method, reference_no: reference || null }),
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })

  return (
    <Modal open title={`Receive due — ${order.order_no}`} onClose={onClose}>
      <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setError(''); save.mutate() }}>
        <Alert>{error}</Alert>
        <Field label={`Amount (due Rs ${money(due)})`}><input className="input" type="number" min={1} max={due} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus /></Field>
        <Field label="Method">
          <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="cash">Cash</option><option value="card">Card</option><option value="bank">Bank transfer</option><option value="online">Online</option>
          </select>
        </Field>
        {method !== 'cash' && <Field label="Reference / transaction # *"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} required /></Field>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>Save payment</button>
        </div>
      </form>
    </Modal>
  )
}
