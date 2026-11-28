import { adaptWithdrawals } from '@/adapters/withdrawal'
import { getWithdrawalsApi, reviewWithdrawalApi } from '@/api/withdrawal'
import type { Decision } from '@/types/auth'
import type { WithdrawalEntity, WithdrawalStatus } from '@/types/withdrawal'

//================= GET WITHDRAWALS =================
export async function getWithdrawalsService(status?: WithdrawalStatus): Promise<WithdrawalEntity[]> {
  return adaptWithdrawals(await getWithdrawalsApi(status))
}

//================= REVIEW (KH-TC) — duyệt thì chi tiền tới đúng ví đã đăng ký =================
export async function reviewWithdrawalService(requestId: string, decision: Decision): Promise<void> {
  await reviewWithdrawalApi(requestId, decision)
}
