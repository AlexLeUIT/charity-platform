import { adaptWalletDeclarations } from '@/adapters/wallet-declaration'
import { approveWalletDeclarationApi, getWalletDeclarationsApi, rejectWalletDeclarationApi } from '@/api/wallet-declaration'
import type { DeclarationStatus, WalletDeclarationEntity } from '@/types/wallet-declaration'

//================= GET DECLARATIONS (CTSV) =================
export async function getWalletDeclarationsService(status?: DeclarationStatus): Promise<WalletDeclarationEntity[]> {
  return adaptWalletDeclarations(await getWalletDeclarationsApi(status))
}

//================= APPROVE — ví đăng ký đúng là ví sinh viên đã khai và đã ký =================
export async function approveWalletDeclarationService(declarationId: string): Promise<void> {
  await approveWalletDeclarationApi(declarationId)
}

//================= REJECT — sinh viên sẽ thấy lý do =================
export async function rejectWalletDeclarationService(declarationId: string, reason: string): Promise<void> {
  await rejectWalletDeclarationApi(declarationId, reason.trim())
}
