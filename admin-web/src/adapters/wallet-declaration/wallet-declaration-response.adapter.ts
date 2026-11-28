import type { WalletDeclarationEntity, WalletDeclarationRaw } from '@/types/wallet-declaration'

export function adaptWalletDeclaration(raw: WalletDeclarationRaw): WalletDeclarationEntity {
  return { ...raw, isPending: raw.status === 'PENDING' }
}

export function adaptWalletDeclarations(raws: WalletDeclarationRaw[]): WalletDeclarationEntity[] {
  return raws.map(adaptWalletDeclaration)
}
