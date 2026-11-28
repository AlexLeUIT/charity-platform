import { runProver } from '../clients/prover/halo2ProverClient';
import { listCampaigns, readCampaignPayouts } from './campaign.service';
import { readPublishedLists, requireAmount, requireFieldWord } from './household.service';

type RecipientPurpose = 'payout' | 'received' | 'not_received';

function createRecipientKeys(sk?: string) {
  const keys = runProver('recipient-keys', sk ? { sk: requireFieldWord(sk, 'sk') } : {});

  return { sk: keys.sk ?? sk, view: keys.view, pk: keys.pk };
}

async function prepareRecipientInput(
  campaignId: string,
  pk: string,
  card: unknown,
  amount: string,
  purpose: RecipientPurpose,
  payoutId?: unknown,
) {
  const publicKey = requireFieldWord(pk, 'pk');
  const checkedAmount = requireAmount(amount);
  const checkedCard = Number(card);
  if (!Number.isSafeInteger(checkedCard) || checkedCard < 1) throw new Error('card must be a positive integer');

  const campaign = (await listCampaigns()).find((candidate) => candidate.campaignId === campaignId);
  if (!campaign) throw new Error('Campaign not found');
  const { commitment } = runProver('recipient-commitment', { pk: publicKey, card: checkedCard, amount: checkedAmount });
  const lists = await readPublishedLists();
  const list = lists.find((candidate) => candidate.isCurrent && candidate.commitments.includes(commitment));
  if (!list) throw new Error('This household is not on a current published list');

  let org = campaign.organization;
  if (purpose !== 'payout') {
    const payout = (await readCampaignPayouts(campaignId)).find((candidate) => candidate.payoutId === Number(payoutId));
    if (!payout) throw new Error('Unknown payout ' + payoutId);
    if (payout.status !== 'AwaitingConfirmation') throw new Error('This payout is ' + payout.status);
    org = purpose === 'received' ? payout.confirmTag : payout.disputeTag;
  }

  return {
    card: checkedCard,
    amount: checkedAmount,
    epoch: campaign.epoch,
    org,
    merkle_index: list.commitments.indexOf(commitment),
    commitments: list.commitments,
  };
}

function proveRecipient(input: any) {
  if (!input || typeof input.sk !== 'string') throw new Error('The proof input needs the recipient sk');
  const output = runProver('prove-disbursement', input);

  return {
    calldata: output.calldata,
    root: output.root,
    nf: output.nf,
    amount: output.amount,
    epoch: output.epoch,
    org: output.org,
    proof_bytes: output.proof_bytes,
    calldata_bytes: output.calldata_bytes,
  };
}

export { createRecipientKeys, prepareRecipientInput, proveRecipient };

export type { RecipientPurpose };
