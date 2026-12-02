import { useMutation, useQuery } from '@tanstack/react-query'
import { useState, type FormEvent } from 'react'
import { api, errorMessage } from '../lib/api'
import type { PanelRef, Patient } from '../lib/types'
import { Alert, Field } from './ui'

const blank = { name: '', guardian_name: '', gender: '', age: '', dob: '', phone: '', cnic: '', blood_group: '', address: '', panel_id: '', panel_member_no: '' }

export function PatientForm({ patient, initialName = '', onSaved, onCancel }: {
  patient?: Patient | null
  initialName?: string
  onSaved: (p: Patient) => void
  onCancel?: () => void
}) {
  const [form, setForm] = useState(() =>
    patient
      ? Object.fromEntries(Object.keys(blank).map((k) => [k, String(patient[k as keyof Patient] ?? '')])) as typeof blank
      : { ...blank, ...(/^[\d+\- ]{7,}$/.test(initialName) ? { phone: initialName } : { name: initialName }) },
  )
  const [error, setError] = useState('')
  // panel companies (empty list when the hospital has no panel module)
  const panels = useQuery({ queryKey: ['panel-options'], queryFn: () => api.get<PanelRef[]>('/panel-options').then((r) => r.data), staleTime: 300000 })
  const set = (k: keyof typeof blank, v: string) => setForm((f) => ({ ...f, [k]: v }))

  const save = useMutation({
    mutationFn: () => {
      const payload = Object.fromEntries(Object.entries(form).map(([k, v]) => [k, v === '' ? null : v]))
      return (patient ? api.put<Patient>(`/patients/${patient.id}`, payload) : api.post<Patient>('/patients', payload)).then((r) => r.data)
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
    <form onSubmit={submit}>
      <Alert>{error}</Alert>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="Patient name *"><input className="input" value={form.name} onChange={(e) => set('name', e.target.value)} required autoFocus /></Field>
        <Field label="Father / Husband name"><input className="input" value={form.guardian_name} onChange={(e) => set('guardian_name', e.target.value)} /></Field>
        <Field label="Phone"><input className="input" value={form.phone} onChange={(e) => set('phone', e.target.value)} /></Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Gender">
            <select className="input" value={form.gender} onChange={(e) => set('gender', e.target.value)}>
              <option value="">—</option><option value="male">Male</option><option value="female">Female</option><option value="other">Other</option>
            </select>
          </Field>
          <Field label="Age (years)"><input className="input" type="number" min={0} max={150} value={form.age} onChange={(e) => set('age', e.target.value)} /></Field>
        </div>
        <Field label="CNIC"><input className="input" value={form.cnic} onChange={(e) => set('cnic', e.target.value)} placeholder="35202-1234567-1" /></Field>
        <Field label="Blood group">
          <select className="input" value={form.blood_group} onChange={(e) => set('blood_group', e.target.value)}>
            <option value="">—</option>
            {['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((b) => <option key={b}>{b}</option>)}
          </select>
        </Field>
        <Field label="Address" className="sm:col-span-2"><input className="input" value={form.address} onChange={(e) => set('address', e.target.value)} /></Field>
        {(panels.data?.length ?? 0) > 0 && (
          <>
            <Field label="Panel / company (credit patient)">
              <select className="input" value={form.panel_id} onChange={(e) => set('panel_id', e.target.value)}>
                <option value="">— Private (pays himself) —</option>
                {panels.data?.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </Field>
            <Field label="Employee / card #"><input className="input" value={form.panel_member_no} onChange={(e) => set('panel_member_no', e.target.value)} disabled={!form.panel_id} /></Field>
          </>
        )}
      </div>
      <div className="mt-4 flex justify-end gap-2">
        {onCancel && <button type="button" className="btn-light btn" onClick={onCancel}>Cancel</button>}
        <button className="btn-primary btn" disabled={save.isPending}>{save.isPending ? 'Saving…' : patient ? 'Save' : 'Register patient'}</button>
      </div>
    </form>
  )
}
