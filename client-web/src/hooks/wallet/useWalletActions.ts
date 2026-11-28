import { useMutation, useQueryClient } from '@tanstack/react-query'
import { STUDENT_OVERVIEW_KEY } from '@/hooks/student'
import { declareWalletService } from '@/services/wallet'
import type { DeclarationPublicParts } from '@/types/wallet'

export function useWalletActions() {
  const queryClient = useQueryClient()

  const declare = useMutation({
    mutationFn: (v: { parts: DeclarationPublicParts; sign: (message: string) => Promise<string> }) => declareWalletService(v.parts, v.sign),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: STUDENT_OVERVIEW_KEY }),
  })

  return { declare: declare.mutateAsync }
}
