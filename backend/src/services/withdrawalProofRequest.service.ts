import * as studentScholarshipRepo from '../repositories/studentScholarship.repo';
import * as withdrawalRequestRepo from '../repositories/withdrawalRequest.repo';
import '../repositories/scholarshipPool.repo';
import '../repositories/universityStudent.repo';
import {
  assertPoolUniversity,
  getShieldedPoolContract,
  schoolAddressOf,
} from '../clients/blockchain/shieldedPoolClient';
import { normalizeBytes32 } from '../utils/bytes32';
import { getMerklePath } from '../repositories/merkleNode.repo';

const APPROVED_TREE_STATUSES = ['ROOT_APPROVED', 'WITHDRAWAL_REQUESTED', 'WITHDRAWN'];

type WithdrawalContext = {
  scholarship: any;
  student: any;
  pool: any;
};

type WithdrawalProofRequest = {
  cid: string;
  studentId: number;
  amountWei: string;
  recipient: string;
  merkleIndex: number;
  expectedRoot: string;
  commitments: string[];
  siblings: string[] | null;
  directions: boolean[] | null;
};

async function loadWithdrawalContext(cid: string): Promise<WithdrawalContext> {
  const scholarship: any = await studentScholarshipRepo
    .findOne({ encryptedNoteCid: cid })
    .populate('universityStudent')
    .populate('pool');
  if (!scholarship) {
    throw new Error('Scholarship record not found');
  }

  const student = scholarship.universityStudent as any;
  const pool = scholarship.pool as any;
  if (!student) {
    throw new Error('University student profile not found');
  }
  if (!pool || pool.status !== 'DEPLOYED' || !pool.contractAddress) {
    throw new Error('Scholarship is not assigned to a deployed pool');
  }

  await assertPoolUniversity(pool.contractAddress, schoolAddressOf(pool), pool.chainId);

  if (scholarship.status !== 'ROOT_APPROVED') {
    throw new Error('Scholarship status must be ROOT_APPROVED. ' + `Current status: ${scholarship.status}`);
  }

  const activeRequest = await withdrawalRequestRepo.findOne({
    scholarship: scholarship._id,
    status: { $in: ['PENDING_APPROVAL', 'EXECUTION_FAILED'] },
  });
  if (activeRequest) {
    throw new Error('An active withdrawal request already exists');
  }

  return { scholarship, student, pool };
}

async function buildWithdrawalProofRequest(cid: string): Promise<WithdrawalProofRequest> {
  if (!cid) {
    throw new Error('cid is required');
  }

  const { scholarship, student, pool } = await loadWithdrawalContext(cid);

  const contract = getShieldedPoolContract(pool.contractAddress);
  const currentRoot = normalizeBytes32(String(await contract.methods.currentRoot().call()));
  if (currentRoot === '0x' + '00'.repeat(32)) {
    throw new Error('currentRoot is empty');
  }
  const rootIsValid = await contract.methods.validRoot(currentRoot).call();
  if (!rootIsValid) {
    throw new Error('currentRoot is not approved');
  }

  if (String(await contract.methods.verifier().call()).toLowerCase() !== String(pool.verifierAddress).toLowerCase()) {
    throw new Error('Unexpected verifier contract');
  }

  const approvedScholarships = await studentScholarshipRepo
    .find({
      pool: pool._id,
      status: { $in: APPROVED_TREE_STATUSES },
      commitment: { $exists: true, $ne: null },
      merkleIndex: { $exists: true, $ne: null },
    })
    .sort({ merkleIndex: 1 })
    .lean();
  if (approvedScholarships.length === 0) {
    throw new Error('No approved commitments found');
  }
  approvedScholarships.forEach((item: any, expectedIndex: number) => {
    if (Number(item.merkleIndex) !== expectedIndex) {
      throw new Error(
        'Approved Merkle indexes are not continuous. ' +
          `Expected ${expectedIndex}, ` +
          `received ${Number(item.merkleIndex)}`,
      );
    }
  });

  const commitments = approvedScholarships.map((item: any) => normalizeBytes32(String(item.commitment)));
  const merkleIndex = Number(scholarship.merkleIndex);
  const itemAtIndex = approvedScholarships[merkleIndex];
  if (!itemAtIndex || String(itemAtIndex._id) !== String(scholarship._id)) {
    throw new Error('Scholarship does not match its stored Merkle index');
  }

  const storedPath = await getMerklePath(
    pool._id,
    merkleIndex,
    Number(pool.merkleDepth) || 0,
    (pool.merkleZeros as string[]) || [],
  );
  const hasStoredPath =
    Boolean(storedPath) && Array.isArray(storedPath?.siblings) && (storedPath?.siblings.length || 0) > 0;

  console.error(
    hasStoredPath
      ? `MERKLE PATH: read ${(storedPath as any).siblings.length} stored nodes`
      : `MERKLE PATH: not stored - student will rebuild from ${commitments.length} commitments`,
  );

  return {
    cid,
    studentId: Number(student.studentId),
    amountWei: String(student.amountWei),
    recipient: String(scholarship.walletAddress),
    merkleIndex,
    expectedRoot: currentRoot,
    commitments: hasStoredPath ? [] : commitments,
    siblings: hasStoredPath ? (storedPath as any).siblings.map(normalizeBytes32) : null,
    directions: hasStoredPath ? (storedPath as any).directions : null,
  };
}

export { loadWithdrawalContext, buildWithdrawalProofRequest };
