export type DeclarationStatus = 'PENDING' | 'APPROVED' | 'REJECTED'

// Đúng khuôn một dòng của GET /api/wallet-declarations.
export interface WalletDeclarationRaw {
  declarationId: string
  poolId: string
  programName: string | null
  studentId: number | null
  email: string | null
  walletAddress: string
  publicKey: string
  spendingPublicKey: string
  chainId: string
  status: DeclarationStatus
  reviewedBy: string | null
  reviewedAt: string | null
  rejectReason: string | null
  createdAt: string
}
