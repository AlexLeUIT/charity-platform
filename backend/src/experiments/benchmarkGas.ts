require('http').globalAgent.keepAlive = false;
require('https').globalAgent.keepAlive = false;

import fs from 'fs';
import path from 'path';
import { Web3 } from 'web3';
import { performance } from 'perf_hooks';
import {
  normalizeCalldata,
  extractPublicInputs,
  extractRootAndNullifier,
  verifyProofByCall,
  withdrawWithProofData,
  verifyAndRecordWithProofData,
  settleByNullifier,
} from '../clients/blockchain/shieldedPoolClient';

const web3 = new Web3('http://127.0.0.1:8545');

const PROJECT_ROOT = path.resolve(__dirname, '../../..');

const RESULT_DIR = path.resolve(PROJECT_ROOT, 'experiments/results/quantitative');

const POOL_ARTIFACT = require(
  path.resolve(PROJECT_ROOT, 'contracts/artifacts/contracts/ShieldedPool.sol/ShieldedPool.json'),
);

const VERIFIER_ARTIFACT = require(
  path.resolve(PROJECT_ROOT, 'contracts/artifacts/contracts/Halo2Verifier.sol/Halo2Verifier.json'),
);

const SCENARIOS_MAC_DINH = [1, 10, 30, 60, 100, 500];

const SCENARIOS: number[] = process.env.KICH_BAN
  ? String(process.env.KICH_BAN)
      .split(',')
      .map((x: string) => parseInt(x.trim(), 10))
      .filter((x: number) => SCENARIOS_MAC_DINH.indexOf(x) !== -1)
  : SCENARIOS_MAC_DINH;

const CSV_HEADER =
  'mechanism,n,student_index,deploy_pool_gas,deploy_verifier_gas,' +
  'update_root_gas,verify_gas,verify_onchain_ms,withdraw_gas,' +
  'withdraw_ms,verify_record_gas,verify_record_ms,settle_gas,' +
  'settle_ms,root,nullifier\n';

async function callRpc(method: string, params: any[] = []): Promise<any> {
  const response: any = await (web3.currentProvider as any).request({
    method,
    params,
  });

  return response && typeof response === 'object' && 'result' in response ? response.result : response;
}

async function assertMeasurementEnvironment(addresses: string[]) {
  const accounts: string[] = await web3.eth.getAccounts();

  const accountSet = new Set(accounts.map((a: string) => a.toLowerCase()));

  const unknownAddresses = addresses.filter((dc: string) => !accountSet.has(dc.toLowerCase()));

  if (unknownAddresses.length > 0) {
    throw new Error(
      [
        'GANACHE KHONG DUNG MNEMONIC: ' +
          unknownAddresses.length +
          '/' +
          addresses.length +
          ' vi trong dataset khong phai tai khoan Ganache.',
        'Vi dau tien khong khop: ' + unknownAddresses[0],
        'Dataset duoc sinh tu mnemonic' +
          ' "test test ... junk", duong dan' +
          " m/44'/60'/0'/0/{index} — xem" +
          ' prepareExperimentInputs.ts.',
        'Chay tiep se do NHAM he: vi dataset thanh vi la (so du' +
          ' 0), moi lan withdraw bi cong them 25 000 gas phi tao tai' +
          ' khoan EIP-161, va result qua khong so duoc voi thuc' +
          ' nghiem dinh tinh.',
        'Cach sua: khoi lines lai Ganache:',
        '  ganache --wallet.mnemonic "test test test test test' +
          ' test test test test test test junk"' +
          ' --wallet.totalAccounts 501',
      ].join('\n'),
    );
  }
}

import { runProver } from '../clients/prover/halo2ProverClient';

function loadCommitments(n: number, datasetFile?: string): string[] {
  const file = datasetFile ?? path.resolve(PROJECT_ROOT, 'experiments', 'data', `dataset_n${n}.json`);

  const dataset = JSON.parse(fs.readFileSync(file, 'utf8'));

  return dataset.students.map((student: any) => String(runProver('commitment', student.note).commitment));
}

function loadProofs(n: number) {
  const file = path.resolve(RESULT_DIR, `proofs_n${n}.json`);

  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

async function deployContract(artifact: any, args: any[], from: string, value: string = '0') {
  const contract = new web3.eth.Contract(artifact.abi);

  const deployTx = contract.deploy({
    data: artifact.bytecode,
    arguments: args,
  });

  const estimatedGas = await deployTx.estimateGas({
    from,
    value,
  });

  let receipt: any = null;

  const instance = await deployTx
    .send({
      from,
      value,
      gas: (Number(estimatedGas) + 1000000) as unknown as string,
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

async function measureVerify(verifierAddress: string, proofData: any, from: string) {
  const proofAndSignals = normalizeCalldata(proofData);

  const t0 = performance.now();

  const callResult = await verifyProofByCall(verifierAddress, proofAndSignals);

  const verifyTimeMs = performance.now() - t0;

  const estimatedGas = await web3.eth.estimateGas({
    from,
    to: verifierAddress,
    data: proofAndSignals,
  });

  const receipt = await web3.eth.sendTransaction({
    from,
    to: verifierAddress,
    data: proofAndSignals,
    gas: Number(estimatedGas) + 100000,
  });

  return {
    callResult,
    verifyTimeMs,
    verifyGas: Number(receipt.gasUsed),
  };
}

type MeasurementRow = {
  warmup: boolean;
  lan: number;
  dong: string;
};

type ScenarioOptions = {
  verifierArtifact?: any;
  soWarmup?: number;
  datasetPath?: string;
};

async function measureScenario(
  n: number,
  proofs: any[],
  school: string,
  accounts: string[],
  options: ScenarioOptions = {},
) {
  const verifierArtifact = options.verifierArtifact ?? VERIFIER_ARTIFACT;

  const warmupCount = options.soWarmup ?? 0;

  const row: MeasurementRow[] = [];

  if (proofs.length === 0) {
    throw new Error(`No proofs found for n=${n}`);
  }

  const firstProofAndSignals = normalizeCalldata(proofs[0]);

  const { root: scenarioRoot } = extractRootAndNullifier(firstProofAndSignals);

  const totalAmount = proofs.reduce(
    (sum: bigint, p: any) => sum + BigInt(extractPublicInputs(normalizeCalldata(p)).amountWei),
    BigInt(0),
  );

  const poolValue = (totalAmount + totalAmount / BigInt(n)).toString();

  const verifierDeploy = await deployContract(verifierArtifact, [], school);

  console.log('Verifier:', verifierDeploy.address);

  console.log('Verifier deploy gas:', verifierDeploy.gasUsed);

  const poolDeploy = await deployContract(POOL_ARTIFACT, [verifierDeploy.address, '0'], school, poolValue);

  const pool = poolDeploy.instance;

  console.log('Pool:', poolDeploy.address);

  console.log('Pool deploy gas:', poolDeploy.gasUsed);

  const commitments = loadCommitments(n, options.datasetPath);

  const updateRootTx = await pool.methods.updateRoot!(scenarioRoot, commitments).send({
    from: school,
    gas: 30000000 as unknown as string,
  });

  const updateRootGas = Number(updateRootTx.gasUsed);

  console.log('Root updated:', scenarioRoot);

  const measureProof = async (proofData: any) => {
    const proofAndSignals = normalizeCalldata(proofData);

    const { root, nullifier, amountWei } = extractPublicInputs(proofAndSignals);

    const recipient = proofData.address || accounts[2];

    const verifyResult = await measureVerify(verifierDeploy.address!, proofData, school);

    const proofSnapshotId = await callRpc('evm_snapshot');

    if (!proofSnapshotId) {
      throw new Error(
        'Ganache khong tra ve snapshot id truoc proof' +
          ' student_index=' +
          proofData.student_index +
          ' (n = ' +
          n +
          '). Khong do duoc hai thiet ke tren' +
          ' cung mot trang thai => verify_record_gas +' +
          ' settle_gas khong so duoc voi withdraw_gas.' +
          ' Dung lai thay vi cho ra so sai.',
      );
    }

    const tVerifyRecord = performance.now();

    const verifyRecordResult = await verifyAndRecordWithProofData(pool, proofData, recipient, amountWei, school);

    const verifyRecordTimeMs = performance.now() - tVerifyRecord;

    const tSettle = performance.now();

    const settleResult = await settleByNullifier(pool, nullifier, school);

    const settleTimeMs = performance.now() - tSettle;

    const proofReverted = await callRpc('evm_revert', [proofSnapshotId]);

    if (proofReverted !== true) {
      throw new Error(
        'evm_revert tra ve ' +
          JSON.stringify(proofReverted) +
          ' sau thiet ke tach (n = ' +
          n +
          ', student_index = ' +
          proofData.student_index +
          '). Nullifier VAN dang bi' +
          ' danh dau, nen `withdraw` ngay sau se revert va' +
          ' withdraw_gas thanh so rac. Dung lai.',
      );
    }

    const tWithdraw = performance.now();

    const withdrawResult = await withdrawWithProofData(pool, proofData, recipient, amountWei, school);

    const withdrawTimeMs = performance.now() - tWithdraw;

    console.log(
      [
        `n=${n}`,
        `student_index=${proofData.student_index}`,
        `verifyGas=${verifyResult.verifyGas}`,
        `withdrawGas=${withdrawResult.gasUsed}`,
        `verifyRecordGas=${verifyRecordResult.gasUsed}`,
        `settleGas=${settleResult.gasUsed}`,
      ].join(', '),
    );

    return [
      'onchain',
      n,
      proofData.student_index,
      poolDeploy.gasUsed,
      verifierDeploy.gasUsed,
      updateRootGas,
      verifyResult.verifyGas,
      verifyResult.verifyTimeMs.toFixed(6),
      withdrawResult.gasUsed,
      withdrawTimeMs.toFixed(6),
      Number(verifyRecordResult.gasUsed),
      verifyRecordTimeMs.toFixed(6),
      Number(settleResult.gasUsed),
      settleTimeMs.toFixed(6),
      root,
      nullifier,
    ].join(',');
  };

  for (let w = 0; w < warmupCount; w += 1) {
    const warmupSnapshotId = await callRpc('evm_snapshot');

    if (!warmupSnapshotId) {
      throw new Error('Ganache khong tra ve snapshot id truoc warm-up (n = ' + n + '). Dung lai.');
    }

    console.log(`warm-up ${w + 1}/${warmupCount}`);

    row.push({
      warmup: true,

      lan: w + 1,

      dong: await measureProof(proofs[w % proofs.length]),
    });

    const warmupReverted = await callRpc('evm_revert', [warmupSnapshotId]);

    if (warmupReverted !== true) {
      throw new Error(
        'evm_revert sau warm-up tra ve ' +
          JSON.stringify(warmupReverted) +
          ' (n = ' +
          n +
          '). Nullifier warm-up VAN con. Dung lai.',
      );
    }
  }

  for (let i = 0; i < proofs.length; i += 1) {
    row.push({
      warmup: false,

      lan: warmupCount + i + 1,

      dong: await measureProof(proofs[i]),
    });
  }

  return {
    dong: row,

    verifierDeployGas: verifierDeploy.gasUsed,

    poolDeployGas: poolDeploy.gasUsed,

    updateRootGas,
  };
}

async function main() {
  fs.mkdirSync(RESULT_DIR, {
    recursive: true,
  });

  const accounts = await web3.eth.getAccounts();

  const school = accounts[0];

  const allAddresses = Array.from(
    new Set(SCENARIOS.flatMap((n: number) => loadProofs(n).map((p: any) => p.address))),
  ).filter(Boolean) as string[];

  await assertMeasurementEnvironment(allAddresses);

  console.log('Moi school do dung: ' + allAddresses.length + ' vi dataset deu la tai khoan Ganache.');

  const csvPath = path.resolve(RESULT_DIR, 'gas_onchain_raw.csv');

  let csv = CSV_HEADER;

  for (const n of SCENARIOS) {
    const snapshotId = await callRpc('evm_snapshot');

    if (!snapshotId) {
      throw new Error(
        'Ganache khong tra ve snapshot id truoc n = ' +
          n +
          '. Khong reset duoc giua cac kich ban => withdraw_gas' +
          ' se nhiem thu tu chay. Dung lai thay vi cho ra so sai.',
      );
    }

    console.log(`\n==============================`);
    console.log(`Scenario n = ${n}`);
    console.log(`==============================`);

    const scenarioResult = await measureScenario(n, loadProofs(n), school!, accounts);

    csv += scenarioResult.dong
      .filter((d: MeasurementRow) => !d.warmup)
      .map((d: MeasurementRow) => d.dong + '\n')
      .join('');

    fs.writeFileSync(csvPath, csv);

    const scenarioRows = csv
      .trim()
      .split('\n')
      .slice(1)
      .filter((row: string) => row.split(',')[1] === String(n));

    const csvPathForN = path.resolve(RESULT_DIR, `gas_onchain_n${n}.csv`);

    fs.writeFileSync(csvPathForN, CSV_HEADER + scenarioRows.join('\n') + '\n');

    console.log(`Đã ghi ${n} -> ${csvPath}` + ` và ${csvPathForN}` + ` (${scenarioRows.length} dòng)`);

    const reverted = await callRpc('evm_revert', [snapshotId]);

    if (reverted !== true) {
      throw new Error(
        'evm_revert tra ve ' +
          JSON.stringify(reverted) +
          ' sau n = ' +
          n +
          ' (mong doi true). Chuoi CHUA duoc' +
          ' don, nen kich ban ke tiep se do sai. Dung lai.',
      );
    }

    console.log(`Đã revert chuỗi về trạng thái sạch sau n = ${n}`);
  }

  console.log('\nGas benchmark finished.');

  console.log(`Saved: ${csvPath}`);
}

export { measureScenario, loadCommitments, callRpc, assertMeasurementEnvironment, CSV_HEADER };

if (require.main === module) {
  main().catch((error: any) => {
    console.error(error);
    process.exit(1);
  });
}
