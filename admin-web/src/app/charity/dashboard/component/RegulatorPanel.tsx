import Button from '@/components/Button'
import CardSection from '@/components/CardSection'
import DataTable from '@/components/DataTable'
import Notice from '@/components/Notice'
import { charityApi } from '@/api/charity/charity.api'
import { useActionNotice } from '@/hooks/useActionNotice'
import { useCharityList } from '@/hooks/charity/useCharityList'
import type { PartyRaw } from '@/types/charity/charity.raw'
import DisputePanel from './DisputePanel'

export default function RegulatorPanel() {
  const registrations = useCharityList(charityApi.registrations)
  const { busy, message, run } = useActionNotice()

  async function review(party: PartyRaw, decision: 'approve' | 'reject') {
    const ok = await run(() => charityApi.reviewRegistration(party.code, decision), `${party.code}: ${decision}d`)
    if (ok) await registrations.reload()
  }

  return (
    <>
      <CardSection title="Registrations">
        <Notice message={message} />
        <DataTable
          rows={registrations.rows}
          rowKey={(row) => row.partyId}
          empty="No application"
          columns={[
            { header: 'Code', render: (row) => row.code },
            { header: 'Type', render: (row) => row.kind },
            { header: 'Name', render: (row) => row.name },
            { header: 'Account', render: (row) => row.account },
            { header: 'Status', render: (row) => row.status },
            {
              header: 'Action',
              render: (row) =>
                row.status === 'PENDING' && (
                  <div className="row-actions">
                    <Button disabled={busy} onClick={() => review(row, 'approve')}>
                      Approve {row.code}
                    </Button>
                    <Button variant="danger" disabled={busy} onClick={() => review(row, 'reject')}>
                      Reject
                    </Button>
                  </div>
                ),
            },
          ]}
        />
      </CardSection>
      <DisputePanel />
    </>
  )
}
