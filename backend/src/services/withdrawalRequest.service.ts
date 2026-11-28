import * as withdrawalRequestRepo from '../repositories/withdrawalRequest.repo';
import * as scholarshipPoolRepo from '../repositories/scholarshipPool.repo';
import { loadWithdrawalContext } from './withdrawalProofRequest.service';
import { authorizeAnyStaff } from './staffAuthorization.service';
import { getShieldedPoolContract, resolveSender } from '../clients/blockchain/shieldedPoolClient';
import { normalizeBytes32, decimalToBytes32 } from '../utils/bytes32';

const ZERO_ROOT = '0x' + '00'.repeat(32);

const VERIFIER_CALL_GAS = 3_000_000;

function withHexPrefix(value: string): string {
  return value.startsWith('0x') ? value : '0x' + value;
}

type StudentProofPackage = {
  cid: string;
  proof: string;
  calldata: string;
  root: string;
  nullifier: string;
  amount: string;
  recipient: string;
};

function validateProofPackage(value: any): StudentProofPackage {
  if (typeof value?.cid !== 'string' || value.cid.length === 0) {
    throw new Error('Input must contain cid');
  }

  for (const field of ['proof', 'calldata']) {
    if (typeof value?.[field] !== 'string' || !/^(0x)?[0-9a-fA-F]+$/.test(value[field])) {
      throw new Error(`Input ${field} must be a hex string`);
    }
  }

  for (const field of ['root', 'nullifier', 'amount', 'recipient']) {
    if (typeof value?.[field] !== 'string' || !/^0x[0-9a-fA-F]{64}$/.test(value[field])) {
      throw new Error(`Input ${field} must be a bytes32 word`);
    }
  }

  for (const field of ['sk', 'rho', 'note']) {
    if (value?.[field] !== undefined) {
      throw new Error(
        `Input must NOT contain \`${field}\` since DX5:` +
          ' the university backend never receives student secrets.' +
          ' Run `npm run student:prove` and send its output instead.',
      );
    }
  }

  return {
    cid: value.cid,
    proof: withHexPrefix(value.proof),
    calldata: withHexPrefix(value.calldata),
    root: value.root,
    nullifier: value.nullifier,
    amount: value.amount,
    recipient: value.recipient,
  };
}

function explainRejectedProof(
  proofPackage: StudentProofPackage,
  currentRoot: string,
  financeAmount: string,
  walletAddress: string,
) {
  if (normalizeBytes32(proofPackage.root) !== currentRoot) {
    throw new Error('Proof rejected by the Halo2 verifier: root does not match currentRoot on-chain');
  }

  if (BigInt(proofPackage.amount).toString() !== financeAmount) {
    throw new Error('Proof rejected by the Halo2 verifier: amount does not match the Finance-approved amount');
  }

  if (BigInt(proofPackage.recipient) !== BigInt(walletAddress)) {
    throw new Error('Proof rejected by the Halo2 verifier: recipient does not match the registered student wallet');
  }
}

async function createWithdrawalRequest(submission: unknown) {
  if (!submission || typeof submission !== 'object') {
    throw new Error('Withdrawal submission is required');
  }

  const proofPackage = validateProofPackage(submission);
  const { scholarship, student, pool } = await loadWithdrawalContext(proofPackage.cid);
  const contract = getShieldedPoolContract(pool.contractAddress);
  const currentRoot = normalizeBytes32(String(await contract.methods.currentRoot().call()));

  if (currentRoot === ZERO_ROOT) {
    throw new Error('currentRoot is empty');
  }

  if (!(await contract.methods.validRoot(currentRoot).call())) {
    throw new Error('currentRoot is not approved');
  }

  const nullifier = normalizeBytes32(proofPackage.nullifier);

  if (await contract.methods.usedNullifier(nullifier).call()) {
    throw new Error('This scholarship note has already been withdrawn');
  }

  const financeAmount = BigInt(student.amountWei).toString();

  if (String(await contract.methods.verifier().call()).toLowerCase() !== String(pool.verifierAddress).toLowerCase()) {
    throw new Error('Unexpected verifier contract');
  }

  const recipientWord = scholarship.walletAddress.toLowerCase().replace(/^0x/, '').padStart(64, '0');
  const trustedCalldata =
    '0x' +
    currentRoot.slice(2) +
    nullifier.slice(2) +
    decimalToBytes32(financeAmount).slice(2) +
    recipientWord +
    proofPackage.calldata.slice(2 + 256);
  const sender = await resolveSender(
    String(await contract.methods.school().call()),
    process.env.UNIVERSITY_PRIVATE_KEY,
  );
  const signingContract = getShieldedPoolContract(pool.contractAddress);
  let verifyReceipt: any;

  try {
    verifyReceipt = await signingContract.methods
      .verifyAndRecord(trustedCalldata, currentRoot, nullifier, scholarship.walletAddress, financeAmount)
      .send({ from: sender, gas: VERIFIER_CALL_GAS });
  } catch (verifyError) {
    explainRejectedProof(proofPackage, currentRoot, financeAmount, scholarship.walletAddress);
    throw verifyError;
  }

  const request = await withdrawalRequestRepo.create({
    pool: pool._id,
    poolContractAddress: pool.contractAddress,
    poolChainId: pool.chainId,
    scholarship: scholarship._id,
    expectedRoot: currentRoot,
    expectedNullifier: nullifier,
    amountWei: financeAmount,
    recipient: scholarship.walletAddress,
    status: 'PENDING_APPROVAL',
    proofPreparedAt: new Date(),
    proof: proofPackage.proof,
    calldata: proofPackage.calldata,
    localVerificationPassed: true,
    verifyRecordTxHash: String(verifyReceipt.transactionHash).toLowerCase(),
    verifyRecordGas: Number(verifyReceipt.gasUsed),
  });

  scholarship.status = 'WITHDRAWAL_REQUESTED';
  await scholarship.save();

  return {
    id: String(request._id),
    scholarshipId: String(scholarship._id),
    poolId: String(pool._id),
    recipient: request.recipient,
    amountWei: request.amountWei,
    root: request.expectedRoot,
    nullifier: request.expectedNullifier,
    status: request.status,
    verifierChecked: request.localVerificationPassed,
    verifyRecordTxHash: request.verifyRecordTxHash,
    verifyRecordGas: request.verifyRecordGas,
    calldataBytes: (request.calldata.length - 2) / 2,
    createdAt: request.createdAt,
  };
}

async function listUniversityWithdrawalRequests(universityId: string, staffId: string, status?: string) {
  await authorizeAnyStaff(universityId, staffId);

  const poolIds = (await scholarshipPoolRepo.find({ university: universityId }).select('_id')).map(
    (item: any) => item._id,
  );

  const requests = await withdrawalRequestRepo
    .find({ pool: { $in: poolIds }, ...(status ? { status } : {}) })
    .sort({ createdAt: 1 });

  return requests.map((item: any) => ({
    requestId: String(item._id),
    poolId: String(item.pool),
    status: item.status,
    amountWei: item.amountWei,
    recipient: item.recipient,
    transactionHash: item.transactionHash ?? null,
    createdAt: item.createdAt,
  }));
}

export { createWithdrawalRequest, validateProofPackage, listUniversityWithdrawalRequests };
