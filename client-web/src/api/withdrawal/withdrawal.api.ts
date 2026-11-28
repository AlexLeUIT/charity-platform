import { authFetcher } from '@/config/authFetcher'
import type { EncryptedNoteRaw, WithdrawalProofRequestRaw, WithdrawalSubmitResultRaw } from '@/types/withdrawal'
import type { ProofPackage } from '@/utils/proofInput'

/* ================= ENCRYPTED NOTE ================= */
export async function getEncryptedNoteApi(poolId: string): Promise<EncryptedNoteRaw> {
  return authFetcher<EncryptedNoteRaw>('/student/note', { method: 'GET', params: { poolId } })
}

/* ================= PREPARE — gói công khai ================= */
export async function prepareWithdrawalApi(poolId: string): Promise<WithdrawalProofRequestRaw> {
  return authFetcher<WithdrawalProofRequestRaw>('/student/withdrawal/prepare', { method: 'POST', data: { poolId } })
}

/* ================= SUBMIT — chỉ proof + bốn giá trị công khai + cid ================= */
export async function submitWithdrawalApi(proofPackage: ProofPackage): Promise<WithdrawalSubmitResultRaw> {
  return authFetcher<WithdrawalSubmitResultRaw>('/student/withdrawal', { method: 'POST', data: proofPackage })
}
