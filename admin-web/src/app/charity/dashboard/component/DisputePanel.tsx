import { useState } from 'react'
import Button from '@/components/Button'
import CardSection from '@/components/CardSection'
import DataTable from '@/components/DataTable'
import Notice from '@/components/Notice'
import { charityApi } from '@/api/charity/charity.api'
import { useActionNotice } from '@/hooks/useActionNotice'
import { useCharityList } from '@/hooks/charity/useCharityList'
import type { DisputeRaw } from '@/types/charity/charity.raw'

export default function DisputePanel() {
  const disputes = useCharityList(charityApi.disputes)
  const { busy, message, run } = useActionNotice()
  const [evidence, setEvidence] = useState<Record<string, string>>({})
  const keyOf = (row: DisputeRaw) => `${row.campaignId}-${row.payoutId}`

  async function resolve(row: DisputeRaw) {
    const ok = await run(
      () => charityApi.resolveDispute(row.campaignId, row.payoutId, evidence[keyOf(row)] ?? ''),
      `Payout ${row.payoutId} resolved`,
    )
    if (ok) await disputes.reload()
  }

  return (
    <CardSection title="Disputes">
      <Notice message={message} />
      <DataTable
        rows={disputes.rows}
        rowKey={keyOf}
        empty="No dispute"
        columns={[
          { header: 'Campaign', render: (row) => row.campaignName },
          { header: 'Organization', render: (row) => row.organizationCode },
          { header: 'Payout', render: (row) => row.payoutId },
          { header: 'Amount', render: (row) => row.amount },
          { header: 'Transaction code', render: (row) => row.transactionCode ?? '-' },
          { header: 'Status', render: (row) => row.status },
          {
            header: 'Resolution',
            render: (row) =>
              row.status === 'Disputed' ? (
                <div className="row-actions">
                  <input
                    name={`evidence-${keyOf(row)}`}
                    placeholder="What was checked and done"
                    value={evidence[keyOf(row)] ?? ''}
                    onChange={(e) => setEvidence({ ...evidence, [keyOf(row)]: e.target.value })}
                  />
                  <Button disabled={busy} onClick={() => resolve(row)}>
                    Resolve
                  </Button>
                </div>
              ) : (
                row.resolution
              ),
          },
        ]}
      />
    </CardSection>
  )
}
