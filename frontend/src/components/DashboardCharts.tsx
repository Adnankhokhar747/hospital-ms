import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { api, money } from '../lib/api'

type Analytics = {
  from: string; to: string
  income: { month: string; opd: number; ipd: number; laboratory: number; pharmacy: number; total: number }[]
  daily: { date: string; tokens: number; cash: number }[]
  top_doctors: { name: string; specialization: string | null; tokens: number; revenue: number }[]
  top_medicines: { name: string; qty: number; amount: number }[]
  top_tests: { name: string; count: number; amount: number }[]
  visit_mix: { new: number; followup: number }
}

/** Fixed order — a department keeps its colour even when another is switched off. */
const DEPTS = [
  { key: 'opd', label: 'OPD', color: 'var(--chart-1)', module: 'opd' },
  { key: 'ipd', label: 'IPD', color: 'var(--chart-2)', module: 'ipd' },
  { key: 'laboratory', label: 'Laboratory', color: 'var(--chart-3)', module: 'laboratory' },
  { key: 'pharmacy', label: 'Pharmacy', color: 'var(--chart-4)', module: 'pharmacy' },
] as const

const AXIS = { fontSize: 11, fill: 'var(--color-slate-500)' }
const GRID = 'var(--color-slate-200)'
const monthLabel = (m: string) => new Date(`${m}-01`).toLocaleDateString('en-GB', { month: 'short', year: '2-digit' })
const dayLabel = (d: string) => new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const short = (v: number) => (Math.abs(v) >= 100000 ? `${+(v / 100000).toFixed(1)}L` : Math.abs(v) >= 1000 ? `${+(v / 1000).toFixed(1)}k` : String(v))
const tipStyle = { background: 'var(--color-white)', border: '1px solid var(--color-slate-200)', borderRadius: 8, fontSize: 12, color: 'var(--color-slate-800)' }

const monthStart = () => { const d = new Date(); d.setDate(1); return d.toLocaleDateString('en-CA') }

export default function DashboardCharts({ hasModule }: { hasModule: (m: string) => boolean }) {
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(new Date().toLocaleDateString('en-CA'))
  const q = useQuery({
    queryKey: ['analytics', from, to],
    queryFn: () => api.get<Analytics>('/dashboard/analytics', { params: { from, to } }).then((r) => r.data),
    refetchInterval: 120000,
  })
  const a = q.data
  const depts = DEPTS.filter((d) => hasModule(d.module))
  if (!a) return <div className="card mt-6 p-6 text-sm text-slate-500">Loading charts…</div>

  const thisMonth = a.income[a.income.length - 1]
  const lastMonth = a.income[a.income.length - 2]
  const change = lastMonth?.total ? ((thisMonth.total - lastMonth.total) / lastMonth.total) * 100 : null
  const mixTotal = a.visit_mix.new + a.visit_mix.followup

  return (
    <div className="mt-6 space-y-4">
      <div className="grid gap-4 lg:grid-cols-3">
        <div className="card p-4 lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <h2 className="text-sm font-semibold">Income by department — last {a.income.length} months</h2>
            <span className="text-xs text-slate-500">
              This month Rs {money(thisMonth?.total)}
              {change !== null && <> · <span className={change >= 0 ? 'text-emerald-700' : 'text-red-700'}>{change >= 0 ? '▲' : '▼'} {Math.abs(change).toFixed(0)}%</span> vs last month</>}
            </span>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={a.income} margin={{ top: 4, right: 4, left: 0, bottom: 0 }} barCategoryGap="28%">
                <CartesianGrid vertical={false} stroke={GRID} strokeWidth={1} />
                <XAxis dataKey="month" tickFormatter={monthLabel} tick={AXIS} axisLine={false} tickLine={false} />
                <YAxis tickFormatter={short} tick={AXIS} axisLine={false} tickLine={false} width={44} />
                <Tooltip cursor={{ fill: 'var(--color-slate-100)' }} contentStyle={tipStyle} labelFormatter={(m) => monthLabel(String(m))}
                  formatter={(v, name) => [`Rs ${money(Number(v))}`, name]} />
                <Legend itemSorter={null} iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: 'var(--color-slate-600)' }} />
                {depts.map((d, i) => (
                  <Bar key={d.key} dataKey={d.key} name={d.label} stackId="inc" fill={d.color} stroke="var(--color-white)" strokeWidth={2}
                    radius={i === depts.length - 1 ? [4, 4, 0, 0] : 0} maxBarSize={44} />
                ))}
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card p-4">
          <h2 className="mb-3 text-sm font-semibold">Patients this period</h2>
          <div className="text-3xl font-semibold text-slate-900">{mixTotal}</div>
          <div className="text-xs text-slate-500">OPD tokens {dayLabel(a.from)} – {dayLabel(a.to)}</div>
          {mixTotal > 0 && (
            <>
              <div className="mt-4 flex h-3 gap-0.5 overflow-hidden rounded">
                <div style={{ width: `${(a.visit_mix.new / mixTotal) * 100}%`, background: 'var(--chart-1)' }} title={`New ${a.visit_mix.new}`} />
                <div style={{ width: `${(a.visit_mix.followup / mixTotal) * 100}%`, background: 'var(--chart-3)' }} title={`Follow-up ${a.visit_mix.followup}`} />
              </div>
              <div className="mt-2 flex justify-between text-xs text-slate-600">
                <span><span className="mr-1 inline-block size-2 rounded-full" style={{ background: 'var(--chart-1)' }} />New {a.visit_mix.new} ({Math.round((a.visit_mix.new / mixTotal) * 100)}%)</span>
                <span><span className="mr-1 inline-block size-2 rounded-full" style={{ background: 'var(--chart-3)' }} />Follow-up {a.visit_mix.followup}</span>
              </div>
            </>
          )}
          <div className="mt-5 flex flex-wrap gap-2">
            <input type="date" className="input w-auto py-1 text-xs" value={from} max={to} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
            <input type="date" className="input w-auto py-1 text-xs" value={to} min={from} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          </div>
          <p className="mt-1 text-[11px] text-slate-500">Period for this card and the top lists below.</p>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <DailyChart title="Patients per day — last 30 days" data={a.daily} dataKey="tokens" color="var(--chart-1)" fmt={(v) => `${v} patients`} />
        <DailyChart title="Cash collected per day — last 30 days" data={a.daily} dataKey="cash" color="var(--chart-3)" fmt={(v) => `Rs ${money(v)}`} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <TopList title="Top doctors" rows={a.top_doctors.map((d) => ({ name: d.name, sub: d.specialization, value: d.tokens, note: `${d.tokens} pts · Rs ${money(d.revenue)}` }))} />
        {hasModule('pharmacy') && <TopList title="Top medicines" rows={a.top_medicines.map((m) => ({ name: m.name, value: m.qty, note: `${m.qty} qty · Rs ${money(m.amount)}` }))} />}
        {hasModule('laboratory') && <TopList title="Top lab tests" rows={a.top_tests.map((t) => ({ name: t.name, value: t.count, note: `${t.count} · Rs ${money(t.amount)}` }))} />}
      </div>
    </div>
  )
}

function DailyChart({ title, data, dataKey, color, fmt }: { title: string; data: Analytics['daily']; dataKey: 'tokens' | 'cash'; color: string; fmt: (v: number) => string }) {
  return (
    <div className="card p-4">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      <div className="h-48">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid vertical={false} stroke={GRID} strokeWidth={1} />
            <XAxis dataKey="date" tickFormatter={dayLabel} tick={AXIS} axisLine={false} tickLine={false} interval="preserveStartEnd" minTickGap={24} />
            <YAxis tickFormatter={short} tick={AXIS} axisLine={false} tickLine={false} width={40} allowDecimals={false} />
            <Tooltip contentStyle={tipStyle} cursor={{ stroke: 'var(--color-slate-400)', strokeDasharray: '3 3' }}
              labelFormatter={(d) => new Date(String(d)).toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' })}
              formatter={(v) => [fmt(Number(v)), '']} separator="" />
            <Line type="linear" dataKey={dataKey} stroke={color} strokeWidth={2} dot={false}
              activeDot={{ r: 4, stroke: 'var(--color-white)', strokeWidth: 2 }} />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  )
}

function TopList({ title, rows }: { title: string; rows: { name: string; sub?: string | null; value: number; note: string }[] }) {
  const max = Math.max(1, ...rows.map((r) => r.value))
  return (
    <div className="card p-4">
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {rows.length === 0 && <p className="text-sm text-slate-500">Nothing in this period.</p>}
      <ul className="space-y-2.5">
        {rows.map((r, i) => (
          <li key={`${r.name}-${i}`} title={r.note}>
            <div className="flex items-baseline justify-between gap-2 text-sm">
              <span className="truncate">{r.name}{r.sub && <span className="ml-1 text-xs text-slate-500">{r.sub}</span>}</span>
              <span className="shrink-0 text-xs text-slate-600">{r.note}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-slate-100">
              <div className="h-1.5 rounded-full" style={{ width: `${(r.value / max) * 100}%`, background: 'var(--chart-1)' }} />
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}
