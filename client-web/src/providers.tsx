import { useEffect, useState, type ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useAuthStore } from '@/store/authSlice'

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: false } } }))
  const restore = useAuthStore((state) => state.restore)

  // Hỏi backend xem phiên còn không (`/student/me`) một lần khi mở trang.
  useEffect(() => {
    void restore()
  }, [restore])

  return <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
}
