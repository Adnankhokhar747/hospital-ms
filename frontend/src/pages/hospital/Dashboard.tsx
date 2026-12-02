import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { PageHeader, Stat, UsageBar } from '../../components/ui'
import { api, money } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { Usage } from '../../lib/types'

type Dash = {
  usage: Usage
  today: { tokens: number; waiting: number; completed: number; cancelled: number; new_patients: number; collection: number; lab_orders: number; lab_pending: number }
  last_7_days: { date: string; tokens: number; collection: number }[]
}

export default function HospitalDashboard() {
  const { user, hasModule } = useAuth()
  const { data } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dash>('/dashboard').then((r) => r.data), refetchInterval: 30000 })
  const max = Math.max(1, ...(data?.last_7_days.map((d) => d.collection) ?? [1]))

  return (
    <>
      <PageHeader
        title={`Welcome, ${user?.name}`}
        subtitle={new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
        actions={hasModule('opd') && <Link to="/app/token" className="btn-primary btn">+ New Token</Link>}
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Tokens today" value={data?.today.tokens ?? '—'} hint={`${data?.today.completed ?? 0} completed · ${data?.today.cancelled ?? 0} cancelled`} />
        <Stat label="Waiting now" value={data?.today.waiting ?? '—'} />
        <Stat label="New patients" value={data?.today.new_patients ?? '—'} />
        <Stat label="Cash collected" value={`Rs ${money(data?.today.collection)}`} />
        {hasModule('laboratory') && (
          <>
            <Stat label="Lab orders today" value={data?.today.lab_orders ?? '—'} />
            <Stat label="Lab reports pending" value={<Link to="/app/lab" className="hover:text-brand-700">{data?.today.lab_pending ?? '—'}</Link>} hint="Not yet verified (all days)" />
          </>
        )}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <div className="card p-4 lg:col-span-2">
          <h2 className="mb-4 text-sm font-semibold">Last 7 days collection</h2>
          <div className="flex h-44 items-end gap-3">
            {data?.last_7_days.map((d) => (
              <div key={d.date} className="flex flex-1 flex-col items-center gap-1" title={`Rs ${money(d.collection)} · ${d.tokens} tokens`}>
                <div className="text-[10px] text-slate-500">{money(d.collection)}</div>
                <div className="w-full max-w-10 rounded-t bg-brand-500" style={{ height: `${(d.collection / max) * 130 + 2}px` }} />
                <div className="text-[11px] text-slate-500">{d.date.slice(5)}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="card space-y-4 p-4">
          <h2 className="text-sm font-semibold">Plan usage</h2>
          {data && (
            <>
              <UsageBar label="Doctors" {...data.usage.doctors} />
              <UsageBar label="Patients" {...data.usage.patients} />
              <UsageBar label="Employees" {...data.usage.employees} />
              <UsageBar label="User logins" {...data.usage.users} />
            </>
          )}
          {user?.hospital?.subscription_expires_at && (
            <p className="text-xs text-slate-500">Subscription valid till {user.hospital.subscription_expires_at}</p>
          )}
        </div>
      </div>
    </>
  )
}
