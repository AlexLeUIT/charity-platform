import * as charityPartyRepo from '../repositories/charityParty.repo';
import * as charityCampaignRepo from '../repositories/charityCampaign.repo';
import * as charityDonationBatchRepo from '../repositories/charityDonationBatch.repo';
import * as charityHouseholdListRepo from '../repositories/charityHouseholdList.repo';
import {
  deployDisbursement,
  readBlockTimestamp,
  readCampaignCounters,
  readPayouts,
  readTotalDonated,
  recordDonationBatch,
} from '../clients/blockchain/charityClient';
import { runProver } from '../clients/prover/halo2ProverClient';
import { authorizeMember, requireDeployment } from './charityParty.service';
import { readPublishedLists, requireAmount } from './household.service';

function batchView(batch: any) {
  return {
    batchId: String(batch._id),
    reference: batch.reference,
    amounts: batch.amounts,
    total: batch.total,
    status: batch.status,
    enteredBy: batch.enteredBy,
    reviewedBy: batch.reviewedBy ?? null,
    ledgerBatchId: batch.batchId ?? null,
    transactionHash: batch.transactionHash ?? null,
    gasUsed: batch.gasUsed ?? null,
  };
}

function campaignView(campaign: any, organization: any) {
  return {
    campaignId: String(campaign._id),
    name: campaign.name,
    epoch: campaign.epoch,
    maxPerNullifier: campaign.maxPerNullifier,
    disputeWindowSeconds: campaign.disputeWindowSeconds,
    disbursement: campaign.disbursement,
    organizationCode: organization.code,
    organizationName: organization.name,
    organization: organization.account,
    transactionHash: campaign.transactionHash,
    gasUsed: campaign.gasUsed,
  };
}

function requirePositiveInteger(value: unknown, name: string, allowZero = false) {
  const number = Number(value);
  if (!Number.isSafeInteger(number) || number < (allowZero ? 0 : 1)) {
    throw new Error(`${name} must be a ${allowZero ? 'non-negative' : 'positive'} integer`);
  }

  return number;
}

async function enterDonationBatch(organizationCode: string, memberId: string, reference: string, amounts: string[]) {
  const { party, member } = await authorizeMember(organizationCode, memberId, ['DISPATCHER', 'ACCOUNTANT']);
  if (!reference || reference.trim().length < 3) throw new Error('reference must be at least 3 characters');
  if (!Array.isArray(amounts) || amounts.length === 0 || amounts.length > 200) {
    throw new Error('A batch holds 1 to 200 amounts');
  }
  const checked = amounts.map((amount) => requireAmount(String(amount)));
  const total = checked.reduce((sum, amount) => sum + BigInt(amount), 0n).toString();
  const batchRoot = String(
    runProver('batch-root', { reference: reference.trim(), amounts: checked }).batch_root,
  ).toLowerCase();
  if (await charityDonationBatchRepo.findOne({ batchRoot })) throw new Error('This batch was already entered');

  const batch = await charityDonationBatchRepo.create({
    organization: party._id,
    reference: reference.trim(),
    amounts: checked,
    total,
    batchRoot,
    enteredBy: member.memberId,
  });

  return batchView(batch);
}

async function listDonationBatches(organizationCode: string, memberId: string) {
  const { party } = await authorizeMember(organizationCode, memberId, ['DISPATCHER', 'ACCOUNTANT']);
  const batches = await charityDonationBatchRepo.find({ organization: party._id }).sort({ createdAt: 1 });

  return batches.map(batchView);
}

async function reviewDonationBatch(
  organizationCode: string,
  memberId: string,
  batchId: string,
  decision: 'approve' | 'reject',
) {
  const { party, member } = await authorizeMember(organizationCode, memberId, ['ACCOUNTANT']);
  if (decision !== 'approve' && decision !== 'reject') throw new Error('decision must be approve or reject');
  const batch = await charityDonationBatchRepo.findOne({ _id: batchId, organization: party._id });
  if (!batch) throw new Error('Donation batch not found in this organization');
  if (batch.status !== 'PENDING') throw new Error('Donation batch is already ' + batch.status);
  if (batch.enteredBy === member.memberId) throw new Error('The member who entered a batch cannot approve it');

  batch.reviewedBy = member.memberId;
  if (decision === 'reject') {
    batch.status = 'REJECTED';
    await batch.save();
    return batchView(batch);
  }

  const deployment = await requireDeployment();
  const sent = await recordDonationBatch(deployment, party.account, batch.batchRoot, batch.amounts, batch.total);
  batch.status = 'RECORDED';
  batch.batchId = sent.batchId;
  batch.transactionHash = sent.transactionHash;
  batch.gasUsed = sent.gasUsed;
  await batch.save();

  return batchView(batch);
}

async function createCampaign(
  organizationCode: string,
  memberId: string,
  name: string,
  epoch: unknown,
  maxPerNullifier: unknown,
  disputeWindowSeconds: unknown,
) {
  const { party, member } = await authorizeMember(organizationCode, memberId, ['ACCOUNTANT']);
  if (!name || name.trim().length < 3) throw new Error('name must be at least 3 characters');
  const checkedEpoch = requirePositiveInteger(epoch, 'epoch');
  const checkedLimit = requirePositiveInteger(maxPerNullifier, 'maxPerNullifier', true);
  const checkedWindow = requirePositiveInteger(disputeWindowSeconds, 'disputeWindowSeconds');
  if (await charityCampaignRepo.findOne({ organization: party._id, epoch: checkedEpoch })) {
    throw new Error('This organization already has a campaign for epoch ' + checkedEpoch);
  }

  const deployment = await requireDeployment();
  const deployed = await deployDisbursement(deployment, party.account, checkedLimit, checkedWindow);
  const campaign = await charityCampaignRepo.create({
    organization: party._id,
    name: name.trim(),
    epoch: checkedEpoch,
    maxPerNullifier: checkedLimit,
    disputeWindowSeconds: checkedWindow,
    disbursement: deployed.address,
    createdBy: member.memberId,
    transactionHash: deployed.transactionHash,
    gasUsed: deployed.gasUsed,
  });

  return campaignView(campaign, party);
}

async function requireCampaign(campaignId: string) {
  const campaign = await charityCampaignRepo.findById(campaignId);
  if (!campaign) throw new Error('Campaign not found');
  const organization = await charityPartyRepo.findById(String(campaign.organization));
  if (!organization) throw new Error('Campaign organization not found');

  return { campaign, organization };
}

async function listCampaigns() {
  const campaigns = await charityCampaignRepo.find({}).sort({ createdAt: 1 });
  const views = [];
  for (const campaign of campaigns) {
    const organization = await charityPartyRepo.findById(String(campaign.organization));
    if (organization) views.push(campaignView(campaign, organization));
  }

  return views;
}

async function readCampaignPayouts(campaignId: string) {
  const { campaign } = await requireCampaign(campaignId);
  const [payouts, now] = await Promise.all([readPayouts(campaign), readBlockTimestamp()]);

  return payouts.map((payout) => ({
    ...payout,
    unanswered: payout.status === 'AwaitingConfirmation' && now > payout.answerDeadline,
  }));
}

async function readCampaignSummary(campaignId: string) {
  const { campaign, organization } = await requireCampaign(campaignId);
  const deployment = await requireDeployment();
  const [counters, payouts, totalDonated, lists] = await Promise.all([
    readCampaignCounters(campaign),
    readCampaignPayouts(campaignId),
    readTotalDonated(deployment, organization.account),
    readPublishedLists(),
  ]);
  const households = lists.filter((list) => list.isCurrent).reduce((sum, list) => sum + list.commitments.length, 0);
  const recordedLists = await charityHouseholdListRepo.find({ status: 'PUBLISHED' });

  return {
    ...campaignView(campaign, organization),
    households,
    publishedListVersions: recordedLists.length,
    coverage: households === 0 ? 0 : counters.recipients / households,
    totalDonatedByOrganization: totalDonated,
    ...counters,
    awaitingAnswer: payouts.filter((payout) => payout.status === 'AwaitingConfirmation' && !payout.unanswered).length,
    unanswered: payouts.filter((payout) => payout.unanswered).length,
  };
}

export {
  createCampaign,
  enterDonationBatch,
  listCampaigns,
  listDonationBatches,
  readCampaignPayouts,
  readCampaignSummary,
  requireCampaign,
  reviewDonationBatch,
};
