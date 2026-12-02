import { useQuery } from '@tanstack/react-query'
import { FileText } from 'lucide-react'
import { useState } from 'react'
import { Badge, Empty, PageHeader, Stat, UsageBar } from '../../components/ui'
import { api, money } from '../../lib/api'
import { cycleLabel, expiryInfo, invoiceStatus, type Invoice, type PlatformSettings } from '../../lib/billing'
import type { Usage } from '../../lib/types'
import { InvoiceModal } from '../platform/Billing'

type Sub = {
  hospital: { name: string; code: string; subscription_expires_at: string | null; subscription_started_at: string | null; billing_months: number; modules: string[] }
  plan: { id: number; name: string; description: string | null } | null
  cycle_price: number
  days_left: number | null
  usage: Usage
  invoices: Invoice[]
  outstanding: number
  pay_to: Partial<PlatformSettings>
}

export default function Subscription() {
  const { data: d } = useQuery({ queryKey: ['subscription'], queryFn: () => api.get<Sub>('/subscription').then((r) => r.data) })
  const [viewing, setViewing] = useState<number | null>(null)
  if (!d) return null
  const e = expiryInfo(d.days_left)

  return (
    <>
      <PageHeader title="Subscription & Billing" subtitle="Your plan, limits, expiry and invoices from the software provider" />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Plan" value={d.plan?.name ?? 'Custom'} hint={d.plan?.description ?? undefined} />
        <Stat label="Price" value={`Rs ${money(d.cycle_price)}`} hint={cycleLabel(d.hospital.billing_months)} />
        <Stat label="Expires on" value={d.hospital.subscription_expires_at ?? 'Never'} hint={<span className={`rounded-full px-2 py-0.5 font-medium ${e.tone}`}>{e.text}</span>} />
        <Stat label="Amount due" value={<span className={d.outstanding > 0 ? 'text-red-600' : 'text-emerald-600'}>Rs {money(d.outstanding)}</span>} hint={d.outstanding > 0 ? 'Please pay before the due date' : 'Nothing due'} />
      </div>

      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <div className="card p-4">
          <h3 className="mb-3 text-sm font-semibold">Limits in your plan</h3>
          <div className="space-y-3">
            <UsageBar label="Doctors" {...d.usage.doctors} />
            <UsageBar label="Patients" {...d.usage.patients} />
            <UsageBar label="Employees" {...d.usage.employees} />
            <UsageBar label="User logins" {...d.usage.users} />
          </div>
        </div>
        <div className="card p-4 lg:col-span-2">
          <h3 className="mb-2 text-sm font-semibold">How to pay</h3>
          <div className="text-sm">
            <div className="font-medium">{d.pay_to.company_name}</div>
            {d.pay_to.phone && <div className="text-slate-600">Ph: {d.pay_to.phone}{d.pay_to.email ? ` · ${d.pay_to.email}` : ''}</div>}
            {d.pay_to.bank_details && <pre className="mt-2 whitespace-pre-wrap rounded bg-slate-50 p-3 font-sans text-sm">{d.pay_to.bank_details}</pre>}
            <p className="mt-2 text-xs text-slate-500">Mention the invoice number with your payment. Your expiry date moves forward as soon as the invoice is marked paid.</p>
          </div>
        </div>
      </div>

      <div className="card mt-4 overflow-x-auto">
        <div className="border-b border-slate-200 p-4 font-semibold">Invoices</div>
        <table className="table">
          <thead><tr><th>Invoice</th><th>Date</th><th>Due</th><th>Period</th><th>Description</th><th className="text-right">Total</th><th className="text-right">Balance</th><th>Status</th><th /></tr></thead>
          <tbody>
            {d.invoices.map((i) => (
              <tr key={i.id}>
                <td className="whitespace-nowrap font-mono text-xs">{i.invoice_no}</td>
                <td className="whitespace-nowrap">{i.invoice_date}</td>
                <td className={`whitespace-nowrap ${i.is_overdue ? 'font-medium text-red-600' : ''}`}>{i.due_date}</td>
                <td className="whitespace-nowrap text-xs">{i.period_from ? `${i.period_from} → ${i.period_to}` : '—'}</td>
                <td className="text-xs">{i.description}</td>
                <td className="text-right">{money(i.total)}</td>
                <td className="text-right font-medium">{money(i.balance)}</td>
                <td><Badge value={invoiceStatus(i)} /></td>
                <td><button className="btn-light btn whitespace-nowrap px-2 py-1" onClick={() => setViewing(i.id)}><FileText size={14} /> View / print</button></td>
              </tr>
            ))}
          </tbody>
        </table>
        {d.invoices.length === 0 && <Empty>No invoices yet.</Empty>}
      </div>
      {viewing && <InvoiceModal id={viewing} url={`/subscription/invoices/${viewing}`} readOnly onClose={() => setViewing(null)} />}
    </>
  )
}
