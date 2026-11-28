import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { validateProofPackage } from '../services/withdrawalRequest.service';
import { validateStudentProofInput } from '../services/studentProof.service';

const SRC = path.join(__dirname, '..');

function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\n]*/g, ' ');
}

function readRequirePaths(filePath: string): string[] {
  let source = stripComments(fs.readFileSync(filePath, 'utf8'));

  const entrypointMarker = source.indexOf('require.main === module');
  if (entrypointMarker !== -1) {
    source = source.slice(0, entrypointMarker);
  }

  const found: string[] = [];
  const pattern = /(?:require\(\s*|\bfrom\s*|\bimport\s+)["']([^"']+)["']/g;
  let match: RegExpExecArray | null;
  while ((match = pattern.exec(source)) !== null) {
    found.push(String(match[1]));
  }
  return found;
}

function resolveLocal(fromFile: string, requirePath: string): string | null {
  if (!requirePath.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), requirePath);
  for (const candidate of [base + '.ts', path.join(base, 'index.ts')]) {
    if (fs.existsSync(candidate)) return candidate;
  }
  return null;
}

function walkImportGraph(entryFile: string) {
  const visitedFiles = new Set<string>();
  const externalPackages = new Set<string>();
  const pending = [entryFile];

  while (pending.length > 0) {
    const current = String(pending.pop());
    if (visitedFiles.has(current)) continue;
    visitedFiles.add(current);

    for (const requirePath of readRequirePaths(current)) {
      const resolved = resolveLocal(current, requirePath);
      if (resolved === null) {
        externalPackages.add(requirePath);
      } else if (!visitedFiles.has(resolved)) {
        pending.push(resolved);
      }
    }
  }

  return { visitedFiles, externalPackages };
}

test('DX5: proving side never reaches MongoDB or the chain, not even indirectly', () => {
  const entryFile = path.join(SRC, 'services', 'studentProof.service.ts');
  const { visitedFiles, externalPackages } = walkImportGraph(entryFile);

  assert.ok(
    visitedFiles.size >= 3,
    `Import walk only reached ${visitedFiles.size} files — the resolver is probably broken`,
  );
  assert.ok(
    Array.from(visitedFiles).some((file: string) => file.endsWith(path.join('prover', 'halo2ProverClient.ts'))),
    'Import walk did not reach halo2ProverClient — it must, since the student proves',
  );

  for (const file of visitedFiles) {
    const relative = path.relative(SRC, file).split(path.sep).join('/');

    assert.ok(
      !relative.startsWith('models/'),
      `Proving side reaches ${relative}: the student process must not touch MongoDB models`,
    );

    assert.ok(
      !relative.startsWith('clients/blockchain/'),
      `Proving side reaches ${relative}: the student process must not touch the chain`,
    );

    assert.ok(
      !relative.startsWith('repositories/'),
      `Proving side reaches ${relative}: the student process must not touch repositories`,
    );
  }

  for (const packageName of ['mongoose', 'web3']) {
    assert.ok(
      !externalPackages.has(packageName),
      `Proving side requires "${packageName}": that is the university's side of the boundary`,
    );
  }
});

function validPackage() {
  const word = (tail: string) => '0x' + tail.padStart(64, '0');
  return {
    cid: 'QmDX5TestCidNotUsedOnChain',
    proof: '0x' + 'ab'.repeat(32),
    calldata: '0x' + 'cd'.repeat(32),
    root: word('1'),
    nullifier: word('2'),
    amount: word('3'),
    recipient: word('4'),
  };
}

test('DX5: the university backend accepts a proof package with no secrets', () => {
  const accepted = validateProofPackage(validPackage());

  assert.deepEqual(Object.keys(accepted).sort(), [
    'amount',
    'calldata',
    'cid',
    'nullifier',
    'proof',
    'recipient',
    'root',
  ]);
});

test('DX5: the university backend rejects sk, rho and note outright', () => {
  for (const field of ['sk', 'rho', 'note']) {
    const tampered: any = validPackage();
    tampered[field] = field === 'note' ? { student_id: 24560001, amount: '1', rho: '1' } : '123';

    assert.throws(
      () => validateProofPackage(tampered),
      (error: Error) => {
        assert.match(error.message, /must NOT contain/);
        assert.ok(error.message.includes(field), `Rejection message does not name the offending field "${field}"`);
        return true;
      },
      `A proof package carrying ${field} was accepted — the DX5 boundary is open`,
    );
  }
});

test('DX5: the pre-DX5 payload shape is no longer accepted', () => {
  assert.throws(
    () =>
      validateProofPackage({
        cid: 'QmPreDX5PayloadShape',
        note: { student_id: 24560002, amount: '100000000000000000', rho: '7' },
        sk: '123',
      }),
    /must be a (0x-)?hex string|must NOT contain/,
    'The pre-DX5 `{cid, note, sk}` payload was accepted — the old path is still open',
  );
});

test('DX5: the university backend no longer calls the prover itself', () => {
  const source = stripComments(fs.readFileSync(path.join(SRC, 'services', 'withdrawalRequest.service.ts'), 'utf8'));

  for (const call of ['generateStudentFile(', 'runProver(', 'computeNullifier(']) {
    assert.ok(
      !source.includes(call),
      `createWithdrawalRequestService still calls ${call}` + ' — proving must happen in the student process (DX5)',
    );
  }
});

function validStudentInput() {
  const wallet = '0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC';
  return {
    request: {
      cid: 'QmDX5TestCidNotUsedOnChain',
      studentId: 24560001,
      amountWei: '100000000000000000',
      recipient: wallet,
      merkleIndex: 0,
      expectedRoot: '0x' + '1'.padStart(64, '0'),
      commitments: ['1'],
      siblings: null,
      directions: null,
    },
    note: { student_id: 24560001, amount: '100000000000000000', rho: '7' },
    sk: '123',
    wallet,
  };
}

test('DX5: the student accepts its own wallet, whatever the letter case', () => {
  const input: any = validStudentInput();
  input.wallet = input.wallet.toLowerCase();

  const accepted = validateStudentProofInput(input);
  assert.equal(accepted.wallet, input.wallet);
});

test('DX5: the student refuses to sign for a recipient that is not its wallet', () => {
  const tampered: any = validStudentInput();
  tampered.request.recipient = '0x90F79bf6EB2c4f870365E785982E1f101E93b906';

  assert.throws(
    () => validateStudentProofInput(tampered),
    /is not your wallet/,
    "The student signed a proof for someone else's wallet — DX5 can be bypassed",
  );
});

test('DX5: the student input must name its own wallet', () => {
  for (const wallet of [undefined, '', '0x1234', '3C44CdDdB6a900fa2b585dd299e03d12FA4293BC']) {
    const input: any = validStudentInput();
    input.wallet = wallet;

    assert.throws(
      () => validateStudentProofInput(input),
      /must contain `wallet`/,
      `wallet=${String(wallet)} was accepted`,
    );
  }
});
