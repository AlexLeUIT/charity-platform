import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { proverBinary, runProver } from '../clients/prover/halo2ProverClient';

const PK_FROM_SK_123 = '0x00170f752c5f660d19e9f54fd1ce4a7c948598a05c0a0f1c0967285973f12146';

test('prover client resolves the binary and computes a real commitment', () => {
  assert.equal(fs.existsSync(proverBinary()), true);

  const output = runProver('commitment', {
    student_id: 1,
    amount: '1000',
    rho: '123',
    pk: PK_FROM_SK_123,
  });

  assert.equal(output.commitment, '0x04c8e2378900cf7c4c97e855856cf8e60bba170badcc98a7d9c11230c99352d8');
});

test('DX1: commitment mode refuses sk and demands pk', () => {
  assert.throws(
    () =>
      runProver('commitment', {
        student_id: 1,
        amount: '1000',
        rho: '123',
        sk: '123',
      }),
    /pk is required in commitment mode/,
  );
});
