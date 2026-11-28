import { useState } from 'react'
import Button from '@/components/Button'
import CardSection from '@/components/CardSection'
import DataTable from '@/components/DataTable'
import Loading from '@/components/Loading'
import Notice from '@/components/Notice'
import PageHeader from '@/components/PageHeader'
import { useActionNotice } from '@/hooks/useActionNotice'
import { useWalletDeclarationActions, useWalletDeclarations } from '@/hooks/wallet-declaration'
import type { DeclarationStatus } from '@/types/wallet-declaration'
import { buildDeclarationColumns } from './component/declarationColumns'

const FILTERS: { value: DeclarationStatus | undefined; label: string }[] = [
  { value: 'PENDING', label: 'Pending' },
  { value: undefined, label: 'All' },
]

export default function WalletDeclarationsPage() {
  const [status, setStatus] = useState<DeclarationStatus | undefined>('PENDING')
  const { declarations, isLoading, error } = useWalletDeclarations(status)
  const { approve, reject } = useWalletDeclarationActions()
  const { busy, message, run } = useActionNotice()

  const columns = buildDeclarationColumns({
    busy,
    approve: (d) => void run(() => approve(d.declarationId), `Wallet of ${d.studentId} approved`),
    reject: (d) => {
      const reason = window.prompt(`Reason for rejecting the declaration of ${d.studentId} (the student will see it)`)
      if (reason) void run(() => reject({ declarationId: d.declarationId, reason }), `Declaration of ${d.studentId} rejected`)
    },
  })

  return (
    <>
      <PageHeader
        title="Review student wallets"
        description="Students declare their own wallet and sign with it. Student Affairs can only approve or reject — it cannot change the wallet."
        actions={FILTERS.map((filter) => (
          <Button key={filter.label} variant={filter.value === status ? 'primary' : 'secondary'} onClick={() => setStatus(filter.value)}>
            {filter.label}
          </Button>
        ))}
      />
      <CardSection>
        <Notice message={message} />
        <Loading isLoading={isLoading} error={error} />
        {!isLoading && <DataTable rows={declarations} columns={columns} rowKey={(d) => d.declarationId} empty="No declarations" />}
      </CardSection>
    </>
  )
}
