import { useQuery } from '@tanstack/react-query'
import { useState } from 'react'
import { DoctorStatementView } from '../../components/DoctorStatementView'
import { Empty, PageHeader } from '../../components/ui'
import { api } from '../../lib/api'

type Mine = { id: number; name: string; type: string; balance: number }[]

/** Doctor login: his own share, referral commission and payments. */
export default function MyEarnings() {
  const { data, isSuccess } = useQuery({ queryKey: ['ds-me'], queryFn: () => api.get<Mine>('/doctor-share/me').then((r) => r.data) })
  const [selected, setSelected] = useState<number | null>(null)

  if (isSuccess && data.length === 0) {
    return (
      <>
        <PageHeader title="My Earnings" />
        <div className="card"><Empty>Your login is not linked to a doctor profile yet. Ask the hospital admin to link it in Doctors → Edit → Login user.</Empty></div>
      </>
    )
  }
  if (!data) return null
  const id = selected ?? data[0].id

  return (
    <>
      {data.length > 1 && (
        <select className="input mb-3 w-auto" value={id} onChange={(e) => setSelected(Number(e.target.value))}>
          {data.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
      )}
      <DoctorStatementView key={id} doctorId={id} canManage={false} />
    </>
  )
}
