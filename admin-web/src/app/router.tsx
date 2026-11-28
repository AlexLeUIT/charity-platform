import { Navigate, createBrowserRouter } from 'react-router-dom'
import LoginPage from './auth/login/page'
import ProtectedLayout from './protected/layout'
import DashboardPage from './protected/dashboard/page'
import PoolsPage from './protected/dashboard/pools/page'
import ScholarshipsPage from './protected/dashboard/scholarships/page'
import StudentsPage from './protected/dashboard/students/page'
import WalletDeclarationsPage from './protected/dashboard/wallet-declarations/page'
import WithdrawalsPage from './protected/dashboard/withdrawals/page'
import CharityLoginPage from './charity/login/page'
import CharityDashboardPage from './charity/dashboard/page'

// Đường dẫn = tên thư mục, như repo mẫu Love-Lawn (Next.js); với Vite thì nối tay ở đây.
export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/protected/dashboard" replace /> },
  { path: '/auth/login', element: <LoginPage /> },
  { path: '/charity/login', element: <CharityLoginPage /> },
  { path: '/charity/dashboard', element: <CharityDashboardPage /> },
  {
    path: '/protected',
    element: <ProtectedLayout />,
    children: [
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'dashboard/students', element: <StudentsPage /> },
      { path: 'dashboard/wallet-declarations', element: <WalletDeclarationsPage /> },
      { path: 'dashboard/scholarships', element: <ScholarshipsPage /> },
      { path: 'dashboard/pools', element: <PoolsPage /> },
      { path: 'dashboard/withdrawals', element: <WithdrawalsPage /> },
    ],
  },
  { path: '*', element: <Navigate to="/protected/dashboard" replace /> },
])
