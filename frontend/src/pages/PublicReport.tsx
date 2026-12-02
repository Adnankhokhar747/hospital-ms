import { useQuery } from '@tanstack/react-query'
import { Activity, Printer } from 'lucide-react'
import type { ReactNode } from 'react'
import { useParams } from 'react-router'
import { api } from '../lib/api'

type PublicReport = {
  hospital: { name: string; address: string | null; phone: string | null }
  order: { order_no: string; order_date: string; patient: { mr_no: string; name: string; age: number | null; gender: string | null } | null; referred_by: string | null }
  items: {
    test_name: string; category: string; sample_type: string | null; remarks: string | null; notes: string | null
    verified_by: string | null; verified_at: string | null
    results: { parameter_name: string; value: string | null; unit: string | null; normal_range: string | null; flag: string | null }[]
  }[]
  pending: string[]
}

/** Patient's lab report opened from the QR code — no login, always light, phone friendly. */
export default function PublicReportPage() {
  const { token } = useParams()
  const q = useQuery({
    queryKey: ['public-report', token],
    queryFn: () => api.get<PublicReport>(`/public/lab-report/${token}`).then((r) => r.data),
    retry: false,
  })

  if (q.isLoading) return <Shell><p className="py-16 text-center text-slate-500">Loading report…</p></Shell>
  if (q.isError || !q.data) {
    return (
      <Shell>
        <div className="py-16 text-center">
          <p className="text-lg font-semibold">Report not found</p>
          <p className="mt-1 text-sm text-slate-500">The link may be wrong, or the order was cancelled. Please contact the laboratory.</p>
        </div>
      </Shell>
    )
  }
  const { hospital: h, order: o, items, pending } = q.data

  return (
    <Shell>
      <div className="paper rounded-lg border border-slate-200 bg-white p-4 text-[13px] text-black shadow-sm sm:p-6">
        <div className="border-b-2 border-black pb-2 text-center">
          <div className="text-lg font-bold sm:text-xl">{h.name}</div>
          <div className="text-xs">{[h.address, h.phone && `Ph: ${h.phone}`].filter(Boolean).join(' · ')}</div>
          <div className="mt-1 text-sm font-semibold tracking-wide">LABORATORY REPORT</div>
        </div>
        <div className="grid grid-cols-1 gap-x-6 gap-y-0.5 border-b border-slate-400 py-2 text-xs sm:grid-cols-2">
          <div><b>Patient:</b> {o.patient?.name}</div>
          <div><b>Order #:</b> {o.order_no}</div>
          <div><b>MR #:</b> {o.patient?.mr_no}</div>
          <div><b>Date:</b> {o.order_date}</div>
          <div><b>Age / Gender:</b> {o.patient?.age ?? '—'} / <span className="capitalize">{o.patient?.gender ?? '—'}</span></div>
          <div><b>Referred by:</b> {o.referred_by ?? 'Self'}</div>
        </div>

        {items.map((item) => (
          <div key={item.test_name} className="mt-4 break-inside-avoid">
            <div className="mb-1 border-b border-slate-300 font-semibold">
              {item.test_name} <span className="text-xs font-normal text-slate-600">({item.category}{item.sample_type ? ` · ${item.sample_type}` : ''})</span>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-[12px]">
                <thead>
                  <tr className="text-left text-slate-600"><th className="py-1 font-medium">Test</th><th className="font-medium">Result</th><th className="font-medium">Unit</th><th className="font-medium">Normal range</th></tr>
                </thead>
                <tbody>
                  {item.results.map((r) => (
                    <tr key={r.parameter_name}>
                      <td className="py-0.5">{r.parameter_name}</td>
                      <td className={r.flag ? 'font-bold' : ''}>{r.value ?? '—'} {r.flag && <span className="whitespace-nowrap">({r.flag === 'H' ? 'High' : 'Low'})</span>}</td>
                      <td>{r.unit}</td>
                      <td>{r.normal_range}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {item.remarks && <div className="mt-1 text-xs"><b>Remarks:</b> {item.remarks}</div>}
            {item.notes && <div className="mt-1 text-[11px] text-slate-600">{item.notes}</div>}
            <div className="mt-1 text-[11px] text-slate-500">Verified by {item.verified_by ?? '—'}{item.verified_at ? ` · ${item.verified_at}` : ''}</div>
          </div>
        ))}
        {items.length === 0 && <div className="py-8 text-center text-slate-500">Your results are not ready yet. Please check again later.</div>}
        {pending.length > 0 && items.length > 0 && <div className="mt-4 text-xs text-slate-600">Still in process: {pending.join(', ')}</div>}
        <div className="mt-6 text-center text-[10px] text-slate-500">Electronically verified report. Please correlate clinically.</div>
      </div>
      {items.length > 0 && (
        <div className="mt-4 text-center print:hidden">
          <button className="btn-primary btn" onClick={() => window.print()}><Printer size={16} /> Print / save as PDF</button>
        </div>
      )}
    </Shell>
  )
}

function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="light-scope min-h-dvh bg-slate-50 px-4 py-6">
      <div className="mx-auto max-w-3xl">
        <div className="mb-4 flex items-center gap-2 text-sm font-semibold text-brand-700 print:hidden"><Activity size={18} /> Online lab report</div>
        {children}
      </div>
    </div>
  )
}
