import { authFetcher } from '@/config/authFetcher'
import type { Decision } from '@/types/auth'
import type { StudentRaw } from '@/types/student'

/* ================= GET ALL ================= */
export async function getAllStudentsApi(): Promise<StudentRaw[]> {
  return authFetcher<StudentRaw[]>('/students', { method: 'GET' })
}

/* ================= CREATE (CTSV) ================= */
export async function createStudentApi(studentId: number, email: string): Promise<void> {
  await authFetcher('/students', { method: 'POST', data: { studentId, email } })
}

/* ================= ELIGIBILITY (CTSV) ================= */
export async function reviewEligibilityApi(studentId: number, decision: Decision): Promise<void> {
  await authFetcher(`/students/${studentId}/eligibility`, { method: 'POST', data: { decision } })
}

/* ================= FINANCE (KH-TC) ================= */
export async function approveFinanceApi(studentId: number, amountWei: string): Promise<void> {
  await authFetcher(`/students/${studentId}/finance`, { method: 'POST', data: { amountWei } })
}

/* ================= TEMPORARY PASSWORD (CTSV) ================= */
export async function setTemporaryPasswordApi(studentId: number, temporaryPassword: string): Promise<void> {
  await authFetcher(`/students/${studentId}/password`, { method: 'POST', data: { temporaryPassword } })
}
