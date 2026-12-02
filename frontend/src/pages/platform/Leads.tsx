import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Building2, ExternalLink, Mail, MessageCircle, Phone, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router'
import { Alert, Empty, Field, Modal, PageHeader } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import type { Lead } from '../../lib/types'

type Res = {
  inquiries: { data: Lead[]; current_page: number; last_page: number; total: number }
  counts: Record<string, number>
  statuses: Record<string, string>
}
type Meta = { modules: { key: string; label: string }[] }

const TONE: Record<string, string> = {
  new: 'bg-sky-100 text-sky-700', contacted: 'bg-amber-100 text-amber-700', demo: 'bg-violet-100 text-violet-700',
  converted: 'bg-emerald-100 text-emerald-700', closed: 'bg-slate-100 text-slate-600',
}
const SIZE: Record<string, string> = { clinic: 'Clinic', small: 'Small hospital', medium: 'Medium hospital', large: 'Large hospital' }
const DEPLOY: Record<string, string> = { cloud: 'Online (cloud)', offline: 'Offline (LAN)', not_sure: 'Not sure' }
const wa = (p: string) => `https://wa.me/${p.replace(/[^0-9]/g, '').replace(/^0/, '92')}`
const when = (d: string) => new Date(d).toLocaleString('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

export default function Leads() {
  const [status, setStatus] = useState('')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)
  const [open, setOpen] = useState<Lead | null>(null)

  const res = useQuery({
    queryKey: ['leads', status, search, page],
    queryFn: () => api.get<Res>('/platform/inquiries', { params: { status, search, page } }).then((r) => r.data),
  })
  const meta = useQuery({ queryKey: ['platform-meta'], queryFn: () => api.get<Meta>('/platform/meta').then((r) => r.data) })
  const statuses = res.data?.statuses ?? {}
  const counts = res.data?.counts ?? {}
  const total = Object.values(counts).reduce((a, b) => a + Number(b), 0)
  const label = (k: string) => meta.data?.modules.find((m) => m.key === k)?.label ?? k

  return (
    <>
      <PageHeader title="Leads" subtitle="Demo requests from the website. Call them, keep notes, and turn them into customers." actions={
        <a href="/" target="_blank" rel="noopener noreferrer" className="btn btn-light"><ExternalLink size={16} /> View website</a>
      } />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        {[['', `All (${total})`], ...Object.entries(statuses).map(([k, l]) => [k, `${l} (${counts[k] ?? 0})`])].map(([k, l]) => (
          <button key={k} onClick={() => { setStatus(k); setPage(1) }}
            className={`rounded-full border px-3 py-1 text-sm ${status === k ? 'border-brand-600 bg-brand-600 text-white' : 'border-slate-300 bg-white text-slate-600 hover:bg-slate-50'}`}>
            {l}
          </button>
        ))}
        <input className="input ml-auto max-w-xs" placeholder="Search name, hospital, phone, city…" value={search} onChange={(e) => { setSearch(e.target.value); setPage(1) }} />
      </div>

      <div className="card overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-left text-xs text-slate-500 uppercase">
            <tr><th className="px-4 py-2">Received</th><th className="px-4 py-2">Hospital</th><th className="px-4 py-2">Contact</th><th className="px-4 py-2">Wants</th><th className="px-4 py-2">Status</th><th /></tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {res.data?.inquiries.data.map((l) => (
              <tr key={l.id} className="cursor-pointer hover:bg-slate-50" onClick={() => setOpen(l)}>
                <td className="px-4 py-3 whitespace-nowrap text-slate-500">{when(l.created_at)}</td>
                <td className="px-4 py-3"><div className="font-medium text-slate-900">{l.hospital_name}</div><div className="text-xs text-slate-500">{[l.city, l.size && SIZE[l.size]].filter(Boolean).join(' · ')}</div></td>
                <td className="px-4 py-3"><div>{l.name}</div><div className="text-xs text-slate-500">{l.phone}</div></td>
                <td className="px-4 py-3 text-xs text-slate-600">{l.deployment && DEPLOY[l.deployment]}{l.modules?.length ? ` · ${l.modules.length} module(s)` : ''}</td>
                <td className="px-4 py-3"><span className={`rounded-full px-2 py-0.5 text-xs font-medium ${TONE[l.status]}`}>{statuses[l.status] ?? l.status}</span></td>
                <td className="px-4 py-3 text-right whitespace-nowrap">
                  {l.hospital && <span className="text-xs text-emerald-700">{l.hospital.code}</span>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {res.data?.inquiries.data.length === 0 && <Empty>No demo requests yet. They appear here when someone fills the form on the website.</Empty>}
      </div>
      {res.data && res.data.inquiries.last_page > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-sm">
          <button className="btn btn-light" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
          <span>Page {page} of {res.data.inquiries.last_page}</span>
          <button className="btn btn-light" disabled={page >= res.data.inquiries.last_page} onClick={() => setPage(page + 1)}>Next</button>
        </div>
      )}

      {open && <LeadModal lead={open} statuses={statuses} label={label} onClose={() => setOpen(null)} />}
    </>
  )
}

function LeadModal({ lead, statuses, label, onClose }: { lead: Lead; statuses: Record<string, string>; label: (k: string) => string; onClose: () => void }) {
  const qc = useQueryClient()
  const [status, setStatus] = useState(lead.status)
  const [notes, setNotes] = useState(lead.notes ?? '')
  const [error, setError] = useState('')
  const refresh = () => { qc.invalidateQueries({ queryKey: ['leads'] }); qc.invalidateQueries({ queryKey: ['leads-pending'] }) }

  const save = useMutation({
    mutationFn: () => api.patch(`/platform/inquiries/${lead.id}`, { status, notes: notes || null }),
    onSuccess: () => { refresh(); onClose() },
    onError: (e) => setError(errorMessage(e)),
  })
  const remove = useMutation({
    mutationFn: () => api.delete(`/platform/inquiries/${lead.id}`),
    onSuccess: () => { refresh(); onClose() },
    onError: (e) => setError(errorMessage(e)),
  })

  return (
    <Modal open title={lead.hospital_name} onClose={onClose} wide>
      <Alert>{error}</Alert>
      <div className="grid gap-4 text-sm sm:grid-cols-2">
        <div className="space-y-1.5">
          <div className="font-medium text-slate-900">{lead.name}</div>
          <a href={`tel:${lead.phone.replace(/[^0-9+]/g, '')}`} className="flex items-center gap-2 text-brand-700"><Phone size={15} /> {lead.phone}</a>
          <a href={wa(lead.phone)} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 text-brand-700"><MessageCircle size={15} /> WhatsApp</a>
          {lead.email && <a href={`mailto:${lead.email}`} className="flex items-center gap-2 break-all text-brand-700"><Mail size={15} /> {lead.email}</a>}
        </div>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-slate-600">
          <dt className="text-slate-500">City</dt><dd>{lead.city || '—'}</dd>
          <dt className="text-slate-500">Size</dt><dd>{(lead.size && SIZE[lead.size]) || '—'}</dd>
          <dt className="text-slate-500">Wants</dt><dd>{(lead.deployment && DEPLOY[lead.deployment]) || '—'}</dd>
          <dt className="text-slate-500">Received</dt><dd>{when(lead.created_at)}</dd>
        </dl>
      </div>
      {!!lead.modules?.length && (
        <div className="mt-4 flex flex-wrap gap-1">{lead.modules.map((m) => <span key={m} className="rounded bg-brand-50 px-2 py-0.5 text-xs text-brand-700">{label(m)}</span>)}</div>
      )}
      {lead.message && <p className="mt-4 rounded-md bg-slate-50 p-3 text-sm whitespace-pre-line text-slate-700">{lead.message}</p>}

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        <Field label="Status">
          <select className="input" value={status} onChange={(e) => setStatus(e.target.value as Lead['status'])}>
            {Object.entries(statuses).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
          </select>
        </Field>
        <Field label="Notes (only you see these)" className="sm:col-span-2">
          <textarea className="input" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={5000} placeholder="Called on…, demo fixed for…" />
        </Field>
      </div>

      <div className="mt-5 flex flex-wrap items-center gap-2">
        {lead.hospital
          ? <Link to="/platform/hospitals" className="text-sm text-emerald-700">Customer: {lead.hospital.name} ({lead.hospital.code})</Link>
          : <Link to={`/platform/hospitals?lead=${lead.id}`} className="btn btn-light"><Building2 size={16} /> Create hospital from this lead</Link>}
        <button className="btn btn-light text-red-600" disabled={remove.isPending}
          onClick={() => { if (confirm('Delete this lead permanently?')) remove.mutate() }}><Trash2 size={16} /> Delete</button>
        <button className="btn btn-primary ml-auto" disabled={save.isPending} onClick={() => save.mutate()}>Save</button>
      </div>
    </Modal>
  )
}
