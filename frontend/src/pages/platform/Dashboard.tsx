import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { PageHeader, Stat } from '../../components/ui'
import { api } from '../../lib/api'

type Stats = { hospitals: number; active: number; suspended: number; expiring_soon: number; users: number; patients: number; visits_today: number }

export default function PlatformDashboard() {
  const { data } = useQuery({ queryKey: ['platform-dashboard'], queryFn: () => api.get<Stats>('/platform/dashboard').then((r) => r.data) })

  return (
    <>
      <PageHeader
        title="Platform Dashboard"
        subtitle="Control every hospital: modules, limits and subscriptions"
        actions={<Link to="/platform/hospitals" className="btn-primary btn">Manage Hospitals</Link>}
      />
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <Stat label="Hospitals" value={data?.hospitals ?? '—'} hint={`${data?.active ?? 0} active`} />
        <Stat label="Suspended" value={data?.suspended ?? '—'} />
        <Stat label="Expiring in 15 days" value={data?.expiring_soon ?? '—'} />
        <Stat label="Hospital users" value={data?.users ?? '—'} />
        <Stat label="Total patients" value={data?.patients ?? '—'} />
        <Stat label="Tokens today (all)" value={data?.visits_today ?? '—'} />
      </div>
    </>
  )
}
