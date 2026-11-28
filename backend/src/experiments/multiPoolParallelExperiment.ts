import fs from 'fs';
import path from 'path';
import { Web3 } from 'web3';
import { performance } from 'perf_hooks';
import http from 'http';
(http.globalAgent as http.Agent & { keepAlive: boolean }).keepAlive = false;

const web3 = new Web3('http://127.0.0.1:8545');

const PROJECT_ROOT = path.resolve(__dirname, '../../..');

const RESULT_DIR = path.resolve(PROJECT_ROOT, 'experiments', 'results', 'quantitative');

const MULTIPOOL_DIR = path.resolve(RESULT_DIR, 'multipool');

const POOL_ARTIFACT = require(
  path.resolve(PROJECT_ROOT, 'contracts', 'artifacts', 'contracts', 'ShieldedPool.sol', 'ShieldedPool.json'),
);

const VERIFIER_ARTIFACT = require(
  path.resolve(PROJECT_ROOT, 'contracts', 'artifacts', 'contracts', 'Halo2Verifier.sol', 'Halo2Verifier.json'),
);

const PROGRAMS = [
  { n: 10, name: 'Hoc bong khuyen khich (n=10)' },
  { n: 30, name: 'Hoc bong khoa CNTT (n=30)' },
  { n: 60, name: 'Hoc bong vuot kho (n=60)' },
  { n: 100, name: 'Hoc bong tai nang (n=100)' },
  { n: 500, name: 'Hoc bong dien rong (n=500)' },
];

const TOTAL_WITHDRAWALS = PROGRAMS.reduce((a, c) => a + c.n, 0);

const OPERATOR_INDEXES = [0, 1, 2, 3, 4, 5];

const FUNDING_PER_POOL = web3.utils.toWei('2', 'ether');

async function assertBlockTimeMode(accounts: string[]) {
  console.error('\n[kiem] Ganache co gop nhieu giao dich vao mot block khong...');

  const receipts = await Promise.all(
    [0, 1, 2].map((i) =>
      web3.eth.sendTransaction({
        from: accounts[i + 10]!,
        to: accounts[i + 20]!,
        value: '1',
      }),
    ),
  );

  const blocks = receipts.map((r: any) => Number(r.blockNumber));
  const span = Math.max(...blocks) - Math.min(...blocks) + 1;

  console.error(`[kiem] 3 giao dich song song -> block ${blocks.join(', ')}` + `  (block_span = ${span}/3)`);

  if (span >= 3) {
    throw new Error(
      '\n🔴 GANACHE DANG INSTAMINE — moi giao dich mot block.\n' +
        '   O che do nay `block_span` LUON bang so giao dich, du cac pool\n' +
        '   co chay song song hay khong. Con so thu duoc se la TAO TAC CUA\n' +
        '   GANACHE chu khong phai tinh chat he thong, va ket luan tu no SAI.\n\n' +
        '   Khoi dong lai Ganache voi `--miner.blockTime 2`:\n\n' +
        '   ganache --wallet.totalAccounts 501 \\\n' +
        '     --wallet.mnemonic "test test test test test test test test test test test junk" \\\n' +
        '     --miner.blockTime 2\n',
    );
  }

  console.error('[kiem] OK — Ganache gop duoc nhieu giao dich vao mot block.\n');
}

function readProofs(n: number) {
  const f = path.resolve(RESULT_DIR, `proofs_n${n}.json`);

  if (!fs.existsSync(f)) {
    throw new Error(`Thieu ${f}. Chay \`npm run experiment:proofs\` truoc.`);
  }

  const parsed = JSON.parse(fs.readFileSync(f, 'utf8'));
  const list = Array.isArray(parsed) ? parsed : parsed.proofs;

  if (!list || list.length < n) {
    throw new Error(`proofs_n${n}.json chi co ${list ? list.length : 0} proof, can ${n}`);
  }

  return list;
}

function normalizeCalldata(p: any) {
  const raw = String(p.calldata || p.proof || '');

  return raw.startsWith('0x') ? raw : '0x' + raw;
}

function extractPublicInputs(calldata: string) {
  const hex = calldata.replace(/^0x/, '');

  return {
    root: '0x' + hex.slice(0, 64),
    nullifier: '0x' + hex.slice(64, 128),
    amountWei: BigInt('0x' + hex.slice(128, 192)).toString(),
  };
}

async function deployContract(artifact: any, args: any[], from: string, value: string = '0') {
  const contract = new web3.eth.Contract(artifact.abi);

  const deployTx = contract.deploy({
    data: artifact.bytecode,
    arguments: args,
  });

  const estimate = await deployTx.estimateGas({ from, value });

  let receipt: any = null;

  const instance = await deployTx
    .send({
      from,
      value,
      gas: (Number(estimate) + 1000000) as unknown as string,
    })
    .on('receipt', (r: any) => {
      receipt = r;
    });

  return {
    instance,
    address: instance.options.address,
    gasUsed: Number(receipt.gasUsed),
  };
}

async function main() {
  fs.mkdirSync(MULTIPOOL_DIR, { recursive: true });

  const accounts = await web3.eth.getAccounts();

  if (accounts.length < 501) {
    throw new Error(`Ganache chi co ${accounts.length} vi, can 501.` + ' Khoi dong lai voi --wallet.totalAccounts 501');
  }

  await assertBlockTimeMode(accounts);

  const verifier = await deployContract(VERIFIER_ARTIFACT, [], String(accounts[0]));

  console.error(`[deploy] verifier DUNG CHUNG: ` + `${verifier.gasUsed.toLocaleString('en-US')} gas`);

  const pools: any[] = [];

  for (let i = 0; i < PROGRAMS.length; i++) {
    const ct = PROGRAMS[i] as any;
    const walletIndex = OPERATOR_INDEXES[i] as number;
    const wallet = String(accounts[walletIndex]);

    const deployed = await deployContract(POOL_ARTIFACT, [verifier.address, '0'], wallet, FUNDING_PER_POOL);

    const proofs = readProofs(ct.n).slice(0, ct.n);

    pools.push({
      ...ct,
      vi: wallet,
      viIndex: walletIndex,
      instance: deployed.instance,
      address: deployed.address,
      deployGas: deployed.gasUsed,
      proofs,
    });

    console.error(
      `[deploy] ${ct.name}  vi=accounts[${walletIndex}]` + `  ${deployed.gasUsed.toLocaleString('en-US')} gas`,
    );
  }

  for (const p of pools) {
    const root = extractPublicInputs(normalizeCalldata(p.proofs[0])).root;

    await p.instance.methods.updateRoot(root, []).send({ from: p.vi, gas: 3000000 });
  }

  console.error(`\n[root] da duyet root cho ${pools.length} pool\n`);

  const rows: any[] = [];
  const maxN = Math.max(...PROGRAMS.map((p) => p.n));

  const startedAt = performance.now();

  for (let i = 0; i < maxN; i++) {
    const activePools = pools.filter((p) => i < p.n);

    const result = await Promise.all(
      activePools.map(async (p: any) => {
        const calldata = normalizeCalldata(p.proofs[i]);
        const pub = extractPublicInputs(calldata);

        const t0 = performance.now();

        const receipt = await p.instance.methods
          .withdraw(calldata, pub.root, pub.nullifier, p.proofs[i].address, pub.amountWei)
          .send({ from: p.vi, gas: 3000000 });

        return {
          pool_index: p.n,
          program: p.name,
          student_count: p.n,
          student_index: i,
          withdraw_gas: Number(receipt.gasUsed),
          withdraw_ms: (performance.now() - t0).toFixed(2),
          root: pub.root,
          nullifier: pub.nullifier,
          school_account: p.vi,
          block_number: Number(receipt.blockNumber),
          run_mode: 'parallel',
        };
      }),
    );

    rows.push(...result);

    if (i % 50 === 0 || i === maxN - 1) {
      console.error(`[rut] vong ${i + 1}/${maxN}` + `  — ${rows.length}/${TOTAL_WITHDRAWALS} giao dich`);
    }
  }

  const totalMs = performance.now() - startedAt;

  const header =
    'pool_index,program,student_count,student_index,withdraw_order,' +
    'withdraw_gas,withdraw_ms,root,nullifier,' +
    'school_account,block_number,run_mode\n';

  const csv =
    header +
    rows
      .map((r, idx) =>
        [
          r.pool_index,
          `"${r.program}"`,
          r.student_count,
          r.student_index,
          idx + 1,
          r.withdraw_gas,
          r.withdraw_ms,
          r.root,
          r.nullifier,
          r.school_account,
          r.block_number,
          r.run_mode,
        ].join(','),
      )
      .join('\n') +
    '\n';

  const fCsv = path.resolve(MULTIPOOL_DIR, 'parallel_raw.csv');
  fs.writeFileSync(fCsv, csv);

  const blocks = rows.map((r) => r.block_number);
  const blockSpan = Math.max(...blocks) - Math.min(...blocks) + 1;
  const separateBlocks = new Set(blocks).size;

  const byBlock: any = {};

  rows.forEach((r) => {
    (byBlock[r.block_number] = byBlock[r.block_number] || new Set()).add(r.pool_index);
  });

  const multiPoolBlocks = Object.entries(byBlock).filter(([, s]: any) => s.size > 1);

  const gas = rows.map((r) => r.withdraw_gas);

  const summary = {
    truc: '3 - Kha nang mo rong',
    cau_hoi: 'Mo them chuong trinh co lam chuong trinh cu CHAM di khong?',

    so_pool: pools.length,
    tong_giao_dich: rows.length,
    tong_thoi_gian_ms: Math.round(totalMs),

    block_span: blockSpan,
    so_block_phan_biet: separateBlocks,
    so_block_chua_NHIEU_pool: multiPoolBlocks.length,
    giao_dich_moi_block_trung_binh: Math.round((rows.length / separateBlocks) * 100) / 100,

    withdraw_gas: {
      min: Math.min(...gas),
      max: Math.max(...gas),
      bien_do: Math.max(...gas) - Math.min(...gas),
    },

    ket_luan:
      multiPoolBlocks.length > 0
        ? `${multiPoolBlocks.length} block chua giao dich cua NHIEU pool khac nhau` +
          ' => cac chuong trinh KHONG cho nhau.'
        : 'KHONG block nao chua giao dich cua nhieu pool' + ' => chung van cho nhau. Kiem lai cau hinh Ganache.',

    cau_duoc_viet:
      `${rows.length} luot rut cua ${pools.length} chuong trinh nam trong` +
      ` ${separateBlocks} block, nhieu luot cua cac chuong trinh KHAC NHAU` +
      ' chung mot block => cac chuong trinh khong phai cho nhau.',

    cau_BI_CAM:
      "'Chay song song nen thong luong tang theo so pool' - SAI." +
      ' EVM van thuc thi tuan tu trong block va tong gas moi block van' +
      ' tran 30 M => ~53 luot rut/block, chia bao nhieu pool cung vay.' +
      ' Cai cai thien la DO TRE, khong phai khoi luong cong viec.',

    khai_bao: {
      vi_van_hanh:
        'Moi pool mot vi ky rieng (accounts[0..5]). accounts[1..5] vua' +
        ' la nguoi nhan trong cac pool vua la vi ky - Ganache chi co' +
        ' 501 vi va n=500 dung het accounts[1..500]. Vo hai vi gas doc' +
        ' tu receipt.gasUsed, nhung phai khai.',

      withdraw_ms:
        'BI THOI LEN vi phai cho nhip block (--miner.blockTime).' + ' KHONG so duoc voi withdraw_ms cua luot chinh.',

      trong_mot_pool:
        'Van TUAN TU - dung nhu luong that, va giu nguyen tinh chat ma' + ' phan tich an danh (kenh thu tu) dua vao.',
    },
  };

  fs.writeFileSync(path.resolve(MULTIPOOL_DIR, 'parallel_summary.json'), JSON.stringify(summary, null, 2));

  console.error('\n' + '='.repeat(64));
  console.error('KET QUA — KICH BAN 3, SONG SONG');
  console.error('='.repeat(64));
  console.error(`so pool                    : ${pools.length}`);
  console.error(`tong giao dich             : ${rows.length}`);
  console.error(`block_span                 : ${blockSpan}`);
  console.error(`so block phan biet         : ${separateBlocks}`);
  console.error(`block chua NHIEU pool      : ${multiPoolBlocks.length}`);
  console.error(`giao dich / block (TB)     : ${summary.giao_dich_moi_block_trung_binh}`);
  console.error(`withdraw_gas bien do       : ${summary.withdraw_gas.bien_do} gas`);
  console.error('');
  console.error(summary.ket_luan);
  console.error('');
  console.error(`Da ghi: ${fCsv}`);
}

main().catch((error: any) => {
  console.error(error.message || error);
  process.exit(1);
});
