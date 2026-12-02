import { useQuery } from '@tanstack/react-query'
import { BedDouble, Settings2 } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { Empty, PageHeader } from '../../components/ui'
import { api, money } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { Ward } from '../../lib/ipd'

const tone = {
  available: 'border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100',
  occupied: 'border-red-300 bg-red-50 text-red-800 hover:bg-red-100',
  maintenance: 'border-slate-300 bg-slate-100 text-slate-500',
}

/** All wards and beds at a glance: green = free (click to admit), red = occupied (click to open). */
export default function BedBoard() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const q = useQuery({ queryKey: ['ipd-board'], queryFn: () => api.get<{ wards: Ward[] }>('/ipd/board').then((r) => r.data), refetchInterval: 30000 })
  const canAdmit = ['hospital_admin', 'receptionist', 'accountant'].includes(user?.role ?? '')
  const wards = q.data?.wards.filter((w) => w.is_active) ?? []

  return (
    <>
      <PageHeader title="Bed Board" subtitle="Green: free · Red: occupied · Grey: maintenance"
        actions={<>
          <Link to="/app/ipd" className="btn-light btn">Admissions</Link>
          {user?.role === 'hospital_admin' && <Link to="/app/ipd/setup" className="btn-light btn"><Settings2 size={16} /> Wards & beds</Link>}
        </>} />
      {q.isSuccess && wards.length === 0 && (
        <div className="card"><Empty>No wards yet. {user?.role === 'hospital_admin' ? <Link to="/app/ipd/setup" className="font-medium text-brand-700 underline">Add wards and beds</Link> : 'Ask the admin to add wards and beds.'}</Empty></div>
      )}
      <div className="space-y-4">
        {wards.map((w) => {
          const occ = w.beds.filter((b) => b.status === 'occupied').length
          return (
            <div key={w.id} className="card p-4">
              <div className="mb-3 flex items-baseline justify-between">
                <h3 className="font-semibold">{w.name} <span className="text-xs font-normal text-slate-500">{['icu', 'ccu'].includes(w.type) ? w.type.toUpperCase() : w.type.replace('_', '-').replace(/^./, (c) => c.toUpperCase())}</span></h3>
                <span className="text-xs text-slate-500">{occ} / {w.beds.length} occupied</span>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-6">
                {w.beds.map((b) => {
                  const a = b.current_admission
                  const click = b.status === 'occupied' && a ? () => navigate(`/app/ipd/${a.id}`)
                    : b.status === 'available' && canAdmit ? () => navigate(`/app/ipd?admit=${b.id}`) : undefined
                  return (
                    <button key={b.id} onClick={click} disabled={!click}
                      className={`min-h-[84px] rounded-md border p-2 text-left text-xs transition ${tone[b.status]} disabled:cursor-default`}>
                      <div className="flex items-center justify-between font-semibold"><span className="flex items-center gap-1"><BedDouble size={14} /> {b.bed_no}</span><span className="font-normal">{money(b.daily_rate)}</span></div>
                      {a ? (
                        <div className="mt-1">
                          <div className="truncate font-medium">{a.patient.name}</div>
                          <div className="truncate opacity-80">{a.patient.mr_no} · {a.doctor?.name ?? ''}</div>
                          <div className="opacity-70">since {a.admitted_at.slice(0, 10)}</div>
                        </div>
                      ) : <div className="mt-2 capitalize">{b.status === 'available' ? (canAdmit ? 'Free — admit' : 'Free') : b.status}</div>}
                    </button>
                  )
                })}
              </div>
              {w.beds.length === 0 && <p className="text-sm text-slate-500">No beds in this ward.</p>}
            </div>
          )
        })}
      </div>
    </>
  )
}
