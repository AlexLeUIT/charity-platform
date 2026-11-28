import { useState, type FormEvent } from 'react'
import Button from '@/components/Button'
import CardSection from '@/components/CardSection'
import DataTable from '@/components/DataTable'
import { Field } from '@/components/Form'
import Notice from '@/components/Notice'
import { charityApi } from '@/api/charity/charity.api'
import { useActionNotice } from '@/hooks/useActionNotice'
import { useCharityList } from '@/hooks/charity/useCharityList'
import type { CharityRole, DonationBatchRaw, PayoutRequestRaw } from '@/types/charity/charity.raw'

function calldataFromPackage(text: string) {
  const trimmed = text.trim()
  if (trimmed.startsWith('0x')) return trimmed
  const parsed = JSON.parse(trimmed)
  if (typeof parsed?.calldata !== 'string') throw new Error('The proof package has no calldata')
  return parsed.calldata as string
}

export default function OrganizationPanel({ role }: { role: CharityRole }) {
  const batches = useCharityList(charityApi.donationBatches)
  const campaigns = useCharityList(charityApi.campaigns)
  const requests = useCharityList(charityApi.payoutRequests)
  const { busy, message, run } = useActionNotice()
  const accountant = role === 'ACCOUNTANT'
  const [reference, setReference] = useState('')
  const [amounts, setAmounts] = useState('')
  const [campaignName, setCampaignName] = useState('')
  const [epoch, setEpoch] = useState('')
  const [limit, setLimit] = useState('1')
  const [windowSeconds, setWindowSeconds] = useState('3600')
  const [campaignId, setCampaignId] = useState('')
  const [proofPackage, setProofPackage] = useState('')
  const [bankAccount, setBankAccount] = useState('')
  const [codes, setCodes] = useState<Record<string, string>>({})

  async function reloadAll() {
    await Promise.all([batches.reload(), campaigns.reload(), requests.reload()])
  }

  async function act(action: () => Promise<unknown>, text: string) {
    const ok = await run(action, text)
    if (ok) await reloadAll()
    return ok
  }

  async function enterBatch(event: FormEvent) {
    event.preventDefault()
    const list = amounts.split(/[\s,]+/).filter(Boolean)
    if (await act(() => charityApi.enterDonationBatch(reference.trim(), list), 'Donation batch entered')) {
      setReference('')
      setAmounts('')
    }
  }

  async function createCampaign(event: FormEvent) {
    event.preventDefault()
    await act(
      () =>
        charityApi.createCampaign({
          name: campaignName.trim(),
          epoch: Number(epoch),
          maxPerNullifier: Number(limit),
          disputeWindowSeconds: Number(windowSeconds),
        }),
      'Campaign contract deployed',
    )
  }

  async function submitPayout(event: FormEvent) {
    event.preventDefault()
    const chosen = campaignId || campaigns.rows[0]?.campaignId || ''
    const ok = await act(
      () => charityApi.submitPayoutRequest(chosen, calldataFromPackage(proofPackage), bankAccount.trim()),
      'Payout request is waiting for the accountant',
    )
    if (ok) {
      setProofPackage('')
      setBankAccount('')
    }
  }

  const reviewBatch = (batch: DonationBatchRaw, decision: 'approve' | 'reject') =>
    act(() => charityApi.reviewDonationBatch(batch.batchId, decision), `Batch ${batch.reference}: ${decision}d`)

  const reviewRequest = (request: PayoutRequestRaw, decision: 'approve' | 'reject') =>
    act(() => charityApi.reviewPayoutRequest(request.requestId, decision), `Payout request ${decision}d`)

  const recordRequest = (request: PayoutRequestRaw) =>
    act(
      () => charityApi.recordPayout(request.requestId, codes[request.requestId] ?? ''),
      'Transfer recorded on-chain',
    )

  return (
    <>
      <Notice message={message} />
      <CardSection title="Donation batches">
        <form className="inline-form" onSubmit={enterBatch}>
          <Field label="Bank statement reference">
            <input name="reference" value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <Field label="Amounts" hint="Separated by spaces or commas">
            <input name="amounts" value={amounts} onChange={(e) => setAmounts(e.target.value)} />
          </Field>
          <Button type="submit" disabled={busy}>
            Enter batch
          </Button>
        </form>
        <DataTable
          rows={batches.rows}
          rowKey={(row) => row.batchId}
          empty="No donation batch"
          columns={[
            { header: 'Reference', render: (row) => row.reference },
            { header: 'Total', render: (row) => row.total },
            { header: 'Entered by', render: (row) => row.enteredBy },
            { header: 'Status', render: (row) => row.status },
            {
              header: 'Action',
              render: (row) =>
                accountant &&
                row.status === 'PENDING' && (
                  <div className="row-actions">
                    <Button disabled={busy} onClick={() => reviewBatch(row, 'approve')}>
                      Record batch
                    </Button>
                    <Button variant="danger" disabled={busy} onClick={() => reviewBatch(row, 'reject')}>
                      Reject
                    </Button>
                  </div>
                ),
            },
          ]}
        />
      </CardSection>

      <CardSection title="Campaigns">
        {accountant && (
          <form className="inline-form" onSubmit={createCampaign}>
            <Field label="Name">
              <input name="campaignName" value={campaignName} onChange={(e) => setCampaignName(e.target.value)} />
            </Field>
            <Field label="Epoch">
              <input name="epoch" value={epoch} onChange={(e) => setEpoch(e.target.value)} />
            </Field>
            <Field label="Payouts per household" hint="0 = no limit">
              <input name="maxPerNullifier" value={limit} onChange={(e) => setLimit(e.target.value)} />
            </Field>
            <Field label="Answer window (seconds)">
              <input name="disputeWindowSeconds" value={windowSeconds} onChange={(e) => setWindowSeconds(e.target.value)} />
            </Field>
            <Button type="submit" disabled={busy}>
              Create campaign
            </Button>
          </form>
        )}
        <DataTable
          rows={campaigns.rows}
          rowKey={(row) => row.campaignId}
          empty="No campaign"
          columns={[
            { header: 'Name', render: (row) => row.name },
            { header: 'Organization', render: (row) => row.organizationCode },
            { header: 'Epoch', render: (row) => row.epoch },
            { header: 'Contract', render: (row) => row.disbursement },
          ]}
        />
      </CardSection>

      <CardSection title="Payout requests">
        {!accountant && (
          <form className="card" onSubmit={submitPayout}>
            <Field label="Campaign">
              <select name="campaignId" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
                {campaigns.rows.map((campaign) => (
                  <option key={campaign.campaignId} value={campaign.campaignId}>
                    {campaign.name} · epoch {campaign.epoch}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Proof package from the recipient">
              <textarea name="proofPackage" rows={4} value={proofPackage} onChange={(e) => setProofPackage(e.target.value)} />
            </Field>
            <Field label="Recipient bank account">
              <input name="bankAccount" value={bankAccount} onChange={(e) => setBankAccount(e.target.value)} />
            </Field>
            <div>
              <Button type="submit" disabled={busy}>
                Send for approval
              </Button>
            </div>
          </form>
        )}
        <DataTable
          rows={requests.rows}
          rowKey={(row) => row.requestId}
          empty="No payout request"
          columns={[
            { header: 'Amount', render: (row) => row.amount },
            { header: 'Bank account', render: (row) => row.bankAccount },
            { header: 'Created by', render: (row) => row.createdBy },
            { header: 'Status', render: (row) => row.status },
            { header: 'Payout', render: (row) => row.payoutId ?? '-' },
            { header: 'Transaction code', render: (row) => row.transactionCode ?? '-' },
            {
              header: 'Action',
              render: (row) => {
                if (!accountant) return null
                if (row.status === 'PENDING') {
                  return (
                    <div className="row-actions">
                      <Button disabled={busy} onClick={() => reviewRequest(row, 'approve')}>
                        Approve payout
                      </Button>
                      <Button variant="danger" disabled={busy} onClick={() => reviewRequest(row, 'reject')}>
                        Reject
                      </Button>
                    </div>
                  )
                }
                if (row.status === 'APPROVED') {
                  return (
                    <div className="row-actions">
                      <input
                        name={`transactionCode-${row.requestId}`}
                        placeholder="Bank transaction code"
                        value={codes[row.requestId] ?? ''}
                        onChange={(e) => setCodes({ ...codes, [row.requestId]: e.target.value })}
                      />
                      <Button disabled={busy} onClick={() => recordRequest(row)}>
                        Record transfer
                      </Button>
                    </div>
                  )
                }
                return null
              },
            },
          ]}
        />
      </CardSection>
    </>
  )
}
