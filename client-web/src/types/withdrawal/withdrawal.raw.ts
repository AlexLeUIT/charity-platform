import type { EncryptedNoteEnvelope } from '@/crypto'

// `GET /api/student/note` — phong bì note đã mã hoá; server không có khoá để mở.
export interface EncryptedNoteRaw {
  cid: string
  envelope: EncryptedNoteEnvelope
}

// `POST /api/student/withdrawal/prepare` — gói công khai để sinh proof.
export interface WithdrawalProofRequestRaw {
  cid: string
  studentId: number
  amountWei: string
  recipient: string
  merkleIndex: number
  expectedRoot: string
  commitments: string[]
  siblings: string[] | null
  directions: boolean[] | null
}

export interface WithdrawalSubmitResultRaw {
  id?: string
  status?: string
}
