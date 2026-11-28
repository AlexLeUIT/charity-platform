import { authFetcher } from '@/config/authFetcher'

/* ================= ISSUE (CTSV) — tạo note, mã hoá, đưa lên IPFS ================= */
export async function issueScholarshipApi(studentId: number): Promise<void> {
  await authFetcher('/scholarships', { method: 'POST', data: { studentId } })
}
