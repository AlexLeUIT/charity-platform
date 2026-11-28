import * as charityPartyRepo from '../repositories/charityParty.repo';
import * as charityCampaignRepo from '../repositories/charityCampaign.repo';
import * as charityHouseholdListRepo from '../repositories/charityHouseholdList.repo';
import * as charityPayoutRequestRepo from '../repositories/charityPayoutRequest.repo';
import {
  DISBURSEMENT_CALLDATA_BYTES,
  isCurrentRoot,
  keccakBytes,
  payHousehold,
  readPayout,
  readPayouts,
  readTotalDonated,
  resolveDispute,
  simulatePayHousehold,
} from '../clients/blockchain/charityClient';
import { runProver } from '../clients/prover/halo2ProverClient';
import { authorizeMember, requireDeployment } from './charityParty.service';
import { requireCampaign } from './campaign.service';

const SIMULATION_FINGERPRINT = '0x' + '0'.repeat(63) + '1';

function decodeDisbursementCalldata(calldata: string) {
  const normalized = String(calldata ?? '').toLowerCase();
  if (!/^0x[0-9a-f]*$/.test(normalized) || normalized.length !== 2 + DISBURSEMENT_CALLDATA_BYTES * 2) {
    throw new Error(`calldata must be ${DISBURSEMENT_CALLDATA_BYTES} bytes of hex`);
  }
  const wordAt = (index: number) => '0x' + normalized.slice(2 + index * 64, 2 + (index + 1) * 64);

  return {
    calldata: normalized,
    root: wordAt(0),
    nf: wordAt(1),
    amount: BigInt(wordAt(2)).toString(),
    epoch: Number(BigInt(wordAt(3))),
    org: wordAt(4),
    proofHash: keccakBytes(normalized),
  };
}

function addressWord(address: string) {
  return '0x' + address.toLowerCase().replace(/^0x/, '').padStart(64, '0');
}

function requestView(request: any) {
  return {
    requestId: String(request._id),
    campaignId: String(request.campaign),
    nf: request.nf,
    root: request.root,
    amount: request.amount,
    epoch: request.epoch,
    bankAccount: request.bankAccount,
    status: request.status,
    createdBy: request.createdBy,
    reviewedBy: request.reviewedBy ?? null,
    recordedBy: request.recordedBy ?? null,
    transactionCode: request.transactionCode ?? null,
    transferFingerprint: request.transferFingerprint ?? null,
    payoutId: request.payoutId ?? null,
    transactionHash: request.transactionHash ?? null,
    gasUsed: request.gasUsed ?? null,
  };
}

async function requireOwnCampaign(party: any, campaignId: string) {
  const { campaign } = await requireCampaign(campaignId);
  if (String(campaign.organization) !== String(party._id)) {
    throw new Error('This campaign belongs to another organization');
  }

  return campaign;
}

async function submitPayoutRequest(
  organizationCode: string,
  memberId: string,
  campaignId: string,
  calldata: string,
  bankAccount: string,
) {
  const { party, member } = await authorizeMember(organizationCode, memberId, ['DISPATCHER']);
  const campaign = await requireOwnCampaign(party, campaignId);
  if (!/^[0-9]{6,20}$/.test(String(bankAccount ?? ''))) throw new Error('bankAccount must be 6-20 digits');
  const decoded = decodeDisbursementCalldata(calldata);
  if (decoded.org !== addressWord(party.account)) throw new Error('The proof was made for another organization');
  if (decoded.epoch !== campaign.epoch) throw new Error('The proof was made for another epoch');
  if (await charityPayoutRequestRepo.findOne({ proofHash: decoded.proofHash })) {
    throw new Error('This proof was already submitted');
  }
  if (
    await charityPayoutRequestRepo.findOne({
      campaign: campaign._id,
      nf: decoded.nf,
      status: { $in: ['PENDING', 'APPROVED'] },
    })
  ) {
    throw new Error('This household already has a payout waiting for approval');
  }
  await simulatePayHousehold(campaign, party.account, decoded.calldata, SIMULATION_FINGERPRINT);

  const request = await charityPayoutRequestRepo.create({
    campaign: campaign._id,
    organization: party._id,
    root: decoded.root,
    nf: decoded.nf,
    amount: decoded.amount,
    epoch: decoded.epoch,
    calldata: decoded.calldata,
    proofHash: decoded.proofHash,
    bankAccount: String(bankAccount),
    createdBy: member.memberId,
  });

  return requestView(request);
}

async function listPayoutRequests(organizationCode: string, memberId: string) {
  const { party } = await authorizeMember(organizationCode, memberId, ['DISPATCHER', 'ACCOUNTANT']);
  const requests = await charityPayoutRequestRepo.find({ organization: party._id }).sort({ createdAt: 1 });

  return requests.map(requestView);
}

async function availableFunds(party: any) {
  const deployment = await requireDeployment();
  const donated = BigInt(await readTotalDonated(deployment, party.account));
  const committed = await charityPayoutRequestRepo.find({
    organization: party._id,
    status: { $in: ['APPROVED', 'RECORDED'] },
  });
  const spent = committed.reduce((sum: bigint, request: any) => sum + BigInt(request.amount), 0n);

  return donated - spent;
}

async function reviewPayoutRequest(
  organizationCode: string,
  memberId: string,
  requestId: string,
  decision: 'approve' | 'reject',
) {
  const { party, member } = await authorizeMember(organizationCode, memberId, ['ACCOUNTANT']);
  if (decision !== 'approve' && decision !== 'reject') throw new Error('decision must be approve or reject');
  const request = await charityPayoutRequestRepo.findOne({ _id: requestId, organization: party._id });
  if (!request) throw new Error('Payout request not found in this organization');
  if (request.status !== 'PENDING') throw new Error('Payout request is already ' + request.status);

  request.reviewedBy = member.memberId;
  if (decision === 'reject') {
    request.status = 'REJECTED';
    await request.save();
    return requestView(request);
  }

  const deployment = await requireDeployment();
  if (!(await isCurrentRoot(deployment, request.root))) {
    throw new Error('The household list behind this proof is no longer current');
  }
  const funds = await availableFunds(party);
  if (funds < BigInt(request.amount)) {
    throw new Error(`Recorded donations do not cover this payout (available ${funds}, needed ${request.amount})`);
  }
  const campaign = await charityCampaignRepo.findById(String(request.campaign));
  await simulatePayHousehold(campaign, party.account, request.calldata, SIMULATION_FINGERPRINT);
  request.status = 'APPROVED';
  await request.save();

  return { ...requestView(request), availableFundsBefore: funds.toString() };
}

async function recordPayout(organizationCode: string, memberId: string, requestId: string, transactionCode: string) {
  const { party, member } = await authorizeMember(organizationCode, memberId, ['ACCOUNTANT']);
  const request = await charityPayoutRequestRepo.findOne({ _id: requestId, organization: party._id });
  if (!request) throw new Error('Payout request not found in this organization');
  if (request.status !== 'APPROVED') throw new Error('Only an approved payout can be recorded');

  const { fingerprint } = runProver('transfer-fingerprint', {
    amount: request.amount,
    transaction_code: transactionCode,
  });
  const campaign = await charityCampaignRepo.findById(String(request.campaign));
  const sent = await payHousehold(campaign, party.account, request.calldata, String(fingerprint).toLowerCase());

  request.status = 'RECORDED';
  request.recordedBy = member.memberId;
  request.transactionCode = String(transactionCode).trim();
  request.transferFingerprint = String(fingerprint).toLowerCase();
  request.payoutId = sent.payoutId;
  request.transactionHash = sent.transactionHash;
  request.gasUsed = sent.gasUsed;
  await request.save();

  return requestView(request);
}

async function rootsOfCommune(commune: any) {
  const lists = await charityHouseholdListRepo.find({ commune: commune._id, status: 'PUBLISHED' });

  return new Set(lists.map((list: any) => list.root));
}

async function listDisputes(partyCode: string, memberId: string) {
  const { party } = await authorizeMember(partyCode, memberId, ['COMMUNE_LEADER', 'REGULATOR_OFFICER']);
  const roots = party.kind === 'COMMUNE' ? await rootsOfCommune(party) : null;
  const campaigns = await charityCampaignRepo.find({}).sort({ createdAt: 1 });
  const disputes = [];

  for (const campaign of campaigns) {
    const organization = await charityPartyRepo.findById(String(campaign.organization));
    for (const payout of await readPayouts(campaign)) {
      if (payout.status !== 'Disputed' && payout.status !== 'Resolved') continue;
      if (roots && !roots.has(payout.root)) continue;
      const request = await charityPayoutRequestRepo.findOne({ campaign: campaign._id, payoutId: payout.payoutId });
      disputes.push({
        campaignId: String(campaign._id),
        campaignName: campaign.name,
        organizationCode: organization?.code ?? null,
        payoutId: payout.payoutId,
        amount: payout.amount,
        status: payout.status,
        transactionCode: request?.transactionCode ?? null,
        resolution: request?.resolution?.evidence ?? null,
      });
    }
  }

  return disputes;
}

async function resolvePayoutDispute(
  partyCode: string,
  memberId: string,
  campaignId: string,
  payoutId: number,
  evidence: string,
) {
  const { party, member } = await authorizeMember(partyCode, memberId, ['COMMUNE_LEADER', 'REGULATOR_OFFICER']);
  if (!evidence || evidence.trim().length < 10) throw new Error('evidence must be at least 10 characters');
  const { campaign } = await requireCampaign(campaignId);
  const payout = await readPayout(campaign, Number(payoutId));
  if (payout.status !== 'Disputed') throw new Error('Payout is not disputed');

  const evidenceHash = String(runProver('evidence-hash', { evidence: evidence.trim() }).evidence_hash).toLowerCase();
  const sent = await resolveDispute(campaign, party.account, payout.payoutId, evidenceHash);
  await charityPayoutRequestRepo.updateOne(
    { campaign: campaign._id, payoutId: payout.payoutId },
    {
      $set: {
        resolution: {
          evidence: evidence.trim(),
          evidenceHash,
          resolvedBy: `${party.code}/${member.memberId}`,
          transactionHash: sent.transactionHash,
        },
      },
    },
  );

  return {
    campaignId,
    payoutId: payout.payoutId,
    status: 'Resolved',
    evidenceHash,
    resolvedBy: `${party.code}/${member.memberId}`,
    transactionHash: sent.transactionHash,
    gasUsed: sent.gasUsed,
  };
}

export {
  decodeDisbursementCalldata,
  listDisputes,
  listPayoutRequests,
  recordPayout,
  resolvePayoutDispute,
  reviewPayoutRequest,
  submitPayoutRequest,
};
