// Đúng khuôn `POST /api/student/login`.
export interface StudentIdentity {
  universityId: string
  studentId: number
  mustChangePassword: boolean
}

// Điều trang cần để chặn / chuyển trang — lấy từ lúc đăng nhập hoặc từ `/student/me`.
export interface StudentSession {
  studentId: number
  mustChangePassword: boolean
}
