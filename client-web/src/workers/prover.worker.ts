/// <reference lib="webworker" />
import init, {
  prove_disbursement,
  prove_withdrawal,
  recipient_leaf,
  recipient_public_key,
  sample_spending_key,
  spending_public_key,
} from '../../../prover-wasm/pkg-web/prover_wasm.js'
import wasmUrl from '../../../prover-wasm/pkg-web/prover_wasm_bg.wasm?url'
import paramsUrl from '../../../shared/kzg_bn254_13.srs?url'

export type ProverMessage =
  | { kind: 'keys' }
  | { kind: 'prove'; input: unknown }
  | { kind: 'recipient-keys'; sk?: string }
  | { kind: 'recipient-leaf'; pk: string; card: number; amount: string }
  | { kind: 'prove-disbursement'; input: unknown }

export type ProverRequest = ProverMessage & { id: number }

export type ProverResponse =
  | { id: number; ok: true; result: unknown }
  | { id: number; ok: false; error: string }

let booted: Promise<Uint8Array> | null = null

function boot(): Promise<Uint8Array> {
  booted ??= (async () => {
    await init({ module_or_path: wasmUrl })
    const response = await fetch(paramsUrl)
    if (!response.ok) throw new Error('Could not load the KZG parameters (kzg_bn254_13.srs)')
    return new Uint8Array(await response.arrayBuffer())
  })()
  return booted
}

self.onmessage = async (event: MessageEvent<ProverRequest>) => {
  const request = event.data
  const reply = (message: ProverResponse) => self.postMessage(message)

  try {
    const params = await boot()

    if (request.kind === 'keys') {
      const sk = sample_spending_key()
      reply({ id: request.id, ok: true, result: { sk, pk: spending_public_key(sk) } })
      return
    }

    if (request.kind === 'recipient-keys') {
      const sk = request.sk ?? sample_spending_key()
      reply({ id: request.id, ok: true, result: { sk, ...JSON.parse(recipient_public_key(sk)) } })
      return
    }

    if (request.kind === 'recipient-leaf') {
      reply({ id: request.id, ok: true, result: recipient_leaf(request.pk, request.card, request.amount) })
      return
    }

    const started = performance.now()
    if (request.kind === 'prove-disbursement') {
      const output = JSON.parse(prove_disbursement(JSON.stringify(request.input), params))
      reply({ id: request.id, ok: true, result: { ...output, wall_ms: performance.now() - started } })
      return
    }

    const output = JSON.parse(prove_withdrawal(JSON.stringify(request.input), params))
    reply({ id: request.id, ok: true, result: { ...output, wall_ms: performance.now() - started } })
  } catch (error) {
    reply({ id: request.id, ok: false, error: error instanceof Error ? error.message : String(error) })
  }
}
