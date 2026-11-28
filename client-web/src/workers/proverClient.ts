import type { ProverOutput } from '@/utils/proofInput'
import type { ProverMessage, ProverResponse } from './prover.worker'

export interface SpendingKeys {
  sk: string
  pk: string
}

export interface ProveResult extends ProverOutput {
  proof_bytes: number
  calldata_bytes: number
  tree_and_witness_ms: number
  setup_ms: number
  prove_ms: number
  wall_ms: number
}

export interface RecipientKeys {
  sk: string
  view: string
  pk: string
}

export interface DisbursementProof {
  calldata: string
  root: string
  nf: string
  amount: string
  epoch: string
  org: string
  proof_bytes: number
  calldata_bytes: number
  setup_ms: number
  prove_ms: number
  wall_ms: number
}

let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>()

function getWorker(): Worker {
  if (!worker) {
    worker = new Worker(new URL('./prover.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<ProverResponse>) => {
      const waiter = pending.get(event.data.id)
      if (!waiter) return
      pending.delete(event.data.id)
      if (event.data.ok) waiter.resolve(event.data.result)
      else waiter.reject(new Error(event.data.error))
    }
  }
  return worker
}

function call<T>(message: ProverMessage): Promise<T> {
  const id = nextId++
  return new Promise<T>((resolve, reject) => {
    pending.set(id, { resolve: resolve as (value: unknown) => void, reject })
    getWorker().postMessage({ ...message, id })
  })
}

export const prover = {
  // sk lấy mẫu bác bỏ trong trường (giống `prover.exe rho`), pk = Poseidon(sk) (giống `prover.exe pk`).
  newSpendingKeys: () => call<SpendingKeys>({ kind: 'keys' }),
  prove: (input: unknown) => call<ProveResult>({ kind: 'prove', input }),
  recipientKeys: (sk?: string) => call<RecipientKeys>(sk ? { kind: 'recipient-keys', sk } : { kind: 'recipient-keys' }),
  recipientLeaf: (pk: string, card: number, amount: string) =>
    call<string>({ kind: 'recipient-leaf', pk, card, amount }),
  proveDisbursement: (input: unknown) => call<DisbursementProof>({ kind: 'prove-disbursement', input }),
}
