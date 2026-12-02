import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { Empty, PageHeader } from '../../components/ui'
import { api, today, type Paginated } from '../../lib/api'

type Log = { id: number; action: string; subject: string | null; data: Record<string, unknown> | null; created_at: string; user: { id: number; name: string; role: string } | null }
type Res = { logs: Paginated<Log>; users: { id: number; name: string; role: string }[]; actions: string[] }

const weekAgo = () => { const d = new Date(); d.setDate(d.getDate() - 6); return d.toLocaleDateString('en-CA') }

const LABEL: Record<string, string> = {
  'auth.login': 'Logged in', 'auth.failed_login': 'Wrong password', 'auth.password_changed': 'Changed password',
  'visit.created': 'Token booked', 'visit.cancelled': 'Token cancelled', 'patient.created': 'Patient registered', 'patient.updated': 'Patient edited',
  'patient.payment': 'Payment received', 'lab_order.created': 'Lab order', 'lab_order.cancelled': 'Lab order cancelled', 'lab_order.payment': 'Lab payment',
  'pharmacy_sale.created': 'Medicine sale', 'pharmacy_return.created': 'Medicine return', 'prescription.saved': 'Prescription saved',
  'admission.created': 'Patient admitted', 'admission.discharged': 'Patient discharged', 'admission.payment': 'IPD deposit', 'admission.transfer': 'Bed shifted',
  'admission.cancelled': 'Admission cancelled', 'admission.charge_removed': 'IPD charge removed', 'panel.payment': 'Panel payment', 'settings.updated': 'Settings changed',
}

/** Who did what and when — hospital admin only. */
export default function ActivityLog() {
  const [from, setFrom] = useState(weekAgo())
  const [to, setTo] = useState(today())
  const [userId, setUserId] = useState('')
  const [action, setAction] = useState('')
  const [page, setPage] = useState(1)
  const q = useQuery({
    queryKey: ['activity', from, to, userId, action, page],
    queryFn: () => api.get<Res>('/activity', { params: { from, to, user_id: userId || undefined, action: action || undefined, page } }).then((r) => r.data),
  })
  const logs = q.data?.logs

  const details = (l: Log) => {
    if (!l.data) return ''
    return Object.entries(l.data).filter(([k]) => k !== 'agent').map(([k, v]) => `${k}: ${typeof v === 'object' ? JSON.stringify(v) : String(v)}`).join(' · ')
  }

  return (
    <>
      <PageHeader title="Activity Log" subtitle="Logins, money entries, cancellations and changes by every user" />
      <div className="mb-3 flex flex-wrap gap-2">
        <input type="date" className="input w-auto" value={from} onChange={(e) => { setFrom(e.target.value); setPage(1) }} aria-label="From" />
        <input type="date" className="input w-auto" value={to} onChange={(e) => { setTo(e.target.value); setPage(1) }} aria-label="To" />
        <select className="input w-auto" value={userId} onChange={(e) => { setUserId(e.target.value); setPage(1) }}>
          <option value="">All users</option>
          {q.data?.users.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.role.replace('_', ' ')})</option>)}
        </select>
        <select className="input w-auto" value={action} onChange={(e) => { setAction(e.target.value); setPage(1) }}>
          <option value="">All actions</option>
          {q.data?.actions.map((a) => <option key={a} value={a}>{a.replace('_', ' ')}</option>)}
        </select>
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead><tr><th>When</th><th>User</th><th>Action</th><th>Record</th><th>Details</th></tr></thead>
          <tbody>
            {logs?.data.map((l) => (
              <tr key={l.id} className={l.action === 'auth.failed_login' || l.action.endsWith('cancelled') || l.action.endsWith('removed') ? 'bg-red-50/50' : ''}>
                <td className="whitespace-nowrap text-xs">{new Date(l.created_at).toLocaleString('en-GB', { dateStyle: 'short', timeStyle: 'medium' })}</td>
                <td className="text-sm">{l.user?.name ?? '—'}<div className="text-[11px] capitalize text-slate-500">{l.user?.role.replace('_', ' ')}</div></td>
                <td className="text-sm font-medium">{LABEL[l.action] ?? l.action}</td>
                <td className="whitespace-nowrap text-xs text-slate-600">{l.subject ?? ''}</td>
                <td className="max-w-md truncate text-xs text-slate-600" title={details(l)}>{details(l)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {logs && logs.data.length === 0 && <Empty>No activity in this period.</Empty>}
        {logs && logs.last_page > 1 && (
          <div className="flex items-center justify-between border-t border-slate-200 p-3 text-sm">
            <span>{logs.total} entries · page {logs.current_page} of {logs.last_page}</span>
            <div className="flex gap-2">
              <button className="btn-light btn px-2 py-1" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <button className="btn-light btn px-2 py-1" disabled={page >= logs.last_page} onClick={() => setPage(page + 1)}>Next</button>
            </div>
          </div>
        )}
      </div>
    </>
  )
}
