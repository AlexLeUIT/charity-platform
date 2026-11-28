import Badge from '@/components/Badge'
import Button from '@/components/Button'
import type { Column } from '@/components/DataTable'
import type { WalletDeclarationEntity } from '@/types/wallet-declaration'
import { formatDate } from '@/utils/date'
import { shortHex } from '@/utils/format'

export interface DeclarationRowActions {
  busy: boolean
  approve: (item: WalletDeclarationEntity) => void
  reject: (item: WalletDeclarationEntity) => void
}

export function buildDeclarationColumns(actions: DeclarationRowActions): Column<WalletDeclarationEntity>[] {
  return [
    { header: 'Student ID', render: (d) => d.studentId ?? '—' },
    { header: 'Program', render: (d) => d.programName ?? shortHex(d.poolId) },
    { header: 'Payout wallet', render: (d) => <code title={d.walletAddress}>{shortHex(d.walletAddress)}</code> },
    { header: 'ECDH public key', render: (d) => <code title={d.publicKey}>{shortHex(d.publicKey)}</code> },
    { header: 'pk', render: (d) => <code title={d.spendingPublicKey}>{shortHex(d.spendingPublicKey)}</code> },
    { header: 'Submitted at', render: (d) => formatDate(d.createdAt) },
    { header: 'Status', render: (d) => <Badge status={d.status} /> },
    {
      header: 'Actions',
      render: (d) =>
        d.isPending ? (
          <div className="row-actions">
            <Button disabled={actions.busy} onClick={() => actions.approve(d)}>Approve</Button>
            <Button variant="danger" disabled={actions.busy} onClick={() => actions.reject(d)}>Reject</Button>
          </div>
        ) : (
          <span className="muted">{d.rejectReason ? `Reason: ${d.rejectReason}` : d.reviewedBy ?? ''}</span>
        ),
    },
  ]
}
