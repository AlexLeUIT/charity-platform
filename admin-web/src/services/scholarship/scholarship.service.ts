import { issueScholarshipApi } from '@/api/scholarship'

//================= ISSUE SCHOLARSHIP (CTSV) =================
export async function issueScholarshipService(studentId: number): Promise<void> {
  await issueScholarshipApi(studentId)
}
