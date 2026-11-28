import { useState, type FormEvent } from 'react'
import Button from '@/components/Button'
import CardSection from '@/components/CardSection'
import DataTable from '@/components/DataTable'
import { Field } from '@/components/Form'
import Notice from '@/components/Notice'
import { charityApi } from '@/api/charity/charity.api'
import { useActionNotice } from '@/hooks/useActionNotice'
import { useCharityList } from '@/hooks/charity/useCharityList'
import type { CharityRole, HouseholdListRaw } from '@/types/charity/charity.raw'
import DisputePanel from './DisputePanel'

export default function CommunePanel({ role }: { role: CharityRole }) {
  const households = useCharityList(charityApi.households)
  const lists = useCharityList(charityApi.householdLists)
  const { busy, message, run } = useActionNotice()
  const [householdCode, setHouseholdCode] = useState('')
  const [pk, setPk] = useState('')
  const [amount, setAmount] = useState('')
  const officer = role === 'COMMUNE_OFFICER'

  async function reloadAll() {
    await Promise.all([households.reload(), lists.reload()])
  }

  async function addHousehold(event: FormEvent) {
    event.preventDefault()
    const ok = await run(
      () => charityApi.addHousehold({ householdCode: householdCode.trim(), pk: pk.trim(), amount: amount.trim() }),
      `Household ${householdCode} verified`,
    )
    if (ok) {
      setHouseholdCode('')
      setPk('')
      await reloadAll()
    }
  }

  async function submitList() {
    if (await run(() => charityApi.submitHouseholdList(), 'List sent to the commune leader')) await reloadAll()
  }

  async function review(list: HouseholdListRaw, decision: 'approve' | 'reject') {
    const text = decision === 'approve' ? 'List published on-chain' : 'List rejected'
    if (await run(() => charityApi.reviewHouseholdList(list.listId, decision), text)) await reloadAll()
  }

  return (
    <>
      <Notice message={message} />
      {officer && (
        <CardSection title="Verify a household">
          <form className="inline-form" onSubmit={addHousehold}>
            <Field label="Household code">
              <input name="householdCode" value={householdCode} onChange={(e) => setHouseholdCode(e.target.value)} />
            </Field>
            <Field label="Recipient public key (pk)" hint="Shown on the recipient's phone">
              <input name="pk" size={70} value={pk} onChange={(e) => setPk(e.target.value)} />
            </Field>
            <Field label="Amount">
              <input name="amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
            <Button type="submit" disabled={busy}>
              Add household
            </Button>
          </form>
        </CardSection>
      )}
      <CardSection title="Households">
        <DataTable
          rows={households.rows}
          rowKey={(row) => row.householdId}
          empty="No household yet"
          columns={[
            { header: 'Code', render: (row) => row.householdCode },
            { header: 'Amount', render: (row) => row.amount },
            { header: 'Leaf', render: (row) => `${row.commitment.slice(0, 18)}…` },
            { header: 'Verified by', render: (row) => row.verifiedBy },
            { header: 'Status', render: (row) => row.status },
          ]}
        />
        {officer && (
          <div>
            <Button disabled={busy} onClick={submitList}>
              Submit list to the leader
            </Button>
          </div>
        )}
      </CardSection>
      <CardSection title="Recipient lists">
        <DataTable
          rows={lists.rows}
          rowKey={(row) => row.listId}
          empty="No list yet"
          columns={[
            { header: 'Root', render: (row) => `${row.root.slice(0, 18)}…` },
            { header: 'Households', render: (row) => row.leafCount },
            { header: 'Submitted by', render: (row) => row.submittedBy },
            { header: 'Status', render: (row) => row.status },
            { header: 'Gas', render: (row) => row.gasUsed ?? '-' },
            {
              header: 'Action',
              render: (row) =>
                !officer &&
                row.status === 'SUBMITTED' && (
                  <div className="row-actions">
                    <Button disabled={busy} onClick={() => review(row, 'approve')}>
                      Publish list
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
      {!officer && <DisputePanel />}
    </>
  )
}
