// Kiểm luồng sinh viên của client-web với server THẬT, không cần trình duyệt.
//
// Dùng ĐÚNG các module của trang (src/crypto, src/utils/proofInput) và ĐÚNG gói WASM
// bản trình duyệt (prover-wasm/pkg-web). Chỉ thay hai thứ của trình duyệt:
// fetch có cookie (tự quản ở đây) và Web Worker (gọi WASM trực tiếp).
//
// Cần: Ganache + IPFS + MongoDB, server `NETWORK=ganache npm run api:start` (cổng 3001)
// với `backend/.env.ganache` trỏ vào một CSDL RIÊNG, và `npm run wasm` đã build pkg-web.
// Bản ONC: proof được HỢP ĐỒNG kiểm (`verifyAndRecord`) lúc nộp; WASM không cần tệp params.
// Chạy: npx vite-node scripts/check-student-flow.ts
import { spawnSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Worker } from 'node:worker_threads'
import { JsonRpcProvider, Wallet } from 'ethers'
import { initSync, sample_spending_key, spending_public_key } from '../../prover-wasm/pkg-web/prover_wasm.js'
import { decryptBackup, decryptNote, encryptBackup, generateNoteKeyPair } from '../src/crypto'
import { buildProverInput, checkProofInputs, toProofPackage, type ProverOutput } from '../src/utils/proofInput'

const BASE = 'http://127.0.0.1:3001/api'
const REPO = resolve(import.meta.dirname, '..', '..')
const STUDENT_ID = 24562001
const ETH_0_1 = '100000000000000000'

let failures = 0
function check(ok: boolean, label: string, extra = '') {
  console.log(`  ${ok ? 'ok  ' : 'FAIL'} ${label}${extra ? '  ' + extra : ''}`)
  if (!ok) failures++
}

async function call(method: string, path: string, cookie: string | null, body?: unknown) {
  const response = await fetch(BASE + path, {
    method,
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
  const json = await response.json().catch(() => null)
  return { status: response.status, json, cookie: (response.headers.get('set-cookie') ?? '').split(';')[0] }
}

function backendCli(args: string[]): string {
  const result = spawnSync('npm', ['run', '--silent', ...args], {
    cwd: resolve(REPO, 'backend'),
    shell: true,
    encoding: 'utf8',
    env: { ...process.env, NETWORK: 'ganache', NODE_OPTIONS: '--no-deprecation' },
  })
  if (result.status !== 0) throw new Error(`${args.join(' ')}: ${result.stderr || result.stdout}`)
  return result.stdout
}

// Sinh proof trong MỘT LUỒNG RIÊNG, như Web Worker của trang. Gọi thẳng trên luồng chính thì
// vòng sự kiện bị chặn ~30 s (ONC), server đóng kết nối keep-alive đang rảnh, và `fetch` kế
// tiếp hỏng "fetch failed" — lỗi của kịch bản, không phải của server (HUONG_DAN_DX7 5.56a, 8.x).
function proveInThread(input: unknown): Promise<ProverOutput & { proof_bytes: number; calldata_bytes: number }> {
  const wasmModule = pathToFileURL(resolve(REPO, 'prover-wasm/pkg-web/prover_wasm.js')).href
  const wasmBinary = resolve(REPO, 'prover-wasm/pkg-web/prover_wasm_bg.wasm')
  const paramsFile = resolve(REPO, 'shared/kzg_bn254_13.srs')
  const code = [
    "import { parentPort, workerData } from 'node:worker_threads'",
    "import { readFileSync } from 'node:fs'",
    `const wasm = await import(${JSON.stringify(wasmModule)})`,
    `wasm.initSync({ module: readFileSync(${JSON.stringify(wasmBinary)}) })`,
    `parentPort.postMessage(wasm.prove_withdrawal(JSON.stringify(workerData), readFileSync(${JSON.stringify(paramsFile)})))`,
  ].join('\n')
  return new Promise((resolveProof, rejectProof) => {
    const worker = new Worker(new URL('data:text/javascript,' + encodeURIComponent(code)), { workerData: input })
    worker.once('message', (text: string) => {
      void worker.terminate()
      resolveProof(JSON.parse(text))
    })
    worker.once('error', rejectProof)
  })
}

async function main() {
  initSync({ module: readFileSync(resolve(REPO, 'prover-wasm/pkg-web/prover_wasm_bg.wasm')) })
  // cacheTimeout -1: ethers v6 mặc định trả lại kết quả cũ cho lời gọi giống hệt trong 250 ms —
  // duyệt chi nhanh hơn thế thì số dư "sau" sẽ bằng số dư "trước".
  const chain = new JsonRpcProvider('http://127.0.0.1:8545', undefined, { cacheTimeout: -1 })
  const schoolWallet = (await chain.listAccounts())[0]!.address

  console.log('\n=== setup (CLI + staff API)')
  const university = JSON.parse(backendCli(['university:create', '--', '"Client Web Check"', schoolWallet]))
  // ONC `university:create` in `_id`, ADV in `universityId`.
  const U: string = university.universityId ?? university._id
  backendCli(['staff:password', '--', U, 'CTSV-01', 'CTSV-01', 'ctsv-pass-123'])
  backendCli(['staff:password', '--', U, 'KHTC-01', 'KHTC-01', 'khtc-pass-123'])
  const ctsv = (await call('POST', '/staff/login', null, { universityId: U, staffId: 'CTSV-01', password: 'ctsv-pass-123' })).cookie
  const khtc = (await call('POST', '/staff/login', null, { universityId: U, staffId: 'KHTC-01', password: 'khtc-pass-123' })).cookie
  await call('POST', '/students', ctsv, { studentId: STUDENT_ID, email: 'client-web@example.edu' })
  await call('POST', `/students/${STUDENT_ID}/eligibility`, ctsv, { decision: 'approve' })
  await call('POST', `/students/${STUDENT_ID}/finance`, khtc, { amountWei: ETH_0_1 })
  await call('POST', `/students/${STUDENT_ID}/password`, ctsv, { temporaryPassword: 'temp-pass-123' })
  const pool = await call('POST', '/pools', khtc, { programName: 'Client Web Check' })
  const poolId: string = pool.json._id ?? pool.json.poolId
  const deployed = await call('POST', `/pools/${poolId}/deploy`, khtc, { initialFundingWei: '1000000000000000000' })
  check(deployed.status === 200, 'pool deployed', poolId)

  console.log('\n=== student: sign in, change the temporary password')
  const student = (await call('POST', '/student/login', null, { universityId: U, studentId: STUDENT_ID, password: 'temp-pass-123' })).cookie
  await call('POST', '/student/password', student, { currentPassword: 'temp-pass-123', newPassword: 'student-pass-123' })
  const overview = (await call('GET', '/student/me', student)).json
  const chainId: string = overview.pools.find((p: { poolId: string }) => p.poolId === poolId).chainId
  check(overview.canDeclareWallet === true, 'eligible to declare a wallet')

  console.log('\n=== [student device] generate keys with the page modules + WASM')
  const wallet = Wallet.createRandom()
  const noteKeys = generateNoteKeyPair()
  const sk = sample_spending_key()
  const secrets = {
    studentId: STUDENT_ID, poolId, chainId, walletAddress: wallet.address, walletPrivateKey: wallet.privateKey,
    notePrivateKey: noteKeys.privateKey, notePublicKey: noteKeys.publicKey, sk, pk: spending_public_key(sk),
  }
  const backup = await encryptBackup(secrets, 'backup-password-123')
  check(JSON.stringify(await decryptBackup(backup, 'backup-password-123')) === JSON.stringify(secrets), 'backup file reopens correctly')

  const parts = { poolId, walletAddress: secrets.walletAddress, publicKey: secrets.notePublicKey, spendingPublicKey: secrets.pk }
  const challenge = await call('POST', '/student/wallet/challenge', student, parts)
  const signature = await wallet.signMessage(challenge.json.message)
  const declared = await call('POST', '/student/wallet', student, { ...parts, signature })
  check(declared.status === 200 && declared.json.status === 'PENDING', 'submit the declaration', declared.json?.error ?? '')

  console.log('\n=== university: approve wallet, issue scholarship, approve root')
  const pending = (await call('GET', '/wallet-declarations?status=PENDING', ctsv)).json
  const mine = pending.find((d: { studentId: number }) => d.studentId === STUDENT_ID)
  check((await call('POST', `/wallet-declarations/${mine.declarationId}/approve`, ctsv)).status === 200, 'Student Affairs approves the wallet')
  check((await call('POST', '/scholarships', ctsv, { studentId: STUDENT_ID })).status === 200, 'issue scholarship')
  check((await call('POST', `/pools/${poolId}/root/approve`, ctsv)).status === 200, 'approve root')

  console.log('\n=== [student device] open note, check recipient, prove with WASM, submit')
  const unlocked = await decryptBackup(backup, 'backup-password-123')
  const { cid, envelope } = (await call('GET', `/student/note?poolId=${poolId}`, student)).json
  const note = await decryptNote(envelope, unlocked.notePrivateKey)
  check(note.student_id === STUDENT_ID && note.amount === ETH_0_1, 'decrypt the note the backend encrypted')
  const request = (await call('POST', '/student/withdrawal/prepare', student, { poolId })).json
  checkProofInputs(request, note, unlocked.walletAddress)
  const started = performance.now()
  const output = await proveInThread(buildProverInput(request, note, unlocked.sk))
  check(output.proof_bytes === 4224 && output.calldata_bytes === 4352, 'proof WASM', `${output.proof_bytes} B, calldata ${output.calldata_bytes} B, ${Math.round(performance.now() - started)} ms (a single run, not a measurement)`)
  const submitted = await call('POST', '/student/withdrawal', student, toProofPackage(cid, output))
  check(submitted.status === 200, 'contract accepts the WASM proof (verifyAndRecord)', submitted.json?.error ?? '')

  console.log('\n=== Finance approves the payout')
  const requests = (await call('GET', '/withdrawals?status=PENDING_APPROVAL', khtc)).json
  const before = await chain.getBalance(wallet.address)
  const review = await call('POST', `/withdrawals/${requests[0].requestId}/review`, khtc, { decision: 'approve' })
  const after = await chain.getBalance(wallet.address)
  check(review.status === 200 && after - before === BigInt(ETH_0_1), 'student wallet receives exactly 0.1 ETH', `${after - before} wei`)

  console.log(`\n${failures === 0 ? 'ALL PASSED' : `${failures} STEP(S) FAILED`}`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch((error) => {
  console.error('ERROR:', error instanceof Error ? error.message : error)
  process.exit(2)
})
