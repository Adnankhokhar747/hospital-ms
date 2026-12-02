import { Printer } from 'lucide-react'
import { money } from '../lib/api'
import { useAuth } from '../lib/auth'
import type { Sale } from '../lib/pharmacy'
import { Modal } from './ui'
import { printDoc } from '../lib/print'

/** 80mm thermal bill for a medical store sale. */
export function PharmacyReceipt({ sale, onClose }: { sale: Sale; onClose: () => void }) {
  const { user } = useAuth()
  const h = user?.hospital
  const due = Number(sale.net_amount) - Number(sale.paid_amount)
  const line = <div className="my-2 border-t border-dashed border-black" />

  return (
    <Modal open title={`Bill ${sale.sale_no}`} onClose={onClose}>
      <div className="print-slip paper mx-auto w-[72mm] rounded border border-dashed border-slate-300 p-3 font-mono text-[11.5px] leading-snug text-black">
        <div className="text-center">
          <div className="text-[15px] font-bold">{h?.name}</div>
          {h?.address && <div>{h.address}</div>}
          {h?.phone && <div>Ph: {h.phone}</div>}
          <div className="mt-1 font-bold">MEDICAL STORE · CASH MEMO</div>
        </div>
        {line}
        <div className="flex justify-between"><span>Bill #</span><span>{sale.sale_no}</span></div>
        <div className="flex justify-between"><span>Date</span><span>{new Date(sale.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'short' })}</span></div>
        {sale.patient && <div className="flex justify-between"><span>MR #</span><span>{sale.patient.mr_no}</span></div>}
        {(sale.patient?.name || sale.customer_name) && <div className="flex justify-between"><span>Customer</span><span>{sale.patient?.name ?? sale.customer_name}</span></div>}
        {(sale.patient?.phone || sale.customer_phone) && <div className="flex justify-between"><span>Phone</span><span>{sale.patient?.phone ?? sale.customer_phone}</span></div>}
        {sale.doctor && <div className="flex justify-between"><span>Dr.</span><span>{sale.doctor.name}</span></div>}
        {line}
        {sale.items.map((i) => (
          <div key={i.id} className="mb-1">
            <div>{i.medicine_name}</div>
            <div className="flex justify-between pl-2 text-[10.5px]">
              <span>{i.qty} × {money(i.unit_price)} · B:{i.batch_no}{i.expiry_date ? ` · Exp ${i.expiry_date.slice(0, 7)}` : ''}</span>
              <span>{money(i.line_total)}</span>
            </div>
          </div>
        ))}
        {line}
        <div className="flex justify-between"><span>Total</span><span>{money(sale.gross)}</span></div>
        {Number(sale.discount) > 0 && <div className="flex justify-between"><span>Discount</span><span>-{money(sale.discount)}</span></div>}
        <div className="flex justify-between text-[13px] font-bold"><span>Net</span><span>{money(sale.net_amount)}</span></div>
        <div className="flex justify-between"><span>Paid ({sale.payment_method}{sale.reference_no ? ` · ${sale.reference_no}` : ''})</span><span>{money(sale.paid_amount)}</span></div>
        {due > 0 && <div className="flex justify-between font-bold"><span>On account</span><span>{money(due)}</span></div>}
        <div className="flex justify-between text-[10.5px]"><span>Items: {sale.items.length} · Qty: {sale.items.reduce((a, i) => a + Number(i.qty), 0)}</span>{sale.creator && <span>By: {sale.creator.name}</span>}</div>
        {line}
        <div className="text-center text-[10.5px]">Medicines once sold are returnable within 7 days with this bill, if packing is intact.</div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Close</button>
        <button className="btn-primary btn" onClick={() => printDoc('slip')} autoFocus><Printer size={16} /> Print</button>
      </div>
    </Modal>
  )
}
