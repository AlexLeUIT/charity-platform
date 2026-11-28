import axios from 'axios'

// Mọi lời gọi tới backend đi qua `/api` (Vite chuyển sang cổng 3001).
// Đăng nhập dùng cookie phiên HttpOnly do backend đặt: `withCredentials` để trình
// duyệt tự gửi kèm. Trang KHÔNG giữ token nào (khác Love-Lawn — xem HUONG_DAN_DX7 6.5).
export const axiosBase = axios.create({
  baseURL: '/api',
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
})

// Backend trả lỗi dạng { error: "..." } — đổi thành Error có đúng câu đó.
axiosBase.interceptors.response.use(
  (response) => response,
  (error) => {
    const message = error?.response?.data?.error ?? error?.message ?? 'Something went wrong'
    const wrapped = new Error(message) as Error & { status?: number }
    wrapped.status = error?.response?.status
    return Promise.reject(wrapped)
  },
)
