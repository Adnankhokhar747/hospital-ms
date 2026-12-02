import {
  Activity, BarChart3, Building2, ClipboardList, FlaskConical, LayoutDashboard, LogOut, Menu, Pill,
  Stethoscope, Ticket, UserCog, Users as UsersIcon, HandCoins, TestTube, ListChecks, ShoppingCart, Receipt, Truck, PackagePlus, PieChart, IdCard, CalendarCheck, CalendarOff, Wallet, Coins, Settings2, FileBarChart, ReceiptText, TrendingUp,
} from 'lucide-react'
import { useState, type ComponentType } from 'react'
import { Navigate, NavLink, Outlet, useNavigate } from 'react-router'
import { useAuth } from '../lib/auth'

type Item = { to: string; label: string; icon: ComponentType<{ size?: number }>; end?: boolean; soon?: boolean; group?: string }

function Shell({ items, title, subtitle }: { items: Item[]; title: string; subtitle?: string }) {
  const { user, logout } = useAuth()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)

  const nav = (
    <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain p-3">
      {items.map((it, i) => [
        it.group && it.group !== items[i - 1]?.group && (
          <div key={`g-${it.group}`} className="mt-3 px-3 pb-1 text-[10px] font-semibold uppercase tracking-wider text-slate-400">{it.group}</div>
        ),
        it.soon ? (
          <span key={it.to} className="flex items-center gap-2.5 rounded-md px-3 py-2 text-sm text-slate-400">
            <it.icon size={17} /> {it.label}
            <span className="ml-auto rounded bg-slate-100 px-1.5 text-[10px] uppercase">soon</span>
          </span>
        ) : (
          <NavLink
            key={it.to}
            to={it.to}
            end={it.end}
            onClick={() => setOpen(false)}
            className={({ isActive }) =>
              `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm ${isActive ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-600 hover:bg-slate-100'}`
            }
          >
            <it.icon size={17} /> <span className="truncate">{it.label}</span>
          </NavLink>
        ),
      ])}
    </nav>
  )

  return (
    <div className="flex h-dvh overflow-hidden">
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white transition-transform md:static md:translate-x-0 ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="shrink-0 border-b border-slate-200 px-5 py-4">
          <div className="flex items-center gap-2 font-semibold text-brand-700">
            <Activity size={20} /> {title}
          </div>
          {subtitle && <div className="mt-0.5 truncate text-xs text-slate-500">{subtitle}</div>}
        </div>
        {nav}
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-slate-900/30 md:hidden" onClick={() => setOpen(false)} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-4 py-2.5">
          <button className="rounded p-1.5 hover:bg-slate-100 md:hidden" onClick={() => setOpen(true)} aria-label="Menu">
            <Menu size={20} />
          </button>
          <div className="ml-auto flex min-w-0 items-center gap-3 text-sm">
            <div className="min-w-0 text-right">
              <div className="truncate font-medium">{user?.name}</div>
              <div className="text-xs capitalize text-slate-500">{user?.role.replace('_', ' ')}</div>
            </div>
            <button
              className="btn-light btn"
              onClick={async () => {
                await logout()
                navigate('/login')
              }}
            >
              <LogOut size={16} /> Logout
            </button>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
          <Outlet />
        </main>
      </div>
    </div>
  )
}

export function PlatformLayout() {
  const { user, loading } = useAuth()
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />
  if (!user.is_super_admin) return <Navigate to="/app" replace />

  return (
    <Shell
      title="HMS Platform"
      subtitle="Super Admin"
      items={[
        { to: '/platform', label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: '/platform/hospitals', label: 'Hospitals', icon: Building2 },
      ]}
    />
  )
}

export function HospitalLayout() {
  const { user, loading, hasModule } = useAuth()
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />
  if (user.is_super_admin) return <Navigate to="/platform" replace />

  const isAdmin = user.role === 'hospital_admin'
  const items: Item[] = [{ to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true }]
  if (hasModule('opd')) {
    items.push(
      { to: '/app/token', label: 'New Token', icon: Ticket, group: 'OPD' },
      { to: '/app/queue', label: "Today's Tokens", icon: ClipboardList, group: 'OPD' },
      { to: '/app/patients', label: 'Patients', icon: UsersIcon, group: 'OPD' },
      { to: '/app/doctors', label: 'Doctors', icon: Stethoscope, group: 'OPD' },
    )
  }
  if (hasModule('doctor_share')) {
    if (user.role === 'doctor') items.push({ to: '/app/my-earnings', label: 'My Earnings', icon: HandCoins, group: 'OPD' })
    else if (isAdmin || user.role === 'accountant') items.push({ to: '/app/doctor-share', label: 'Doctor Payouts', icon: HandCoins, group: 'OPD' })
  }
  if (hasModule('laboratory')) {
    items.push(
      { to: '/app/lab/new', label: 'Lab Booking', icon: TestTube, group: 'Laboratory' },
      { to: '/app/lab', label: 'Lab Worklist', icon: FlaskConical, group: 'Laboratory', end: true },
      { to: '/app/lab/tests', label: 'Test Catalog', icon: ListChecks, group: 'Laboratory' },
    )
  }
  if (hasModule('pharmacy')) {
    const phWrite = isAdmin || user.role === 'pharmacist'
    if (phWrite) items.push({ to: '/app/pharmacy/pos', label: 'Medicine POS', icon: ShoppingCart, group: 'Medical Store' })
    items.push(
      { to: '/app/pharmacy/sales', label: 'Medicine Sales', icon: Receipt, group: 'Medical Store' },
      { to: '/app/pharmacy/medicines', label: 'Medicines & Stock', icon: Pill, group: 'Medical Store' },
      { to: '/app/pharmacy/purchases', label: 'Purchases', icon: PackagePlus, group: 'Medical Store' },
      { to: '/app/pharmacy/suppliers', label: 'Suppliers', icon: Truck, group: 'Medical Store' },
      { to: '/app/pharmacy/reports', label: 'Store Reports', icon: PieChart, group: 'Medical Store' },
    )
  }
  if (hasModule('hrm')) {
    items.push(
      { to: '/app/hrm/employees', label: 'Employees', icon: IdCard, group: 'HR & Payroll' },
      { to: '/app/hrm/attendance', label: 'Attendance', icon: CalendarCheck, group: 'HR & Payroll' },
      { to: '/app/hrm/leaves', label: 'Leaves', icon: CalendarOff, group: 'HR & Payroll' },
      { to: '/app/hrm/payroll', label: 'Payroll', icon: Wallet, group: 'HR & Payroll' },
      { to: '/app/hrm/advances', label: 'Advances', icon: Coins, group: 'HR & Payroll' },
      { to: '/app/hrm/reports', label: 'HR Reports', icon: FileBarChart, group: 'HR & Payroll' },
      { to: '/app/hrm/setup', label: 'HR Setup', icon: Settings2, group: 'HR & Payroll' },
    )
  }
  if (hasModule('finance')) {
    items.push(
      { to: '/app/finance/expenses', label: 'Expenses', icon: ReceiptText, group: 'Finance & Admin' },
      { to: '/app/finance/profit-loss', label: 'Profit & Loss', icon: TrendingUp, group: 'Finance & Admin' },
    )
  }
  if (hasModule('reports')) items.push({ to: '/app/reports', label: 'Reports', icon: BarChart3, group: 'Finance & Admin' })
  if (isAdmin) items.push({ to: '/app/users', label: 'Users & Roles', icon: UserCog, group: 'Finance & Admin' })

  return <Shell title={user.hospital?.name ?? 'Hospital'} subtitle={`Code: ${user.hospital?.code ?? ''}`} items={items} />
}
