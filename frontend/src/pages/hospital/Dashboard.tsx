import { useQuery } from '@tanstack/react-query'
import { lazy, Suspense } from 'react'
import { Link } from 'react-router'
import { PageHeader, Stat, UsageBar } from '../../components/ui'
import { api, money } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { Usage } from '../../lib/types'

const DashboardCharts = lazy(() => import('../../components/DashboardCharts'))

type Dash = {
  usage: Usage
  today: { tokens: number; waiting: number; completed: number; cancelled: number; new_patients: number; collection: number; lab_orders: number; lab_pending: number; admitted?: number; beds_free?: number; rx_today?: number }
  last_7_days: { date: string; tokens: number; collection: number }[]
}

export default function HospitalDashboard() {
  const { user, hasModule } = useAuth()
  const { data } = useQuery({ queryKey: ['dashboard'], queryFn: () => api.get<Dash>('/dashboard').then((r) => r.data), refetchInterval: 30000 })
  const ph = useQuery({
    queryKey: ['pharmacy-dashboard'],
    queryFn: () => api.get<{ sales_count: number; sales: number; profit: number; low_stock: number; expiring_30: number; expired: number }>('/pharmacy/dashboard').then((r) => r.data),
    enabled: hasModule('pharmacy'), refetchInterval: 60000,
  })
  const hr = useQuery({
    queryKey: ['hrm-dashboard'],
    queryFn: () => api.get<{ employees: number; present: number; late: number; absent: number; on_leave: number; not_marked: number; pending_leaves: number; unpaid_salaries: number; monthly_salary_bill: number }>('/hrm/dashboard').then((r) => r.data),
    enabled: hasModule('hrm'), refetchInterval: 60000,
  })
  const fin = useQuery({
    queryKey: ['profit-loss', 'dashboard'],
    queryFn: () => api.get<{ income: { total: number }; net_profit: number; operating_expenses: { by_category: Record<string, number> } }>('/finance/profit-loss').then((r) => r.data),
    enabled: hasModule('finance'),
  })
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
        {hasModule('ipd') && (
          <Stat label="Admitted (IPD)" value={<Link to="/app/ipd" className="hover:text-brand-700">{data?.today.admitted ?? '—'}</Link>}
            hint={<Link to="/app/ipd/beds" className="hover:text-brand-700">{data?.today.beds_free ?? 0} beds free</Link>} />
        )}
        {hasModule('opd') && data?.today.rx_today !== undefined && (
          <Stat label="Prescriptions today" value={data.today.rx_today} />
        )}
        {fin.data && (
          <Stat label="This month profit / loss" value={<Link to="/app/finance/profit-loss" className={fin.data.net_profit >= 0 ? 'text-emerald-600' : 'text-red-600'}>Rs {money(fin.data.net_profit)}</Link>}
            hint={`Income Rs ${money(fin.data.income.total)} · expenses Rs ${money(Object.values(fin.data.operating_expenses.by_category).reduce((a, b) => a + b, 0))}`} />
        )}
        {hr.data && (
          <>
            <Stat label="Staff present today" value={<Link to="/app/hrm/attendance" className="hover:text-brand-700">{hr.data.present} / {hr.data.employees}</Link>}
              hint={`${hr.data.late} late · ${hr.data.absent} absent · ${hr.data.on_leave} on leave · ${hr.data.not_marked} not marked`} />
            <Stat label="Leave requests pending" value={<Link to="/app/hrm/leaves" className={hr.data.pending_leaves ? 'text-amber-600' : ''}>{hr.data.pending_leaves}</Link>} />
            <Stat label="Salaries unpaid" value={<Link to="/app/hrm/payroll">Rs {money(hr.data.unpaid_salaries)}</Link>} hint={`Monthly salary bill Rs ${money(hr.data.monthly_salary_bill)}`} />
          </>
        )}
        {ph.data && (
          <>
            <Stat label="Medicine sales today" value={`Rs ${money(ph.data.sales)}`} hint={`${ph.data.sales_count} bills · profit Rs ${money(ph.data.profit)}`} />
            <Stat label="Low stock items" value={<Link to="/app/pharmacy/medicines" className={ph.data.low_stock ? 'text-red-600' : ''}>{ph.data.low_stock}</Link>} hint="At or below reorder level" />
            <Stat label="Expiring in 30 days" value={<Link to="/app/pharmacy/reports" className={ph.data.expiring_30 ? 'text-amber-600' : ''}>{ph.data.expiring_30}</Link>} hint={`${ph.data.expired} expired batches in stock`} />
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
      {(user?.role === 'hospital_admin' || user?.role === 'accountant') && (
        <Suspense fallback={<div className="card mt-6 p-6 text-sm text-slate-500">Loading charts…</div>}>
          <DashboardCharts hasModule={hasModule} />
        </Suspense>
      )}
    </>
  )
}
