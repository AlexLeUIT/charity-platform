import type { AxiosAdapter } from 'axios'
import { Wallet, hexlify, randomBytes, verifyMessage } from 'ethers'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { signOwnershipMessage } from '@/app/protected/dashboard/wallet/component/walletSource'
import { axiosBase } from '@/config/axiosBase'
import type { StudentSecrets } from '@/crypto'
import fixture from '@/crypto/__fixtures__/backend-note.json'
import { declareWalletService } from '@/services/wallet'
import { withdrawScholarshipService } from '@/services/withdrawal'

// ĐX7 bậc 3 — ranh giới MẠNG của trang sinh viên (HUONG_DAN_DX7 Bước 7).
// Chạy ĐÚNG hai chuỗi của trang (khai ví, rút học bổng) với khoá thật, note thật do
// backend mã hoá (fixture), và GHI LẠI mọi request trang gửi đi. Kiểm:
//   1. thân mỗi request chỉ có đúng các trường được phép (danh sách cho phép);
//   2. không request nào chứa giá trị `sk`, `rho`, khoá mở note, khoá ví — ở bất kỳ dạng nào;
//   3. `sk` và `rho` CÓ tới prover (trên máy) — để phép kiểm 2 không rỗng.
// Bản trình duyệt của `backend/src/tests/provingBoundary.test.ts`.

// Prover thật chạy WASM trong Web Worker — Node không có. Thay bằng bản giả ghi lại đầu vào.
const { proverInputs } = vi.hoisted(() => ({ proverInputs: [] as Array<Record<string, unknown>> }))
vi.mock('@/workers/proverClient', () => ({
  prover: {
    newSpendingKeys: vi.fn(),
    prove: vi.fn(async (input: Record<string, unknown>) => {
      proverInputs.push(input)
      // ONC: 4 public input là word 32 byte và phải trùng 4 word đầu của calldata.
      const words = [
        '11'.repeat(32),
        '22'.repeat(32),
        BigInt(String(input.amount)).toString(16).padStart(64, '0'),
        String(input.recipient).replace(/^0x/, '').toLowerCase().padStart(64, '0'),
      ]
      return {
        proof: '0x' + 'cd'.repeat(4224),
        calldata: '0x' + words.join('') + 'cd'.repeat(4224),
        root: '0x' + words[0],
        nullifier: '0x' + words[1],
        amount: '0x' + words[2],
        recipient: '0x' + words[3],
        proof_bytes: 4224,
        calldata_bytes: 4352,
        tree_and_witness_ms: 1,
        setup_ms: 1,
        prove_ms: 1,
        wall_ms: 3,
      }
    }),
  },
}))

// Cùng danh sách `SECRET_FIELDS` backend dùng để từ chối (walletDeclarationService.ts),
// thêm ba trường của witness riêng (C6).
const FORBIDDEN_KEYS = ['privateKey', 'walletPrivateKey', 'notePrivateKey', 'sk', 'mnemonic', 'seed', 'rho', 'note', 'student_id', 'siblings', 'directions']

const ALLOWED_BODY: Record<string, string[]> = {
  'POST /student/wallet/challenge': ['poolId', 'publicKey', 'spendingPublicKey', 'walletAddress'],
  'POST /student/wallet': ['poolId', 'publicKey', 'signature', 'spendingPublicKey', 'walletAddress'],
  'GET /student/note': [],
  'POST /student/withdrawal/prepare': ['poolId'],
  'POST /student/withdrawal': ['amount', 'calldata', 'cid', 'nullifier', 'proof', 'recipient', 'root'],
}

const wallet = Wallet.createRandom()
const secrets: StudentSecrets = {
  studentId: fixture.note.student_id,
  poolId: 'pool-boundary-test',
  chainId: '1337',
  walletAddress: wallet.address,
  walletPrivateKey: wallet.privateKey,
  notePrivateKey: fixture.notePrivateKey,
  notePublicKey: fixture.notePublicKey,
  sk: hexlify(randomBytes(31)),
  pk: '0x' + '2a'.repeat(32),
}

const strip0x = (value: string) => value.replace(/^0x/, '').toLowerCase()
// Mỗi bí mật ở mọi dạng hay gặp: hex có/không `0x`, thập phân.
const SECRET_VALUES: Record<string, string[]> = {
  sk: [strip0x(secrets.sk), BigInt(secrets.sk).toString(10)],
  rho: [fixture.note.rho, BigInt(fixture.note.rho).toString(16)],
  notePrivateKey: [strip0x(secrets.notePrivateKey)],
  walletPrivateKey: [strip0x(secrets.walletPrivateKey ?? '')],
}

const REPLIES: Record<string, unknown> = {
  'POST /student/wallet/challenge': { poolId: secrets.poolId, chainId: '1337', poolAddress: '0x' + '33'.repeat(20), message: 'TADM-V wallet ownership\nnonce: boundary-test' },
  'POST /student/wallet': { declarationId: 'declaration-1', status: 'PENDING' },
  'GET /student/note': { cid: 'QmBoundaryTest', envelope: fixture.envelope },
  'POST /student/withdrawal/prepare': {
    cid: 'QmBoundaryTest',
    studentId: fixture.note.student_id,
    amountWei: fixture.note.amount,
    recipient: wallet.address,
    merkleIndex: 0,
    expectedRoot: '0x' + '44'.repeat(32),
    commitments: ['0x' + '55'.repeat(32)],
    siblings: null,
    directions: null,
  },
  'POST /student/withdrawal': { id: 'withdrawal-1', status: 'PENDING_APPROVAL' },
}

interface SentRequest {
  route: string
  params: unknown
  body: unknown
}

const sent: SentRequest[] = []
const originalAdapter = axiosBase.defaults.adapter

// Thay lớp gửi HTTP của axios: không request nào ra mạng, nhưng mọi tầng phía trên
// (`authFetcher`, api, service) chạy đúng như trên trang.
const recordingAdapter: AxiosAdapter = async (config) => {
  const route = `${(config.method ?? 'get').toUpperCase()} ${config.url ?? ''}`
  sent.push({ route, params: config.params ?? null, body: typeof config.data === 'string' ? JSON.parse(config.data) : (config.data ?? null) })
  if (!(route in REPLIES)) throw new Error(`no canned reply for ${route}`)
  return { data: REPLIES[route], status: 200, statusText: 'OK', headers: {}, config }
}

beforeEach(() => {
  sent.length = 0
  proverInputs.length = 0
  axiosBase.defaults.adapter = recordingAdapter
})

afterEach(() => {
  axiosBase.defaults.adapter = originalAdapter
})

function keysDeep(value: unknown): string[] {
  if (Array.isArray(value)) return value.flatMap(keysDeep)
  if (value && typeof value === 'object') return Object.entries(value).flatMap(([key, inner]) => [key, ...keysDeep(inner)])
  return []
}

function assertNoSecrets(requests: SentRequest[]) {
  for (const request of requests) {
    const text = JSON.stringify(request).toLowerCase()
    for (const [name, forms] of Object.entries(SECRET_VALUES)) {
      for (const form of forms) {
        expect(text.includes(form.toLowerCase()), `${request.route} contains ${name}`).toBe(false)
      }
    }
    const leakedKeys = keysDeep([request.params, request.body]).filter((key) => FORBIDDEN_KEYS.includes(key))
    expect(leakedKeys, `${request.route} has a secret field`).toEqual([])
  }
}

function assertOnlyAllowedFields(requests: SentRequest[]) {
  for (const request of requests) {
    const allowed = ALLOWED_BODY[request.route]
    expect(allowed, `unexpected route: ${request.route}`).toBeDefined()
    const body = request.body && typeof request.body === 'object' ? Object.keys(request.body).sort() : []
    expect(body, request.route).toEqual(allowed)
  }
}

describe('ĐX7 tier 3 — the student page sends no secret to the server', () => {
  it('wallet declaration: sends only public values + a real wallet signature', async () => {
    await declareWalletService(
      { poolId: secrets.poolId, walletAddress: secrets.walletAddress, publicKey: secrets.notePublicKey, spendingPublicKey: secrets.pk },
      (message) => signOwnershipMessage(message, secrets.walletAddress, secrets.walletPrivateKey),
    )

    expect(sent.map((r) => r.route)).toEqual(['POST /student/wallet/challenge', 'POST /student/wallet'])
    assertOnlyAllowedFields(sent)
    assertNoSecrets(sent)

    const declaration = sent[1]?.body as { signature: string }
    const message = (REPLIES['POST /student/wallet/challenge'] as { message: string }).message
    expect(verifyMessage(message, declaration.signature)).toBe(secrets.walletAddress)
  })

  it('withdrawal: sk and rho go to the local prover; the server receives only the proof + public values', async () => {
    await withdrawScholarshipService(secrets, () => undefined)

    expect(sent.map((r) => r.route)).toEqual([
      'GET /student/note',
      'POST /student/withdrawal/prepare',
      'POST /student/withdrawal',
    ])
    expect(sent[0]?.params).toEqual({ poolId: secrets.poolId })
    assertOnlyAllowedFields(sent)
    assertNoSecrets(sent)

    // Không rỗng: bí mật CÓ đi tới prover — chỉ là không đi ra mạng.
    expect(proverInputs).toHaveLength(1)
    expect(proverInputs[0]?.sk).toBe(secrets.sk)
    expect(proverInputs[0]?.rho).toBe(fixture.note.rho)
  })
})
