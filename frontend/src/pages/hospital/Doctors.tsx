import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Plus } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Alert, Badge, Empty, Field, Modal, PageHeader } from '../../components/ui'
import { api, errorMessage, money } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import type { Doctor } from '../../lib/types'

const blank = {
  name: '', specialization: '', qualification: '', phone: '', room_no: '', type: 'internal',
  consultation_fee: '', followup_fee: '', followup_days: '', opd_share_type: 'percent', opd_share_value: '',
  referral_share_type: 'percent', referral_share_value: '', lab_share_type: 'percent', lab_share_value: '',
  daily_token_limit: '', is_active: true, user_id: '',
}
type Form = typeof blank

const share = (type: string, v: string | number) => (type === 'percent' ? `${Number(v)}%` : `Rs ${money(v)}`)

export default function Doctors() {
  const { user } = useAuth()
  const isAdmin = user?.role === 'hospital_admin'
  const qc = useQueryClient()
  const [tab, setTab] = useState<'internal' | 'external'>('internal')
  const [editing, setEditing] = useState<Doctor | null | undefined>(undefined)

  const { data, isSuccess } = useQuery({ queryKey: ['doctors', tab], queryFn: () => api.get<Doctor[]>('/doctors', { params: { type: tab } }).then((r) => r.data) })

  return (
    <>
      <PageHeader
        title="Doctors"
        subtitle="Fees, doctor share and referral commission"
        actions={isAdmin && <button className="btn-primary btn" onClick={() => setEditing(null)}><Plus size={16} /> Add doctor</button>}
      />
      <div className="mb-4 flex gap-1 rounded-lg bg-slate-100 p-1 text-sm sm:w-fit">
        {(['internal', 'external'] as const).map((t) => (
          <button key={t} onClick={() => setTab(t)} className={`rounded-md px-4 py-1.5 ${tab === t ? 'bg-white font-medium shadow-sm' : 'text-slate-600'}`}>
            {t === 'internal' ? 'Hospital doctors' : 'Outside referring doctors'}
          </button>
        ))}
      </div>
      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr>
              <th>Name</th>
              {tab === 'internal' && <><th>Room</th><th className="text-right">Fee</th><th className="text-right">Follow-up</th><th>Doctor share</th><th>Today</th></>}
              <th>OPD referral</th><th>Lab commission</th><th>Status</th><th />
            </tr>
          </thead>
          <tbody>
            {data?.map((d) => (
              <tr key={d.id}>
                <td><div className="font-medium">{d.name}</div><div className="text-xs text-slate-500">{d.specialization} {d.phone && `· ${d.phone}`}</div></td>
                {tab === 'internal' && (
                  <>
                    <td>{d.room_no ?? '—'}</td>
                    <td className="text-right">{money(d.consultation_fee)}</td>
                    <td className="text-right">{money(d.followup_fee)} <span className="text-xs text-slate-500">({d.followup_days}d)</span></td>
                    <td>{share(d.opd_share_type, d.opd_share_value)}</td>
                    <td>{d.today_tokens}{d.daily_token_limit ? ` / ${d.daily_token_limit}` : ''}</td>
                  </>
                )}
                <td>{share(d.referral_share_type, d.referral_share_value)}</td>
                <td>{share(d.lab_share_type, d.lab_share_value)}</td>
                <td><Badge value={d.is_active ? 'active' : 'suspended'} /></td>
                <td className="text-right">
                  {isAdmin && <button className="btn px-2 py-1 text-slate-500 hover:bg-slate-100" onClick={() => setEditing(d)}><Pencil size={14} /></button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {isSuccess && data.length === 0 && <Empty />}
      </div>
      {editing !== undefined && (
        <DoctorForm
          doctor={editing}
          defaultType={tab}
          onClose={() => setEditing(undefined)}
          onSaved={() => { setEditing(undefined); qc.invalidateQueries({ queryKey: ['doctors'] }); qc.invalidateQueries({ queryKey: ['doctors-all'] }) }}
        />
      )}
    </>
  )
}

function DoctorForm({ doctor, defaultType, onClose, onSaved }: { doctor: Doctor | null; defaultType: string; onClose: () => void; onSaved: () => void }) {
  const [form, setForm] = useState<Form>(() =>
    doctor
      ? (Object.fromEntries(Object.keys(blank).map((k) => [k, k === 'is_active' ? doctor.is_active : String(doctor[k as keyof Doctor] ?? '')])) as Form)
      : { ...blank, type: defaultType },
  )
  const [error, setError] = useState('')
  const set = (k: keyof Form, v: string | boolean) => setForm((f) => ({ ...f, [k]: v }))
  const internal = form.type === 'internal'
  const doctorUsers = useQuery({
    queryKey: ['users'],
    queryFn: () => api.get<{ id: number; name: string; email: string; role: string }[]>('/users').then((r) => r.data),
    select: (users) => users.filter((u) => u.role === 'doctor'),
  })

  const save = useMutation({
    mutationFn: () => {
      const payload = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v === '' ? null : v]))
      return doctor ? api.put(`/doctors/${doctor.id}`, payload) : api.post('/doctors', payload)
    },
    onSuccess: onSaved,
    onError: (e) => setError(errorMessage(e)),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    setError('')
    save.mutate()
  }

  return (
    <Modal open title={doctor ? `Edit ${doctor.name}` : 'Add doctor'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <Alert>{error}</Alert>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Name *" className="sm:col-span-2"><input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} required /></Field>
          <Field label="Type">
            <select className="input" value={form.type} onChange={(e) => set('type', e.target.value)}>
              <option value="internal">Hospital doctor (gets tokens)</option>
              <option value="external">Outside doctor (refers only)</option>
            </select>
          </Field>
          <Field label="Specialization"><input className="input" value={form.specialization} onChange={(e) => set('specialization', e.target.value)} /></Field>
          <Field label="Qualification"><input className="input" value={form.qualification} onChange={(e) => set('qualification', e.target.value)} /></Field>
          <Field label="Phone"><input className="input" value={form.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
          <Field label="Login user (doctor sees own queue & earnings)" className="sm:col-span-2">
            <select className="input" value={form.user_id} onChange={(e) => set('user_id', e.target.value)}>
              <option value="">— not linked —</option>
              {doctorUsers.data?.map((u) => <option key={u.id} value={u.id}>{u.name} ({u.email})</option>)}
            </select>
            {doctorUsers.isSuccess && doctorUsers.data.length === 0 && (
              <span className="mt-1 block text-xs text-slate-500">Create a user with role “Doctor” in Users & Roles first.</span>
            )}
          </Field>
        </div>

        {internal && (
          <>
            <h3 className="mb-2 mt-5 text-sm font-semibold">OPD fee & token</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Consultation fee"><input className="input" type="number" min={0} value={form.consultation_fee} onChange={(e) => set('consultation_fee', e.target.value)} /></Field>
              <Field label="Follow-up fee"><input className="input" type="number" min={0} value={form.followup_fee} onChange={(e) => set('followup_fee', e.target.value)} /></Field>
              <Field label="Follow-up valid (days)"><input className="input" type="number" min={0} value={form.followup_days} onChange={(e) => set('followup_days', e.target.value)} /></Field>
              <Field label="Room #"><input className="input" value={form.room_no} onChange={(e) => set('room_no', e.target.value)} /></Field>
              <Field label="Daily token limit (empty = no limit)"><input className="input" type="number" min={1} value={form.daily_token_limit} onChange={(e) => set('daily_token_limit', e.target.value)} /></Field>
            </div>
            <h3 className="mb-2 mt-5 text-sm font-semibold">Doctor share of OPD fee</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Share type">
                <select className="input" value={form.opd_share_type} onChange={(e) => set('opd_share_type', e.target.value)}>
                  <option value="percent">Percentage %</option><option value="fixed">Fixed amount per patient</option>
                </select>
              </Field>
              <Field label={form.opd_share_type === 'percent' ? 'Share %' : 'Amount (Rs)'}><input className="input" type="number" min={0} step="0.01" value={form.opd_share_value} onChange={(e) => set('opd_share_value', e.target.value)} /></Field>
            </div>
          </>
        )}

        <h3 className="mb-2 mt-5 text-sm font-semibold">Lab commission (on lab tests this doctor prescribes / refers)</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Commission type">
            <select className="input" value={form.lab_share_type} onChange={(e) => set('lab_share_type', e.target.value)}>
              <option value="percent">Percentage % of lab bill</option><option value="fixed">Fixed amount per order</option>
            </select>
          </Field>
          <Field label={form.lab_share_type === 'percent' ? 'Commission %' : 'Amount (Rs)'}><input className="input" type="number" min={0} step="0.01" value={form.lab_share_value} onChange={(e) => set('lab_share_value', e.target.value)} /></Field>
        </div>

        <h3 className="mb-2 mt-5 text-sm font-semibold">OPD referral commission (when this doctor refers a patient to another doctor)</h3>
        <div className="grid gap-3 sm:grid-cols-3">
          <Field label="Commission type">
            <select className="input" value={form.referral_share_type} onChange={(e) => set('referral_share_type', e.target.value)}>
              <option value="percent">Percentage %</option><option value="fixed">Fixed amount</option>
            </select>
          </Field>
          <Field label={form.referral_share_type === 'percent' ? 'Commission %' : 'Amount (Rs)'}><input className="input" type="number" min={0} step="0.01" value={form.referral_share_value} onChange={(e) => set('referral_share_value', e.target.value)} /></Field>
          <label className="mt-6 flex items-center gap-2 text-sm">
            <input type="checkbox" className="accent-brand-600" checked={form.is_active} onChange={(e) => set('is_active', e.target.checked)} /> Active
          </label>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button type="button" className="btn-light btn" onClick={onClose}>Cancel</button>
          <button className="btn-primary btn" disabled={save.isPending}>Save</button>
        </div>
      </form>
    </Modal>
  )
}
