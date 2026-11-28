import { SigningKey, Wallet } from 'ethers'

// Cặp khoá ECDH secp256k1 dùng để MỞ NOTE — khác khoá ví (C5: sinh viên có hai khoá).
// Khoá công khai dạng 0x04 + X + Y, giống `derivePublicKeyFromPrivateKey` của backend.
export interface NoteKeyPair {
  privateKey: string
  publicKey: string
}

export function generateNoteKeyPair(): NoteKeyPair {
  const privateKey = Wallet.createRandom().privateKey
  return { privateKey, publicKey: notePublicKeyOf(privateKey) }
}

export function notePublicKeyOf(privateKey: string): string {
  return new SigningKey(privateKey).publicKey
}
