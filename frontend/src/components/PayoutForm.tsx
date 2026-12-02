import { useMutation } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { api, errorMessage, money, today } from '../lib/api'
import type { Payout } from '../lib/doctorShare'
import { Alert, Field, Modal } from './ui'

/** Pay a doctor / add bonus / add deduction. */
export function PayoutForm({ doctor, balance, from, to, onClose, onSaved }: {
  doctor: { id: number; name: string }
  balance: number
  from?: string
  to?: string
  onClose: () => void
  onSaved: (p: Payout) => void
}) {
  const [type, setType] = useState<'payout' | 'bonus' | 'deduction'>('payout')
  const [amount, setAmount] = useState(balance > 0 ? String(balance) : '')
  const [date, setDate] = useState(today())
  const [method, setMethod] = useState('cash')
  const [reference, setReference] = useState('')
  const [notes, setNotes] = useState('')
  const [advance, setAdvance] = useState(false)
  const [error, setError] = useState('')

  const over = type !== 'bonus' && Number(amount) > balance + 0.009

  const save = useMutation({
    mutationFn: () =>
      api.post<Payout>('/doctor-share/payouts', {
        doctor_id: doctor.id, type, amount: Number(amount), payout_date: date,
        payment_method: type === 'payout' ? method : null, reference_no: reference || null,
        period_from: from || null, period_to: to || null, notes: notes || null, allow_advance: advance,
      }).then((r) => r.data),
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    save.mutate()
  }

  return (
    <Modal open title={`${doctor.name} — payable Rs ${money(balance)}`} onClose={onClose}>
      <form onSubmit={submit} className="space-y-3">
        <Alert>{error}</Alert>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
          {([['payout', 'Pay doctor'], ['bonus', 'Bonus / add'], ['deduction', 'Deduction']] as const).map(([k, l]) => (
            <button type="button" key={k} onClick={() => setType(k)} className={`flex-1 rounded-md px-3 py-1.5 ${type === k ? 'bg-white font-medium shadow-sm' : 'text-slate-600'}`}>{l}</button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount *"><input className="input" type="number" min={1} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} required autoFocus /></Field>
          <Field label="Date"><input className="input" type="date" max={today()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
        </div>
        {type === 'payout' && (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Method">
              <select className="input" value={method} onChange={(e) => setMethod(e.target.value)}>
                <option value="cash">Cash</option><option value="bank">Bank transfer</option><option value="online">Online</option><option value="card">Cheque / card</option>
              </select>
            </Field>
            {method !== 'cash' && <Field label="Reference / cheque # *"><input className="input" value={reference} onChange={(e) => setReference(e.target.value)} required /></Field>}
          </div>
        )}
        <Field label="Note"><input className="input" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={from && to ? `Share ${from} to ${to}` : ''} /></Field>
        {over && (
          <label className="flex items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
            <input type="checkbox" checked={advance} onChange={(e) => setAdvance(e.target.checked)} />
            More than payable — allow as advance (doctor balance will go negative)
          </label>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending || (over && !advance)}>Save & print voucher</button>
        </div>
      </form>
    </Modal>
  )
}
