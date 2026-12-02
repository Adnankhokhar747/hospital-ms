import { useQuery } from '@tanstack/react-query'
import {
  Activity, BarChart3, Building2, ChevronDown, ClipboardList, FlaskConical, LayoutDashboard, LogOut, Menu, Moon, Pill, Sun,
  Stethoscope, Ticket, UserCog, Users as UsersIcon, HandCoins, TestTube, ListChecks, ShoppingCart, Receipt, Truck, PackagePlus, PieChart,
  Inbox, IdCard, CalendarCheck, CalendarOff, Wallet, Coins, Settings2, FileBarChart, ReceiptText, TrendingUp, X, Armchair, CreditCard, Layers, FileText, AlertTriangle,
  BedDouble, BedSingle, Building, KeyRound, ScrollText, ShieldCheck, ClipboardPlus,
  type LucideIcon,
} from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { matchPath, Navigate, NavLink, Outlet, useLocation, useNavigate } from 'react-router'
import { api } from '../lib/api'
import { useAuth } from '../lib/auth'
import { setPrintHospital } from '../lib/print'
import { useTheme } from '../lib/theme'
import { ChangePasswordModal, IdleLogout } from './Security'

type Link = { to: string; label: string; icon: LucideIcon; end?: boolean; roles?: string[]; badge?: number }
type Group = { key: string; label: string; icon: LucideIcon; links: Link[] }
type Entry = Link | Group
const isGroup = (e: Entry): e is Group => 'links' in e

const isActive = (l: Link, path: string) => !!matchPath({ path: l.to, end: !!l.end }, path)

function NavItem({ l, onClick, nested }: { l: Link; onClick: () => void; nested?: boolean }) {
  return (
    <NavLink
      to={l.to}
      end={l.end}
      onClick={onClick}
      className={({ isActive }) =>
        `flex items-center gap-2.5 rounded-md py-1.5 text-sm ${nested ? 'pl-9 pr-3' : 'px-3 py-2'} ${
          isActive ? 'bg-brand-50 font-medium text-brand-700' : 'text-slate-600 hover:bg-slate-100'
        }`
      }
    >
      {!nested && <l.icon size={17} />}
      <span className="truncate">{l.label}</span>
      {!!l.badge && <span className="ml-auto rounded-full bg-brand-600 px-1.5 text-[11px] leading-5 font-semibold text-white">{l.badge}</span>}
    </NavLink>
  )
}

function Shell({ entries, title, subtitle }: { entries: Entry[]; title: string; subtitle?: string }) {
  const { user, logout } = useAuth()
  const { theme, toggle } = useTheme()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const [open, setOpen] = useState(false)
  const [pwd, setPwd] = useState(false)
  const idleMinutes = user?.hospital?.settings?.idle_minutes ?? 30
  const idleLogout = useCallback(async () => {
    try { sessionStorage.setItem('hms_idle', '1') } catch { /* ignore */ }
    await logout(); navigate('/login?idle=1')
  }, [logout, navigate])

  // accordion: only one section open at a time; the section of the current page opens itself
  const activeGroup = entries.filter(isGroup).find((g) => g.links.some((l) => isActive(l, pathname)))?.key ?? null
  const [expanded, setExpanded] = useState<string | null>(activeGroup)
  useEffect(() => { if (activeGroup) setExpanded(activeGroup) }, [activeGroup])

  const close = () => setOpen(false)

  return (
    <div className="app-shell flex h-dvh overflow-hidden">
      <aside className={`fixed inset-y-0 left-0 z-40 flex w-60 shrink-0 flex-col border-r border-slate-200 bg-white transition-transform md:static md:translate-x-0 print:hidden ${open ? 'translate-x-0' : '-translate-x-full'}`}>
        <div className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 px-4">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-brand-600 text-[#fff]"><Activity size={17} /></span>
            <div className="min-w-0 leading-tight">
              <div className="truncate text-sm font-semibold text-slate-800">{title}</div>
              {subtitle && <div className="truncate text-[11px] text-slate-500">{subtitle}</div>}
            </div>
          </div>
          <button className="rounded p-1 text-slate-500 hover:bg-slate-100 md:hidden" onClick={close} aria-label="Close menu"><X size={18} /></button>
        </div>
        <nav className="flex min-h-0 flex-1 flex-col gap-0.5 overflow-y-auto overscroll-contain p-3">
          {entries.map((e) => {
            if (!isGroup(e)) return <NavItem key={e.to} l={e} onClick={close} />
            const isOpen = expanded === e.key
            const hasActive = e.key === activeGroup
            return (
              <div key={e.key}>
                <button
                  type="button"
                  onClick={() => setExpanded(isOpen ? null : e.key)}
                  aria-expanded={isOpen}
                  className={`flex w-full items-center gap-2.5 rounded-md px-3 py-2 text-sm hover:bg-slate-100 ${hasActive ? 'font-medium text-brand-700' : 'text-slate-600'}`}
                >
                  <e.icon size={17} />
                  <span className="truncate">{e.label}</span>
                  <ChevronDown size={15} className={`ml-auto shrink-0 text-slate-400 transition-transform ${isOpen ? 'rotate-180' : ''}`} />
                </button>
                {isOpen && (
                  <div className="mb-1 mt-0.5 flex flex-col gap-0.5">
                    {e.links.map((l) => <NavItem key={l.to} l={l} onClick={close} nested />)}
                  </div>
                )}
              </div>
            )
          })}
        </nav>
      </aside>
      {open && <div className="fixed inset-0 z-30 bg-black/40 md:hidden print:hidden" onClick={close} />}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 shrink-0 items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 print:hidden">
          <button className="rounded p-1.5 hover:bg-slate-100 md:hidden" onClick={() => setOpen(true)} aria-label="Menu">
            <Menu size={20} />
          </button>
          <div className="ml-auto flex min-w-0 items-center gap-2 text-sm sm:gap-3">
            <button
              className="btn-light btn h-9 px-2.5"
              onClick={toggle}
              aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
              title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
            >
              {theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
            </button>
            <button className="btn-light btn h-9 px-2.5" onClick={() => setPwd(true)} aria-label="Change password" title="Change password">
              <KeyRound size={16} />
            </button>
            <div className="min-w-0 text-right leading-tight">
              <div className="truncate text-sm font-medium">{user?.name}</div>
              <div className="text-[11px] capitalize text-slate-500">{user?.role.replaceAll('_', ' ')}</div>
            </div>
            <button
              className="btn-light btn h-9"
              onClick={async () => {
                await logout()
                navigate('/login')
              }}
            >
              <LogOut size={16} /> <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>
        <main className="min-h-0 flex-1 overflow-y-auto p-4 md:p-6">
          <ExpiryBanner />
          <Outlet />
        </main>
      </div>
      {pwd && <ChangePasswordModal onClose={() => setPwd(false)} />}
      <IdleLogout minutes={idleMinutes} onLogout={idleLogout} />
    </div>
  )
}

/** Reminds hospital admin / accountant before the subscription runs out. */
function ExpiryBanner() {
  const { user } = useAuth()
  const exp = user?.hospital?.subscription_expires_at
  if (!exp || !user || !['hospital_admin', 'accountant'].includes(user.role)) return null
  if (user.mode === 'offline') {
    const l = user.license
    if (!l || (l.status === 'valid' && (l.days_left ?? 99) > 15)) return null
    return (
      <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 print:hidden">
        <AlertTriangle size={16} />
        <span>{l.status === 'valid' ? `License ends in ${l.days_left} day${l.days_left === 1 ? '' : 's'} (${exp}).` : l.message} Ask your software provider for a new key.</span>
        <NavLink to="/app/license" className="ml-auto font-medium underline">License</NavLink>
      </div>
    )
  }
  const days = Math.round((new Date(exp + 'T00:00:00').getTime() - new Date(new Date().toDateString()).getTime()) / 86400000)
  if (days > 15) return null
  return (
    <div className="mb-4 flex flex-wrap items-center gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800 print:hidden">
      <AlertTriangle size={16} />
      <span>{days === 0 ? 'Your subscription ends today.' : `Your subscription ends in ${days} day${days === 1 ? '' : 's'} (${exp}).`} Please clear the invoice to avoid interruption.</span>
      <NavLink to="/app/subscription" className="ml-auto font-medium underline">View invoice</NavLink>
    </div>
  )
}

export function PlatformLayout() {
  const { user, loading } = useAuth()
  // new demo requests from the public website
  const leads = useQuery({
    queryKey: ['leads-pending'], enabled: !!user?.is_super_admin, refetchInterval: 120_000,
    queryFn: async () => (await api.get<{ new: number }>('/platform/inquiries/pending')).data.new,
  }).data
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />
  if (!user.is_super_admin) return <Navigate to="/app" replace />

  return (
    <Shell
      title="HMS Platform"
      subtitle="Super Admin"
      entries={[
        { to: '/platform', label: 'Dashboard', icon: LayoutDashboard, end: true },
        { to: '/platform/leads', label: 'Leads', icon: Inbox, badge: leads },
        { to: '/platform/hospitals', label: 'Hospitals', icon: Building2 },
        { to: '/platform/billing', label: 'Billing & Invoices', icon: FileText },
        { to: '/platform/plans', label: 'Plans', icon: Layers },
        { to: '/platform/settings', label: 'Settings', icon: Settings2 },
      ]}
    />
  )
}

const ADMIN = 'hospital_admin'

export function HospitalLayout() {
  const { user, loading, hasModule } = useAuth()
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />
  if (user.is_super_admin) return <Navigate to="/platform" replace />

  setPrintHospital(user.hospital) // header on printed reports
  const role = user.role
  const can = (l: Link) => !l.roles || role === ADMIN || l.roles.includes(role)

  // Menu = modules enabled for the hospital AND allowed for the role (server sends user.modules already
  // filtered by role), then trimmed per page to what that role actually works on.
  const groups: Group[] = []
  if (hasModule('opd') || hasModule('doctor_share')) {
    const links: Link[] = []
    if (hasModule('opd')) links.push(
      { to: '/app/token', label: 'New Token', icon: Ticket, roles: ['receptionist'] },
      { to: '/app/queue', label: "Today's Tokens", icon: ClipboardList, roles: ['receptionist', 'doctor'] },
      { to: '/app/patients', label: 'Patients', icon: UsersIcon, roles: ['receptionist', 'doctor', 'accountant'] },
      { to: '/app/doctors', label: 'Doctors', icon: Stethoscope, roles: ['receptionist', 'accountant'] },
      { to: '/app/prescriptions', label: 'Prescriptions', icon: ClipboardPlus, roles: ['receptionist', 'doctor'] },
    )
    if (hasModule('doctor_share')) {
      links.push({ to: '/app/my-earnings', label: 'My Earnings', icon: HandCoins, roles: ['doctor'] })
      links.push({ to: '/app/doctor-share', label: 'Doctor Payouts', icon: HandCoins, roles: ['accountant'] })
    }
    groups.push({ key: 'opd', label: 'OPD', icon: Stethoscope, links: links.filter((l) => role !== ADMIN || l.to !== '/app/my-earnings') })
  }
  if (hasModule('ipd')) groups.push({ key: 'ipd', label: 'Indoor (IPD)', icon: BedDouble, links: [
    { to: '/app/ipd', label: 'Admissions', icon: BedSingle, end: true, roles: ['receptionist', 'doctor', 'accountant'] },
    { to: '/app/ipd/beds', label: 'Bed Board', icon: BedDouble, roles: ['receptionist', 'doctor', 'accountant'] },
    { to: '/app/ipd/setup', label: 'Wards & Beds', icon: Settings2, roles: [] },
  ] })
  if (hasModule('laboratory')) groups.push({ key: 'lab', label: 'Laboratory', icon: FlaskConical, links: [
    { to: '/app/lab/new', label: 'Lab Booking', icon: TestTube, roles: ['receptionist', 'lab'] },
    { to: '/app/lab', label: 'Lab Worklist', icon: FlaskConical, end: true, roles: ['receptionist', 'lab', 'accountant'] },
    { to: '/app/lab/tests', label: 'Test Catalog', icon: ListChecks, roles: ['lab'] },
  ] })
  if (hasModule('pharmacy')) groups.push({ key: 'pharmacy', label: 'Medical Store', icon: Pill, links: [
    { to: '/app/pharmacy/pos', label: 'Medicine POS', icon: ShoppingCart, roles: ['pharmacist'] },
    { to: '/app/pharmacy/prescriptions', label: 'Prescriptions', icon: ClipboardPlus, roles: ['pharmacist'] },
    { to: '/app/pharmacy/sales', label: 'Medicine Sales', icon: Receipt, roles: ['pharmacist', 'accountant'] },
    { to: '/app/pharmacy/medicines', label: 'Medicines & Stock', icon: Pill, roles: ['pharmacist', 'accountant'] },
    { to: '/app/pharmacy/purchases', label: 'Purchases', icon: PackagePlus, roles: ['pharmacist', 'accountant'] },
    { to: '/app/pharmacy/suppliers', label: 'Suppliers', icon: Truck, roles: ['pharmacist', 'accountant'] },
    { to: '/app/pharmacy/reports', label: 'Store Reports', icon: PieChart, roles: ['pharmacist', 'accountant'] },
  ] })
  if (hasModule('hrm')) groups.push({ key: 'hrm', label: 'HR & Payroll', icon: IdCard, links: [
    { to: '/app/hrm/employees', label: 'Employees', icon: IdCard, roles: ['hr'] },
    { to: '/app/hrm/attendance', label: 'Attendance', icon: CalendarCheck, roles: ['hr'] },
    { to: '/app/hrm/leaves', label: 'Leaves', icon: CalendarOff, roles: ['hr'] },
    { to: '/app/hrm/payroll', label: 'Payroll', icon: Wallet, roles: ['hr', 'accountant'] },
    { to: '/app/hrm/advances', label: 'Advances', icon: Coins, roles: ['hr', 'accountant'] },
    { to: '/app/hrm/reports', label: 'HR Reports', icon: FileBarChart, roles: ['hr', 'accountant'] },
    { to: '/app/hrm/setup', label: 'HR Setup', icon: Settings2, roles: ['hr'] },
  ] })
  if (hasModule('finance')) groups.push({ key: 'finance', label: 'Finance', icon: TrendingUp, links: [
    { to: '/app/finance/expenses', label: 'Expenses', icon: ReceiptText, roles: ['accountant'] },
    { to: '/app/finance/profit-loss', label: 'Profit & Loss', icon: TrendingUp, roles: ['accountant'] },
  ] })

  const entries: Entry[] = [{ to: '/app', label: 'Dashboard', icon: LayoutDashboard, end: true }]
  for (const g of groups) {
    const links = g.links.filter(can)
    if (links.length === 1) entries.push(links[0]) // no point in a dropdown with one link
    else if (links.length) entries.push({ ...g, links })
  }
  if (hasModule('panels') && (role === ADMIN || role === 'accountant')) entries.push({ to: '/app/panels', label: 'Panels & Insurance', icon: Building })
  if (hasModule('assets') && (role === ADMIN || role === 'accountant')) entries.push({ to: '/app/assets', label: 'Assets & Equipment', icon: Armchair })
  if (hasModule('reports')) entries.push({ to: '/app/reports', label: 'Reports', icon: BarChart3 })
  const admin: Link[] = []
  if (role === ADMIN) admin.push(
    { to: '/app/users', label: 'Users & Roles', icon: UserCog },
    { to: '/app/settings', label: 'Hospital Settings', icon: Settings2 },
    { to: '/app/activity', label: 'Activity Log', icon: ScrollText },
  )
  if (role === ADMIN || role === 'accountant') {
    admin.push(user?.mode === 'offline'
      ? { to: '/app/license', label: 'License', icon: KeyRound }
      : { to: '/app/subscription', label: 'Subscription', icon: CreditCard })
  }
  if (admin.length === 1) entries.push(admin[0])
  else if (admin.length) entries.push({ key: 'admin', label: 'Administration', icon: ShieldCheck, links: admin })

  return <Shell title={user.hospital?.name ?? 'Hospital'} subtitle={`Code: ${user.hospital?.code ?? ''}`} entries={entries} />
}
