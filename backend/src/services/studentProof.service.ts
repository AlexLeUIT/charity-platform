import { generateStudentFile } from './zkProof.service';

type StudentNote = {
  student_id: number;
  amount: string;
  rho: string;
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

type StudentProofInput = {
  request: WithdrawalProofRequest;
  note: StudentNote;
  sk: string;
  wallet: string;
};

type StudentProofPackage = {
  cid: string;
  proof: string;
  calldata: string;
  root: string;
  nullifier: string;
  amount: string;
  recipient: string;
};

function validateStudentProofInput(value: any): StudentProofInput {
  const request = value?.request;
  if (!request || typeof request !== 'object') {
    throw new Error('Input must contain `request` (run withdrawal:prepare first)');
  }

  for (const field of ['cid', 'recipient', 'expectedRoot']) {
    if (typeof request[field] !== 'string' || request[field].length === 0) {
      throw new Error(`request.${field} is missing or not a string`);
    }
  }
  if (!Number.isSafeInteger(request.studentId) || request.studentId <= 0) {
    throw new Error('request.studentId is invalid');
  }
  if (!/^\d+$/.test(String(request.amountWei)) || BigInt(request.amountWei) <= 0n) {
    throw new Error('request.amountWei is invalid');
  }
  if (!Number.isSafeInteger(request.merkleIndex) || request.merkleIndex < 0) {
    throw new Error('request.merkleIndex is invalid');
  }

  const hasStoredPath = Array.isArray(request.siblings) && request.siblings.length > 0;
  const hasCommitments = Array.isArray(request.commitments) && request.commitments.length > 0;
  if (!hasStoredPath && !hasCommitments) {
    throw new Error(
      'request has neither `siblings` nor `commitments`:' +
        ' withdrawal:prepare must supply exactly one of the two K10 paths',
    );
  }
  if (hasStoredPath && !Array.isArray(request.directions)) {
    throw new Error('request.siblings is set but request.directions is not an array');
  }

  const note = value?.note;
  if (!Number.isSafeInteger(note?.student_id) || note.student_id <= 0) {
    throw new Error('Invalid note student_id');
  }
  if (!/^\d+$/.test(String(note?.amount)) || BigInt(note.amount) <= 0n) {
    throw new Error('Invalid note amount');
  }
  if (!/^\d+$/.test(String(note?.rho)) || BigInt(note.rho) <= 0n) {
    throw new Error('Invalid note rho');
  }

  if (note.student_id !== request.studentId) {
    throw new Error(
      `Decrypted note belongs to student ${note.student_id},` + ` but this request is for ${request.studentId}`,
    );
  }
  if (String(note.amount) !== String(request.amountWei)) {
    throw new Error(
      `Decrypted note amount ${note.amount} does not match` + ` the Finance-approved ${request.amountWei}`,
    );
  }

  if (typeof value?.sk !== 'string' || value.sk.length === 0) {
    throw new Error('Input must contain `sk` (spending key, student-held)');
  }

  if (typeof value?.wallet !== 'string' || !/^0x[0-9a-fA-F]{40}$/.test(value.wallet)) {
    throw new Error("Input must contain `wallet`: the student's own 0x address (40 hex digits)");
  }
  if (!/^0x[0-9a-fA-F]+$/.test(request.recipient)) {
    throw new Error('request.recipient is not a 0x-hex address');
  }
  if (BigInt(request.recipient) !== BigInt(value.wallet)) {
    throw new Error(
      `request.recipient ${request.recipient} is not your wallet ${value.wallet}:` +
        ' refusing to sign a proof that pays someone else',
    );
  }

  return {
    request: request as WithdrawalProofRequest,
    note: {
      student_id: note.student_id,
      amount: String(note.amount),
      rho: String(note.rho),
    },
    sk: value.sk,
    wallet: value.wallet,
  };
}

function createStudentProof(input: unknown): StudentProofPackage {
  const { request, note, sk } = validateStudentProofInput(input);

  const noteWithSk = { ...note, sk };

  const storedPath =
    Array.isArray(request.siblings) && request.siblings.length > 0
      ? {
          siblings: request.siblings,
          directions: request.directions || [],
        }
      : null;

  const generated = generateStudentFile(
    noteWithSk,
    request.commitments,
    request.merkleIndex,
    request.expectedRoot,
    request.recipient,
    storedPath,
  );

  return {
    cid: request.cid,
    proof: String(generated.proof),
    calldata: String(generated.calldata),
    root: String(generated.root),
    nullifier: String(generated.nullifier),
    amount: String(generated.amount),
    recipient: String(generated.recipient),
  };
}

export { createStudentProof, validateStudentProofInput };
