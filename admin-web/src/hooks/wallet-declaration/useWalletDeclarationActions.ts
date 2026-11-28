import { useMutation, useQueryClient } from '@tanstack/react-query'
import { approveWalletDeclarationService, rejectWalletDeclarationService } from '@/services/wallet-declaration'
import { WALLET_DECLARATIONS_KEY } from './useWalletDeclarations'

export function useWalletDeclarationActions() {
  const queryClient = useQueryClient()
  const onSuccess = () => queryClient.invalidateQueries({ queryKey: WALLET_DECLARATIONS_KEY })

  const approve = useMutation({ mutationFn: (declarationId: string) => approveWalletDeclarationService(declarationId), onSuccess })
  const reject = useMutation({ mutationFn: (v: { declarationId: string; reason: string }) => rejectWalletDeclarationService(v.declarationId, v.reason), onSuccess })

  return { approve: approve.mutateAsync, reject: reject.mutateAsync }
}
