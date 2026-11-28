import { charityApi } from '@/api/charity/charity.api'
import { prover, type DisbursementProof, type RecipientKeys } from '@/workers/proverClient'
import type { CampaignRaw, PayoutRaw } from '@/types/charity/charity.raw'

export interface RecipientNote {
  card: number
  amount: string
}

export type RecipientAnswer = 'received' | 'not_received'

async function findOwnLeaf(keys: RecipientKeys, note: RecipientNote) {
  const leaf = await prover.recipientLeaf(keys.pk, note.card, note.amount)
  const lists = await charityApi.publishedLists()
  const list = lists.find((candidate) => candidate.isCurrent && candidate.commitments.includes(leaf))
  if (!list) throw new Error('Your household is not on a current published list yet')

  return { merkleIndex: list.commitments.indexOf(leaf), commitments: list.commitments }
}

async function proveFor(keys: RecipientKeys, note: RecipientNote, campaign: CampaignRaw, org: string) {
  const { merkleIndex, commitments } = await findOwnLeaf(keys, note)

  return prover.proveDisbursement({
    sk: keys.sk,
    card: note.card,
    amount: note.amount,
    epoch: campaign.epoch,
    org,
    merkle_index: merkleIndex,
    commitments,
  })
}

export async function provePayoutService(keys: RecipientKeys, note: RecipientNote, campaign: CampaignRaw) {
  return proveFor(keys, note, campaign, campaign.organization)
}

export async function ownPayoutsService(campaign: CampaignRaw, nf: string) {
  return (await charityApi.payouts(campaign.campaignId)).filter((payout) => payout.nf === nf)
}

export async function answerPayoutService(
  keys: RecipientKeys,
  note: RecipientNote,
  campaign: CampaignRaw,
  payout: PayoutRaw,
  answer: RecipientAnswer,
) {
  const proof: DisbursementProof = await proveFor(
    keys,
    note,
    campaign,
    answer === 'received' ? payout.confirmTag : payout.disputeTag,
  )

  return charityApi.relayAnswer({
    campaignId: campaign.campaignId,
    payoutId: payout.payoutId,
    answer,
    calldata: proof.calldata,
  })
}
