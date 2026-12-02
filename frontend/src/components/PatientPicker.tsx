import { useQuery } from '@tanstack/react-query'
import { Search, UserPlus, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { api, type Paginated } from '../lib/api'
import type { Patient } from '../lib/types'
import { PatientForm } from './PatientForm'
import { Modal } from './ui'

/** Search an existing patient or register a new one. */
export function PatientPicker({ patient, onChange }: { patient: Patient | null; onChange: (p: Patient | null) => void }) {
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [registering, setRegistering] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => setTerm(search.trim()), 300)
    return () => clearTimeout(t)
  }, [search])

  const results = useQuery({
    queryKey: ['patient-search', term],
    queryFn: () => api.get<Paginated<Patient>>('/patients', { params: { search: term, per_page: 8 } }).then((r) => r.data.data),
    enabled: term.length >= 2 && !patient,
  })

  if (patient) {
    return (
      <div className="rounded-md border border-brand-100 bg-brand-50 p-3">
        <div className="flex items-start justify-between">
          <div>
            <div className="font-semibold">{patient.name}</div>
            <div className="text-xs text-slate-600">
              {patient.mr_no} · {patient.phone || 'no phone'} · <span className="capitalize">{patient.gender ?? ''}</span> {patient.age ? `${patient.age}y` : ''}
            </div>
            {patient.guardian_name && <div className="text-xs text-slate-600">S/o, W/o: {patient.guardian_name}</div>}
            {patient.panel && <div className="text-xs font-medium text-violet-700">Panel: {patient.panel.name}{patient.panel_member_no ? ` · #${patient.panel_member_no}` : ''}</div>}
          </div>
          <button className="rounded p-1 hover:bg-white" onClick={() => { onChange(null); setSearch('') }} aria-label="Change patient">
            <X size={16} />
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
      <div className="relative">
        <Search size={16} className="absolute left-3 top-2.5 text-slate-400" />
        <input className="input pl-9" placeholder="Phone, MR #, name or CNIC" value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
      </div>
      <div className="mt-2 divide-y divide-slate-100">
        {results.data?.map((p) => (
          <button key={p.id} className="block w-full px-2 py-2 text-left text-sm hover:bg-slate-50" onClick={() => onChange(p)}>
            <div className="font-medium">{p.name}</div>
            <div className="text-xs text-slate-500">{p.mr_no} · {p.phone || '—'} {p.guardian_name ? `· ${p.guardian_name}` : ''}</div>
          </button>
        ))}
        {term.length >= 2 && results.data?.length === 0 && <div className="px-2 py-3 text-sm text-slate-500">No patient found.</div>}
      </div>
      <button className="btn-light btn mt-3 w-full" onClick={() => setRegistering(true)}>
        <UserPlus size={16} /> Register new patient
      </button>
      <Modal open={registering} title="Register patient" onClose={() => setRegistering(false)} wide>
        <PatientForm initialName={search} onCancel={() => setRegistering(false)} onSaved={(p) => { onChange(p); setRegistering(false) }} />
      </Modal>
    </>
  )
}
