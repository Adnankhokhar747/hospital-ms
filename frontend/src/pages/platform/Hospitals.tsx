import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Download, FileText, KeyRound, Pencil, Plus, Power } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router'
import { Alert, Badge, Empty, Field, Modal, PageHeader, UsageBar } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'
import { cycleLabel, expiryInfo, type Plan } from '../../lib/billing'
import type { Hospital, Lead } from '../../lib/types'

type Meta = { modules: { key: string; label: string }[] }

const emptyForm = {
  name: '', code: '', phone: '', email: '', address: '', subscription_expires_at: '', notes: '',
  modules: ['opd', 'reports'] as string[],
  max_doctors: '5', max_patients: '5000', max_employees: '20', max_users: '5',
  plan_id: '', billing_price: '', billing_months: '1',
  admin_name: '', admin_email: '', admin_password: '', admin_phone: '',
}
type Form = typeof emptyForm

export default function Hospitals() {
  const qc = useQueryClient()
  const [search, setSearch] = useState('')
  const [editing, setEditing] = useState<Hospital | null>(null)
  const [open, setOpen] = useState(false)
  const [licenseFor, setLicenseFor] = useState<Hospital | null>(null)
  // "Create hospital" from a website lead: /platform/hospitals?lead=ID opens the form pre-filled
  const [params, setParams] = useSearchParams()
  const leadId = params.get('lead')
  const lead = useQuery({
    queryKey: ['lead', leadId], enabled: !!leadId,
    queryFn: () => api.get<Lead>(`/platform/inquiries/${leadId}`).then((r) => r.data),
  }).data
  const closeForm = () => { setOpen(false); if (leadId) setParams({}, { replace: true }) }

  const meta = useQuery({ queryKey: ['platform-meta'], queryFn: () => api.get<Meta>('/platform/meta').then((r) => r.data) })
  const list = useQuery({
    queryKey: ['hospitals', search],
    queryFn: () => api.get<Hospital[]>('/platform/hospitals', { params: { search } }).then((r) => r.data),
  })

  const toggle = useMutation({
    mutationFn: (h: Hospital) => api.patch(`/platform/hospitals/${h.id}/status`, { status: h.status === 'active' ? 'suspended' : 'active' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['hospitals'] }),
  })

  const plans = useQuery({ queryKey: ['plans'], queryFn: () => api.get<Plan[]>('/platform/plans').then((r) => r.data) })
  const moduleLabel = (k: string) => meta.data?.modules.find((m) => m.key === k)?.label ?? k

  return (
    <>
      <PageHeader
        title="Hospitals"
        subtitle="Add hospitals and control which modules and limits each one gets"
        actions={
          <button className="btn-primary btn" onClick={() => { setEditing(null); setOpen(true) }}>
            <Plus size={16} /> Add Hospital
          </button>
        }
      />
      <input className="input mb-4 max-w-xs" placeholder="Search name or code…" value={search} onChange={(e) => setSearch(e.target.value)} />

      <div className="grid gap-4 lg:grid-cols-2">
        {list.data?.map((h) => (
          <div key={h.id} className="card p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <div className="font-semibold">{h.name}</div>
                <div className="text-xs text-slate-500">
                  {h.code} · {h.phone || 'no phone'} · expires {h.subscription_expires_at || 'never'}
                </div>
                <div className="mt-0.5 text-xs text-slate-500">
                  {h.plan?.name ?? 'No plan'} · Rs {money(h.cycle_price)} {cycleLabel(h.billing_months).toLowerCase()}
                  {h.outstanding > 0 && <span className="font-medium text-red-600"> · due Rs {money(h.outstanding)}</span>}
                </div>
              </div>
              <div className="flex flex-col items-end gap-1">
                <Badge value={h.status === 'suspended' ? 'suspended' : h.is_active ? 'active' : 'expired'} />
                <span className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${expiryInfo(h.days_left).tone}`}>{expiryInfo(h.days_left).text}</span>
              </div>
            </div>
            <div className="mt-3 flex flex-wrap gap-1">
              {h.modules.length ? h.modules.map((m) => (
                <span key={m} className="rounded bg-brand-50 px-2 py-0.5 text-xs text-brand-700">{moduleLabel(m)}</span>
              )) : <span className="text-xs text-slate-400">No modules enabled</span>}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3">
              <UsageBar label="Doctors" {...h.usage.doctors} />
              <UsageBar label="Patients" {...h.usage.patients} />
              <UsageBar label="Employees" {...h.usage.employees} />
              <UsageBar label="Users" {...h.usage.users} />
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <button className="btn-light btn" onClick={() => { setEditing(h); setOpen(true) }}>
                <Pencil size={15} /> Edit / Modules / Limits
              </button>
              <button
                className={h.status === 'active' ? 'btn-danger btn' : 'btn-primary btn'}
                onClick={() => {
                  if (confirm(`${h.status === 'active' ? 'Suspend' : 'Activate'} ${h.name}?`)) toggle.mutate(h)
                }}
              >
                <Power size={15} /> {h.status === 'active' ? 'Suspend' : 'Activate'}
              </button>
              <Link className="btn-light btn" to={`/platform/billing?hospital=${h.id}&status=`}><FileText size={15} /> Invoices</Link>
              <Link className="btn-light btn" to={`/platform/billing?hospital=${h.id}&new=1`}><Plus size={15} /> Invoice</Link>
              <button className="btn-light btn" onClick={() => setLicenseFor(h)} title="Key for running this hospital on its own computer (offline / LAN)">
                <KeyRound size={15} /> Offline license
              </button>
            </div>
          </div>
        ))}
      </div>
      {list.data?.length === 0 && <div className="card"><Empty>No hospitals yet. Click “Add Hospital”.</Empty></div>}

      {licenseFor && <OfflineLicenseModal hospital={licenseFor} onClose={() => setLicenseFor(null)} />}
      {(open || (lead && !lead.hospital_id)) && (
        <HospitalForm
          key={lead?.id ?? 'form'}
          hospital={open ? editing : null}
          lead={open ? undefined : lead}
          modules={meta.data?.modules ?? []}
          plans={plans.data ?? []}
          onClose={closeForm}
          onSaved={() => {
            closeForm()
            qc.invalidateQueries({ queryKey: ['hospitals'] })
            qc.invalidateQueries({ queryKey: ['leads'] })
            qc.invalidateQueries({ queryKey: ['leads-pending'] })
          }}
        />
      )}
    </>
  )
}

function fromLead(l: Lead): Form {
  const code = (l.hospital_name.replace(/[^A-Za-z ]/g, '').trim().split(/\s+/)[0] || 'HOSP').toUpperCase().slice(0, 10)
  return {
    ...emptyForm, name: l.hospital_name, code, phone: l.phone, email: l.email ?? '', address: l.city ?? '',
    notes: l.message ? `Website request: ${l.message}` : '',
    modules: l.modules?.length ? [...new Set(['opd', ...l.modules, 'reports'])] : emptyForm.modules,
    admin_name: l.name, admin_email: l.email ?? '', admin_phone: l.phone,
  }
}

function HospitalForm({ hospital, lead, modules, plans, onClose, onSaved }: {
  hospital: Hospital | null
  lead?: Lead
  modules: { key: string; label: string }[]
  plans: Plan[]
  onClose: () => void
  onSaved: () => void
}) {
  const [form, setForm] = useState<Form>(() =>
    hospital
      ? {
          ...emptyForm,
          name: hospital.name, code: hospital.code, phone: hospital.phone ?? '', email: hospital.email ?? '',
          address: hospital.address ?? '', subscription_expires_at: hospital.subscription_expires_at ?? '', notes: hospital.notes ?? '',
          modules: hospital.modules,
          max_doctors: hospital.max_doctors?.toString() ?? '', max_patients: hospital.max_patients?.toString() ?? '',
          max_employees: hospital.max_employees?.toString() ?? '', max_users: hospital.max_users?.toString() ?? '',
          plan_id: hospital.plan_id?.toString() ?? '', billing_price: hospital.billing_price ? String(Number(hospital.billing_price)) : '',
          billing_months: String(hospital.billing_months ?? 1),
        }
      : lead ? fromLead(lead) : emptyForm,
  )
  const [error, setError] = useState('')
  const [resetPwd, setResetPwd] = useState('')
  const [msg, setMsg] = useState('')
  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }))
  const num = (v: string) => (v === '' ? null : Number(v))

  const save = useMutation({
    mutationFn: () => {
      const payload = {
        ...form,
        max_doctors: num(form.max_doctors), max_patients: num(form.max_patients),
        max_employees: num(form.max_employees), max_users: num(form.max_users),
        subscription_expires_at: form.subscription_expires_at || null,
        plan_id: num(form.plan_id), billing_price: num(form.billing_price), billing_months: Number(form.billing_months),
        inquiry_id: lead?.id ?? null,
      }
      return hospital ? api.put(`/platform/hospitals/${hospital.id}`, payload) : api.post('/platform/hospitals', payload)
    },
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })

  const reset = useMutation({
    mutationFn: () => api.post(`/platform/hospitals/${hospital!.id}/reset-admin-password`, { password: resetPwd }),
    onSuccess: () => { setMsg('Admin password changed.'); setResetPwd('') },
    onError: (e) => setError(errorMessage(e)),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    save.mutate()
  }

  return (
    <Modal open title={hospital ? `Edit ${hospital.name}` : 'Add Hospital'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <Alert>{error}</Alert>
        <Alert tone="success">{msg}</Alert>
        {lead && <Alert tone="info">Filled from the website request of {lead.name} ({lead.phone}). Check the details, set a password and save — the lead will be marked “Customer”.</Alert>}
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Hospital name *"><input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} required /></Field>
          <Field label="Code * (used in MR numbers, e.g. CITY)"><input className="input uppercase" value={form.code} onChange={(e) => set('code', e.target.value.toUpperCase())} required /></Field>
          <Field label="Phone"><input className="input" value={form.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="Email"><input className="input" type="email" value={form.email} onChange={(e) => set('email', e.target.value)} /></Field>
          <Field label="Address" className="sm:col-span-2"><input className="input" value={form.address} onChange={(e) => set('address', e.target.value)} /></Field>
          <Field label="Subscription expires on (empty = never)"><input className="input" type="date" value={form.subscription_expires_at} onChange={(e) => set('subscription_expires_at', e.target.value)} /></Field>
        </div>

        <h3 className="mb-2 mt-5 text-sm font-semibold">Plan & billing</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Plan (fills modules & limits)">
            <select className="input" value={form.plan_id} onChange={(e) => {
              const p = plans.find((x) => String(x.id) === e.target.value)
              const s = (v: number | null) => (v === null ? '' : String(v))
              setForm((f) => p ? { ...f, plan_id: e.target.value, modules: p.modules, max_doctors: s(p.max_doctors), max_patients: s(p.max_patients),
                max_employees: s(p.max_employees), max_users: s(p.max_users), billing_price: String(Number(p.price)), billing_months: String(p.billing_months) }
                : { ...f, plan_id: '' })
            }}>
              <option value="">Custom (no plan)</option>
              {plans.filter((p) => p.is_active || String(p.id) === form.plan_id).map((p) => <option key={p.id} value={p.id}>{p.name} — Rs {money(p.price)} {cycleLabel(p.billing_months).toLowerCase()}</option>)}
            </select>
          </Field>
          <Field label="Agreed price per cycle (Rs)"><input className="input" type="number" min={0} step="0.01" value={form.billing_price} onChange={(e) => set('billing_price', e.target.value)} /></Field>
          <Field label="Billing cycle">
            <select className="input" value={form.billing_months} onChange={(e) => set('billing_months', e.target.value)}>
              {[1, 3, 6, 12].map((m) => <option key={m} value={m}>{cycleLabel(m)}</option>)}
            </select>
          </Field>
        </div>

        <h3 className="mb-2 mt-5 text-sm font-semibold">Modules allowed</h3>
        <div className="grid gap-2 sm:grid-cols-2">
          {modules.map((m) => (
            <label key={m.key} className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
              <input
                type="checkbox"
                className="accent-brand-600"
                checked={form.modules.includes(m.key)}
                onChange={(e) =>
                  setForm((f) => ({ ...f, modules: e.target.checked ? [...f.modules, m.key] : f.modules.filter((x) => x !== m.key) }))
                }
              />
              {m.label}
            </label>
          ))}
        </div>

        <h3 className="mb-2 mt-5 text-sm font-semibold">Limits <span className="font-normal text-slate-500">(leave empty for unlimited)</span></h3>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Field label="Max doctors"><input className="input" type="number" min={0} value={form.max_doctors} onChange={(e) => set('max_doctors', e.target.value)} /></Field>
          <Field label="Max patients"><input className="input" type="number" min={0} value={form.max_patients} onChange={(e) => set('max_patients', e.target.value)} /></Field>
          <Field label="Max employees"><input className="input" type="number" min={0} value={form.max_employees} onChange={(e) => set('max_employees', e.target.value)} /></Field>
          <Field label="Max user logins"><input className="input" type="number" min={0} value={form.max_users} onChange={(e) => set('max_users', e.target.value)} /></Field>
        </div>

        {!hospital && (
          <>
            <h3 className="mb-2 mt-5 text-sm font-semibold">Hospital admin login</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Admin name *"><input className="input" value={form.admin_name} onChange={(e) => set('admin_name', e.target.value)} required /></Field>
              <Field label="Admin phone"><input className="input" value={form.admin_phone} onChange={(e) => set('admin_phone', e.target.value)} /></Field>
              <Field label="Admin email *"><input className="input" type="email" value={form.admin_email} onChange={(e) => set('admin_email', e.target.value)} required /></Field>
              <Field label="Admin password * (min 8)"><input className="input" type="text" value={form.admin_password} onChange={(e) => set('admin_password', e.target.value)} required minLength={8} /></Field>
            </div>
          </>
        )}

        <Field label="Notes" className="mt-3"><textarea className="input" rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} /></Field>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>{save.isPending ? 'Saving…' : 'Save'}</button>
        </div>
      </form>

      {hospital && (
        <div className="mt-6 border-t border-slate-200 pt-4">
          <h3 className="mb-2 text-sm font-semibold">Reset hospital admin password</h3>
          <div className="flex gap-2">
            <input className="input" placeholder="New password (min 8)" value={resetPwd} onChange={(e) => setResetPwd(e.target.value)} />
            <button className="btn-light btn" disabled={resetPwd.length < 8 || reset.isPending} onClick={() => reset.mutate()}>Reset</button>
          </div>
        </div>
      )}
    </Modal>
  )
}

/**
 * Signed key for an offline (LAN) install. It carries the hospital's current modules and limits,
 * so edit those first. Install ID (from the hospital's activation screen) locks the key to one PC.
 */
function OfflineLicenseModal({ hospital, onClose }: { hospital: Hospital; onClose: () => void }) {
  const nextYear = () => { const d = new Date(); d.setFullYear(d.getFullYear() + 1); return d.toLocaleDateString('en-CA') }
  const [expires, setExpires] = useState(hospital.subscription_expires_at && hospital.subscription_expires_at > new Date().toLocaleDateString('en-CA') ? hospital.subscription_expires_at : nextYear())
  const [installId, setInstallId] = useState('')
  const [error, setError] = useState('')
  const [copied, setCopied] = useState(false)
  const make = useMutation({
    mutationFn: () => api.post<{ license: string; file_name: string; expires: string }>(`/platform/hospitals/${hospital.id}/offline-license`,
      { expires, install_id: installId.trim() || null }).then((r) => r.data),
    onError: (e) => setError(errorMessage(e)),
  })
  const download = () => {
    if (!make.data) return
    const url = URL.createObjectURL(new Blob([make.data.license], { type: 'text/plain' }))
    const a = document.createElement('a'); a.href = url; a.download = make.data.file_name; a.click(); URL.revokeObjectURL(url)
  }
  const submit = (e: FormEvent) => { e.preventDefault(); setError(''); setCopied(false); make.mutate() }

  return (
    <Modal open title={`Offline license — ${hospital.name}`} onClose={onClose} wide>
      <form onSubmit={submit} className="space-y-3">
        <p className="text-sm text-slate-600">
          For a hospital that runs the system on its own computer without internet. The key carries the modules and limits set
          on this hospital now ({hospital.modules.length} modules) — change them with “Edit” first if needed.
        </p>
        <Alert>{error}</Alert>
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Valid till"><input type="date" className="input" value={expires} onChange={(e) => setExpires(e.target.value)} required /></Field>
          <Field label="Install ID (recommended)">
            <input className="input font-mono uppercase" value={installId} onChange={(e) => setInstallId(e.target.value)} placeholder="ABCD-1234-EFGH-5678" />
          </Field>
        </div>
        <p className="text-xs text-slate-500">The hospital sees its Install ID on the activation / License screen. With it the key works only on that server PC; without it, on any computer.</p>
        <div className="flex justify-end gap-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Close</button>
          <button className="btn-primary btn" disabled={make.isPending}><KeyRound size={15} /> {make.isPending ? 'Signing…' : 'Make license key'}</button>
        </div>
      </form>
      {make.data && (
        <div className="mt-4 space-y-2 border-t border-slate-200 pt-4">
          <Alert tone="success">Key made, valid till {make.data.expires}. Send the file (or the text) to the hospital.</Alert>
          <textarea className="input h-28 font-mono text-[11px]" readOnly value={make.data.license} onFocus={(e) => e.target.select()} />
          <div className="flex gap-2">
            <button type="button" className="btn-primary btn" onClick={download}><Download size={15} /> Download {make.data.file_name}</button>
            <button type="button" className="btn-light btn" onClick={() => { navigator.clipboard?.writeText(make.data!.license).then(() => setCopied(true), () => {}) }}>
              <Copy size={15} /> {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
        </div>
      )}
    </Modal>
  )
}
