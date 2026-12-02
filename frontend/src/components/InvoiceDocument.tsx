import { money } from '../lib/api'
import { invoiceStatus, type Invoice } from '../lib/billing'

/** A4 invoice from the platform to a hospital. Rendered as paper (light) and printed with printDoc('a4'). */
export function InvoiceDocument({ invoice: i }: { invoice: Invoice }) {
  const s = i.settings
  const h = i.hospital
  const status = invoiceStatus(i)
  const stamp = { paid: 'PAID', partial: 'PART PAID', unpaid: 'UNPAID', overdue: 'OVERDUE', cancelled: 'CANCELLED' }[status]

  return (
    <div className="print-area-a4 paper relative rounded p-6 text-[13px] text-black">
      <div className="flex items-start justify-between border-b-2 border-black pb-3">
        <div>
          <div className="text-xl font-bold">{s?.company_name}</div>
          {s?.address && <div className="text-xs">{s.address}</div>}
          <div className="text-xs">{[s?.phone && `Ph: ${s.phone}`, s?.email].filter(Boolean).join(' · ')}</div>
          {s?.tax_number && <div className="text-xs">NTN / Tax #: {s.tax_number}</div>}
        </div>
        <div className="text-right">
          <div className="text-2xl font-bold tracking-wide">INVOICE</div>
          <div className="font-mono">{i.invoice_no}</div>
          <div className={`mt-1 inline-block rounded border-2 px-2 text-xs font-bold ${status === 'paid' ? 'border-emerald-700 text-emerald-700' : status === 'cancelled' || status === 'overdue' ? 'border-red-700 text-red-700' : 'border-amber-700 text-amber-700'}`}>{stamp}</div>
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-6">
        <div>
          <div className="text-xs font-semibold uppercase text-slate-500">Bill to</div>
          <div className="font-semibold">{h?.name}</div>
          <div className="text-xs">Code: {h?.code}</div>
          {h?.address && <div className="text-xs">{h.address}</div>}
          {h?.phone && <div className="text-xs">Ph: {h.phone}</div>}
          {h?.email && <div className="text-xs">{h.email}</div>}
        </div>
        <table className="text-xs">
          <tbody>
            <tr><td className="pr-3 text-slate-500">Invoice date</td><td>{i.invoice_date}</td></tr>
            <tr><td className="pr-3 text-slate-500">Due date</td><td className="font-semibold">{i.due_date}</td></tr>
            {i.plan && <tr><td className="pr-3 text-slate-500">Plan</td><td>{i.plan.name}</td></tr>}
            {i.period_from && <tr><td className="pr-3 text-slate-500">Service period</td><td>{i.period_from} to {i.period_to}</td></tr>}
          </tbody>
        </table>
      </div>

      <table className="mt-5 w-full text-[12.5px]">
        <thead>
          <tr className="border-y border-black text-left"><th className="py-1.5">Description</th><th className="py-1.5 text-right">Amount (Rs)</th></tr>
        </thead>
        <tbody>
          <tr className="border-b border-slate-300"><td className="py-2">{i.description}</td><td className="text-right">{money(i.amount)}</td></tr>
          {Number(i.discount) > 0 && <tr><td className="py-1 text-right">Discount</td><td className="text-right">-{money(i.discount)}</td></tr>}
          {Number(i.tax_amount) > 0 && <tr><td className="py-1 text-right">Tax ({Number(i.tax_percent)}%)</td><td className="text-right">{money(i.tax_amount)}</td></tr>}
          <tr className="font-bold"><td className="border-t border-black py-1.5 text-right">Total</td><td className="border-t border-black text-right">{money(i.total)}</td></tr>
          <tr><td className="py-1 text-right">Paid</td><td className="text-right">{money(i.paid_amount)}</td></tr>
          <tr className="text-[14px] font-bold"><td className="py-1 text-right">Balance due</td><td className="text-right">{money(i.balance)}</td></tr>
        </tbody>
      </table>

      {!!i.payments?.length && (
        <div className="mt-4">
          <div className="text-xs font-semibold uppercase text-slate-500">Payments received</div>
          <table className="mt-1 w-full text-xs">
            <tbody>
              {i.payments.map((p) => (
                <tr key={p.id} className="border-b border-slate-200">
                  <td className="py-1">{p.payment_date}</td><td>{p.receipt_no}</td>
                  <td className="capitalize">{p.payment_method}{p.reference_no ? ` · ${p.reference_no}` : ''}</td>
                  <td className="text-right">{money(p.amount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {s?.bank_details && i.status !== 'paid' && i.status !== 'cancelled' && (
        <div className="mt-5 rounded border border-slate-400 p-3 text-xs">
          <div className="mb-1 font-semibold">Payment details</div>
          <div className="whitespace-pre-line">{s.bank_details}</div>
          <div className="mt-1">Please mention invoice # <b>{i.invoice_no}</b> with your payment.</div>
        </div>
      )}
      {i.notes && <div className="mt-3 text-xs"><b>Notes:</b> {i.notes}</div>}
      <div className="mt-8 flex items-end justify-between text-[11px] text-slate-600">
        <div>{s?.invoice_footer}</div>
        <div>Computer generated invoice — no signature required.</div>
      </div>
    </div>
  )
}
