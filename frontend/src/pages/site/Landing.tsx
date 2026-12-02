import { useQuery } from '@tanstack/react-query'
import {
  Activity, BedDouble, BarChart3, Boxes, Building2, Check, ChevronDown, Cloud, FlaskConical, HandCoins, HardDrive, Lock,
  Mail, MapPin, Menu, MessageCircle, Moon, Phone, Pill, QrCode, ShieldCheck, Stethoscope, Sun, Users, Wallet, Wifi, WifiOff, X,
  type LucideIcon,
} from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { Link, Navigate } from 'react-router'
import { Alert } from '../../components/ui'
import { api, errorMessage } from '../../lib/api'
import { useAuth } from '../../lib/auth'
import { useTheme } from '../../lib/theme'

type Plan = {
  id: number; name: string; description: string | null; price: number; billing_months: number; modules: string[]
  limits: { doctors: number | null; patients: number | null; employees: number | null; users: number | null }
}
type Site = {
  company: Partial<Record<'company_name' | 'phone' | 'email' | 'address' | 'whatsapp' | 'site_tagline', string>>
  modules: { key: string; label: string }[]
  show_prices: boolean
  plans: Plan[]
  offline: boolean
}

const MODULE_INFO: Record<string, { icon: LucideIcon; text: string }> = {
  opd: { icon: Stethoscope, text: 'Patient registration, doctor-wise tokens, a live queue screen, consultation fees and printed prescriptions.' },
  ipd: { icon: BedDouble, text: 'Wards and beds, admissions, daily charges, deposits, discharge bills and a live bed board.' },
  panels: { icon: Building2, text: 'Corporate and insurance patients with panel rates, credit bills, deductions and receipts.' },
  doctor_share: { icon: HandCoins, text: 'Automatic doctor share on every service, referral commissions, statements and payouts.' },
  laboratory: { icon: FlaskConical, text: 'Test catalogue with normal ranges, sample tracking, results entry and reports with a QR code.' },
  pharmacy: { icon: Pill, text: 'Medicine stock with batches and expiry, purchases, sales, returns and low-stock alerts.' },
  hrm: { icon: Users, text: 'Employees, attendance, leave, salary sheets, advances and printed payslips.' },
  finance: { icon: Wallet, text: 'Daily expenses, cash closing and a profit & loss statement for every department.' },
  assets: { icon: Boxes, text: 'Equipment register with locations, warranty, maintenance history and depreciation.' },
  reports: { icon: BarChart3, text: 'Daily, monthly and department reports with charts, export to Excel and print.' },
}

const SIZES = [
  { v: 'clinic', l: 'Clinic (1–3 doctors)' },
  { v: 'small', l: 'Small hospital (up to 25 beds)' },
  { v: 'medium', l: 'Medium hospital (25–100 beds)' },
  { v: 'large', l: 'Large hospital (100+ beds)' },
]

const money = (n: number) => 'Rs ' + n.toLocaleString('en-PK', { maximumFractionDigits: 0 })
const per = (m: number) => (m === 1 ? 'month' : m === 12 ? 'year' : `${m} months`)
const waLink = (n?: string) => (n ? `https://wa.me/${n.replace(/[^0-9]/g, '').replace(/^0/, '92')}` : '')

function Section({ id, title, subtitle, children, alt }: { id?: string; title: string; subtitle?: string; children: ReactNode; alt?: boolean }) {
  return (
    <section id={id} className={`scroll-mt-16 px-4 py-16 sm:py-20 ${alt ? 'bg-white' : ''}`}>
      <div className="mx-auto max-w-6xl">
        <div className="mx-auto mb-10 max-w-2xl text-center">
          <h2 className="text-2xl font-bold text-slate-900 sm:text-3xl">{title}</h2>
          {subtitle && <p className="mt-3 text-slate-600">{subtitle}</p>}
        </div>
        {children}
      </div>
    </section>
  )
}

export default function Landing() {
  const { user } = useAuth()
  const { theme, toggle } = useTheme()
  const [menu, setMenu] = useState(false)
  const { data: site, isLoading } = useQuery({ queryKey: ['public-site'], queryFn: async () => (await api.get<Site>('/public/site')).data, staleTime: 300_000 })

  const name = site?.company.company_name || 'Hospital Management System'
  // website tab title only while on the website; the app keeps the plain title from index.html
  useEffect(() => {
    if (!site || site.offline) return
    const before = document.title
    document.title = `${name} — Hospital Management Software`
    return () => { document.title = before }
  }, [site, name])

  if (site?.offline) return <Navigate to="/login" replace /> // LAN install: no marketing page
  if (isLoading) return <div className="flex h-full items-center justify-center text-sm text-slate-500">Loading…</div>

  const c = site?.company ?? {}
  const wa = waLink(c.whatsapp)
  const nav = [['#modules', 'Features'], ['#deploy', 'Online / Offline'], ['#pricing', 'Packages'], ['#security', 'Security'], ['#faq', 'FAQ'], ['#contact', 'Contact']]
  const dash = user ? (user.is_super_admin ? '/platform' : '/app') : null

  return (
    <div className="min-h-full bg-slate-50">
      {/* header */}
      <header className="sticky top-0 z-40 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center gap-4 px-4">
          <a href="#top" className="flex min-w-0 items-center gap-2 font-semibold text-brand-700">
            <Activity size={20} className="shrink-0" /> <span className="truncate">{name}</span>
          </a>
          <nav className="ml-auto hidden items-center gap-5 text-sm text-slate-600 lg:flex">
            {nav.map(([h, l]) => <a key={h} href={h} className="hover:text-brand-700">{l}</a>)}
          </nav>
          <div className="ml-auto flex items-center gap-2 lg:ml-2">
            <button className="rounded-md p-2 text-slate-500 hover:bg-slate-100" onClick={toggle} aria-label="Switch light / dark">
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            {dash ? <Link to={dash} className="btn btn-primary">Open dashboard</Link> : <Link to="/login" className="btn btn-light">Login</Link>}
            <a href="#demo" className="btn btn-primary hidden sm:inline-flex">Request demo</a>
            <button className="rounded-md p-2 text-slate-600 hover:bg-slate-100 lg:hidden" onClick={() => setMenu(!menu)} aria-label="Menu">
              {menu ? <X size={20} /> : <Menu size={20} />}
            </button>
          </div>
        </div>
        {menu && (
          <nav className="border-t border-slate-200 bg-white px-4 py-2 lg:hidden">
            {[...nav, ['#demo', 'Request demo']].map(([h, l]) => (
              <a key={h} href={h} onClick={() => setMenu(false)} className="block rounded px-2 py-2 text-sm text-slate-700 hover:bg-slate-100">{l}</a>
            ))}
          </nav>
        )}
      </header>

      {/* hero */}
      <section id="top" className="overflow-hidden bg-gradient-to-b from-brand-50 to-slate-50 px-4 pt-14 pb-10 sm:pt-20">
        <div className="mx-auto max-w-6xl text-center">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-brand-100 bg-white px-3 py-1 text-xs font-medium text-brand-700">
            <ShieldCheck size={14} /> Made for hospitals and clinics in Pakistan
          </span>
          <h1 className="mx-auto mt-5 max-w-3xl text-3xl font-bold leading-tight text-slate-900 sm:text-5xl">
            {c.site_tagline || 'Run your whole hospital from one simple system'}
          </h1>
          <p className="mx-auto mt-4 max-w-2xl text-base text-slate-600 sm:text-lg">
            Reception, doctors, indoor, laboratory, pharmacy, panels, staff salaries and accounts — connected together,
            online in the cloud or offline on your own computer.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-3">
            <a href="#demo" className="btn btn-primary px-5 py-2.5 text-base">Request a free demo</a>
            <a href="#modules" className="btn btn-light px-5 py-2.5 text-base">See features</a>
          </div>
          <div className="mx-auto mt-12 max-w-5xl overflow-hidden rounded-xl border border-slate-200 bg-white shadow-2xl shadow-brand-700/10">
            <div className="flex items-center gap-1.5 border-b border-slate-200 bg-slate-100 px-3 py-2">
              <span className="h-2.5 w-2.5 rounded-full bg-red-400" /><span className="h-2.5 w-2.5 rounded-full bg-amber-400" /><span className="h-2.5 w-2.5 rounded-full bg-emerald-400" />
            </div>
            <img src="/site/dashboard.png" alt="Dashboard with today's patients, income and charts" className="block w-full" width={1920} height={1200} />
          </div>
        </div>
      </section>

      {/* highlights */}
      <div className="px-4 py-10">
        <div className="mx-auto grid max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {([
            [Users, 'Separate login for every role', 'Admin, reception, doctor, lab, pharmacy and accounts each see only their own screens.'],
            [QrCode, 'Reports patients can verify', 'Lab reports carry a QR code that opens the original online.'],
            [Wifi, 'Works without internet', 'Choose the offline edition and run it on your own LAN.'],
            [Lock, 'Your data stays private', 'Each hospital’s data is fully separate, with automatic backups.'],
          ] as [LucideIcon, string, string][]).map(([I, t, d]) => (
            <div key={t} className="card p-5">
              <I className="text-brand-600" size={22} />
              <div className="mt-3 font-semibold text-slate-900">{t}</div>
              <p className="mt-1 text-sm text-slate-600">{d}</p>
            </div>
          ))}
        </div>
      </div>

      {/* modules */}
      <Section id="modules" alt title="Everything a hospital needs" subtitle="Start with what you need today. Switch on more modules any time — your data stays in one place.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {(site?.modules ?? []).map((m) => {
            const info = MODULE_INFO[m.key]
            const I = info?.icon ?? Check
            return (
              <div key={m.key} className="card p-5">
                <div className="flex items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><I size={20} /></span>
                  <h3 className="font-semibold text-slate-900">{m.label}</h3>
                </div>
                {info && <p className="mt-3 text-sm text-slate-600">{info.text}</p>}
              </div>
            )
          })}
        </div>
        <div className="mt-12 grid items-center gap-8 lg:grid-cols-2">
          <div>
            <h3 className="text-xl font-semibold text-slate-900">See every bed at a glance</h3>
            <p className="mt-2 text-slate-600">The bed board shows which beds are free, occupied or under maintenance in every ward, with the patient and admission date — so reception can admit a patient in seconds.</p>
            <ul className="mt-4 space-y-2 text-sm text-slate-700">
              {['Deposits and running bill for every admission', 'Discharge bill with panel share and discount', 'Urdu / English printed slips'].map((t) => (
                <li key={t} className="flex gap-2"><Check size={18} className="shrink-0 text-brand-600" /> {t}</li>
              ))}
            </ul>
          </div>
          <img src="/site/beds.png" alt="Bed board showing wards and beds" loading="lazy" className="w-full rounded-xl border border-slate-200 shadow-lg" />
        </div>
      </Section>

      {/* how it works */}
      <Section title="How it works" subtitle="From first call to go-live, usually within a few days.">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ['Tell us about your hospital', 'Fill the demo form or call us. We show you the system and suggest the right plan.'],
            ['We set up your account', 'We create your hospital with your logo, doctors, fees, tests and medicines, and train your staff.'],
            ['Start working', 'Your team logs in with their own accounts. We stay available for support and updates.'],
          ].map(([t, d], i) => (
            <div key={t} className="card p-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 font-semibold text-white">{i + 1}</span>
              <h3 className="mt-4 font-semibold text-slate-900">{t}</h3>
              <p className="mt-1 text-sm text-slate-600">{d}</p>
            </div>
          ))}
        </div>
      </Section>

      {/* online vs offline */}
      <Section id="deploy" alt title="Online or offline — your choice" subtitle="The same software, two ways to run it.">
        <div className="grid gap-5 md:grid-cols-2">
          {([
            [Cloud, 'Online (cloud)', 'Use it from any computer or phone with internet.', ['Nothing to install — just open the website', 'Use it from home, branches or on your phone', 'Daily backups and updates done by us', 'Monthly or yearly subscription']],
            [HardDrive, 'Offline (LAN)', 'Installed on one computer in your hospital; other PCs connect over your network.', ['Works when the internet is down', 'Data stays inside your hospital', 'Automatic backups, plus a copy to USB', 'Yearly license key']],
          ] as [LucideIcon, string, string, string[]][]).map(([I, t, d, pts]) => (
            <div key={t} className="card p-6">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700"><I size={20} /></span>
                <h3 className="text-lg font-semibold text-slate-900">{t}</h3>
              </div>
              <p className="mt-3 text-sm text-slate-600">{d}</p>
              <ul className="mt-4 space-y-2 text-sm text-slate-700">
                {pts.map((p) => <li key={p} className="flex gap-2"><Check size={18} className="shrink-0 text-brand-600" /> {p}</li>)}
              </ul>
            </div>
          ))}
        </div>
        <p className="mt-5 flex items-center justify-center gap-2 text-center text-sm text-slate-500"><WifiOff size={16} /> Not sure? Choose “Not sure” in the form and we will advise you.</p>
      </Section>

      {/* pricing */}
      {site?.show_prices && site.plans.length > 0 && (
        <Section id="pricing" title="Simple pricing" subtitle="No hidden charges. Setup and training help are included.">
          <div className="flex flex-wrap justify-center gap-5">
            {site.plans.map((p, i) => (
              <div key={p.id} className={`card flex w-full max-w-sm flex-col p-6 ${i === 1 ? 'ring-2 ring-brand-500' : ''}`}>
                <h3 className="text-lg font-semibold text-slate-900">{p.name}</h3>
                {p.description && <p className="mt-1 text-sm text-slate-600">{p.description}</p>}
                <div className="mt-4"><span className="text-3xl font-bold text-slate-900">{money(p.price)}</span><span className="text-sm text-slate-500"> / {per(p.billing_months)}</span></div>
                <ul className="mt-5 flex-1 space-y-2 text-sm text-slate-700">
                  {p.modules.map((k) => <li key={k} className="flex gap-2"><Check size={18} className="shrink-0 text-brand-600" /> {site.modules.find((m) => m.key === k)?.label ?? k}</li>)}
                  {([['doctors', 'doctors'], ['users', 'user logins'], ['employees', 'employees']] as const).map(([k, l]) => (
                    <li key={k} className="flex gap-2 text-slate-500"><Users size={18} className="shrink-0" /> {p.limits[k] ? `Up to ${p.limits[k]} ${l}` : `Unlimited ${l}`}</li>
                  ))}
                </ul>
                <a href="#demo" className={`btn mt-6 ${i === 1 ? 'btn-primary' : 'btn-light'}`}>Choose {p.name}</a>
              </div>
            ))}
          </div>
        </Section>
      )}

      {/* packages hidden: ask visitors to contact for a demo and package */}
      {!(site?.show_prices && site.plans.length > 0) && (
        <Section id="pricing" title="Packages" subtitle="Every hospital is different, so we make a package that fits yours.">
          <div className="card mx-auto max-w-3xl p-6 text-center sm:p-10">
            <p className="text-lg font-semibold text-slate-900">Contact us for a free demo and package</p>
            <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
              Tell us the size of your hospital and the modules you need. We will show you the system and share a package
              for online (cloud) or offline (LAN) use — with setup and staff training included.
            </p>
            <div className="mt-6 flex flex-wrap justify-center gap-3">
              <a href="#demo" className="btn btn-primary px-5 py-2.5">Request demo &amp; package</a>
              {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="btn btn-light px-5 py-2.5"><MessageCircle size={18} /> WhatsApp {c.whatsapp}</a>}
              {c.phone && <a href={`tel:${c.phone.replace(/[^0-9+]/g, '')}`} className="btn btn-light px-5 py-2.5"><Phone size={18} /> Call {c.phone}</a>}
            </div>
          </div>
        </Section>
      )}

      {/* security */}
      <Section id="security" alt title="Built with security in mind" subtitle="Patient records are sensitive. Here is how we protect them.">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[
            ['Separate data for each hospital', 'Every query is locked to your own hospital — no other customer can see your records.'],
            ['Role-based access', 'Staff see only the modules their role allows. Admins control who can do what.'],
            ['Login protection', 'Accounts lock after repeated wrong passwords, and idle screens log out automatically.'],
            ['Activity log', 'Important actions — bills, refunds, deletions, setting changes — are recorded with user and time.'],
            ['Encrypted passwords and connections', 'Passwords are stored as one-way hashes, and the online edition runs on HTTPS.'],
            ['Automatic backups', 'Daily backups are kept; the offline edition can also copy them to a USB drive.'],
          ].map(([t, d]) => (
            <div key={t} className="flex gap-3">
              <ShieldCheck className="mt-0.5 shrink-0 text-brand-600" size={20} />
              <div><div className="font-semibold text-slate-900">{t}</div><p className="mt-1 text-sm text-slate-600">{d}</p></div>
            </div>
          ))}
        </div>
      </Section>

      {/* faq */}
      <Section id="faq" title="Common questions">
        <div className="mx-auto max-w-3xl space-y-3">
          {[
            ['Do I need to buy new computers?', 'No. Any normal Windows PC with a modern browser works. Phones and tablets work too for the online edition.'],
            ['Can I start with a few modules and add more later?', 'Yes. Modules can be switched on whenever you need them, and your existing data stays as it is.'],
            ['Can we print slips in Urdu?', 'Yes. Token slips and prescriptions can be printed in Urdu or English.'],
            ['What happens to our data if we stop?', 'Your data belongs to you. We give you a full backup of your hospital’s records.'],
            ['Will you train our staff?', 'Yes. We help set up your doctors, fees, tests and medicines and train your team on each screen.'],
            ['What if the internet goes down?', 'With the online edition you need internet to work. If your internet is unreliable, choose the offline (LAN) edition.'],
          ].map(([q, a]) => (
            <details key={q} className="card group p-0">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 font-medium text-slate-900">
                {q} <ChevronDown size={18} className="shrink-0 text-slate-400 transition group-open:rotate-180" />
              </summary>
              <p className="px-5 pb-4 text-sm text-slate-600">{a}</p>
            </details>
          ))}
        </div>
      </Section>

      {/* demo + contact */}
      <Section id="contact" alt title="Contact us for demo & package" subtitle="Tell us a little about your hospital. We will call you to set up a demo and share a package.">
        <div className="grid gap-6 lg:grid-cols-3">
          <div id="demo" className="scroll-mt-20 lg:col-span-2"><DemoForm modules={site?.modules ?? []} /></div>
          <div className="card space-y-4 p-6 text-sm">
            <h3 className="text-base font-semibold text-slate-900">Contact us</h3>
            {c.phone && <a href={`tel:${c.phone.replace(/[^0-9+]/g, '')}`} className="flex items-center gap-3 text-slate-700 hover:text-brand-700"><Phone size={18} className="text-brand-600" /> {c.phone}</a>}
            {wa && <a href={wa} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 text-slate-700 hover:text-brand-700"><MessageCircle size={18} className="text-brand-600" /> WhatsApp {c.whatsapp}</a>}
            {c.email && <a href={`mailto:${c.email}`} className="flex items-center gap-3 break-all text-slate-700 hover:text-brand-700"><Mail size={18} className="shrink-0 text-brand-600" /> {c.email}</a>}
            {c.address && <div className="flex gap-3 text-slate-700"><MapPin size={18} className="shrink-0 text-brand-600" /> <span className="whitespace-pre-line">{c.address}</span></div>}
            <div className="border-t border-slate-200 pt-4 text-slate-600">Already a customer? <Link to="/login" className="font-medium text-brand-700 underline">Log in to your hospital</Link></div>
          </div>
        </div>
      </Section>

      <footer className="border-t border-slate-200 px-4 pt-8 pb-20 text-sm text-slate-500">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-slate-700"><Activity size={16} className="text-brand-600" /> {name}</div>
          <div className="text-center">© {new Date().getFullYear()} {name}. All rights reserved. · Powered by <a href="https://taqaantech.com" target="_blank" rel="noopener noreferrer" className="font-medium text-brand-700 hover:underline">Taqaan Tech</a></div>
          <Link to="/login" className="hover:text-brand-700">Customer login</Link>
        </div>
      </footer>

      {wa && (
        <a href={wa} target="_blank" rel="noopener noreferrer" aria-label="Chat on WhatsApp"
          className="fixed right-4 bottom-4 z-40 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-600 text-white shadow-lg hover:bg-emerald-700 print:hidden">
          <MessageCircle size={24} />
        </a>
      )}
    </div>
  )
}

function DemoForm({ modules }: { modules: { key: string; label: string }[] }) {
  const opened = useRef(Date.now())
  const empty = { name: '', hospital_name: '', city: '', phone: '', email: '', size: '', deployment: 'not_sure', message: '', website: '' }
  const [f, setF] = useState(empty)
  const [mods, setMods] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [done, setDone] = useState('')
  const set = (k: keyof typeof empty) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value })

  async function submit(e: FormEvent) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      const { data } = await api.post<{ message: string }>('/public/inquiries', {
        ...f, size: f.size || null, email: f.email || null, modules: mods, elapsed_ms: Date.now() - opened.current,
      })
      setDone(data.message)
      setF(empty)
      setMods([])
    } catch (err) {
      setError(errorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div className="card flex flex-col items-center p-10 text-center">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-100 text-emerald-700"><Check size={26} /></span>
        <h3 className="mt-4 text-lg font-semibold text-slate-900">Request received</h3>
        <p className="mt-1 text-slate-600">{done}</p>
        <button className="btn btn-light mt-5" onClick={() => { setDone(''); opened.current = Date.now() }}>Send another request</button>
      </div>
    )
  }

  return (
    <form onSubmit={submit} className="card p-6">
      <Alert>{error}</Alert>
      <div className="grid gap-4 sm:grid-cols-2">
        <label><span className="label">Your name *</span><input className="input" value={f.name} onChange={set('name')} required minLength={2} maxLength={120} autoComplete="name" /></label>
        <label><span className="label">Hospital / clinic name *</span><input className="input" value={f.hospital_name} onChange={set('hospital_name')} required minLength={2} maxLength={150} autoComplete="organization" /></label>
        <label><span className="label">Phone / WhatsApp *</span><input className="input" type="tel" value={f.phone} onChange={set('phone')} required pattern="[0-9+\-\s\(\)]{7,20}" placeholder="03xx-xxxxxxx" autoComplete="tel" /></label>
        <label><span className="label">Email</span><input className="input" type="email" value={f.email} onChange={set('email')} maxLength={150} autoComplete="email" /></label>
        <label><span className="label">City</span><input className="input" value={f.city} onChange={set('city')} maxLength={80} autoComplete="address-level2" /></label>
        <label><span className="label">Size</span>
          <select className="input" value={f.size} onChange={set('size')}>
            <option value="">Select…</option>
            {SIZES.map((s) => <option key={s.v} value={s.v}>{s.l}</option>)}
          </select>
        </label>
      </div>
      <fieldset className="mt-4">
        <legend className="label">How do you want to use it?</legend>
        <div className="flex flex-wrap gap-4 text-sm text-slate-700">
          {[['cloud', 'Online (cloud)'], ['offline', 'Offline (LAN)'], ['not_sure', 'Not sure']].map(([v, l]) => (
            <label key={v} className="flex items-center gap-2"><input type="radio" name="deployment" value={v} checked={f.deployment === v} onChange={set('deployment')} className="accent-brand-600" /> {l}</label>
          ))}
        </div>
      </fieldset>
      <fieldset className="mt-4">
        <legend className="label">Modules you are interested in</legend>
        <div className="grid gap-2 text-sm text-slate-700 sm:grid-cols-2">
          {modules.map((m) => (
            <label key={m.key} className="flex items-center gap-2">
              <input type="checkbox" className="accent-brand-600" checked={mods.includes(m.key)}
                onChange={(e) => setMods(e.target.checked ? [...mods, m.key] : mods.filter((x) => x !== m.key))} />
              {m.label}
            </label>
          ))}
        </div>
      </fieldset>
      <label className="mt-4 block"><span className="label">Message</span><textarea className="input" rows={3} value={f.message} onChange={set('message')} maxLength={2000} placeholder="Number of doctors, beds, anything you want to ask…" /></label>
      {/* honeypot: hidden from people, bots fill it */}
      <div aria-hidden="true" className="absolute -left-[9999px] h-0 w-0 overflow-hidden">
        <label>Website<input tabIndex={-1} autoComplete="off" value={f.website} onChange={set('website')} /></label>
      </div>
      <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">We only use these details to contact you about the demo.</p>
        <button className="btn btn-primary px-6" disabled={busy}>{busy ? 'Sending…' : 'Request demo'}</button>
      </div>
    </form>
  )
}
