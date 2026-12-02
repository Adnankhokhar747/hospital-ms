import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { Navigate } from 'react-router'
import { api } from '../../lib/api'
import { useAuth } from '../../lib/auth'

type Row = { doctor: { id: number; name: string; room_no: string | null }; current: number | null; waiting: number[] }

/** Full-screen board for a TV in the waiting area. Open it on a logged-in browser. */
export default function QueueBoard() {
  const { user, loading } = useAuth()
  const [now, setNow] = useState(new Date())
  const { data } = useQuery({
    queryKey: ['queue-board'],
    queryFn: () => api.get<Row[]>('/visits/queue').then((r) => r.data),
    refetchInterval: 5000,
    enabled: !!user,
  })

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 1000)
    return () => clearInterval(t)
  }, [])

  if (loading) return null
  if (!user) return <Navigate to="/login" replace />

  return (
    <div className="light-scope min-h-full bg-slate-900 p-6 text-white">
      <div className="mb-6 flex items-center justify-between">
        <h1 className="text-3xl font-bold">{user.hospital?.name}</h1>
        <div className="text-2xl tabular-nums">{now.toLocaleTimeString('en-GB')}</div>
      </div>
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
        {data?.map((r) => (
          <div key={r.doctor.id} className="rounded-xl bg-slate-800 p-5">
            <div className="text-xl font-semibold">{r.doctor.name}</div>
            {r.doctor.room_no && <div className="text-slate-400">Room {r.doctor.room_no}</div>}
            <div className="mt-4 text-sm uppercase tracking-wide text-slate-400">Now serving</div>
            <div className="text-7xl font-bold text-emerald-400">{r.current ?? '—'}</div>
            <div className="mt-4 text-sm uppercase tracking-wide text-slate-400">Next</div>
            <div className="mt-1 flex flex-wrap gap-2">
              {r.waiting.slice(0, 8).map((t) => (
                <span key={t} className="rounded bg-slate-700 px-3 py-1 text-2xl font-semibold">{t}</span>
              ))}
              {r.waiting.length === 0 && <span className="text-slate-500">No one waiting</span>}
            </div>
          </div>
        ))}
        {data?.length === 0 && <div className="text-2xl text-slate-400">No patients in queue.</div>}
      </div>
    </div>
  )
}
