import { useEffect, useState } from 'react'
import Button from '@/components/Button'
import CardSection from '@/components/CardSection'
import { Field } from '@/components/Form'
import Notice, { type NoticeMessage } from '@/components/Notice'
import { charityApi } from '@/api/charity/charity.api'
import {
  answerPayoutService,
  ownPayoutsService,
  provePayoutService,
  type RecipientAnswer,
} from '@/services/charity/recipient.service'
import type { CampaignRaw, PayoutRaw } from '@/types/charity/charity.raw'
import { loadNullifiers, loadRecipientKeys, saveNullifier, saveRecipientKeys } from '@/utils/recipientStorage'
import { prover, type RecipientKeys } from '@/workers/proverClient'

const STATUS_LABEL: Record<string, string> = {
  AwaitingConfirmation: 'Waiting for your answer',
  Confirmed: 'You confirmed it arrived',
  Disputed: 'You reported it did not arrive',
  Resolved: 'Report resolved',
  Recorded: 'Recorded',
}

export default function RecipientPage() {
  const [keys, setKeys] = useState<RecipientKeys | null>(loadRecipientKeys)
  const [card, setCard] = useState('1')
  const [amount, setAmount] = useState('')
  const [campaigns, setCampaigns] = useState<CampaignRaw[]>([])
  const [campaignId, setCampaignId] = useState('')
  const [proofPackage, setProofPackage] = useState('')
  const [payouts, setPayouts] = useState<PayoutRaw[]>([])
  const [busy, setBusy] = useState<string | null>(null)
  const [message, setMessage] = useState<NoticeMessage | null>(null)

  useEffect(() => {
    charityApi
      .campaigns()
      .then((rows) => {
        setCampaigns(rows)
        setCampaignId((current) => current || rows[0]?.campaignId || '')
      })
      .catch((err) => setMessage({ kind: 'error', text: String(err?.message ?? err) }))
  }, [])

  const campaign = campaigns.find((candidate) => candidate.campaignId === campaignId)
  const note = { card: Number(card), amount: amount.trim() }

  async function step(label: string, action: () => Promise<string>) {
    setBusy(label)
    setMessage(null)
    try {
      setMessage({ kind: 'ok', text: await action() })
    } catch (err) {
      setMessage({ kind: 'error', text: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(null)
    }
  }

  const createKeys = () =>
    step('keys', async () => {
      const created = await prover.recipientKeys()
      saveRecipientKeys(created)
      setKeys(created)
      return 'Keys created on this device. Show the public key to the commune officer.'
    })

  const provePayout = () =>
    step('payout', async () => {
      if (!keys || !campaign) throw new Error('Create your keys and choose a campaign first')
      const proof = await provePayoutService(keys, note, campaign)
      saveNullifier(campaign.campaignId, proof.nf)
      setProofPackage(JSON.stringify({ calldata: proof.calldata, nf: proof.nf, epoch: campaign.epoch }))
      return `Proof ready in ${Math.round(proof.wall_ms / 1000)} s. Give the package to the dispatcher.`
    })

  const checkTransfers = () =>
    step('check', async () => {
      if (!campaign) throw new Error('Choose a campaign first')
      const nf = loadNullifiers()[campaign.campaignId]
      if (!nf) throw new Error('No payout proof was made on this device for this campaign')
      const own = await ownPayoutsService(campaign, nf)
      setPayouts(own)
      return own.length === 0 ? 'No transfer recorded for you yet' : `${own.length} transfer(s) found`
    })

  const answer = (payout: PayoutRaw, choice: RecipientAnswer) =>
    step(`answer-${payout.payoutId}`, async () => {
      if (!keys || !campaign) throw new Error('Keys or campaign missing')
      const result = await answerPayoutService(keys, note, campaign, payout, choice)
      setPayouts(await ownPayoutsService(campaign, payout.nf))
      return `Answer sent: ${STATUS_LABEL[result.status] ?? result.status}`
    })

  return (
    <main style={{ display: 'grid', gap: 16, padding: 24, maxWidth: 900, margin: '0 auto' }}>
      <h1>Recipient</h1>
      <p className="muted">No account and no wallet. Your secret key stays on this device.</p>
      <Notice message={message} />

      <CardSection title="1. My keys">
        {keys ? (
          <Field label="My public key (pk)" hint="The commune officer adds this key to the recipient list">
            <input readOnly data-testid="recipient-pk" value={keys.pk} />
          </Field>
        ) : (
          <div>
            <Button disabled={busy !== null} onClick={createKeys}>
              {busy === 'keys' ? 'Creating…' : 'Create my keys'}
            </Button>
          </div>
        )}
      </CardSection>

      <CardSection title="2. Receive a payout">
        <div className="inline-form">
          <Field label="Campaign">
            <select name="campaignId" value={campaignId} onChange={(e) => setCampaignId(e.target.value)}>
              {campaigns.map((row) => (
                <option key={row.campaignId} value={row.campaignId}>
                  {row.name} · {row.organizationName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Card" hint="Printed on your card, 1 if never reissued">
            <input name="card" value={card} onChange={(e) => setCard(e.target.value)} />
          </Field>
          <Field label="Amount" hint="The amount the commune approved for you">
            <input name="amount" value={amount} onChange={(e) => setAmount(e.target.value)} />
          </Field>
          <Button disabled={busy !== null} onClick={provePayout}>
            {busy === 'payout' ? 'Proving… (about a minute)' : 'Create payout proof'}
          </Button>
        </div>
        {proofPackage && (
          <Field label="Proof package for the dispatcher">
            <textarea readOnly rows={4} data-testid="proof-package" value={proofPackage} />
          </Field>
        )}
      </CardSection>

      <CardSection title="3. My transfers">
        <div>
          <Button variant="secondary" disabled={busy !== null} onClick={checkTransfers}>
            Check my transfers
          </Button>
        </div>
        {payouts.map((payout) => (
          <div key={payout.payoutId} className="card" data-testid={`payout-${payout.payoutId}`}>
            <strong>
              Transfer #{payout.payoutId}: {payout.amount}
            </strong>
            <span data-testid={`payout-status-${payout.payoutId}`}>{STATUS_LABEL[payout.status] ?? payout.status}</span>
            {payout.status === 'AwaitingConfirmation' && (
              <div className="row-actions">
                <Button disabled={busy !== null} onClick={() => answer(payout, 'received')}>
                  Received
                </Button>
                <Button variant="danger" disabled={busy !== null} onClick={() => answer(payout, 'not_received')}>
                  Not received
                </Button>
              </div>
            )}
          </div>
        ))}
      </CardSection>
    </main>
  )
}
