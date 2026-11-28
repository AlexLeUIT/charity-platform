// Phần CÔNG KHAI của bản khai — thân của `POST /api/student/wallet/challenge` và `/student/wallet`.
// Backend từ chối mọi body có khoá riêng / sk.
export interface DeclarationPublicParts {
  poolId: string
  walletAddress: string
  publicKey: string
  spendingPublicKey: string
}

// Tin nhắn do server dựng (chainId, pool, ví, khoá công khai, pk, nonce dùng một lần).
export interface WalletChallengeRaw {
  poolId: string
  chainId: string
  poolAddress: string
  message: string
}

export interface DeclarationResultRaw {
  declarationId: string
  status: string
}
