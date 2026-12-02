import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FilePenLine, FileText, Monitor, Printer } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { TokenSlip } from '../../components/TokenSlip'
import { Badge, Empty, PageHeader } from '../../components/ui'
import { api, errorMessage, money, today } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { Doctor, Visit } from '../../lib/types'

export default function Queue() {
  const { user } = useAuth()
  const qc = useQueryClient()
  const [date, setDate] = useState(today())
  const [doctorId, setDoctorId] = useState('')
  const [status, setStatus] = useState('')
  const [slip, setSlip] = useState<Visit | null>(null)

  const doctors = useQuery({ queryKey: ['doctors-all'], queryFn: () => api.get<Doctor[]>('/doctors', { params: { active: 1 } }).then((r) => r.data) })
  const visits = useQuery({
    queryKey: ['visits', date, doctorId, status],
    queryFn: () => api.get<Visit[]>('/visits', { params: { date, doctor_id: doctorId || undefined, status: status || undefined } }).then((r) => r.data),
    refetchInterval: 15000,
  })

  const setVisitStatus = useMutation({
    mutationFn: ({ id, status, reason }: { id: number; status: string; reason?: string }) => api.patch(`/visits/${id}/status`, { status, reason }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['visits'] })
      qc.invalidateQueries({ queryKey: ['dashboard'] })
    },
    onError: (e) => alert(errorMessage(e)),
  })

  const canCancel = ['hospital_admin', 'accountant', 'receptionist'].includes(user?.role ?? '')
  const canPrescribe = ['hospital_admin', 'doctor'].includes(user?.role ?? '')
  const rows = visits.data ?? []
  const active = rows.filter((v) => v.status !== 'cancelled')

  return (
    <>
      <PageHeader
        title="Tokens"
        subtitle={`${active.length} tokens · Rs ${money(active.reduce((s, v) => s + Number(v.paid_amount), 0))} received`}
        actions={
          <Link to="/app/queue-board" target="_blank" className="btn-light btn">
            <Monitor size={16} /> TV queue screen
          </Link>
        }
      />
      <div className="mb-4 flex flex-wrap gap-2">
        <input type="date" className="input w-auto" value={date} onChange={(e) => setDate(e.target.value)} />
        <select className="input w-auto" value={doctorId} onChange={(e) => setDoctorId(e.target.value)}>
          <option value="">All doctors</option>
          {doctors.data?.filter((d) => d.type === 'internal').map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select className="input w-auto" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">All status</option>
          <option value="waiting">Waiting</option><option value="in_progress">In progress</option>
          <option value="completed">Completed</option><option value="cancelled">Cancelled</option>
        </select>
      </div>

      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Token</th><th>Patient</th><th>Doctor</th><th>Type</th><th>Ref by</th>
              <th className="text-right">Net</th><th className="text-right">Paid</th><th>Status</th><th />
            </tr>
          </thead>
          <tbody>
            {rows.map((v) => (
              <tr key={v.id} className={v.status === 'cancelled' ? 'opacity-50' : ''}>
                <td className="text-lg font-semibold">#{v.token_no}</td>
                <td>
                  <Link to={`/app/patients/${v.patient.id}`} className="font-medium hover:text-brand-700">{v.patient.name}</Link>
                  <div className="text-xs text-slate-500">{v.patient.mr_no} · {v.patient.phone}</div>
                  {v.panel && <div className="text-[11px] font-medium text-violet-700">Panel: {v.panel.name}</div>}
                </td>
                <td>{v.doctor.name}</td>
                <td><Badge value={v.visit_type} /></td>
                <td className="text-xs">{v.referred_by?.name ?? '—'}</td>
                <td className="text-right">{money(v.net_amount)}</td>
                <td className="text-right">{money(v.paid_amount)}</td>
                <td><Badge value={v.status} /></td>
                <td className="whitespace-nowrap text-right">
                  {v.status !== 'cancelled' && canPrescribe && (
                    <Link to={`/app/visits/${v.id}/consult`} className={`btn px-2 py-1 text-xs ${v.has_prescription ? 'btn-light' : 'btn-primary'}`} title="Write prescription">
                      <FilePenLine size={13} /> {v.has_prescription ? 'Rx' : 'Prescribe'}
                    </Link>
                  )}
                  {v.has_prescription && !canPrescribe && (
                    <Link to={`/app/visits/${v.id}/consult`} className="btn-light btn px-2 py-1 text-xs" title="View / print prescription"><FileText size={13} /> Rx</Link>
                  )}
                  {v.status === 'waiting' && (
                    <button className="btn-light btn px-2 py-1 text-xs" onClick={() => setVisitStatus.mutate({ id: v.id, status: 'in_progress' })}>Call in</button>
                  )}
                  {v.status === 'in_progress' && (
                    <button className="btn-primary btn px-2 py-1 text-xs" onClick={() => setVisitStatus.mutate({ id: v.id, status: 'completed' })}>Done</button>
                  )}
                  {v.status !== 'cancelled' && canCancel && (
                    <button
                      className="btn px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                      onClick={() => {
                        const reason = prompt(`Cancel token #${v.token_no}? Paid amount Rs ${money(v.paid_amount)} will be refunded.\nReason:`)
                        if (reason !== null) setVisitStatus.mutate({ id: v.id, status: 'cancelled', reason })
                      }}
                    >
                      Cancel
                    </button>
                  )}
                  <button className="btn px-2 py-1 text-slate-500 hover:bg-slate-100" title="Reprint" onClick={() => setSlip(v)}>
                    <Printer size={14} />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {visits.isSuccess && rows.length === 0 && <Empty>No tokens for this day.</Empty>}
      </div>
      {slip && <TokenSlip visit={slip} onClose={() => setSlip(null)} />}
    </>
  )
}
