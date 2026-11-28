import { deployContract, getContract, getWeb3, requireUnlockedAccount } from './blockchainClient';

const ROLE = { None: 0, Organization: 1, Commune: 2, Institution: 3 } as const;

const METHOD = { Cash: 0, Transfer: 1 } as const;

const STATUS = ['Recorded', 'AwaitingConfirmation', 'Confirmed', 'Disputed', 'Resolved'] as const;

const DISBURSEMENT_CALLDATA_BYTES = 4992;

function revertReason(error: any): string {
  const candidates = [
    error?.reason,
    error?.cause?.reason,
    error?.innerError?.message,
    error?.cause?.message,
    error?.data?.message,
    error?.message,
  ];
  const found = candidates.find((value) => typeof value === 'string' && value.length > 0) ?? 'transaction failed';

  return String(found)
    .replace(/^.*reverted with reason string '([^']*)'.*$/s, '$1')
    .replace(/^.*revert(?:ed)?:? ?/i, '')
    .trim();
}

async function sendTransaction(method: any, from: string) {
  const sender = await requireUnlockedAccount(from);
  let estimatedGas: number;

  try {
    estimatedGas = Number(await method.estimateGas({ from: sender }));
  } catch (error) {
    throw new Error(`Chain rejected the transaction: ${revertReason(error)}`);
  }

  const receipt = await method.send({ from: sender, gas: String(Math.ceil(estimatedGas * 1.2)) });

  return {
    receipt,
    transactionHash: String(receipt.transactionHash).toLowerCase(),
    gasUsed: BigInt(receipt.gasUsed).toString(),
    blockNumber: Number(receipt.blockNumber),
  };
}

async function simulate(method: any, from: string) {
  try {
    return await method.call({ from });
  } catch (error) {
    throw new Error(`Chain would reject the transaction: ${revertReason(error)}`);
  }
}

async function readChainId() {
  return String(await getWeb3().eth.getChainId());
}

async function deployCharityContracts(admin: string) {
  const sender = await requireUnlockedAccount(admin);
  const registry = await deployContract('Registry', sender);
  const registryAddress = String(registry.contract.options.address);
  const householdRoots = await deployContract('HouseholdRoots', sender, [registryAddress]);
  const donationLedger = await deployContract('DonationLedger', sender, [registryAddress]);
  const verifier = await deployContract('DisbursementVerifier', sender);
  const poseidon = await deployContract('PoseidonT3', sender);

  return {
    registry: registryAddress.toLowerCase(),
    householdRoots: String(householdRoots.contract.options.address).toLowerCase(),
    donationLedger: String(donationLedger.contract.options.address).toLowerCase(),
    disbursementVerifier: String(verifier.contract.options.address).toLowerCase(),
    poseidon: String(poseidon.contract.options.address).toLowerCase(),
    gasUsed: {
      registry: registry.gasUsed,
      householdRoots: householdRoots.gasUsed,
      donationLedger: donationLedger.gasUsed,
      disbursementVerifier: verifier.gasUsed,
      poseidon: poseidon.gasUsed,
    },
  };
}

async function deployDisbursement(
  deployment: any,
  organization: string,
  maxPerNullifier: number,
  disputeWindowSeconds: number,
) {
  const sender = await requireUnlockedAccount(organization);
  const result = await deployContract('Disbursement', sender, [
    deployment.registry,
    deployment.householdRoots,
    deployment.disbursementVerifier,
    DISBURSEMENT_CALLDATA_BYTES,
    maxPerNullifier,
    disputeWindowSeconds,
    deployment.poseidon,
  ]);

  return {
    address: String(result.contract.options.address).toLowerCase(),
    transactionHash: result.transactionHash,
    gasUsed: result.gasUsed,
  };
}

function registryRole(kind: 'ORGANIZATION' | 'COMMUNE') {
  return kind === 'ORGANIZATION' ? ROLE.Organization : ROLE.Commune;
}

async function registerParty(deployment: any, kind: 'ORGANIZATION' | 'COMMUNE', account: string, name: string) {
  const registry = getContract('Registry', deployment.registry);

  return sendTransaction(registry.methods.register(account, registryRole(kind), name), deployment.admin);
}

async function hasRegistryRole(deployment: any, kind: 'ORGANIZATION' | 'COMMUNE', account: string) {
  const registry = getContract('Registry', deployment.registry);

  return Boolean(await registry.methods.hasRole(account, registryRole(kind)).call());
}

async function publishHouseholdRoot(deployment: any, commune: string, root: string, commitments: string[]) {
  const householdRoots = getContract('HouseholdRoots', deployment.householdRoots);

  return sendTransaction(householdRoots.methods.setRoot(root, commitments), commune);
}

async function isCurrentRoot(deployment: any, root: string) {
  const householdRoots = getContract('HouseholdRoots', deployment.householdRoots);

  return Boolean(await householdRoots.methods.isCurrentRoot(root).call());
}

async function recordDonationBatch(
  deployment: any,
  organization: string,
  batchRoot: string,
  amounts: string[],
  total: string,
) {
  const ledger = getContract('DonationLedger', deployment.donationLedger);
  const method = ledger.methods.recordBatch(batchRoot, amounts, total);
  const batchId = Number(await simulate(method, organization));
  const sent = await sendTransaction(method, organization);

  return { ...sent, batchId };
}

async function readTotalDonated(deployment: any, organization: string) {
  const ledger = getContract('DonationLedger', deployment.donationLedger);

  return BigInt(await ledger.methods.totalByOrganization(organization).call()).toString();
}

function disbursementContract(address: string) {
  return getContract('Disbursement', address);
}

function transferMethod(calldata: string, fingerprint: string) {
  return [calldata, METHOD.Transfer, fingerprint] as const;
}

async function simulatePayHousehold(campaign: any, organization: string, calldata: string, fingerprint: string) {
  const contract = disbursementContract(campaign.disbursement);

  return Number(await simulate(contract.methods.payHousehold(...transferMethod(calldata, fingerprint)), organization));
}

async function payHousehold(campaign: any, organization: string, calldata: string, fingerprint: string) {
  const contract = disbursementContract(campaign.disbursement);
  const method = contract.methods.payHousehold(...transferMethod(calldata, fingerprint));
  const payoutId = Number(await simulate(method, organization));
  const sent = await sendTransaction(method, organization);

  return { ...sent, payoutId };
}

async function readTags(campaign: any, payoutId: number) {
  const contract = disbursementContract(campaign.disbursement);
  const [confirmTag, disputeTag] = await Promise.all([
    contract.methods.confirmTag(payoutId).call(),
    contract.methods.disputeTag(payoutId).call(),
  ]);

  return {
    confirmTag: '0x' + BigInt(confirmTag).toString(16).padStart(64, '0'),
    disputeTag: '0x' + BigInt(disputeTag).toString(16).padStart(64, '0'),
  };
}

function word(value: unknown) {
  return '0x' + BigInt(String(value)).toString(16).padStart(64, '0');
}

async function readPayouts(campaign: any) {
  const contract = disbursementContract(campaign.disbursement);
  const count = Number(await contract.methods.payoutCount().call());
  const payouts = [];

  for (let payoutId = 0; payoutId < count; payoutId += 1) {
    const payout: any = await contract.methods.payoutAt(payoutId).call();
    const tags = await readTags(campaign, payoutId);
    const recordedAt = Number(payout.recordedAt);

    payouts.push({
      payoutId,
      nf: word(payout.nf),
      root: word(payout.root),
      epoch: Number(payout.epoch),
      organization: String(payout.organization).toLowerCase(),
      amount: BigInt(payout.amount).toString(),
      method: Number(payout.method) === METHOD.Transfer ? 'Transfer' : 'Cash',
      transferFingerprint: word(payout.transferFingerprint),
      status: STATUS[Number(payout.status)],
      recordedAt,
      answerDeadline: recordedAt + Number(campaign.disputeWindowSeconds),
      ...tags,
    });
  }

  return payouts;
}

async function readPayout(campaign: any, payoutId: number) {
  const payouts = await readPayouts(campaign);
  const payout = payouts.find((candidate) => candidate.payoutId === payoutId);
  if (!payout) throw new Error('Unknown payout ' + payoutId);

  return payout;
}

async function readCampaignCounters(campaign: any) {
  const contract = disbursementContract(campaign.disbursement);
  const epoch = campaign.epoch;
  const [total, recipients, repeatRecipients, confirmed, disputes, resolved, payoutCount] = await Promise.all([
    contract.methods.totalByEpoch(epoch).call(),
    contract.methods.recipientsByEpoch(epoch).call(),
    contract.methods.repeatRecipientsByEpoch(epoch).call(),
    contract.methods.confirmedByEpoch(epoch).call(),
    contract.methods.disputesByEpoch(epoch).call(),
    contract.methods.resolvedByEpoch(epoch).call(),
    contract.methods.payoutCount().call(),
  ]);

  return {
    totalDisbursed: BigInt(total).toString(),
    recipients: Number(recipients),
    repeatRecipients: Number(repeatRecipients),
    confirmed: Number(confirmed),
    disputes: Number(disputes),
    resolved: Number(resolved),
    payoutCount: Number(payoutCount),
  };
}

function answerMethod(campaign: any, payoutId: number, answer: 'received' | 'not_received', calldata: string) {
  const contract = disbursementContract(campaign.disbursement);

  return answer === 'received'
    ? contract.methods.confirmReceipt(payoutId, calldata)
    : contract.methods.disputePayout(payoutId, calldata);
}

async function submitRecipientAnswer(
  campaign: any,
  relayer: string,
  payoutId: number,
  answer: 'received' | 'not_received',
  calldata: string,
) {
  const method = answerMethod(campaign, payoutId, answer, calldata);
  await simulate(method, relayer);

  return sendTransaction(method, relayer);
}

async function resolveDispute(campaign: any, resolver: string, payoutId: number, evidenceHash: string) {
  const contract = disbursementContract(campaign.disbursement);
  const method = contract.methods.resolveDispute(payoutId, evidenceHash);
  await simulate(method, resolver);

  return sendTransaction(method, resolver);
}

async function readBlockTimestamp() {
  const block = await getWeb3().eth.getBlock('latest');

  return Number(block.timestamp);
}

function keccakBytes(hex: string) {
  return String(getWeb3().utils.keccak256(hex)).toLowerCase();
}

export {
  DISBURSEMENT_CALLDATA_BYTES,
  deployCharityContracts,
  deployDisbursement,
  hasRegistryRole,
  isCurrentRoot,
  keccakBytes,
  payHousehold,
  publishHouseholdRoot,
  readBlockTimestamp,
  readCampaignCounters,
  readChainId,
  readPayout,
  readPayouts,
  readTags,
  readTotalDonated,
  recordDonationBatch,
  registerParty,
  resolveDispute,
  simulatePayHousehold,
  submitRecipientAnswer,
};
