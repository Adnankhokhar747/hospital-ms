import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { lazy, Suspense, type ComponentType } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { AuthProvider, useAuth } from './lib/auth'
import Login from './pages/Login'
import { HospitalLayout, PlatformLayout } from './components/Layouts'

const PlatformDashboard = lazy(() => import('./pages/platform/Dashboard'))
const Hospitals = lazy(() => import('./pages/platform/Hospitals'))
const HospitalDashboard = lazy(() => import('./pages/hospital/Dashboard'))
const TokenDesk = lazy(() => import('./pages/hospital/TokenDesk'))
const Queue = lazy(() => import('./pages/hospital/Queue'))
const QueueBoard = lazy(() => import('./pages/hospital/QueueBoard'))
const Patients = lazy(() => import('./pages/hospital/Patients'))
const PatientDetail = lazy(() => import('./pages/hospital/PatientDetail'))
const Doctors = lazy(() => import('./pages/hospital/Doctors'))
const Users = lazy(() => import('./pages/hospital/Users'))
const Reports = lazy(() => import('./pages/hospital/Reports'))
const DoctorShare = lazy(() => import('./pages/hospital/DoctorShare'))
const DoctorStatement = lazy(() => import('./pages/hospital/DoctorStatement'))
const MyEarnings = lazy(() => import('./pages/hospital/MyEarnings'))
const LabBooking = lazy(() => import('./pages/lab/LabBooking'))
const LabOrders = lazy(() => import('./pages/lab/LabOrders'))
const LabOrderDetail = lazy(() => import('./pages/lab/LabOrderDetail'))
const LabTests = lazy(() => import('./pages/lab/LabTests'))
const Pos = lazy(() => import('./pages/pharmacy/Pos'))
const Sales = lazy(() => import('./pages/pharmacy/Sales'))
const SaleDetail = lazy(() => import('./pages/pharmacy/SaleDetail'))
const Medicines = lazy(() => import('./pages/pharmacy/Medicines'))
const MedicineDetail = lazy(() => import('./pages/pharmacy/MedicineDetail'))
const Purchases = lazy(() => import('./pages/pharmacy/Purchases'))
const NewPurchase = lazy(() => import('./pages/pharmacy/NewPurchase'))
const PurchaseDetail = lazy(() => import('./pages/pharmacy/PurchaseDetail'))
const Suppliers = lazy(() => import('./pages/pharmacy/Suppliers'))
const SupplierLedger = lazy(() => import('./pages/pharmacy/SupplierLedger'))
const PharmacyReports = lazy(() => import('./pages/pharmacy/PharmacyReports'))
const Employees = lazy(() => import('./pages/hrm/Employees'))
const EmployeeDetail = lazy(() => import('./pages/hrm/EmployeeDetail'))
const Attendance = lazy(() => import('./pages/hrm/Attendance'))
const Leaves = lazy(() => import('./pages/hrm/Leaves'))
const Payroll = lazy(() => import('./pages/hrm/Payroll'))
const PayrollRunDetail = lazy(() => import('./pages/hrm/PayrollRunDetail'))
const Advances = lazy(() => import('./pages/hrm/Advances'))
const HrSetup = lazy(() => import('./pages/hrm/HrSetup'))
const HrReports = lazy(() => import('./pages/hrm/HrReports'))
const Expenses = lazy(() => import('./pages/finance/Expenses'))
const ProfitLoss = lazy(() => import('./pages/finance/ProfitLoss'))
const Billing = lazy(() => import('./pages/platform/Billing'))
const Plans = lazy(() => import('./pages/platform/Plans'))
const PlatformSettingsPage = lazy(() => import('./pages/platform/Settings'))
const Subscription = lazy(() => import('./pages/hospital/Subscription'))
const Assets = lazy(() => import('./pages/assets/Assets'))
const AssetDetail = lazy(() => import('./pages/assets/AssetDetail'))
const PublicReport = lazy(() => import('./pages/PublicReport'))
const Activate = lazy(() => import('./pages/Activate'))
const LicensePage = lazy(() => import('./pages/hospital/LicensePage'))
const Consultation = lazy(() => import('./pages/hospital/Consultation'))
const Prescriptions = lazy(() => import('./pages/pharmacy/Prescriptions'))
const Admissions = lazy(() => import('./pages/ipd/Admissions'))
const BedBoard = lazy(() => import('./pages/ipd/BedBoard'))
const AdmissionDetail = lazy(() => import('./pages/ipd/AdmissionDetail'))
const IpdSetup = lazy(() => import('./pages/ipd/IpdSetup'))
const Panels = lazy(() => import('./pages/panels/Panels'))
const PanelDetail = lazy(() => import('./pages/panels/PanelDetail'))
const HospitalSettings = lazy(() => import('./pages/hospital/HospitalSettings'))
const ActivityLog = lazy(() => import('./pages/hospital/ActivityLog'))

/** Pages load on demand (code splitting) so the first screen opens fast on slow counters. */
function Loading() {
  return <div className="flex h-40 items-center justify-center text-sm text-slate-500">Loading…</div>
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const page = (C: ComponentType<any>, props: Record<string, unknown> = {}) => <Suspense fallback={<Loading />}><C {...props} /></Suspense>

const queryClient = new QueryClient({
  defaultOptions: { queries: { refetchOnWindowFocus: false, retry: 1 } },
})

function Home() {
  const { user, loading } = useAuth()
  if (loading) return null
  if (!user) return <Navigate to="/login" replace />
  return <Navigate to={user.is_super_admin ? '/platform' : '/app'} replace />
}

const router = createBrowserRouter([
  { path: '/', element: <Home /> },
  { path: '/login', element: <Login /> },
  { path: '/report/:token', element: page(PublicReport) },
  { path: '/activate', element: page(Activate) },
  {
    path: '/platform',
    element: <PlatformLayout />,
    children: [
      { index: true, element: page(PlatformDashboard) },
      { path: 'hospitals', element: page(Hospitals) },
      { path: 'billing', element: page(Billing) },
      { path: 'plans', element: page(Plans) },
      { path: 'settings', element: page(PlatformSettingsPage) },
    ],
  },
  { path: '/app/queue-board', element: page(QueueBoard) },
  {
    path: '/app',
    element: <HospitalLayout />,
    children: [
      { index: true, element: page(HospitalDashboard) },
      { path: 'token', element: page(TokenDesk) },
      { path: 'queue', element: page(Queue) },
      { path: 'patients', element: page(Patients) },
      { path: 'patients/:id', element: page(PatientDetail) },
      { path: 'doctors', element: page(Doctors) },
      { path: 'users', element: page(Users) },
      { path: 'reports', element: page(Reports) },
      { path: 'doctor-share', element: page(DoctorShare) },
      { path: 'doctor-share/:id', element: page(DoctorStatement) },
      { path: 'my-earnings', element: page(MyEarnings) },
      { path: 'lab', element: page(LabOrders) },
      { path: 'lab/new', element: page(LabBooking) },
      { path: 'lab/orders/:id', element: page(LabOrderDetail) },
      { path: 'lab/tests', element: page(LabTests) },
      { path: 'pharmacy', element: <Navigate to="/app/pharmacy/sales" replace /> },
      { path: 'pharmacy/pos', element: page(Pos) },
      { path: 'pharmacy/sales', element: page(Sales) },
      { path: 'pharmacy/sales/:id', element: page(SaleDetail) },
      { path: 'pharmacy/medicines', element: page(Medicines) },
      { path: 'pharmacy/medicines/:id', element: page(MedicineDetail) },
      { path: 'pharmacy/purchases', element: page(Purchases) },
      { path: 'pharmacy/purchases/new', element: page(NewPurchase) },
      { path: 'pharmacy/purchases/:id', element: page(PurchaseDetail) },
      { path: 'pharmacy/suppliers', element: page(Suppliers) },
      { path: 'pharmacy/suppliers/:id', element: page(SupplierLedger) },
      { path: 'pharmacy/reports', element: page(PharmacyReports) },
      { path: 'hrm', element: <Navigate to="/app/hrm/employees" replace /> },
      { path: 'hrm/employees', element: page(Employees) },
      { path: 'hrm/employees/:id', element: page(EmployeeDetail) },
      { path: 'hrm/attendance', element: page(Attendance) },
      { path: 'hrm/leaves', element: page(Leaves) },
      { path: 'hrm/payroll', element: page(Payroll) },
      { path: 'hrm/payroll/:id', element: page(PayrollRunDetail) },
      { path: 'hrm/advances', element: page(Advances) },
      { path: 'hrm/setup', element: page(HrSetup) },
      { path: 'hrm/reports', element: page(HrReports) },
      { path: 'finance/expenses', element: page(Expenses) },
      { path: 'finance/profit-loss', element: page(ProfitLoss) },
      { path: 'assets', element: page(Assets) },
      { path: 'assets/:id', element: page(AssetDetail) },
      { path: 'subscription', element: page(Subscription) },
      { path: 'visits/:id/consult', element: page(Consultation) },
      { path: 'prescriptions', element: page(Prescriptions, { opd: true }) },
      { path: 'pharmacy/prescriptions', element: page(Prescriptions) },
      { path: 'ipd', element: page(Admissions) },
      { path: 'ipd/beds', element: page(BedBoard) },
      { path: 'ipd/setup', element: page(IpdSetup) },
      { path: 'ipd/:id', element: page(AdmissionDetail) },
      { path: 'panels', element: page(Panels) },
      { path: 'panels/:id', element: page(PanelDetail) },
      { path: 'settings', element: page(HospitalSettings) },
      { path: 'activity', element: page(ActivityLog) },
      { path: 'license', element: page(LicensePage) },
    ],
  },
  { path: '*', element: <Navigate to="/" replace /> },
])

export default function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>
  )
}
