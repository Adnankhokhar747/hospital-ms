import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { AuthProvider, useAuth } from './lib/auth'
import Login from './pages/Login'
import { HospitalLayout, PlatformLayout } from './components/Layouts'
import PlatformDashboard from './pages/platform/Dashboard'
import Hospitals from './pages/platform/Hospitals'
import HospitalDashboard from './pages/hospital/Dashboard'
import TokenDesk from './pages/hospital/TokenDesk'
import Queue from './pages/hospital/Queue'
import QueueBoard from './pages/hospital/QueueBoard'
import Patients from './pages/hospital/Patients'
import PatientDetail from './pages/hospital/PatientDetail'
import Doctors from './pages/hospital/Doctors'
import Users from './pages/hospital/Users'
import Reports from './pages/hospital/Reports'
import DoctorShare from './pages/hospital/DoctorShare'
import DoctorStatement from './pages/hospital/DoctorStatement'
import MyEarnings from './pages/hospital/MyEarnings'
import LabBooking from './pages/lab/LabBooking'
import LabOrders from './pages/lab/LabOrders'
import LabOrderDetail from './pages/lab/LabOrderDetail'
import LabTests from './pages/lab/LabTests'
import Pos from './pages/pharmacy/Pos'
import Sales from './pages/pharmacy/Sales'
import SaleDetail from './pages/pharmacy/SaleDetail'
import Medicines from './pages/pharmacy/Medicines'
import MedicineDetail from './pages/pharmacy/MedicineDetail'
import Purchases from './pages/pharmacy/Purchases'
import NewPurchase from './pages/pharmacy/NewPurchase'
import PurchaseDetail from './pages/pharmacy/PurchaseDetail'
import Suppliers from './pages/pharmacy/Suppliers'
import SupplierLedger from './pages/pharmacy/SupplierLedger'
import PharmacyReports from './pages/pharmacy/PharmacyReports'
import Employees from './pages/hrm/Employees'
import EmployeeDetail from './pages/hrm/EmployeeDetail'
import Attendance from './pages/hrm/Attendance'
import Leaves from './pages/hrm/Leaves'
import Payroll from './pages/hrm/Payroll'
import PayrollRunDetail from './pages/hrm/PayrollRunDetail'
import Advances from './pages/hrm/Advances'
import HrSetup from './pages/hrm/HrSetup'
import HrReports from './pages/hrm/HrReports'
import Expenses from './pages/finance/Expenses'
import ProfitLoss from './pages/finance/ProfitLoss'
import Billing from './pages/platform/Billing'
import Plans from './pages/platform/Plans'
import PlatformSettingsPage from './pages/platform/Settings'
import Subscription from './pages/hospital/Subscription'
import Assets from './pages/assets/Assets'
import AssetDetail from './pages/assets/AssetDetail'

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
  {
    path: '/platform',
    element: <PlatformLayout />,
    children: [
      { index: true, element: <PlatformDashboard /> },
      { path: 'hospitals', element: <Hospitals /> },
      { path: 'billing', element: <Billing /> },
      { path: 'plans', element: <Plans /> },
      { path: 'settings', element: <PlatformSettingsPage /> },
    ],
  },
  { path: '/app/queue-board', element: <QueueBoard /> },
  {
    path: '/app',
    element: <HospitalLayout />,
    children: [
      { index: true, element: <HospitalDashboard /> },
      { path: 'token', element: <TokenDesk /> },
      { path: 'queue', element: <Queue /> },
      { path: 'patients', element: <Patients /> },
      { path: 'patients/:id', element: <PatientDetail /> },
      { path: 'doctors', element: <Doctors /> },
      { path: 'users', element: <Users /> },
      { path: 'reports', element: <Reports /> },
      { path: 'doctor-share', element: <DoctorShare /> },
      { path: 'doctor-share/:id', element: <DoctorStatement /> },
      { path: 'my-earnings', element: <MyEarnings /> },
      { path: 'lab', element: <LabOrders /> },
      { path: 'lab/new', element: <LabBooking /> },
      { path: 'lab/orders/:id', element: <LabOrderDetail /> },
      { path: 'lab/tests', element: <LabTests /> },
      { path: 'pharmacy', element: <Navigate to="/app/pharmacy/sales" replace /> },
      { path: 'pharmacy/pos', element: <Pos /> },
      { path: 'pharmacy/sales', element: <Sales /> },
      { path: 'pharmacy/sales/:id', element: <SaleDetail /> },
      { path: 'pharmacy/medicines', element: <Medicines /> },
      { path: 'pharmacy/medicines/:id', element: <MedicineDetail /> },
      { path: 'pharmacy/purchases', element: <Purchases /> },
      { path: 'pharmacy/purchases/new', element: <NewPurchase /> },
      { path: 'pharmacy/purchases/:id', element: <PurchaseDetail /> },
      { path: 'pharmacy/suppliers', element: <Suppliers /> },
      { path: 'pharmacy/suppliers/:id', element: <SupplierLedger /> },
      { path: 'pharmacy/reports', element: <PharmacyReports /> },
      { path: 'hrm', element: <Navigate to="/app/hrm/employees" replace /> },
      { path: 'hrm/employees', element: <Employees /> },
      { path: 'hrm/employees/:id', element: <EmployeeDetail /> },
      { path: 'hrm/attendance', element: <Attendance /> },
      { path: 'hrm/leaves', element: <Leaves /> },
      { path: 'hrm/payroll', element: <Payroll /> },
      { path: 'hrm/payroll/:id', element: <PayrollRunDetail /> },
      { path: 'hrm/advances', element: <Advances /> },
      { path: 'hrm/setup', element: <HrSetup /> },
      { path: 'hrm/reports', element: <HrReports /> },
      { path: 'finance/expenses', element: <Expenses /> },
      { path: 'finance/profit-loss', element: <ProfitLoss /> },
      { path: 'assets', element: <Assets /> },
      { path: 'assets/:id', element: <AssetDetail /> },
      { path: 'subscription', element: <Subscription /> },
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
