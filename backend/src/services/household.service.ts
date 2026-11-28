import * as charityPartyRepo from '../repositories/charityParty.repo';
import * as charityHouseholdRepo from '../repositories/charityHousehold.repo';
import * as charityHouseholdListRepo from '../repositories/charityHouseholdList.repo';
import { isCurrentRoot, publishHouseholdRoot } from '../clients/blockchain/charityClient';
import { runProver } from '../clients/prover/halo2ProverClient';
import { authorizeMember, requireDeployment } from './charityParty.service';
import { normalizeBytes32 } from '../utils/bytes32';

const SCALAR_FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;

const MAX_LEAVES = 512;

function requireFieldWord(value: string, name: string) {
  let normalized: string;
  try {
    normalized = normalizeBytes32(value);
  } catch (_) {
    throw new Error(`${name} must be a 0x-prefixed 32-byte hex word`);
  }
  if (BigInt(normalized) >= SCALAR_FIELD || BigInt(normalized) === 0n) {
    throw new Error(`${name} must be a non-zero field element`);
  }

  return normalized;
}

function requireAmount(value: string) {
  if (!/^[1-9][0-9]{0,29}$/.test(String(value ?? ''))) throw new Error('amount must be a positive integer');

  return String(value);
}

function householdView(household: any) {
  return {
    householdId: String(household._id),
    householdCode: household.householdCode,
    pk: household.pk,
    card: household.card,
    amount: household.amount,
    commitment: household.commitment,
    status: household.status,
    verifiedBy: household.verifiedBy,
  };
}

function listView(list: any) {
  return {
    listId: String(list._id),
    status: list.status,
    root: list.root,
    leafCount: list.commitments.length,
    submittedBy: list.submittedBy,
    reviewedBy: list.reviewedBy ?? null,
    transactionHash: list.transactionHash ?? null,
    gasUsed: list.gasUsed ?? null,
  };
}

async function addHousehold(communeCode: string, memberId: string, householdCode: string, pk: string, amount: string) {
  const { party, member } = await authorizeMember(communeCode, memberId, ['COMMUNE_OFFICER']);
  if (!/^[A-Za-z0-9-]{2,40}$/.test(householdCode ?? '')) {
    throw new Error('householdCode must be 2-40 characters of letters, digits or -');
  }
  const publicKey = requireFieldWord(pk, 'pk');
  const checkedAmount = requireAmount(amount);
  if (await charityHouseholdRepo.findOne({ commune: party._id, householdCode })) {
    throw new Error('Household already exists in this commune: ' + householdCode);
  }
  if (await charityHouseholdRepo.findOne({ pk: publicKey })) {
    throw new Error('This public key is already on a list');
  }

  const card = 1;
  const { commitment } = runProver('recipient-commitment', { pk: publicKey, card, amount: checkedAmount });
  const household = await charityHouseholdRepo.create({
    commune: party._id,
    householdCode,
    pk: publicKey,
    card,
    amount: checkedAmount,
    commitment: String(commitment).toLowerCase(),
    verifiedBy: member.memberId,
  });

  return householdView(household);
}

async function listHouseholds(communeCode: string, memberId: string) {
  const { party } = await authorizeMember(communeCode, memberId, ['COMMUNE_OFFICER', 'COMMUNE_LEADER']);
  const households = await charityHouseholdRepo.find({ commune: party._id }).sort({ createdAt: 1 });

  return households.map(householdView);
}

async function submitHouseholdList(communeCode: string, memberId: string) {
  const { party, member } = await authorizeMember(communeCode, memberId, ['COMMUNE_OFFICER']);
  if (await charityHouseholdListRepo.findOne({ commune: party._id, status: 'SUBMITTED' })) {
    throw new Error('A list is already waiting for the commune leader');
  }
  const households = await charityHouseholdRepo.find({ commune: party._id }).sort({ createdAt: 1 });
  if (!households.some((household: any) => household.status === 'VERIFIED')) {
    throw new Error('No newly verified household to publish');
  }
  if (households.length > MAX_LEAVES) throw new Error(`A list holds at most ${MAX_LEAVES} households`);

  const commitments = households.map((household: any) => household.commitment);
  const { root } = runProver('root', { commitments });
  const list = await charityHouseholdListRepo.create({
    commune: party._id,
    households: households.map((household: any) => household._id),
    commitments,
    root: String(root).toLowerCase(),
    submittedBy: member.memberId,
  });

  return listView(list);
}

async function listHouseholdLists(communeCode: string, memberId: string) {
  const { party } = await authorizeMember(communeCode, memberId, ['COMMUNE_OFFICER', 'COMMUNE_LEADER']);
  const lists = await charityHouseholdListRepo.find({ commune: party._id }).sort({ createdAt: 1 });

  return lists.map(listView);
}

async function reviewHouseholdList(
  communeCode: string,
  memberId: string,
  listId: string,
  decision: 'approve' | 'reject',
) {
  const { party, member } = await authorizeMember(communeCode, memberId, ['COMMUNE_LEADER']);
  if (decision !== 'approve' && decision !== 'reject') throw new Error('decision must be approve or reject');
  const list = await charityHouseholdListRepo.findOne({ _id: listId, commune: party._id });
  if (!list) throw new Error('List not found in this commune');
  if (list.status !== 'SUBMITTED') throw new Error('List is already ' + list.status);

  list.reviewedBy = member.memberId;
  if (decision === 'reject') {
    list.status = 'REJECTED';
    await list.save();
    return listView(list);
  }

  const deployment = await requireDeployment();
  const sent = await publishHouseholdRoot(deployment, party.account, list.root, list.commitments);
  list.status = 'PUBLISHED';
  list.transactionHash = sent.transactionHash;
  list.gasUsed = sent.gasUsed;
  list.publishedAt = new Date();
  await list.save();
  await charityHouseholdRepo.updateMany({ _id: { $in: list.households } }, { $set: { status: 'LISTED' } });

  return listView(list);
}

async function readPublishedLists() {
  const deployment = await requireDeployment();
  const communes = await charityPartyRepo.find({ kind: 'COMMUNE', status: 'REGISTERED' }).sort({ createdAt: 1 });
  const published = [];

  for (const commune of communes) {
    const list = await charityHouseholdListRepo
      .findOne({ commune: commune._id, status: 'PUBLISHED' })
      .sort({ publishedAt: -1 });
    if (!list) continue;
    published.push({
      communeCode: commune.code,
      communeName: commune.name,
      commune: commune.account,
      root: list.root,
      commitments: list.commitments,
      isCurrent: await isCurrentRoot(deployment, list.root),
      publishedAt: list.publishedAt,
      transactionHash: list.transactionHash,
    });
  }

  return published;
}

async function findPublishedLeaf(commitment: string) {
  const wanted = normalizeBytes32(commitment);
  const lists = await readPublishedLists();
  for (const list of lists) {
    const merkleIndex = list.commitments.indexOf(wanted);
    if (merkleIndex >= 0) return { ...list, merkleIndex };
  }

  throw new Error('This household is not on any published list');
}

export {
  addHousehold,
  findPublishedLeaf,
  listHouseholdLists,
  listHouseholds,
  readPublishedLists,
  requireAmount,
  requireFieldWord,
  reviewHouseholdList,
  submitHouseholdList,
};
