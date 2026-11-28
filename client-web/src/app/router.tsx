import { Navigate, createBrowserRouter } from 'react-router-dom'
import ChangePasswordPage from './auth/change-password/page'
import LoginPage from './auth/login/page'
import ProtectedLayout from './protected/layout'
import DashboardPage from './protected/dashboard/page'
import WalletPage from './protected/dashboard/wallet/page'
import WithdrawalPage from './protected/dashboard/withdrawal/page'
import RecipientPage from './recipient/page'

// Đường dẫn = tên thư mục, như repo mẫu Love-Lawn (Next.js); với Vite thì nối tay ở đây.
export const router = createBrowserRouter([
  { path: '/', element: <Navigate to="/protected/dashboard" replace /> },
  { path: '/auth/login', element: <LoginPage /> },
  { path: '/auth/change-password', element: <ChangePasswordPage /> },
  { path: '/recipient', element: <RecipientPage /> },
  {
    path: '/protected',
    element: <ProtectedLayout />,
    children: [
      { path: 'dashboard', element: <DashboardPage /> },
      { path: 'dashboard/wallet', element: <WalletPage /> },
      { path: 'dashboard/withdrawal', element: <WithdrawalPage /> },
    ],
  },
  { path: '*', element: <Navigate to="/protected/dashboard" replace /> },
])
