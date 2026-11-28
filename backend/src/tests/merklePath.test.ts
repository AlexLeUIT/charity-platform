import test from 'node:test';
import assert from 'node:assert/strict';
import { runProver } from '../clients/prover/halo2ProverClient';
import { merklePathFromArray, merklePathFromNodes } from '../utils/merklePath';

const STUDENTS = [
  { student_id: 24560000, amount: '2', rho: '11111111111111111111', sk: '1001' },
  { student_id: 24560001, amount: '3', rho: '22222222222222222222', sk: '1002' },
  { student_id: 24560002, amount: '5', rho: '33333333333333333333', sk: '1003' },
  { student_id: 24560003, amount: '7', rho: '44444444444444444444', sk: '1004' },
];

const RECIPIENT = '0x70997970C51812dc3A010C7d01b50e0d17dc79C8';

test('duong Merkle doc san cho ra cung proof voi duong dung lai cay', () => {
  const commitments = STUDENTS.map(
    (student: any) =>
      runProver('commitment', {
        student_id: student.student_id,
        amount: student.amount,
        rho: student.rho,
        pk: runProver('pk', student).pk,
      }).commitment,
  );

  const tree = runProver('root', { commitments });

  assert.ok(Array.isArray(tree.nodes), 'mode `root` phai tra ve `nodes`');

  assert.ok(Array.isArray(tree.zeros), 'mode `root` phai tra ve `zeros`');

  assert.equal(tree.nodes.length, tree.zeros.length, 'so tang phai bang so muc zeros');

  for (let i = 0; i < STUDENTS.length; i += 1) {
    const base = {
      ...STUDENTS[i],
      merkle_index: i,
      expected_root: tree.root,
      recipient: RECIPIENT,
    };

    const previous = runProver('prove', { ...base, commitments });

    const filePath = merklePathFromArray(i, tree.nodes, tree.zeros);

    const current = runProver('prove', {
      ...base,
      commitments: [],
      ...filePath,
    });

    assert.equal(current.root, previous.root, `root lech o merkle_index ${i}`);

    assert.equal(
      String(current.root).toLowerCase(),
      String(tree.root).toLowerCase(),
      `root lech so voi mode \`root\` o index ${i}`,
    );

    assert.equal(current.nullifier, previous.nullifier, `nullifier lech o merkle_index ${i}`);

    assert.equal(current.calldata.length, previous.calldata.length, `kich thuoc calldata lech o merkle_index ${i}`);
  }
});

test('o TRONG dung zeros[level], khong nhan doi nut trai', () => {
  const nodes = [['0xaa'], ['0xbb'], ['0xcc']];
  const zeros = ['0x00', '0x01', '0x02'];

  const filePath = merklePathFromArray(0, nodes, zeros);

  assert.deepEqual(filePath.siblings, ['0x00', '0x01']);
  assert.deepEqual(filePath.directions, [false, false]);
});

test('chi so anh em va huong khop get_path', () => {
  const filePath = merklePathFromNodes(
    5,
    3,
    ['0x00', '0x01', '0x02'],
    (level: number, index: number) => '0x' + String(level) + String(index),
  );

  assert.deepEqual(filePath.directions, [true, false, true]);
  assert.deepEqual(filePath.siblings, ['0x04', '0x13', '0x20']);
});
