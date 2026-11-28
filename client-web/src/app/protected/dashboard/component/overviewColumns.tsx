import Badge from '@/components/Badge'
import type { Column } from '@/components/DataTable'
import type { ScholarshipSummaryRaw, StudentOverviewEntity, WalletDeclarationSummaryRaw } from '@/types/student'
import { formatDate } from '@/utils/date'
import { shortHex } from '@/utils/format'

export function buildDeclarationColumns(overview: StudentOverviewEntity): Column<WalletDeclarationSummaryRaw>[] {
  return [
    { header: 'Program', render: (d) => overview.programNames[d.poolId] ?? shortHex(d.poolId) },
    { header: 'Declared wallet', render: (d) => <code title={d.walletAddress}>{shortHex(d.walletAddress)}</code> },
    { header: 'Submitted at', render: (d) => formatDate(d.createdAt) },
    { header: 'Status', render: (d) => <Badge status={d.status} /> },
    { header: 'Remarks', render: (d) => d.rejectReason ?? '' },
  ]
}

export function buildScholarshipColumns(overview: StudentOverviewEntity): Column<ScholarshipSummaryRaw>[] {
  return [
    { header: 'Program', render: (s) => overview.programNames[s.poolId] ?? shortHex(s.poolId) },
    { header: 'Recipient wallet', render: (s) => <code title={s.walletAddress}>{shortHex(s.walletAddress)}</code> },
    { header: 'Status', render: (s) => <Badge status={s.status} /> },
  ]
}
