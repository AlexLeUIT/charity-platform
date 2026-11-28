import mongoose from 'mongoose';
import { verifyMessage } from 'ethers';
import * as universityStudentRepo from '../repositories/universityStudent.repo';
import * as scholarshipPoolRepo from '../repositories/scholarshipPool.repo';
import * as studentScholarshipRepo from '../repositories/studentScholarship.repo';
import * as walletDeclarationRepo from '../repositories/walletDeclaration.repo';
import { authorizeStaff } from './staffAuthorization.service';
import { registerStudentWallet } from './studentWallet.service';
import { getWeb3 } from '../clients/blockchain/shieldedPoolClient';

const SECRET_FIELDS = ['privateKey', 'walletPrivateKey', 'notePrivateKey', 'sk', 'mnemonic', 'seed', 'rho', 'note'];

type WalletDeclarationInput = {
  poolId: string;
  walletAddress: string;
  publicKey: string;
  spendingPublicKey: string;
};

function buildWalletOwnershipMessage(fields: {
  chainId: string;
  poolAddress: string;
  walletAddress: string;
  publicKey: string;
  spendingPublicKey: string;
  nonce: string;
}): string {
  return [
    'TADM-V wallet ownership',
    'I own this wallet and ask the university to pay my scholarship to it.',
    'chainId: ' + fields.chainId,
    'pool: ' + fields.poolAddress.toLowerCase(),
    'wallet: ' + fields.walletAddress.toLowerCase(),
    'noteKey: ' + fields.publicKey,
    'pk: ' + fields.spendingPublicKey.toLowerCase(),
    'nonce: ' + fields.nonce,
  ].join('\n');
}

function validateDeclarationInput(value: any): WalletDeclarationInput {
  for (const field of SECRET_FIELDS) {
    if (value && Object.prototype.hasOwnProperty.call(value, field)) {
      throw new Error(
        'Input must NOT contain `' +
          field +
          '`: private keys and' +
          " secrets stay on the student's device. Send only the" +
          ' wallet address, the ECDH public key and pk.',
      );
    }
  }

  const poolId = String(value?.poolId ?? '');
  const walletAddress = String(value?.walletAddress ?? '').toLowerCase();
  const publicKey = String(value?.publicKey ?? '');
  const spendingPublicKey = String(value?.spendingPublicKey ?? '').toLowerCase();

  if (!mongoose.isValidObjectId(poolId)) {
    throw new Error('Invalid scholarship pool id');
  }

  if (!/^0x[0-9a-f]{40}$/.test(walletAddress)) {
    throw new Error('Invalid Ethereum wallet address');
  }

  if (!/^0x04[0-9a-fA-F]{128}$/.test(publicKey)) {
    throw new Error('Public key must be an uncompressed secp256k1 key');
  }

  if (!/^0x[0-9a-f]{64}$/.test(spendingPublicKey)) {
    throw new Error('spendingPublicKey must be a 32-byte hex value (pk = Poseidon(sk))');
  }

  return {
    poolId,
    walletAddress,
    publicKey,
    spendingPublicKey,
  };
}

function sameAddressQuery(walletAddress: string) {
  return walletAddress.toLowerCase();
}

async function resolveDeclarationContext(universityId: string, studentId: number, input: WalletDeclarationInput) {
  const student = await universityStudentRepo.findOne({
    university: universityId,
    studentId,
  });

  if (!student) {
    throw new Error('University student profile not found');
  }

  if (student.eligibilityStatus !== 'ELIGIBLE' || student.financeStatus !== 'APPROVED' || !student.amountWei) {
    throw new Error('Student must pass eligibility and finance approval first');
  }

  const pool = await scholarshipPoolRepo.findOne({
    _id: input.poolId,
    university: universityId,
    status: 'DEPLOYED',
  });

  if (!pool || !pool.contractAddress) {
    throw new Error('Deployed scholarship pool not found');
  }

  const chainId = BigInt(await getWeb3().eth.getChainId()).toString();

  if (pool.chainId && BigInt(pool.chainId).toString() !== chainId) {
    throw new Error('RPC chainId does not match the scholarship pool chainId');
  }

  const [existingScholarship, pendingDeclaration, walletInScholarship, walletInDeclaration] = await Promise.all([
    studentScholarshipRepo.findOne({
      pool: pool._id,
      universityStudent: student._id,
    }),
    walletDeclarationRepo.findOne({
      pool: pool._id,
      universityStudent: student._id,
      status: 'PENDING',
    }),
    studentScholarshipRepo.findOne({
      walletAddress: sameAddressQuery(input.walletAddress),
    }),
    walletDeclarationRepo.findOne({
      walletAddress: input.walletAddress,
      status: { $in: ['PENDING', 'APPROVED'] },
      universityStudent: { $ne: student._id },
    }),
  ]);

  if (existingScholarship) {
    throw new Error('A wallet is already registered for this scholarship program');
  }

  if (pendingDeclaration) {
    throw new Error('A wallet declaration is already waiting for Student Affairs in this program');
  }

  if (walletInScholarship || walletInDeclaration) {
    throw new Error(
      'Wallet address is already used by another scholarship.' +
        ' Each scholarship program needs its OWN address:' +
        ' reusing one lets an observer link the two payouts' +
        ' and shrinks the anonymity set. Register a NEW address.',
    );
  }

  return {
    student,
    pool,
    chainId,
  };
}

async function buildWalletChallenge(universityId: string, studentId: number, value: any, nonce: string) {
  const input = validateDeclarationInput(value);
  const { pool, chainId } = await resolveDeclarationContext(universityId, studentId, input);

  return {
    poolId: String(pool._id),
    chainId,
    poolAddress: pool.contractAddress.toLowerCase(),
    message: buildWalletOwnershipMessage({
      chainId,
      poolAddress: pool.contractAddress,
      walletAddress: input.walletAddress,
      publicKey: input.publicKey,
      spendingPublicKey: input.spendingPublicKey,
      nonce,
    }),
  };
}

function recoverSigner(message: string, signature: string): string {
  try {
    return String(verifyMessage(message, signature)).toLowerCase();
  } catch {
    throw new Error('Wallet signature is malformed');
  }
}

function assertWalletOwnership(
  fields: {
    chainId: string;
    poolAddress: string;
    walletAddress: string;
    publicKey: string;
    spendingPublicKey: string;
    nonce: string;
  },
  signature: string,
): string {
  if (!/^0x[0-9a-fA-F]{130}$/.test(signature)) {
    throw new Error('signature must be a 65-byte hex string');
  }

  const message = buildWalletOwnershipMessage(fields);

  if (recoverSigner(message, signature) !== fields.walletAddress.toLowerCase()) {
    throw new Error('Wallet signature does not match: the message must be signed by the declared wallet');
  }

  return message;
}

async function declareStudentWallet(universityId: string, studentId: number, value: any, nonce: string) {
  const input = validateDeclarationInput(value);
  const signature = String(value?.signature ?? '');

  const { student, pool, chainId } = await resolveDeclarationContext(universityId, studentId, input);

  const message = assertWalletOwnership(
    {
      chainId,
      poolAddress: pool.contractAddress,
      walletAddress: input.walletAddress,
      publicKey: input.publicKey,
      spendingPublicKey: input.spendingPublicKey,
      nonce,
    },
    signature,
  );

  const declaration = await walletDeclarationRepo.create({
    university: universityId,
    universityStudent: student._id,
    pool: pool._id,
    walletAddress: input.walletAddress,
    publicKey: input.publicKey,
    spendingPublicKey: input.spendingPublicKey,
    chainId,
    poolAddress: pool.contractAddress.toLowerCase(),
    nonce,
    message,
    signature,
    status: 'PENDING',
  });

  return {
    declarationId: String(declaration._id),
    poolId: String(pool._id),
    walletAddress: declaration.walletAddress,
    status: declaration.status,
  };
}

function presentDeclaration(item: any) {
  return {
    declarationId: String(item._id),
    poolId: String(item.pool?._id ?? item.pool),
    programName: item.pool?.programName ?? null,
    studentId: item.universityStudent?.studentId ?? null,
    email: item.universityStudent?.email ?? null,
    walletAddress: item.walletAddress,
    publicKey: item.publicKey,
    spendingPublicKey: item.spendingPublicKey,
    chainId: item.chainId,
    status: item.status,
    reviewedBy: item.reviewedBy ?? null,
    reviewedAt: item.reviewedAt ?? null,
    rejectReason: item.rejectReason ?? null,
    createdAt: item.createdAt,
  };
}

async function listWalletDeclarations(universityId: string, staffId: string, status?: string) {
  await authorizeStaff(universityId, staffId, 'STUDENT_AFFAIRS');

  if (status && !['PENDING', 'APPROVED', 'REJECTED'].includes(status)) {
    throw new Error('status must be PENDING, APPROVED or REJECTED');
  }

  const items = await walletDeclarationRepo
    .find({
      university: universityId,
      ...(status ? { status } : {}),
    })
    .sort({ createdAt: 1 })
    .populate('universityStudent', 'studentId email')
    .populate('pool', 'programName');

  return items.map(presentDeclaration);
}

async function findPendingDeclaration(universityId: string, declarationId: string) {
  if (!mongoose.isValidObjectId(declarationId)) {
    throw new Error('Wallet declaration not found');
  }

  const declaration = await walletDeclarationRepo.findOne({
    _id: declarationId,
    university: universityId,
  });

  if (!declaration) {
    throw new Error('Wallet declaration not found');
  }

  if (declaration.status !== 'PENDING') {
    throw new Error('Wallet declaration is already ' + declaration.status);
  }

  return declaration;
}

async function approveWalletDeclaration(universityId: string, staffId: string, declarationId: string) {
  await authorizeStaff(universityId, staffId, 'STUDENT_AFFAIRS');

  const declaration = await findPendingDeclaration(universityId, declarationId);

  let rebuilt: string;

  try {
    rebuilt = assertWalletOwnership(
      {
        chainId: declaration.chainId,
        poolAddress: declaration.poolAddress,
        walletAddress: declaration.walletAddress,
        publicKey: declaration.publicKey,
        spendingPublicKey: declaration.spendingPublicKey,
        nonce: declaration.nonce,
      },
      declaration.signature,
    );
  } catch {
    rebuilt = '';
  }

  if (rebuilt !== declaration.message) {
    throw new Error('Stored wallet declaration no longer matches its signature; refusing to approve');
  }

  const student = await universityStudentRepo.findById(declaration.universityStudent);

  if (!student) {
    throw new Error('University student profile not found');
  }

  const scholarship = await registerStudentWallet(
    universityId,
    staffId,
    String(declaration.pool),
    student.email,
    declaration.walletAddress,
    declaration.publicKey,
    declaration.spendingPublicKey,
  );

  declaration.status = 'APPROVED';
  declaration.reviewedBy = staffId;
  declaration.reviewedAt = new Date();
  await declaration.save();

  return {
    declarationId: String(declaration._id),
    status: declaration.status,
    studentId: student.studentId,
    poolId: String(declaration.pool),
    walletAddress: declaration.walletAddress,
    scholarshipStatus: scholarship.status,
  };
}

async function rejectWalletDeclaration(universityId: string, staffId: string, declarationId: string, reason: string) {
  await authorizeStaff(universityId, staffId, 'STUDENT_AFFAIRS');

  if (!reason || !reason.trim()) {
    throw new Error('A reject reason is required so the student knows what to fix');
  }

  const declaration = await findPendingDeclaration(universityId, declarationId);

  declaration.status = 'REJECTED';
  declaration.reviewedBy = staffId;
  declaration.reviewedAt = new Date();
  declaration.rejectReason = reason.trim();
  await declaration.save();

  return {
    declarationId: String(declaration._id),
    status: declaration.status,
    rejectReason: declaration.rejectReason,
  };
}

export {
  SECRET_FIELDS,
  buildWalletOwnershipMessage,
  assertWalletOwnership,
  validateDeclarationInput,
  buildWalletChallenge,
  declareStudentWallet,
  listWalletDeclarations,
  approveWalletDeclaration,
  rejectWalletDeclaration,
};
