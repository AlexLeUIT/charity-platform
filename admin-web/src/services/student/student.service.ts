import { adaptStudents } from '@/adapters/student'
import { approveFinanceApi, createStudentApi, getAllStudentsApi, reviewEligibilityApi, setTemporaryPasswordApi } from '@/api/student'
import type { Decision } from '@/types/auth'
import type { StudentEntity } from '@/types/student'
import { ethToWei } from '@/utils/format'

//================= GET ALL STUDENTS =================
export async function getStudentsService(): Promise<StudentEntity[]> {
  return adaptStudents(await getAllStudentsApi())
}

//================= CREATE STUDENT (CTSV) =================
export async function createStudentService(studentId: number, email: string): Promise<void> {
  await createStudentApi(studentId, email.trim())
}

//================= REVIEW ELIGIBILITY (CTSV) =================
export async function reviewEligibilityService(studentId: number, decision: Decision): Promise<void> {
  await reviewEligibilityApi(studentId, decision)
}

//================= APPROVE FINANCE (KH-TC) — nhập ETH, gửi wei =================
export async function approveFinanceService(studentId: number, amountEth: string): Promise<void> {
  await approveFinanceApi(studentId, ethToWei(amountEth))
}

//================= TEMPORARY PASSWORD (CTSV) =================
export async function setTemporaryPasswordService(studentId: number, temporaryPassword: string): Promise<void> {
  await setTemporaryPasswordApi(studentId, temporaryPassword)
}
