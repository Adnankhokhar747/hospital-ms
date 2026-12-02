import { InstallId, LicenseDetails, RenewForm } from '../../components/LicensePanel'
import { PageHeader } from '../../components/ui'
import { useAuth } from '../../lib/auth'
import { useLicenseStatus } from '../../lib/license'

/** Offline install: license details and renewal (replaces "Subscription"). */
export default function LicensePage() {
  const { refresh } = useAuth()
  const q = useLicenseStatus()
  const s = q.data
  if (!s) return null
  if (s.mode !== 'offline') return <PageHeader title="License" subtitle="This system runs on the cloud; see Subscription." />
  return (
    <>
      <PageHeader title="License" subtitle="This system runs on your own computer (offline / LAN)" />
      <div className="grid max-w-5xl gap-4 lg:grid-cols-2">
        <div className="card space-y-4 p-4">
          <div>
            <div className="label">Install ID of the server PC</div>
            <InstallId id={s.install_id} />
          </div>
          <LicenseDetails s={s} />
        </div>
        <div className="card p-4">
          <h3 className="mb-1 text-sm font-semibold">Renew or upgrade</h3>
          <p className="mb-3 text-xs text-slate-500">Your provider sends a new key (more time, modules or limits). It replaces the installed key.</p>
          <RenewForm onDone={() => { void refresh() }} />
        </div>
      </div>
    </>
  )
}
