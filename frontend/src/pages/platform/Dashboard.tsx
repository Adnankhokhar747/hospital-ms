import { useQuery } from '@tanstack/react-query'
import { AlertTriangle, Clock } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { PageHeader, Stat } from '../../components/ui'
import { api, money } from '../../lib/api'
import { expiryInfo } from '../../lib/billing'

type Stats = { hospitals: number; active: number; suspended: number; expiring_soon: number; users: number; patients: number; visits_today: number }
type Row = { id: number; name: string; code: string; status: string; plan: string | null; subscription_expires_at: string | null; days_left: number | null; cycle_price: number; outstanding: number }
type Summary = { mrr: number; outstanding: number; overdue_count: number; collected_this_month: number; reminder_days: number; expired: Row[]; expiring: Row[] }

export default function PlatformDashboard() {
  const { data } = useQuery({ queryKey: ['platform-dashboard'], queryFn: () => api.get<Stats>('/platform/dashboard').then((r) => r.data) })
  const billing = useQuery({ queryKey: ['billing-summary'], queryFn: () => api.get<Summary>('/platform/billing/summary').then((r) => r.data) })
  const b = billing.data

  return (
    <>
      <PageHeader
        title="Platform Dashboard"
        subtitle="Control every hospital: modules, limits, subscriptions and billing"
        actions={<>
          <Link to="/platform/billing" className="btn-light btn">Billing</Link>
          <Link to="/platform/hospitals" className="btn-primary btn">Manage Hospitals</Link>
        </>}
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Hospitals" value={data?.hospitals ?? '—'} hint={`${data?.active ?? 0} active · ${data?.suspended ?? 0} suspended`} />
        <Stat label="Monthly revenue (MRR)" value={money(b?.mrr)} />
        <Stat label="Outstanding invoices" value={<span className={b?.outstanding ? 'text-red-600' : ''}>{money(b?.outstanding)}</span>} hint={b?.overdue_count ? `${b.overdue_count} overdue` : 'None overdue'} />
        <Stat label="Collected this month" value={money(b?.collected_this_month)} />
        <Stat label="Hospital users" value={data?.users ?? '—'} />
        <Stat label="Total patients" value={data?.patients ?? '—'} />
        <Stat label="Tokens today (all)" value={data?.visits_today ?? '—'} />
        <Stat label={`Expiring in ${b?.reminder_days ?? 15} days`} value={b?.expiring.length ?? '—'} hint={`${b?.expired.length ?? 0} already expired`} />
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-2">
        <ExpiryList title="Expired subscriptions" icon={<AlertTriangle size={16} className="text-red-600" />} rows={b?.expired ?? []} empty="No expired hospital." />
        <ExpiryList title="Expiring soon" icon={<Clock size={16} className="text-amber-600" />} rows={b?.expiring ?? []} empty="Nothing expiring soon." />
      </div>
    </>
  )
}

function ExpiryList({ title, icon, rows, empty }: { title: string; icon: ReactNode; rows: Row[]; empty: string }) {
  return (
    <div className="card">
      <div className="flex items-center gap-2 border-b border-slate-200 px-4 py-3 font-semibold">{icon} {title} <span className="text-sm font-normal text-slate-500">({rows.length})</span></div>
      {rows.length === 0 && <div className="p-6 text-center text-sm text-slate-500">{empty}</div>}
      {rows.map((r) => {
        const e = expiryInfo(r.days_left)
        return (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5 last:border-0">
            <div className="min-w-0">
              <div className="font-medium">{r.name} <span className="text-xs text-slate-500">{r.code}</span></div>
              <div className="text-xs text-slate-500">{r.plan ?? 'No plan'} · expires {r.subscription_expires_at} · Rs {money(r.cycle_price)}{r.outstanding ? ` · due Rs ${money(r.outstanding)}` : ''}</div>
            </div>
            <div className="flex items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${e.tone}`}>{e.text}</span>
              <Link to={`/platform/billing?hospital=${r.id}&new=1`} className="btn-light btn px-2 py-1 text-xs">Invoice</Link>
            </div>
          </div>
        )
      })}
    </div>
  )
}
