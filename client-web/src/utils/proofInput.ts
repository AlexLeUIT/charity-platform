import type { StudentNote } from '@/crypto'
import type { WithdrawalProofRequestRaw } from '@/types/withdrawal'

// Bản trình duyệt của `backend/src/services/studentProofService.ts` (ĐX5):
// cùng các phép kiểm, cùng khuôn đầu vào gửi cho prover, cùng gói proof nộp lên.

export interface ProverOutput {
  proof: string
  // ONC: calldata gửi cho Halo2Verifier — 4 word đầu là root, nullifier, amount, recipient.
  calldata: string
  root: string
  nullifier: string
  amount: string
  recipient: string
}

export interface ProofPackage extends ProverOutput {
  cid: string
}

function bytes32(value: string): string {
  const normalized = value.startsWith('0x') ? value : `0x${value}`
  if (!/^0x[0-9a-fA-F]{64}$/.test(normalized)) throw new Error(`Invalid bytes32 value: ${normalized}`)
  return normalized.toLowerCase()
}

export function checkProofInputs(request: WithdrawalProofRequestRaw, note: StudentNote, wallet: string): void {
  if (note.student_id !== request.studentId) {
    throw new Error(`The note belongs to student ${note.student_id}, but the public package belongs to ${request.studentId}`)
  }
  if (String(note.amount) !== String(request.amountWei)) {
    throw new Error(`The amount in the note (${note.amount}) differs from the amount Finance approved (${request.amountWei})`)
  }
  // A36 — chỉ sinh viên chặn được chính nhà trường đổi ví nhận.
  if (BigInt(request.recipient) !== BigInt(wallet)) {
    throw new Error(`Recipient ${request.recipient} is not your wallet (${wallet}) — refusing to generate a proof that pays someone else`)
  }
  const hasStoredPath = Array.isArray(request.siblings) && request.siblings.length > 0
  const hasCommitments = Array.isArray(request.commitments) && request.commitments.length > 0
  if (!hasStoredPath && !hasCommitments) {
    throw new Error('The public package has neither a Merkle path nor a commitment list')
  }
}

// Cùng khuôn với `generateStudentFileFromNote` → `prover.exe prove`.
export function buildProverInput(request: WithdrawalProofRequestRaw, note: StudentNote, sk: string) {
  const base = { ...note, sk, recipient: request.recipient, expected_root: bytes32(request.expectedRoot), merkle_index: request.merkleIndex }

  if (Array.isArray(request.siblings) && request.siblings.length > 0) {
    return { ...base, commitments: [], siblings: request.siblings.map(bytes32), directions: request.directions ?? [] }
  }
  return { ...base, commitments: request.commitments.map(bytes32) }
}

// Gói 7 trường như `student:prove` của ONC. Cùng phép kiểm cuối `generateStudentFile`
// của backend ONC: bốn giá trị công khai phải trùng bốn word đầu của calldata.
export function toProofPackage(cid: string, output: ProverOutput): ProofPackage {
  const calldata = String(output.calldata)
  if (!/^0x[0-9a-fA-F]+$/.test(calldata) || calldata.length < 2 + 4 * 64) {
    throw new Error('The prover returned invalid calldata')
  }
  const words = [0, 1, 2, 3].map((index) => `0x${calldata.slice(2 + index * 64, 2 + (index + 1) * 64)}`.toLowerCase())
  const proofPackage: ProofPackage = {
    cid,
    proof: String(output.proof),
    calldata,
    root: bytes32(String(output.root)),
    nullifier: bytes32(String(output.nullifier)),
    amount: bytes32(String(output.amount)),
    recipient: bytes32(String(output.recipient)),
  }
  const publicInputs = [proofPackage.root, proofPackage.nullifier, proofPackage.amount, proofPackage.recipient]
  if (publicInputs.some((value, index) => value !== words[index])) {
    throw new Error('The four public values do not match the calldata')
  }
  return proofPackage
}
