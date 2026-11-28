import { getEncryptedNoteApi, prepareWithdrawalApi, submitWithdrawalApi } from '@/api/withdrawal'
import { decryptNote, type StudentSecrets } from '@/crypto'
import { shortHex } from '@/utils/format'
import { buildProverInput, checkProofInputs, toProofPackage } from '@/utils/proofInput'
import { prover, type ProveResult } from '@/workers/proverClient'

//================= WITHDRAW SCHOLARSHIP =================
// Toàn bộ chạy trên máy sinh viên: giải mã note, kiểm gói công khai (A36), sinh proof
// trong worker. Lên server chỉ có proof + bốn giá trị công khai + cid.
export async function withdrawScholarshipService(
  secrets: StudentSecrets,
  onProgress: (line: string) => void,
): Promise<ProveResult> {
  onProgress('Fetching the encrypted note envelope…')
  const { cid, envelope } = await getEncryptedNoteApi(secrets.poolId)

  onProgress('Decrypting the note on your device…')
  const note = await decryptNote(envelope, secrets.notePrivateKey)

  onProgress('Fetching the public package (root, Merkle path, recipient)…')
  const request = await prepareWithdrawalApi(secrets.poolId)
  if (request.cid !== cid) throw new Error('The public package does not match the note just opened')
  checkProofInputs(request, note, secrets.walletAddress)
  onProgress(`Recipient ${shortHex(request.recipient)} is indeed your wallet.`)

  onProgress('Generating the Halo2 proof with WASM (may take a few tens of seconds)…')
  const output = await prover.prove(buildProverInput(request, note, secrets.sk))
  onProgress(`Proof ${output.proof_bytes} bytes, ${Math.round(output.wall_ms)} ms.`)

  onProgress('Submitting the proof package to the university…')
  await submitWithdrawalApi(toProofPackage(cid, output))
  return output
}
