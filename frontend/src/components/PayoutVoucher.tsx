import { Printer } from 'lucide-react'
import type { ReactNode } from 'react'
import { money } from '../lib/api'
import { useAuth } from '../lib/auth'
import { payoutTypeLabel, type Payout } from '../lib/doctorShare'
import { Modal } from './ui'
import { printDoc } from '../lib/print'

/** A5-style payment voucher with signature lines. */
export function PayoutVoucher({ payout, onClose }: { payout: Payout; onClose: () => void }) {
  const { user } = useAuth()
  const h = user?.hospital
  const row = (k: string, v: ReactNode) => (
    <div className="flex justify-between border-b border-slate-200 py-1.5"><span className="text-slate-600">{k}</span><span className="font-medium">{v}</span></div>
  )

  return (
    <Modal open title={`Voucher ${payout.voucher_no}`} onClose={onClose}>
      <div className="print-area-a4 paper rounded border border-slate-300 p-5 text-sm text-black">
        <div className="text-center">
          <div className="text-lg font-bold">{h?.name}</div>
          {h?.address && <div className="text-xs">{h.address}</div>}
          <div className="mt-2 inline-block rounded border border-black px-3 py-0.5 text-xs font-semibold uppercase">
            Doctor {payout.type === 'payout' ? 'payment' : payout.type} voucher
          </div>
        </div>
        <div className="mt-4">
          {row('Voucher #', payout.voucher_no)}
          {row('Date', payout.payout_date)}
          {row('Doctor', payout.doctor.name)}
          {row('Type', payoutTypeLabel[payout.type])}
          {payout.payment_method && row('Method', <span className="capitalize">{payout.payment_method}</span>)}
          {payout.reference_no && row('Reference', payout.reference_no)}
          {payout.period_from && row('Period', `${payout.period_from} to ${payout.period_to}`)}
          {payout.notes && row('Note', payout.notes)}
          <div className="flex justify-between py-2 text-base font-bold"><span>Amount</span><span>Rs {money(payout.amount)}</span></div>
          {payout.balance_now !== undefined && row('Balance after this', `Rs ${money(payout.balance_now)}`)}
        </div>
        <div className="mt-12 grid grid-cols-2 gap-8 text-center text-xs">
          <div className="border-t border-black pt-1">Prepared by {payout.creator?.name ?? ''}</div>
          <div className="border-t border-black pt-1">Received by (Doctor)</div>
        </div>
      </div>
      <div className="mt-4 flex justify-end gap-2">
        <button className="btn-light btn" onClick={onClose}>Close</button>
        <button className="btn-primary btn" onClick={() => printDoc('a4')} autoFocus><Printer size={16} /> Print</button>
      </div>
    </Modal>
  )
}
