import type { WalletDeclarationRaw } from './wallet-declaration.raw'

export interface WalletDeclarationEntity extends WalletDeclarationRaw {
  isPending: boolean
}
