import { authFetcher } from '@/config/authFetcher'
import type { StudentOverviewRaw } from '@/types/student'

/* ================= OVERVIEW — hồ sơ, pool, bản khai, suất của CHÍNH mình ================= */
export async function getStudentOverviewApi(): Promise<StudentOverviewRaw> {
  return authFetcher<StudentOverviewRaw>('/student/me', { method: 'GET' })
}
