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
