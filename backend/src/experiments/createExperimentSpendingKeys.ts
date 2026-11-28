import fs from 'fs';
import path from 'path';
import { runProver } from '../clients/prover/halo2ProverClient';

const ONC_ROOT = path.resolve(__dirname, '../../..');

const ADV_ROOT = path.resolve(ONC_ROOT, '../zk-circuits-halo2-advanced');

const DATA_DIRS: [string, string] = [
  path.resolve(ONC_ROOT, 'experiments/data'),
  path.resolve(ADV_ROOT, 'experiments/data'),
];

const FR_BN254 = BigInt('21888242871839275222246405745257275088548364400416034343698204186575808495617');

function readDataset(fullPath: string) {
  return JSON.parse(fs.readFileSync(fullPath, 'utf8'));
}

function sampleSpendingKey(): string {
  const result = runProver('rho', {});

  const gt = BigInt(String(result.rho));

  if (gt === 0n) {
    throw new Error('prover tra ve sk = 0 — phai boc lai (gia tri suy bien)');
  }

  if (gt >= FR_BN254) {
    throw new Error(
      'prover tra ve sk >= Fr — khong the xay ra voi lay mau bac bo,' + ' neu thay loi nay thi prover da bi sua sai',
    );
  }

  return gt.toString(10);
}

function createForDataset(datasetName: string) {
  const n = Number(datasetName.replace('dataset_n', '').replace('.json', ''));

  const skFileName = `sk_n${n}.json`;

  for (const dataDir of DATA_DIRS) {
    const dd = path.resolve(dataDir, skFileName);

    if (fs.existsSync(dd)) {
      console.log(`  BO QUA n=${n}: da co ${dd}`);
      console.log('    (muon sinh lai that thi XOA TAY truoc — moi lan sinh la' + ' mot bo `sk` KHAC)');
      return false;
    }
  }

  const dsOnc = readDataset(path.resolve(DATA_DIRS[0], datasetName));

  const studentIndexes: number[] = dsOnc.students.map((student: any) => student.student_index);

  if (studentIndexes.length !== n) {
    throw new Error(`dataset_n${n}.json co ${studentIndexes.length} sinh vien, khong phai ${n}`);
  }

  const skTable: Record<string, string> = {};

  for (const i of studentIndexes) {
    skTable[String(i)] = sampleSpendingKey();
  }

  const distinctCount = new Set(Object.values(skTable)).size;

  if (distinctCount !== n) {
    throw new Error(
      `n=${n}: chi co ${distinctCount} gia tri sk khac nhau tren ${n}` +
        ' sinh vien. Trung `sk` la lam phep thu tieu-hai-lan thanh vo nghia.',
    );
  }

  const content =
    JSON.stringify(
      {
        n,
        ghi_chu:
          'DX1 duong 3 — `sk` cua tung sinh vien, khop theo' +
          ' `student_index`. Sinh bang prover ONC (BN254 Fr, truong' +
          ' NHO HON) nen hop le o ca hai repo. `pk = Poseidon(sk)`' +
          ' KHONG luu o day vi hai repo cho hai gia tri khac nhau —' +
          ' moi repo tu tinh luc nap dataset.',
        sinh_luc: new Date().toISOString(),
        sk: skTable,
      },
      null,
      2,
    ) + '\n';

  for (const dataDir of DATA_DIRS) {
    fs.writeFileSync(path.resolve(dataDir, skFileName), content, 'utf8');
  }

  console.log(`  n=${n}: da ghi ${skFileName} vao CA HAI repo (${n} sk khac nhau)`);

  return true;
}

function main() {
  console.log('DX1 muc 6.5 — sinh sk_n*.json cho thi nghiem\n');

  for (const dataDir of DATA_DIRS) {
    if (!fs.existsSync(dataDir)) {
      throw new Error(`Khong thay thu muc data: ${dataDir}`);
    }
  }

  const dsFiles: string[] = fs
    .readdirSync(DATA_DIRS[0])
    .filter((f: string) => /^dataset_n\d+\.json$/.test(f))
    .sort((a: string, b: string) => Number(a.match(/\d+/)![0]) - Number(b.match(/\d+/)![0]));

  console.log(`Thay ${dsFiles.length} dataset: ${dsFiles.join(', ')}\n`);

  let createdCount = 0;

  for (const f of dsFiles) {
    if (createForDataset(f)) {
      createdCount += 1;
    }
  }

  console.log('\nDoi chieu hai repo:');

  let mismatchCount = 0;

  for (const f of fs.readdirSync(DATA_DIRS[0]).filter((x: string) => /^sk_n\d+\.json$/.test(x))) {
    const a = fs.readFileSync(path.resolve(DATA_DIRS[0], f));

    const secondPath = path.resolve(DATA_DIRS[1], f);

    if (!fs.existsSync(secondPath)) {
      console.log(`  LECH: ADV thieu ${f}`);
      mismatchCount += 1;
      continue;
    }

    const b = fs.readFileSync(secondPath);

    const khop = Buffer.compare(a, b) === 0;

    console.log(`  ${khop ? 'KHOP' : 'LECH'}  ${f}`);

    if (!khop) {
      mismatchCount += 1;
    }
  }

  console.log(`\nDa tao moi: ${createdCount} file. Lech: ${mismatchCount}.`);

  if (mismatchCount > 0) {
    throw new Error('Co file LECH giua hai repo — phai xu ly truoc khi chay thi nghiem');
  }
}

if (require.main === module) {
  main();
}

export { sampleSpendingKey, createForDataset };
