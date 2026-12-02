import { Printer } from 'lucide-react'
import { money } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { LabOrder } from '../lib/lab'
import { Modal } from './ui'
import { printDoc } from '../lib/print'

/** 80mm thermal receipt for a lab booking. */
export function LabReceipt({ order, onClose }: { order: LabOrder; onClose: () => void }) {
  const { user } = useAuth()
  const h = user?.hospital
  const due = Number(order.net_amount) - Number(order.paid_amount)
  const line = <div className="my-2 border-t border-dashed border-black" />

  return (
    <Modal open title={`Lab order ${order.order_no}`} onClose={onClose}>
      <div className="print-slip paper mx-auto w-[72mm] rounded border border-dashed border-slate-300 p-3 font-mono text-[12px] leading-snug text-black">
        <div className="text-center">
          <div className="text-[15px] font-bold">{h?.name}</div>
          {h?.address && <div>{h.address}</div>}
          {h?.phone && <div>Ph: {h.phone}</div>}
          <div className="mt-1 font-bold">LABORATORY RECEIPT</div>
        </div>
        {line}
        <Row k="Order #" v={order.order_no} />
        <Row k="MR #" v={order.patient.mr_no} />
        <Row k="Patient" v={order.patient.name} />
        {(order.patient.age || order.patient.gender) && <Row k="Age/Sex" v={`${order.patient.age ?? '—'} / ${order.patient.gender ? order.patient.gender[0].toUpperCase() : '—'}`} />}
        {order.patient.phone && <Row k="Phone" v={order.patient.phone} />}
        <Row k="Date" v={new Date(order.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })} />
        {order.referred_by && <Row k="Ref by" v={order.referred_by.name} />}
        {line}
        {order.items.map((i) => <Row key={i.id} k={i.test_name} v={money(i.price)} />)}
        {line}
        <Row k="Total" v={money(order.gross)} />
        {Number(order.discount) > 0 && <Row k="Discount" v={`-${money(order.discount)}`} />}
        <Row k="Net" v={money(order.net_amount)} bold />
        <Row k="Paid" v={money(order.paid_amount)} />
        {due > 0 && <Row k="Balance" v={money(due)} bold />}
        {order.creator && <Row k="Booked by" v={order.creator.name} />}
        {line}
        <div className="text-center text-[11px]">Collect your report with this receipt.</div>
      </div>
      <PrintButtons onClose={onClose} />
    </Modal>
  )
}

/** A4 lab report: verified tests only. */
export function LabReport({ order, onClose }: { order: LabOrder; onClose: () => void }) {
  const { user } = useAuth()
  const h = user?.hospital
  const verified = order.items.filter((i) => i.status === 'verified')
  const pending = order.items.filter((i) => i.status !== 'verified')
  const verifiers = [...new Set(verified.map((i) => i.verified_by_user?.name).filter(Boolean))]

  return (
    <Modal open title={`Report ${order.order_no}`} onClose={onClose} wide>
      <div className="print-area-a4 paper rounded p-4 text-[13px] text-black">
        <div className="border-b-2 border-black pb-2 text-center">
          <div className="text-xl font-bold">{h?.name}</div>
          <div className="text-xs">{[h?.address, h?.phone && `Ph: ${h.phone}`].filter(Boolean).join(' · ')}</div>
          <div className="mt-1 text-sm font-semibold tracking-wide">LABORATORY REPORT</div>
        </div>
        <div className="grid grid-cols-2 gap-x-6 border-b border-slate-400 py-2 text-xs">
          <div><b>Patient:</b> {order.patient.name}</div>
          <div><b>Order #:</b> {order.order_no}</div>
          <div><b>MR #:</b> {order.patient.mr_no}</div>
          <div><b>Date:</b> {order.order_date}</div>
          <div><b>Age / Gender:</b> {order.patient.age ?? '—'} / <span className="capitalize">{order.patient.gender ?? '—'}</span></div>
          <div><b>Referred by:</b> {order.referred_by?.name ?? 'Self'}</div>
        </div>

        {verified.map((item) => (
          <div key={item.id} className="mt-4 break-inside-avoid">
            <div className="mb-1 border-b border-slate-300 font-semibold">{item.test_name} <span className="text-xs font-normal text-slate-600">({item.category}{item.sample_type ? ` · ${item.sample_type}` : ''})</span></div>
            <table className="w-full text-[12px]">
              <thead>
                <tr className="text-left text-slate-600"><th className="py-1 font-medium">Test</th><th className="font-medium">Result</th><th className="font-medium">Unit</th><th className="font-medium">Normal range</th></tr>
              </thead>
              <tbody>
                {item.results?.map((r) => (
                  <tr key={r.id}>
                    <td className="py-0.5">{r.parameter_name}</td>
                    <td className={r.flag ? 'font-bold' : ''}>{r.value ?? '—'} {r.flag && <span>({r.flag === 'H' ? 'High' : 'Low'})</span>}</td>
                    <td>{r.unit}</td>
                    <td>{r.normal_range}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {item.remarks && <div className="mt-1 text-xs"><b>Remarks:</b> {item.remarks}</div>}
            {item.test?.notes && <div className="mt-1 text-[11px] text-slate-600">{item.test.notes}</div>}
          </div>
        ))}
        {verified.length === 0 && <div className="py-8 text-center text-slate-500">No verified results yet.</div>}
        {pending.length > 0 && (
          <div className="mt-4 text-xs text-slate-600">Pending: {pending.map((i) => i.test_name).join(', ')}</div>
        )}

        <div className="mt-12 flex justify-between text-xs">
          <div>Printed: {new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' })}</div>
          <div className="w-48 border-t border-black pt-1 text-center">Verified by {verifiers.join(', ')}</div>
        </div>
        <div className="mt-3 text-center text-[10px] text-slate-500">This report is electronically verified. Please correlate clinically.</div>
      </div>
      <PrintButtons onClose={onClose} a4 />
    </Modal>
  )
}

function Row({ k, v, bold }: { k: string; v: string; bold?: boolean }) {
  return (
    <div className={`flex justify-between gap-2 ${bold ? 'font-bold' : ''}`}>
      <span>{k}</span>
      <span className="text-right">{v}</span>
    </div>
  )
}

function PrintButtons({ onClose, a4 }: { onClose: () => void; a4?: boolean }) {
  return (
    <div className="mt-4 flex justify-end gap-2">
      <button className="btn-light btn" onClick={onClose}>Close</button>
      <button
        className="btn-primary btn"
        autoFocus
        onClick={() => printDoc(a4 ? 'a4' : 'slip')}
      >
        <Printer size={16} /> Print
      </button>
    </div>
  )
}
