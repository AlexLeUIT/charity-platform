import { create } from 'zustand'
import type { StudentSecrets } from '@/crypto'

// Khoá của sinh viên CHỈ nằm trong bộ nhớ trang: không ghi localStorage, không gửi đi.
// Đóng tab / đăng xuất là mất — muốn dùng lại thì mở tệp sao lưu.
interface SecretsState {
  secrets: StudentSecrets | null
  keep: (secrets: StudentSecrets) => void
  forget: () => void
}

export const useSecretsStore = create<SecretsState>((set) => ({
  secrets: null,
  keep: (secrets) => set({ secrets }),
  forget: () => set({ secrets: null }),
}))
