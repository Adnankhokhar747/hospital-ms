import { useQuery } from '@tanstack/react-query'
import { UserPlus } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { PatientForm } from '../../components/PatientForm'
import { Empty, Modal, PageHeader } from '../../components/ui'
import { api, type Paginated } from '../../lib/api'
import type { Patient } from '../../lib/types'

export default function Patients() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [term, setTerm] = useState('')
  const [page, setPage] = useState(1)
  const [adding, setAdding] = useState(false)

  useEffect(() => {
    const t = setTimeout(() => { setTerm(search.trim()); setPage(1) }, 300)
    return () => clearTimeout(t)
  }, [search])

  const { data, isSuccess } = useQuery({
    queryKey: ['patients', term, page],
    queryFn: () => api.get<Paginated<Patient>>('/patients', { params: { search: term || undefined, page } }).then((r) => r.data),
  })

  return (
    <>
      <PageHeader
        title="Patients"
        subtitle={data ? `${data.total} patients` : undefined}
        actions={<button className="btn-primary btn" onClick={() => setAdding(true)}><UserPlus size={16} /> Register patient</button>}
      />
      <input className="input mb-4 max-w-sm" placeholder="Search name, MR #, phone, CNIC…" value={search} onChange={(e) => setSearch(e.target.value)} />
      <div className="card overflow-x-auto">
        <table className="table">
          <thead>
            <tr><th>MR #</th><th>Name</th><th>Father/Husband</th><th>Gender / Age</th><th>Phone</th><th>CNIC</th><th>Registered</th></tr>
          </thead>
          <tbody>
            {data?.data.map((p) => (
              <tr key={p.id} className="cursor-pointer hover:bg-slate-50" onClick={() => navigate(`/app/patients/${p.id}`)}>
                <td className="font-mono text-xs">{p.mr_no}</td>
                <td className="font-medium"><Link to={`/app/patients/${p.id}`}>{p.name}</Link></td>
                <td>{p.guardian_name ?? '—'}</td>
                <td className="capitalize">{p.gender ?? '—'} {p.age ? `/ ${p.age}y` : ''}</td>
                <td>{p.phone ?? '—'}</td>
                <td>{p.cnic ?? '—'}</td>
                <td className="text-xs text-slate-500">{p.created_at.slice(0, 10)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {isSuccess && data.data.length === 0 && <Empty />}
      </div>
      {data && data.last_page > 1 && (
        <div className="mt-3 flex items-center justify-end gap-2 text-sm">
          <button className="btn-light btn" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>Prev</button>
          <span>Page {data.current_page} of {data.last_page}</span>
          <button className="btn-light btn" disabled={page >= data.last_page} onClick={() => setPage((p) => p + 1)}>Next</button>
        </div>
      )}
      <Modal open={adding} title="Register patient" onClose={() => setAdding(false)} wide>
        <PatientForm onCancel={() => setAdding(false)} onSaved={(p) => navigate(`/app/patients/${p.id}`)} />
      </Modal>
    </>
  )
}
