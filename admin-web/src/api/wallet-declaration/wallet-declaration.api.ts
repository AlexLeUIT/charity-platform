import { authFetcher } from '@/config/authFetcher'
import type { DeclarationStatus, WalletDeclarationRaw } from '@/types/wallet-declaration'

/* ================= GET ALL (CTSV) ================= */
export async function getWalletDeclarationsApi(status?: DeclarationStatus): Promise<WalletDeclarationRaw[]> {
  return authFetcher<WalletDeclarationRaw[]>('/wallet-declarations', { method: 'GET', params: status ? { status } : {} })
}

/* ================= APPROVE — chỉ gửi mã bản khai, KHÔNG gửi ví ================= */
export async function approveWalletDeclarationApi(declarationId: string): Promise<void> {
  await authFetcher(`/wallet-declarations/${declarationId}/approve`, { method: 'POST' })
}

/* ================= REJECT ================= */
export async function rejectWalletDeclarationApi(declarationId: string, reason: string): Promise<void> {
  await authFetcher(`/wallet-declarations/${declarationId}/reject`, { method: 'POST', data: { reason } })
}
