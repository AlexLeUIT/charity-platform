import { declareWalletApi, requestWalletChallengeApi } from '@/api/wallet'
import type { DeclarationPublicParts, DeclarationResultRaw } from '@/types/wallet'

//================= DECLARE WALLET =================
// Xin tin nhắn do server dựng → ví của sinh viên ký → nộp phần công khai + chữ ký.
// `sign` do trang truyền vào (ví tạo mới hoặc MetaMask) — khoá ví không đi qua đây.
export async function declareWalletService(
  parts: DeclarationPublicParts,
  sign: (message: string) => Promise<string>,
): Promise<DeclarationResultRaw> {
  const challenge = await requestWalletChallengeApi(parts)
  const signature = await sign(challenge.message)
  return declareWalletApi(parts, signature)
}
