import * as charityPartyRepo from '../repositories/charityParty.repo';
import * as charityMemberRepo from '../repositories/charityMember.repo';
import * as charityDeploymentRepo from '../repositories/charityDeployment.repo';
import { deployCharityContracts, readChainId, registerParty } from '../clients/blockchain/charityClient';
import { hashStaffPassword, verifyStaffPassword } from './staff.service';
import { normalizeAddress } from '../utils/address';

type PartyKind = 'REGULATOR' | 'ORGANIZATION' | 'COMMUNE';

type MemberRole = 'REGULATOR_OFFICER' | 'COMMUNE_OFFICER' | 'COMMUNE_LEADER' | 'DISPATCHER' | 'ACCOUNTANT';

const DEFAULT_MEMBERS: Record<PartyKind, Array<[MemberRole, string]>> = {
  REGULATOR: [['REGULATOR_OFFICER', 'REGULATOR-01']],
  COMMUNE: [
    ['COMMUNE_OFFICER', 'OFFICER-01'],
    ['COMMUNE_LEADER', 'LEADER-01'],
  ],
  ORGANIZATION: [
    ['DISPATCHER', 'DISPATCHER-01'],
    ['ACCOUNTANT', 'ACCOUNTANT-01'],
  ],
};

function partyView(party: any) {
  return {
    partyId: String(party._id),
    kind: party.kind,
    code: party.code,
    name: party.name,
    account: party.account,
    status: party.status,
    registerTransactionHash: party.registerTransactionHash ?? null,
    registerGasUsed: party.registerGasUsed ?? null,
  };
}

async function requireDeployment() {
  const deployment = await charityDeploymentRepo.findOne({}).sort({ createdAt: -1 });
  if (!deployment) throw new Error('Charity contracts are not deployed; run npm run charity:deploy first');
  if (deployment.chainId !== (await readChainId())) {
    throw new Error('The stored charity deployment belongs to another chain');
  }

  return deployment;
}

async function seedMembers(partyId: string, kind: PartyKind) {
  const created = [];
  for (const [role, memberId] of DEFAULT_MEMBERS[kind]) {
    const existing = await charityMemberRepo.findOne({ party: partyId, memberId });
    if (!existing) await charityMemberRepo.create({ party: partyId, memberId, role });
    created.push({ memberId, role });
  }

  return created;
}

async function deployCharityPlatform(adminAccount: string, relayerAccount: string, regulatorName: string) {
  const admin = normalizeAddress(adminAccount);
  const relayer = normalizeAddress(relayerAccount);
  if (admin === relayer) throw new Error('The relayer must not be the regulator account');
  if (await charityPartyRepo.findOne({ $or: [{ account: admin }, { account: relayer }] })) {
    throw new Error('The admin or relayer account already belongs to a party');
  }

  const contracts = await deployCharityContracts(admin);
  await charityDeploymentRepo.create({ chainId: await readChainId(), admin, relayer, ...contracts });

  const regulator = await charityPartyRepo.create({
    kind: 'REGULATOR',
    code: 'REGULATOR',
    name: regulatorName,
    account: admin,
    status: 'REGISTERED',
  });
  const members = await seedMembers(String(regulator._id), 'REGULATOR');

  return { ...contracts, admin, relayer, regulator: partyView(regulator), members };
}

async function applyForRegistration(kind: string, code: string, name: string, account: string) {
  if (kind !== 'ORGANIZATION' && kind !== 'COMMUNE') throw new Error('kind must be ORGANIZATION or COMMUNE');
  if (!/^[A-Z0-9-]{3,40}$/.test(code ?? '')) throw new Error('code must be 3-40 characters of A-Z, 0-9 or -');
  if (!name || name.trim().length < 3) throw new Error('name must be at least 3 characters');
  const normalized = normalizeAddress(account);
  const deployment = await requireDeployment();
  if ([deployment.admin, deployment.relayer].includes(normalized)) {
    throw new Error('This account is reserved by the platform');
  }
  if (await charityPartyRepo.findOne({ $or: [{ code }, { account: normalized }] })) {
    throw new Error('A party with this code or account already exists');
  }

  return partyView(await charityPartyRepo.create({ kind, code, name: name.trim(), account: normalized }));
}

async function authorizeMember(partyCode: string, memberId: string, roles: MemberRole[]) {
  const party = await charityPartyRepo.findOne({ code: partyCode });
  if (!party || party.status !== 'REGISTERED') throw new Error('Party is not registered: ' + partyCode);
  const member = await charityMemberRepo.findOne({ party: party._id, memberId });
  if (!member || member.status !== 'ACTIVE') throw new Error('Member not found: ' + memberId);
  if (!roles.includes(member.role)) throw new Error(`This action requires role ${roles.join(' or ')}`);

  return { party, member };
}

async function listRegistrations(partyCode: string, memberId: string) {
  await authorizeMember(partyCode, memberId, ['REGULATOR_OFFICER']);
  const parties = await charityPartyRepo.find({ kind: { $ne: 'REGULATOR' } }).sort({ createdAt: 1 });

  return parties.map(partyView);
}

async function reviewRegistration(
  partyCode: string,
  memberId: string,
  applicantCode: string,
  decision: 'approve' | 'reject',
) {
  const { member } = await authorizeMember(partyCode, memberId, ['REGULATOR_OFFICER']);
  if (decision !== 'approve' && decision !== 'reject') throw new Error('decision must be approve or reject');
  const applicant = await charityPartyRepo.findOne({ code: applicantCode });
  if (!applicant || applicant.kind === 'REGULATOR') throw new Error('Registration not found: ' + applicantCode);
  if (applicant.status !== 'PENDING') throw new Error('Registration is already ' + applicant.status);

  if (decision === 'reject') {
    applicant.status = 'REJECTED';
    applicant.reviewedBy = member.memberId;
    await applicant.save();
    return partyView(applicant);
  }

  const deployment = await requireDeployment();
  const sent = await registerParty(deployment, applicant.kind, applicant.account, applicant.name);
  applicant.status = 'REGISTERED';
  applicant.reviewedBy = member.memberId;
  applicant.registerTransactionHash = sent.transactionHash;
  applicant.registerGasUsed = sent.gasUsed;
  await applicant.save();
  const members = await seedMembers(String(applicant._id), applicant.kind);

  return { ...partyView(applicant), members };
}

async function setMemberPassword(partyCode: string, memberId: string, password: string) {
  const party = await charityPartyRepo.findOne({ code: partyCode });
  if (!party || party.status !== 'REGISTERED') throw new Error('Party is not registered: ' + partyCode);
  const member = await charityMemberRepo.findOne({ party: party._id, memberId });
  if (!member) throw new Error('Member not found: ' + memberId);
  member.passwordHash = hashStaffPassword(password);
  await member.save();

  return { partyCode, memberId, role: member.role, passwordSet: true };
}

async function memberLogin(partyCode: string, memberId: string, password: string) {
  const party = await charityPartyRepo.findOne({ code: partyCode });
  const member = party ? await charityMemberRepo.findOne({ party: party._id, memberId }) : null;
  if (
    !party ||
    party.status !== 'REGISTERED' ||
    !member ||
    member.status !== 'ACTIVE' ||
    !verifyStaffPassword(password, member.passwordHash)
  ) {
    throw new Error('Invalid party code, member id or password');
  }

  return {
    partyId: String(party._id),
    partyCode: party.code,
    partyKind: party.kind,
    partyName: party.name,
    memberId: member.memberId,
    role: member.role,
  };
}

export {
  applyForRegistration,
  authorizeMember,
  deployCharityPlatform,
  listRegistrations,
  memberLogin,
  partyView,
  requireDeployment,
  reviewRegistration,
  setMemberPassword,
};

export type { MemberRole, PartyKind };
