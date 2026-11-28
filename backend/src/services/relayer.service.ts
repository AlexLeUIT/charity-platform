import { submitRecipientAnswer } from '../clients/blockchain/charityClient';
import { requireDeployment } from './charityParty.service';
import { requireCampaign } from './campaign.service';
import { decodeDisbursementCalldata } from './payout.service';

const WINDOW_MS = 10 * 60 * 1000;

const MAX_PER_WINDOW = 5;

const attempts = new Map<string, number[]>();

function allowAttempt(clientKey: string, now = Date.now()) {
  const recent = (attempts.get(clientKey) ?? []).filter((time) => now - time < WINDOW_MS);
  if (recent.length >= MAX_PER_WINDOW) {
    attempts.set(clientKey, recent);
    return false;
  }
  recent.push(now);
  attempts.set(clientKey, recent);

  return true;
}

function resetRelayLimits() {
  attempts.clear();
}

async function relayRecipientAnswer(
  campaignId: string,
  payoutId: unknown,
  answer: string,
  calldata: string,
  clientKey: string,
) {
  if (answer !== 'received' && answer !== 'not_received') throw new Error('answer must be received or not_received');
  const id = Number(payoutId);
  if (!Number.isSafeInteger(id) || id < 0) throw new Error('payoutId must be a non-negative integer');
  const decoded = decodeDisbursementCalldata(calldata);
  if (!allowAttempt(clientKey)) throw new Error('Too many answers from this address; try again later');

  const { campaign } = await requireCampaign(campaignId);
  const deployment = await requireDeployment();
  const sent = await submitRecipientAnswer(campaign, deployment.relayer, id, answer, decoded.calldata);

  return {
    campaignId,
    payoutId: id,
    answer,
    status: answer === 'received' ? 'Confirmed' : 'Disputed',
    transactionHash: sent.transactionHash,
    gasUsed: sent.gasUsed,
  };
}

export { allowAttempt, relayRecipientAnswer, resetRelayLimits };
