import test from 'node:test';
import assert from 'node:assert/strict';
import { shuffle, prngFromSeed } from '../experiments/anonymityExperiment';

function sequence(n: number): number[] {
  return Array.from({ length: n }, (_, i) => i);
}

function unchangedPositions(root: number[], after: number[]): number {
  return root.filter((x, i) => after[i] === x).length;
}

test('kenh thu tu — xao tron KHONG tra ve hoan vi dong nhat', () => {
  const n = 500;
  const root = sequence(n);
  const after = shuffle(root, 12345);

  assert.notDeepEqual(after, root, 'xao tron phai doi thu tu, neu khong thi kenh thu tu khong bi bit');
});

test('kenh thu tu — hau het vi tri bi doi, khong chi vai cho', () => {
  const n = 500;
  const root = sequence(n);
  const after = shuffle(root, 987654321);
  const unchanged = unchangedPositions(root, after);

  assert.ok(
    unchanged <= 10,
    'so vi tri giu nguyen = ' + unchanged + '/500, qua nhieu.' + ' Hoan vi ngau nhien dung phai co ky vong khoang 1',
  );
});

test('kenh thu tu — TAI LAP DUOC: cung seed cho cung ket qua', () => {
  const root = sequence(200);

  assert.deepEqual(shuffle(root, 42), shuffle(root, 42), 'cung seed phai cho cung hoan vi');
});

test('kenh thu tu — seed khac cho hoan vi khac', () => {
  const root = sequence(200);

  assert.notDeepEqual(shuffle(root, 42), shuffle(root, 43), 'seed khac ma ra cung hoan vi thi seed khong co tac dung');
});

test('kenh thu tu — xao tron KHONG lam mat hay nhan doi phan tu nao', () => {
  const n = 500;
  const root = sequence(n);
  const after = shuffle(root, 2026);

  assert.equal(after.length, n, 'phai giu nguyen so phan tu');

  assert.deepEqual(
    [...after].sort((a, b) => a - b),
    root,
    'sap xep lai phai ra dung tap ban dau - khong mat, khong trung',
  );
});

test('kenh thu tu — PRNG cho so trong [0, 1)', () => {
  const rand = prngFromSeed(7);

  for (let i = 0; i < 1000; i += 1) {
    const x = rand();

    assert.ok(x >= 0 && x < 1, 'PRNG tra ve ' + x + ', nam ngoai [0, 1)');
  }
});
