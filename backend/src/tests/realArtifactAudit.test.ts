import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'fs';
import path from 'path';
import { privateWitnessLeakageCheck } from '../experiments/publicSurfaceAudit';

const RESULTS_DIR = path.resolve(__dirname, '../../../experiments/results/qualitative');

const DATASET_DIR = path.resolve(__dirname, '../../../experiments/data');

function latestArtifact(): string | null {
  if (!fs.existsSync(RESULTS_DIR)) {
    return null;
  }

  const files = fs
    .readdirSync(RESULTS_DIR)
    .filter((f: string) => f.endsWith('.json'))
    .map((f: string) => path.join(RESULTS_DIR, f))
    .sort((a: string, b: string) => fs.statSync(b).mtimeMs - fs.statSync(a).mtimeMs);

  return files.length > 0 ? files[0]! : null;
}

function secretsFromDataset(studentCount: number) {
  const filePath = path.join(DATASET_DIR, 'dataset_n' + studentCount + '.json');

  if (!fs.existsSync(filePath)) {
    return null;
  }

  const dataset = JSON.parse(fs.readFileSync(filePath, 'utf8'));

  return (dataset.students || []).map((student: any) => ({
    student_id: student.student_id,
    rho: student.note ? student.note.rho : student.rho,
  }));
}

test('C-7 — artifact THAT khong lo private witness (do lai doc lap)', () => {
  const filePath = latestArtifact();

  if (!filePath) {
    console.error('BO QUA: chua co file ket qua dinh tinh.' + ' Chay `npm run experiment:qualitative` truoc.');
    return;
  }

  const artifact = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const surface = artifact?.privacy?.inspectedPublicArtifact;

  assert.ok(surface, 'artifact phai co `privacy.inspectedPublicArtifact` de soi lai');

  const numStudents = Number(artifact?.metadata?.studentCount || 0);
  const secret = secretsFromDataset(numStudents);

  if (!secret) {
    console.error('BO QUA: khong tim thay dataset_n' + numStudents + '.json');
    return;
  }

  const exposed: number[] = [];

  for (let i = 0; i < secret.length; i += 1) {
    const result = privateWitnessLeakageCheck(surface, secret[i]);

    if (!result.passed) {
      exposed.push(i);
    }
  }

  assert.deepEqual(
    exposed,
    [],
    'cac sinh vien bi lo tren be mat cong khai: ' +
      exposed.slice(0, 10).join(', ') +
      ' (tong ' +
      exposed.length +
      '/' +
      secret.length +
      ')',
  );
});

test('C-7 — phep do co soi that, khong phai chay rong', () => {
  const filePath = latestArtifact();

  if (!filePath) {
    return;
  }

  const artifact = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const surface = artifact?.privacy?.inspectedPublicArtifact;
  const numStudents = Number(artifact?.metadata?.studentCount || 0);
  const secret = secretsFromDataset(numStudents);

  if (!secret) {
    return;
  }

  const result = privateWitnessLeakageCheck(surface, secret[0]);

  assert.ok(result.coverage.checkedEncodingCount > 0, 'khong dem duoc phep do nao - phep kiem dang chay rong');

  assert.ok(
    result.coverage.serializedBytes > 1000,
    'be mat cong khai qua nho (' + result.coverage.serializedBytes + ' ky tu) - co ve khong phai artifact that',
  );
});

test('C-7 — nhet bi mat vao be mat THAT thi phai bat duoc', () => {
  const filePath = latestArtifact();

  if (!filePath) {
    return;
  }

  const artifact = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const surface = artifact?.privacy?.inspectedPublicArtifact;
  const numStudents = Number(artifact?.metadata?.studentCount || 0);
  const secret = secretsFromDataset(numStudents);

  if (!secret) {
    return;
  }

  const readableSurface = {
    ...surface,
    auditTrailReference: String(secret[0].rho),
  };

  const result = privateWitnessLeakageCheck(readableSurface, secret[0]);

  assert.equal(
    result.passed,
    false,
    'nhet `rho` vao be mat that ma phep do van bao sach' + ' - phep do khong dung duoc',
  );
});
