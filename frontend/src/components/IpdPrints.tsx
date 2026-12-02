import { Printer } from 'lucide-react'
import type { ReactNode } from 'react'
import { money } from '../lib/api'
import { useAuth } from '../lib/auth'
import { fmtDateTime, type AdmissionView, type IpdMeta, type Payment } from '../lib/ipd'
import { printDoc } from '../lib/print'
import { useSlip } from '../lib/slip'
import { Modal } from './ui'

function Head({ title }: { title: string }) {
  const { user } = useAuth()
  const h = user?.hospital
  return (
    <div className="border-b-2 border-black pb-2 text-center">
      <div className="text-xl font-bold">{h?.name}</div>
      <div className="text-xs">{[h?.address, h?.phone && `Ph: ${h.phone}`].filter(Boolean).join(' · ')}</div>
      <div className="mt-1 text-sm font-semibold tracking-wide">{title}</div>
    </div>
  )
}

function PatientBlock({ v }: { v: AdmissionView }) {
  const a = v.admission
  return (
    <div className="grid grid-cols-2 gap-x-6 gap-y-0.5 border-b border-slate-400 py-2 text-xs">
      <div><b>Patient:</b> {a.patient.name}{a.patient.guardian_name ? ` (${a.patient.guardian_name})` : ''}</div>
      <div><b>Admission #:</b> {a.admission_no}</div>
      <div><b>MR #:</b> {a.patient.mr_no} · {a.patient.age ?? '—'} / <span className="capitalize">{a.patient.gender ?? '—'}</span></div>
      <div><b>Consultant:</b> {a.doctor?.name ?? '—'}</div>
      <div><b>Admitted:</b> {fmtDateTime(a.admitted_at)}</div>
      <div><b>Discharged:</b> {fmtDateTime(a.discharged_at)}{a.discharge_type ? ` (${a.discharge_type.toUpperCase()})` : ''}</div>
      <div><b>Ward / bed:</b> {a.bed?.ward?.name} · {a.bed?.bed_no}</div>
      <div><b>Stay:</b> {v.bill.days} day(s)</div>
      {a.panel && <div><b>Panel:</b> {a.panel.name}{a.patient.panel_member_no ? ` · #${a.patient.panel_member_no}` : ''}</div>}
      {a.attendant_name && <div><b>Attendant:</b> {a.attendant_name}{a.attendant_relation ? ` (${a.attendant_relation})` : ''} {a.attendant_phone ?? ''}</div>}
    </div>
  )
}

function Buttons({ onClose, kind = 'a4' }: { onClose: () => void; kind?: 'a4' | 'slip' }) {
  return (
    <div className="mt-4 flex justify-end gap-2">
      <button className="btn-light btn" onClick={onClose}>Close</button>
      <button className="btn-primary btn" autoFocus onClick={() => printDoc(kind)}><Printer size={16} /> Print</button>
    </div>
  )
}

/** A4 itemised final / interim bill. */
export function IpdBill({ v, meta, onClose }: { v: AdmissionView; meta?: IpdMeta; onClose: () => void }) {
  const a = v.admission
  const b = v.bill
  const interim = a.status === 'admitted'
  const cats = meta?.charge_categories ?? {}
  const charges = a.charges ?? []
  return (
    <Modal open wide title={interim ? 'Interim bill' : 'Final bill'} onClose={onClose}>
      <div className="print-area-a4 paper rounded p-4 text-[12.5px] text-black">
        <Head title={interim ? 'INTERIM BILL (patient still admitted)' : 'FINAL BILL — INDOOR PATIENT'} />
        <PatientBlock v={v} />
        <table className="mt-3 w-full text-[12px]">
          <thead>
            <tr className="border-b border-black text-left"><th className="py-1">Date</th><th>Description</th><th>Head</th><th className="text-right">Qty</th><th className="text-right">Rate</th><th className="text-right">Amount</th></tr>
          </thead>
          <tbody>
            {charges.map((c) => (
              <tr key={c.id} className="border-b border-slate-200">
                <td className="py-0.5">{c.charge_date}</td><td>{c.description}</td><td>{c.category === 'bed' ? 'Bed / room' : cats[c.category] ?? c.category}</td>
                <td className="text-right">{Number(c.qty)}</td><td className="text-right">{money(c.rate)}</td><td className="text-right">{money(c.amount)}</td>
              </tr>
            ))}
            {interim && b.stays.map((s, i) => (
              <tr key={`s${i}`} className="border-b border-slate-200 italic">
                <td className="py-0.5">{s.from.slice(0, 10)}</td><td>Bed {s.bed} — {s.ward} (running)</td><td>Bed / room</td>
                <td className="text-right">{s.days}</td><td className="text-right">{money(s.rate)}</td><td className="text-right">{money(s.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="mt-3 flex justify-end">
          <table className="w-72 text-[12px]">
            <tbody>
              <Row k="Total charges" v={money(b.total)} />
              {b.discount > 0 && <Row k="Discount" v={`-${money(b.discount)}`} />}
              <Row k="Net bill" v={money(b.net)} bold />
              <Row k="Deposits / paid" v={`-${money(b.paid)}`} />
              {b.refunded > 0 && <Row k="Refunded" v={money(b.refunded)} />}
              {b.panel_billed > 0 && <Row k={`Billed to ${a.panel?.name ?? 'panel'}`} v={`-${money(b.panel_billed)}`} />}
              <Row k={b.balance >= 0 ? 'Balance payable' : 'Refundable'} v={money(Math.abs(b.balance))} bold />
            </tbody>
          </table>
        </div>
        {v.payments.length > 0 && (
          <div className="mt-3 text-[11px]">
            <b>Payments:</b> {v.payments.map((p) => `${p.entry_date} ${p.entry_type === 'refund' ? 'refund' : p.payment_method} Rs ${money(p.entry_type === 'refund' ? p.debit : p.credit)}`).join(' · ')}
          </div>
        )}
        <div className="mt-12 flex justify-between text-xs">
          <div>Printed: {new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</div>
          <div className="w-48 border-t border-black pt-1 text-center">Accounts</div>
        </div>
      </div>
      <Buttons onClose={onClose} />
    </Modal>
  )
}

function Row({ k, v, bold }: { k: ReactNode; v: string; bold?: boolean }) {
  return <tr className={bold ? 'font-bold' : ''}><td className="py-0.5">{k}</td><td className="text-right">{v}</td></tr>
}

/** A4 discharge summary for the patient and the referring doctor. */
export function DischargeSummary({ v, meta, onClose }: { v: AdmissionView; meta?: IpdMeta; onClose: () => void }) {
  const a = v.admission
  const sections: [string, string | null][] = [
    ['Reason for admission', a.reason], ['Provisional diagnosis', a.provisional_diagnosis], ['Final diagnosis', a.final_diagnosis],
    ['Investigations', a.investigations], ['Treatment given', a.treatment], ['Condition at discharge', a.condition],
    ['Medicines on discharge', a.discharge_medicines], ['Advice', a.discharge_advice],
  ]
  return (
    <Modal open wide title="Discharge summary" onClose={onClose}>
      <div className="print-area-a4 paper rounded p-4 text-[13px] text-black">
        <Head title="DISCHARGE SUMMARY" />
        <PatientBlock v={v} />
        {a.discharge_type && <div className="mt-2 text-xs"><b>Type of discharge:</b> {meta?.discharge_types[a.discharge_type] ?? a.discharge_type}</div>}
        <div className="mt-2 space-y-3">
          {sections.filter(([, t]) => t).map(([title, text]) => (
            <div key={title} className="break-inside-avoid">
              <div className="text-xs font-semibold uppercase tracking-wide text-slate-700">{title}</div>
              <div className="whitespace-pre-line">{text}</div>
            </div>
          ))}
          {a.follow_up_date && <div className="font-semibold">Follow-up on {a.follow_up_date} with {a.doctor?.name}</div>}
        </div>
        <div className="mt-14 flex justify-between text-xs">
          <div>Printed: {new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</div>
          <div className="w-52 border-t border-black pt-1 text-center">{a.doctor?.name ?? 'Consultant'}<div className="text-[10px]">Signature & stamp</div></div>
        </div>
        <div className="mt-2 text-center text-[10px] text-slate-500">In case of emergency, contact the hospital immediately.</div>
      </div>
      <Buttons onClose={onClose} />
    </Modal>
  )
}

/** 80mm receipt for a deposit / payment. */
export function IpdReceipt({ v, payment, onClose }: { v: AdmissionView; payment: Payment; onClose: () => void }) {
  const { user } = useAuth()
  const h = user?.hospital
  const { t, footer } = useSlip()
  const a = v.admission
  const line = <div className="my-2 border-t border-dashed border-black" />
  const refund = payment.entry_type === 'refund'
  const R = ({ k, val, bold }: { k: ReactNode; val: string; bold?: boolean }) => <div className={`flex justify-between gap-2 ${bold ? 'font-bold' : ''}`}><span>{k}</span><span className="text-right">{val}</span></div>
  return (
    <Modal open title="Receipt" onClose={onClose}>
      <div className="print-slip paper mx-auto w-[72mm] rounded border border-dashed border-slate-300 p-3 font-mono text-[12px] leading-snug text-black">
        <div className="text-center">
          <div className="text-[15px] font-bold">{h?.name}</div>
          {h?.phone && <div>Ph: {h.phone}</div>}
          <div className="mt-1 font-bold">{refund ? 'REFUND VOUCHER' : a.status === 'admitted' ? t('DEPOSIT RECEIPT') : t('PAYMENT RECEIPT')}</div>
        </div>
        {line}
        <R k={t('Admission #')} val={a.admission_no} />
        <R k={t('MR #')} val={a.patient.mr_no} />
        <R k={t('Patient')} val={a.patient.name} />
        <R k={t('Bed')} val={`${a.bed?.ward?.name ?? ''} ${a.bed?.bed_no ?? ''}`} />
        <R k={t('Date')} val={new Date(payment.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })} />
        {line}
        <R k={refund ? 'Refunded' : t('Received')} val={`Rs ${money(refund ? payment.debit : payment.credit)}`} bold />
        <R k="Method" val={`${payment.payment_method ?? 'cash'}${payment.reference_no ? ` · ${payment.reference_no}` : ''}`} />
        <R k="Total deposits" val={money(v.bill.paid)} />
        <R k="Bill so far" val={money(v.bill.net)} />
        <R k={t('Balance')} val={money(v.bill.balance)} bold />
        {payment.creator && <R k="By" val={payment.creator.name} />}
        {line}
        <div className="text-center text-[11px]">{footer || 'Keep this receipt till discharge.'}</div>
      </div>
      <Buttons onClose={onClose} kind="slip" />
    </Modal>
  )
}
