import { authFetcher } from '@/config/authFetcher'
import type { DeclarationPublicParts, DeclarationResultRaw, WalletChallengeRaw } from '@/types/wallet'

/* ================= CHALLENGE — server dựng tin nhắn để ví ký ================= */
export async function requestWalletChallengeApi(parts: DeclarationPublicParts): Promise<WalletChallengeRaw> {
  return authFetcher<WalletChallengeRaw>('/student/wallet/challenge', { method: 'POST', data: parts })
}

/* ================= DECLARE — phần công khai + chữ ký ================= */
export async function declareWalletApi(parts: DeclarationPublicParts, signature: string): Promise<DeclarationResultRaw> {
  return authFetcher<DeclarationResultRaw>('/student/wallet', { method: 'POST', data: { ...parts, signature } })
}
