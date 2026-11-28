import { useAuthStore } from '@/store/authSlice'
import type { StaffRole } from '@/types/auth'

// Chỉ để ẨN nút cho gọn giao diện. Quyền thật do backend kiểm ở từng route.
export function usePermission() {
  const role = useAuthStore((state) => state.identity?.role)
  return { role, is: (wanted: StaffRole) => role === wanted }
}
