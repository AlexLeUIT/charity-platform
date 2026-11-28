import { describe, expect, it } from 'vitest'
import { buildProverInput, checkProofInputs, toProofPackage } from './proofInput'
import type { WithdrawalProofRequestRaw } from '@/types/withdrawal'

const WALLET = '0x' + 'ab'.repeat(20)
const request: WithdrawalProofRequestRaw = {
  cid: 'QmTest',
  studentId: 24561001,
  amountWei: '100000000000000000',
  recipient: WALLET,
  merkleIndex: 0,
  expectedRoot: '0x' + 'AA'.repeat(32),
  commitments: ['0x' + '11'.repeat(32)],
  siblings: null,
  directions: null,
}
const note = { student_id: 24561001, amount: '100000000000000000', rho: '42' }

describe('proof input (ĐX5 rules, browser side)', () => {
  it('accepts a request that pays the student’s own wallet', () => {
    expect(() => checkProofInputs(request, note, WALLET)).not.toThrow()
  })

  it('refuses to prove for a recipient that is not the student’s wallet (A36)', () => {
    expect(() => checkProofInputs({ ...request, recipient: '0x' + 'cd'.repeat(20) }, note, WALLET)).toThrow(/is not your wallet/)
  })

  it('refuses a note of another student or another amount', () => {
    expect(() => checkProofInputs(request, { ...note, student_id: 1 }, WALLET)).toThrow(/The note belongs to student/)
    expect(() => checkProofInputs(request, { ...note, amount: '1' }, WALLET)).toThrow(/The amount in the note/)
  })

  it('builds the same shape `prover.exe prove` takes, rebuilt-tree path', () => {
    const input = buildProverInput(request, note, '0x' + '05'.repeat(32))
    expect(input).toEqual({
      student_id: 24561001,
      amount: '100000000000000000',
      rho: '42',
      sk: '0x' + '05'.repeat(32),
      recipient: WALLET,
      expected_root: '0x' + 'aa'.repeat(32),
      merkle_index: 0,
      commitments: ['0x' + '11'.repeat(32)],
    })
  })

  it('uses the stored Merkle path when the request carries one', () => {
    const input = buildProverInput({ ...request, commitments: [], siblings: ['0x' + '22'.repeat(32)], directions: [true] }, note, '0x01')
    expect(input).toMatchObject({ commitments: [], siblings: ['0x' + '22'.repeat(32)], directions: [true] })
  })

  it('ONC: packs 7 fields and refuses public inputs that differ from the calldata words', () => {
    const words = ['aa', 'bb', 'cc', 'dd'].map((byte) => byte.repeat(32))
    const output = {
      proof: '0x' + 'ee'.repeat(10),
      calldata: '0x' + words.join('') + 'ff'.repeat(10),
      root: '0x' + words[0],
      nullifier: '0x' + words[1],
      amount: '0x' + words[2],
      recipient: '0x' + words[3],
    }
    expect(Object.keys(toProofPackage('QmTest', output)).sort()).toEqual(['amount', 'calldata', 'cid', 'nullifier', 'proof', 'recipient', 'root'])
    expect(() => toProofPackage('QmTest', { ...output, amount: '0x' + '01'.repeat(32) })).toThrow(/do not match the calldata/)
  })
})
