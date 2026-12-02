# Hospital Management System (multi-hospital SaaS)

Laravel 13 API (`backend/`) + React 19 / Vite / Tailwind 4 (`frontend/`).

## Run (development)

Two terminals:

```powershell
# 1) API  -> http://127.0.0.1:8000
cd E:\hospital-ms\backend
php artisan serve

# 2) Web  -> http://localhost:5173  (proxies /api to :8000)
cd E:\hospital-ms\frontend
npm run dev
```

Open **http://localhost:5173**.

Fresh database with demo data: `php artisan migrate:fresh --seed` (in `backend/`).
Going live on a server: see **DEPLOY.md** (never run the demo seeder in production).
Tests: `php artisan test` (backend), `npm run build` (frontend type-check + build).

### Demo logins (change before going live)

| Who | Email | Password |
|---|---|---|
| Platform super admin | admin@platform.test | admin12345 |
| Demo hospital admin | admin@demo.test | demo12345 |
| Demo receptionist | reception@demo.test | demo12345 |
| Demo accountant | accounts@demo.test | demo12345 |
| Demo doctor (Dr. Ahmed) | ahmed@demo.test | demo12345 |
| Demo lab technician | lab@demo.test | demo12345 |
| Demo pharmacist | pharmacy@demo.test | demo12345 |
| Demo HR manager | hr@demo.test | demo12345 |
| City Clinic admin (expiring in 5 days) | city@demo.test | demo12345 |
| Green Valley admin (expired → login shows dues) | green@demo.test | demo12345 |

## Public website and leads

- `/` is the marketing page (`frontend/src/pages/site/Landing.tsx`): modules, online vs offline, plans and
  prices (from Platform → Plans; can be hidden in Platform → Settings), security, FAQ, contact / WhatsApp and a
  **Request demo** form. Logged-in users see "Open dashboard"; offline (LAN) installs go straight to `/login`.
- Demo requests become **Leads** (`/platform/leads`): status (new → contacted → demo → customer / closed),
  private notes, call / WhatsApp links, and **Create hospital from this lead** — opens Add Hospital pre-filled;
  saving it creates the hospital's admin portal and marks the lead as Customer.
- Screenshots used on the page live in `frontend/public/site/`.

## How multi-hospital works

- **Super admin** (`role = super_admin`, `hospital_id = null`) uses `/platform`: adds hospitals,
  ticks which **modules** each gets (`config/hms.php`), sets **limits** (doctors, patients,
  employees, user logins; empty = unlimited), subscription expiry, suspend/activate, reset admin password.
- Every hospital-owned table has `hospital_id`; models use `BelongsToHospital`, which auto-filters
  queries and fills `hospital_id`. `EnsureHospitalAccess` sets the tenant **before** route-model
  binding (see `bootstrap/app.php`), so one hospital can never load another's records.
- `module:xyz` middleware blocks APIs of modules the hospital doesn't have or the role can't use.
  Role → module map is in `config/hms.php`.
- `LimitGuard` blocks creating more doctors/patients/users than the plan allows.

## Phase status

- [x] **Phase 1** – Platform admin, hospitals/modules/limits, users & roles, doctors (fee, follow-up,
  share %, referral %), patients (auto MR #), doctor-wise daily tokens, 80mm token slip, TV queue
  screen, patient ledger + payments with reference #, cancel/refund, reports (daily cash by
  method/user, doctor-wise OPD & share, referral commission, dues), CSV export.
- [x] **Phase 2** – Doctor payouts (module `doctor_share`): payable summary per doctor (opening, OPD share,
  referral commission, bonus, deduction, paid, closing), pay / bonus / deduction with voucher # (`DP-YYMM-0001`)
  and printable voucher, over-payment only as explicit advance, doctor statement with running balance,
  patient-wise earning, CSV export, doctor login "My Earnings" (own account only), doctor payouts in daily
  cash closing. Earnings are read from visits, so cancelling a token automatically reverses the share.
- [x] **Phase 3** – Laboratory (module `laboratory`): test catalog with parameters, units, normal ranges
  (separate female range), text results with options, one-click import of ~26 standard tests
  (`app/Support/LabCatalog.php`); booking with referring doctor, discount (admin/accountant), payment +
  reference, order # `LAB-YYMM-00001`, 80mm receipt; worklist; sample collect → result entry with auto H/L
  flags → verify (lab/admin) → A4 report print (verified tests only); verified results locked except for
  admin amendment; due collection, cancel with refund (blocked once verified); patient ledger (module
  laboratory); doctor lab commission (% or fixed per doctor) flows into doctor payouts; lab income report;
  lab stats on dashboard; lab history on patient page.
- [x] **Phase 4** – Medical store (module `pharmacy`): medicines with barcode/rack/reorder level, batch-wise
  stock with expiry, purchases (bonus qty, bill discount, partial payment), suppliers with ledger, payments
  (reference required for non-cash) and goods returns, POS with barcode search and FEFO (earliest expiry
  sold first, expired stock never sold), walk-in cash or hospital-patient credit (goes to patient ledger),
  80mm bill, customer returns (discount-adjusted, settles dues first then cash refund), stock adjustment,
  stock card, reports (sales & profit, medicine-wise, stock valuation, expiry, purchases, payables);
  daily cash now includes walk-in medicine sales and cash supplier payments.
- [x] **Phase 5** – HRM & payroll (module `hrm`): employees with departments, CNIC, bank, duty time, login / doctor
  link and fixed allowances & deductions; active employees count toward the plan's employee limit. Daily attendance
  (auto-late from duty time + grace), monthly attendance sheet, holidays, leave types with yearly quota, leave
  requests (approve marks attendance, quota check with override, cancel), salary advances recovered in installments,
  monthly payroll (absent / unpaid leave / half day / late / mid-month join cut, bonus & other deductions on draft,
  recalculate, finalize, reopen, pay by cash / bank with reference), printable salary slips, payroll register CSV,
  reports (salary & advance payments, department-wise cost, leave balances); daily cash subtracts cash salaries and
  advances. Rules in `config/hms.php` → `hrm`.
- [x] **Phase 6** – Finance (module `finance`): expense categories and vouchers (reference required for non-cash),
  profit & loss (OPD + lab + medicine income − doctor shares / referral commission − medicine cost − salaries −
  expenses), cash flow, 6-month trend, dashboard profit tile; server PDFs (profit & loss, cash report, expenses,
  salary slip); daily cash includes expenses; timezone `Asia/Karachi` (`APP_TIMEZONE`); production setup:
  `.env.production.example` (MySQL), `php artisan hms:install` (super admin, no demo data), daily
  `hms:backup` (SQLite copy / mysqldump, 14 kept), `deploy/nginx.conf`, `deploy/deploy.sh` and **DEPLOY.md**.

- [x] **Phase 7** – Assets & equipment (module `assets`, admin + accountant): furniture, machines, IT, vehicles with
  code, category, department/location, quantity, make/model/serial, vendor, purchase (cash/bank purchases reach the cash
  book), warranty / AMC / next service alerts, service & repair log (cost booked automatically in Expenses →
  "Repair & Maintenance"), straight-line monthly depreciation (shown in Profit & Loss), dispose with gain/loss,
  register print + CSV, asset card print.
- [x] **Phase 8** – Platform billing: plans (price, cycle, modules, limits), hospital plan + agreed price, invoices
  (subscription renewal or other charges, discount, tax, due date), payments (full payment extends the subscription
  to the invoice period end; removing a payment rolls it back), MRR / outstanding / overdue, expired & expiring lists,
  billing settings (company, bank details, tax, reminder days), A4 invoice print, `hms:billing` daily auto-renewal
  invoices (scheduler 06:00). Hospital admin/accountant: Subscription page (plan, limits, expiry, invoices, how to pay)
  and an expiry banner 15 days before. Expired hospitals see the pending invoice on the login screen.
- [x] UI: grouped dropdown menu filtered by role, light/dark theme, print system (80mm thermal slips, A4 documents,
  report pages with hospital header, full patient history).

- [x] **Phase 9** – Clinical, indoor and panels:
  - **Prescription** (OPD): doctor's consult screen from Today's Tokens — vitals, complaints, examination, diagnosis,
    medicines from the store list (dose `1+0+1`, days, instructions, auto quantity), advised lab tests, advice,
    follow-up date and previous prescriptions. A4 print with Urdu dose timings. The medical store sees the waiting
    prescriptions and **Dispense** loads them into the POS; the lab desk sees the advised tests.
  - **IPD** (module `ipd`): wards and beds with daily rent, bed board, admission (with deposit), charges by head,
    deposits and receipts, bed shift, interim and final bill, discharge (discount for admin / accountant; extra
    deposit refunded), discharge summary print.
  - **Panels & insurance** (module `panels`, admin + accountant): companies with an agreed discount and credit limit,
    patients linked by member / card #. OPD, lab, medicine and IPD bills can go on the panel account. The panel
    statement is printable and exports to CSV. Payments are received with a write-off (the unpaid part lowers income
    in Profit & Loss).
  - **Lab report on mobile**: a QR code on the lab receipt and report opens `/report/{token}` (no login, verified
    tests only).
  - **Urdu slips**: Hospital Settings → slip language English / Urdu / both, plus a footer line.
  - **Dashboard charts** (admin / accountant): income by department for 6 months, patients and cash per day for
    30 days, new vs follow-up, top doctors / medicines / tests.
  - **Security**: change password (signs out other devices), automatic logout after N idle minutes with a 1-minute
    warning, Activity Log (logins, wrong passwords, money entries, cancellations, settings).
  - **Speed**: every page loads on demand (code splitting); charts are a separate chunk.
- [x] **Offline / LAN install**: Windows installer `HMS-Setup-x.y.z.exe` (Inno Setup) or zip (PHP + nginx + app, `deploy/offline/build.ps1`), one-click
  installer, start with Windows, automatic backups, restore, upgrade. Signed **license key** (platform → Hospitals →
  Offline license) sets modules, limits and expiry; activation screen with Install ID; renewal; 7 grace days;
  database edits and clock roll-back are caught. See **DEPLOY.md → Offline / LAN install**.
- [ ] Later: go-live on a real server (MySQL, backups, cron) and SMS / WhatsApp messages.

