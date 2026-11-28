import { useQuery } from '@tanstack/react-query'
import { getWalletDeclarationsService } from '@/services/wallet-declaration'
import type { DeclarationStatus } from '@/types/wallet-declaration'

export const WALLET_DECLARATIONS_KEY = ['wallet-declarations']

export function useWalletDeclarations(status?: DeclarationStatus, enabled = true) {
  const { data, isLoading, error } = useQuery({
    queryKey: [...WALLET_DECLARATIONS_KEY, status ?? 'ALL'],
    queryFn: () => getWalletDeclarationsService(status),
    enabled,
  })
  return { declarations: data ?? [], isLoading, error: error ? error.message : null }
}
