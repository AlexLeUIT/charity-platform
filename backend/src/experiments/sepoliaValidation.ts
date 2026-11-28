require('http').globalAgent.keepAlive = false;
require('https').globalAgent.keepAlive = false;

import fs from 'fs';
import path from 'path';

require('dotenv').config({
  path: path.resolve(__dirname, '..', '..', '.env'),
});

import { ethers } from 'ethers';
import { runProver } from '../clients/prover/halo2ProverClient';
import { normalizeCalldata, extractPublicInputs } from '../clients/blockchain/shieldedPoolClient';
import { writeCsv } from './sepoliaCsv';

const PROJECT_ROOT = path.resolve(__dirname, '..', '..', '..');

const N = 500;
const STUDENT_INDEXES = [0, 250, 499];

const GANACHE_MNEMONIC = process.env.GANACHE_MNEMONIC || 'test test test test test test test test test test test junk';

const RPC_URL = process.env.SEPOLIA_RPC_URL || 'http://127.0.0.1:8545';

const PRIVATE_KEY = process.env.SEPOLIA_PRIVATE_KEY || '';

const VERIFIER_CALL_GAS = 3_000_000n;

const NETWORK_NAME: Record<string, string> = {
  '1337': 'ganache',
  '31337': 'hardhat',
  '11155111': 'sepolia',
};

const EXPLORER: Record<string, string> = {
  '11155111': 'https://sepolia.etherscan.io',
};

const MEASUREMENT_DIR = path.join(PROJECT_ROOT, 'experiments', 'results', 'quantitative', 'luot_bao_cao');

const OUTPUT_DIR = path.join(PROJECT_ROOT, 'experiments', 'results', 'sepolia');

const PROOF_FILE = process.env.SEPOLIA_PROOFS
  ? path.resolve(PROJECT_ROOT, process.env.SEPOLIA_PROOFS)
  : path.join(MEASUREMENT_DIR, `proofs_n${N}.json`);

const SAME_LOT_PROOFS = !process.env.SEPOLIA_PROOFS;

const POOL_ARTIFACT = require(
  path.join(PROJECT_ROOT, 'contracts', 'artifacts', 'contracts', 'ShieldedPool.sol', 'ShieldedPool.json'),
);

const VERIFIER_ARTIFACT = require(
  path.join(PROJECT_ROOT, 'contracts', 'artifacts', 'contracts', 'Halo2Verifier.sol', 'Halo2Verifier.json'),
);

const GAS_RESERVE = BigInt(Math.ceil((4_371_791 + 1_884_412 + 700_000 + 3 * (595_200 + 69_625) + 2 * 100_000) * 1.3));

function isLocalMachine(url: string): boolean {
  return /\/\/(127\.0\.0\.1|localhost)(:|\/|$)/.test(url);
}

function timestamp(): string {
  const d = new Date();
  const pad2 = (x: number) => String(x).padStart(2, '0');
  return (
    `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}` +
    `T${pad2(d.getHours())}-${pad2(d.getMinutes())}-${pad2(d.getSeconds())}`
  );
}

function readCsv(file: string): any[] {
  const row = fs
    .readFileSync(file, 'utf8')
    .split(/\r?\n/)
    .filter((l: string) => l.trim() !== '');

  const header = String(row[0]).split(',');

  return row.slice(1).map((l: string) => {
    const cells: any = {};
    l.split(',').forEach((v: string, i: number) => {
      cells[String(header[i])] = v;
    });
    return cells;
  });
}

function parseCalldata(data: string) {
  const hex = data.startsWith('0x') ? data.slice(2) : data;

  let zero = 0;
  let nonZero = 0;

  for (let i = 0; i < hex.length; i += 2) {
    if (hex.slice(i, i + 2) === '00') {
      zero += 1;
    } else {
      nonZero += 1;
    }
  }

  const token = zero + 4 * nonZero;

  return {
    calldata_bytes: zero + nonZero,
    zero_bytes: zero,
    nonzero_bytes: nonZero,
    tokens: token,
    standard_calldata_gas: 4 * zero + 16 * nonZero,
    eip7623_floor_gas: 21_000 + 10 * token,
  };
}

function reasonOf(err: any): string {
  return String(err?.reason || err?.shortMessage || err?.info?.error?.message || err?.message || err);
}

function explorerLink(chainId: string, hash: string): string | null {
  const root = EXPLORER[chainId];
  return root ? `${root}/tx/${hash}` : null;
}

async function addressState(provider: any, account: string) {
  const [balance, nonce, errorCode] = await Promise.all([
    provider.getBalance(account),
    provider.getTransactionCount(account),
    provider.getCode(account),
  ]);

  return {
    balance_wei: balance.toString(),
    nonce: Number(nonce),
    has_code: errorCode !== '0x',
    existed: balance > 0n || Number(nonce) > 0 || errorCode !== '0x',
  };
}

async function waitForReceipt(tx: any) {
  const bn = await tx.wait();

  return {
    hash: String(tx.hash),
    block: Number(bn.blockNumber),
    gas_used: Number(bn.gasUsed),
    status: Number(bn.status),
  };
}

async function sendExpectRevert(fn: any, args: any[], gasLimit: bigint, provider: any) {
  let staticRevert = false;
  let revertReason = '';

  try {
    await fn.staticCall(...args);
  } catch (e: any) {
    staticRevert = true;
    revertReason = reasonOf(e);
  }

  let hash: string | null = null;
  let bn: any = null;
  let sendError = '';

  try {
    const tx = await fn(...args, { gasLimit });
    hash = String(tx.hash);

    try {
      bn = await tx.wait();
    } catch (e: any) {
      bn = e?.receipt || (await provider.getTransactionReceipt(hash));
    }
  } catch (e: any) {
    sendError = reasonOf(e);
  }

  return {
    static_call_reverted: staticRevert,
    revert_reason: revertReason,
    send_error: sendError || null,
    hash,
    block: bn ? Number(bn.blockNumber) : null,
    status: bn ? Number(bn.status) : null,
    gas_used: bn ? Number(bn.gasUsed) : null,
  };
}

async function main() {
  const dataset = JSON.parse(
    fs.readFileSync(path.join(PROJECT_ROOT, 'experiments', 'data', `dataset_n${N}.json`), 'utf8'),
  );

  const proofs: any[] = JSON.parse(fs.readFileSync(PROOF_FILE, 'utf8'));

  const baseline: any[] = readCsv(path.join(MEASUREMENT_DIR, `gas_onchain_n${N}.csv`));

  const studentData: any[] = dataset.students;

  console.error(`Tinh ${studentData.length} commitment tu dataset ...`);

  const commitments: string[] = studentData.map((student: any) =>
    String(runProver('commitment', student.note).commitment),
  );

  console.error('Tinh root tu 500 commitment (mat khoang 30 giay) ...');

  const computedRoot = String(runProver('root', { commitments }).root).toLowerCase();
  const rootProof = String(proofs[0]?.root).toLowerCase();

  if (computedRoot !== rootProof) {
    throw new Error(`root tinh lai ${computedRoot} khac root cua proof ${rootProof} — dung truoc khi tieu ETH`);
  }

  for (const i of STUDENT_INDEXES) {
    const p = proofs.find((x: any) => x.student_index === i);

    if (!p) {
      throw new Error(`khong co proof cho student_index ${i}`);
    }

    if (String(p.root).toLowerCase() !== rootProof) {
      throw new Error(`proof ${i} khong cung root voi pool`);
    }

    const publicInputs = extractPublicInputs(normalizeCalldata(p));
    if (BigInt(publicInputs.recipient) !== BigInt(p.address)) {
      throw new Error(
        `proof ${i} khong mang vi nhan ${p.address} — la proof do TRUOC A25;` +
          ' chay lai dinh luong (experiment:proofs + experiment:gas) truoc khi kiem nghiem',
      );
    }
  }

  const provider = new ethers.JsonRpcProvider(RPC_URL);
  const chainId = String((await provider.getNetwork()).chainId);
  const networkName = NETWORK_NAME[chainId];

  if (!networkName) {
    throw new Error(`chainId ${chainId} khong nam trong danh sach cho phep (ganache / hardhat / sepolia)`);
  }

  const local = isLocalMachine(RPC_URL);
  const defaultWallet = ethers.Wallet.fromPhrase(GANACHE_MNEMONIC);

  let wallet: any;

  if (PRIVATE_KEY) {
    wallet = new ethers.Wallet(PRIVATE_KEY, provider);
  } else if (local) {
    wallet = defaultWallet.connect(provider);
  } else {
    throw new Error('A public network needs SEPOLIA_PRIVATE_KEY in backend/.env');
  }

  if (!local && wallet.address.toLowerCase() === defaultWallet.address.toLowerCase()) {
    throw new Error("khong dung vi cua mnemonic cong khai 'test ... junk' tren mang that");
  }

  const totalAmount: bigint = studentData.reduce((s: bigint, student: any) => s + BigInt(student.note.amount), 0n);

  const poolFunding = totalAmount + totalAmount / BigInt(N);

  const feeData = await provider.getFeeData();
  const gasPrice: bigint = feeData.maxFeePerGas ?? feeData.gasPrice ?? 0n;
  const balance: bigint = await provider.getBalance(wallet.address);
  const requiredWei = gasPrice * GAS_RESERVE + poolFunding;

  console.error(
    `Mang ${networkName} (chainId ${chainId}) | vi ${wallet.address}` +
      ` | so du ${ethers.formatEther(balance)} ETH | du tru ${ethers.formatEther(requiredWei)} ETH`,
  );

  if (balance < requiredWei) {
    throw new Error(`so du khong du: can khoang ${ethers.formatEther(requiredWei)} ETH`);
  }

  console.error('Deploy Halo2Verifier ...');

  const factoryVerifier = new ethers.ContractFactory(VERIFIER_ARTIFACT.abi, VERIFIER_ARTIFACT.bytecode, wallet);

  const verifier: any = await factoryVerifier.deploy();
  const trienKhaiVerifier = await waitForReceipt(verifier.deploymentTransaction());
  const verifierAddress = String(await verifier.getAddress());

  console.error('Deploy ShieldedPool ...');

  const factoryPool = new ethers.ContractFactory(POOL_ARTIFACT.abi, POOL_ARTIFACT.bytecode, wallet);

  const pool: any = await factoryPool.deploy(verifierAddress, '0', { value: poolFunding });
  const deployExperimentPool = await waitForReceipt(pool.deploymentTransaction());
  const poolAddress = String(await pool.getAddress());

  console.error(`Duyet root voi ${commitments.length} commitment ...`);

  const txRoot = await pool.updateRoot(rootProof, commitments);
  const rootApproval = await waitForReceipt(txRoot);
  const calldataRoot = parseCalldata(String(txRoot.data));

  const currentRoot = String(await pool.currentRoot()).toLowerCase();
  const rootValid = Boolean(await pool.validRoot(rootProof));

  const withdrawalRun: any[] = [];

  for (const i of STUDENT_INDEXES) {
    const p = proofs.find((x: any) => x.student_index === i);

    const proofAndSignals = normalizeCalldata(p);

    const { root, nullifier, amountWei } = extractPublicInputs(proofAndSignals);

    const recipientAddress = await addressState(provider, p.address);

    const t0 = performance.now();

    await provider.call({
      to: verifierAddress,
      data: proofAndSignals,
      gasLimit: VERIFIER_CALL_GAS,
    });

    const verifyMs = performance.now() - t0;

    console.error(`verifyAndRecord cho sinh vien ${i} ...`);

    const recordTx = await pool.verifyAndRecord(proofAndSignals, root, nullifier, p.address, amountWei);
    const recordReceipt = await waitForReceipt(recordTx);

    console.error(`settle cho sinh vien ${i} ...`);

    const settleTx = await pool.settle(nullifier);
    const settleReceipt = await waitForReceipt(settleTx);

    const baselineRow = baseline.find((r: any) => Number(r.student_index) === i);
    const baselineRecordGas = baselineRow ? Number(baselineRow.verify_record_gas) : null;
    const baselineSettleGas = baselineRow ? Number(baselineRow.settle_gas) : null;
    const baselineVerifyMs = baselineRow ? Number(baselineRow.verify_onchain_ms) : null;

    withdrawalRun.push({
      student_index: i,
      recipient: p.address,
      recipient_existed_before: recipientAddress.existed,
      verify_by_call_ms: Number(verifyMs.toFixed(2)),
      ganache_verify_onchain_ms: baselineVerifyMs,
      verify_and_record: {
        ...recordReceipt,
        explorer: explorerLink(chainId, recordReceipt.hash),
        ganache_gas_used: baselineRecordGas,
        delta_vs_ganache: baselineRecordGas === null ? null : recordReceipt.gas_used - baselineRecordGas,
      },
      settle: {
        ...settleReceipt,
        explorer: explorerLink(chainId, settleReceipt.hash),
        ganache_gas_used: baselineSettleGas,
        delta_vs_ganache: baselineSettleGas === null ? null : settleReceipt.gas_used - baselineSettleGas,
      },
      split_total_gas: recordReceipt.gas_used + settleReceipt.gas_used,
      nullifier_marked_used: Boolean(await pool.usedNullifier(nullifier)),
    });
  }

  console.error('Dung lai nullifier cua sinh vien 0 ...');

  const p0 = proofs.find((x: any) => x.student_index === STUDENT_INDEXES[0]);
  const calldata0 = normalizeCalldata(p0);
  const vao0 = extractPublicInputs(calldata0);

  const recordReplay = await sendExpectRevert(
    pool.verifyAndRecord,
    [calldata0, vao0.root, vao0.nullifier, p0.address, vao0.amountWei],
    300_000n,
    provider,
  );

  const settleReplay = await sendExpectRevert(pool.settle, [vao0.nullifier], 200_000n, provider);

  console.error('Dung lai cay tu log CommitmentsPublished (mat khoang 30 giay) ...');

  const chainEvent = pool.interface.getEvent('CommitmentsPublished');

  const logs = await provider.getLogs({
    address: poolAddress,
    topics: [chainEvent.topicHash],
    fromBlock: rootApproval.block,
    toBlock: rootApproval.block,
  });

  if (logs.length === 0) {
    throw new Error('khong tim thay log CommitmentsPublished tren chuoi');
  }

  const decoded = pool.interface.parseLog(logs[0]);
  const onChainIndex: string[] = Array.from(decoded.args.commitments).map((x: any) => String(x));
  const rebuiltRoot = String(runProver('root', { commitments: onChainIndex }).root).toLowerCase();

  const baselineVerifierDeployGas = Number(baseline[0]?.deploy_verifier_gas);
  const baselinePoolDeployGas = Number(baseline[0]?.deploy_pool_gas);
  const baselineRootGas = Number(baseline[0]?.update_root_gas);

  const isRejected = (k: any) => k.static_call_reverted && (k.status === 0 || k.send_error !== null);

  const criteria = {
    deployed: trienKhaiVerifier.status === 1 && deployExperimentPool.status === 1,
    root_approved: rootApproval.status === 1 && currentRoot === rootProof && rootValid,
    all_withdrawals_succeeded: withdrawalRun.every(
      (r: any) => r.verify_and_record.status === 1 && r.settle.status === 1 && r.nullifier_marked_used,
    ),
    replay_rejected: isRejected(recordReplay) && isRejected(settleReplay),
    root_rebuilt_from_chain_logs: rebuiltRoot === currentRoot && onChainIndex.length === N,
  };

  const allPassed = Object.values(criteria).every(Boolean);

  const evidence = {
    metadata: {
      mechanism: 'onchain',
      measured_at_local: timestamp(),
      network: networkName,
      chain_id: chainId,
      rpc_host: new URL(RPC_URL).host,
      school_address: wallet.address,
      n_pool: N,
      students_withdrawn: STUDENT_INDEXES,
      withdrawal_design: 'split — verifyAndRecord + settle',
      reference_run: 'experiments/results/quantitative/luot_bao_cao (09/09/2026, Ganache, Shanghai)',
      proof_source: path.relative(PROJECT_ROOT, PROOF_FILE).replace(/\\/g, '/'),
      baseline_same_circuit: SAME_LOT_PROOFS,
      baseline_note: SAME_LOT_PROOFS
        ? 'proof va gas CSV cung mot lo do — moi delta_vs_ganache deu la so so sanh that'
        : 'gas_onchain_n500.csv la cua lo do 09/09 (TRUOC A25). Mach da doi, nen' +
          ' delta_vs_ganache o deploy_verifier va verify_record KHONG phai sai so' +
          ' cua mang — doi chieu dung la lan chay cung script nay tren Ganache.',
    },
    level2_criteria: criteria,
    level2_reached: allPassed && networkName === 'sepolia',
    contracts: {
      halo2_verifier: verifierAddress,
      shielded_pool: poolAddress,
      explorer_verifier: EXPLORER[chainId] ? `${EXPLORER[chainId]}/address/${verifierAddress}` : null,
      explorer_pool: EXPLORER[chainId] ? `${EXPLORER[chainId]}/address/${poolAddress}` : null,
    },
    deploy_verifier: {
      ...trienKhaiVerifier,
      explorer: explorerLink(chainId, trienKhaiVerifier.hash),
      ganache_gas_used: baselineVerifierDeployGas,
      delta_vs_ganache: trienKhaiVerifier.gas_used - baselineVerifierDeployGas,
    },
    deploy_pool: {
      ...deployExperimentPool,
      explorer: explorerLink(chainId, deployExperimentPool.hash),
      ganache_gas_used: baselinePoolDeployGas,
      delta_vs_ganache: deployExperimentPool.gas_used - baselinePoolDeployGas,
    },
    update_root: {
      ...rootApproval,
      explorer: explorerLink(chainId, rootApproval.hash),
      commitments: commitments.length,
      ganache_gas_used: baselineRootGas,
      delta_vs_ganache: rootApproval.gas_used - baselineRootGas,
      calldata: calldataRoot,
      gas_equals_eip7623_floor: rootApproval.gas_used === calldataRoot.eip7623_floor_gas,
      current_root_on_chain: currentRoot,
      valid_root_on_chain: rootValid,
    },
    withdrawals: withdrawalRun,
    nullifier_replay: {
      student_index: STUDENT_INDEXES[0],
      verify_and_record_again: {
        ...recordReplay,
        explorer: recordReplay.hash ? explorerLink(chainId, recordReplay.hash) : null,
      },
      settle_again: {
        ...settleReplay,
        explorer: settleReplay.hash ? explorerLink(chainId, settleReplay.hash) : null,
      },
    },
    root_rebuild_from_logs: {
      log_block: rootApproval.block,
      commitments_in_log: onChainIndex.length,
      rebuilt_root: rebuiltRoot,
      matches_current_root: rebuiltRoot === currentRoot,
    },
  };

  fs.mkdirSync(OUTPUT_DIR, { recursive: true });

  const file = path.join(OUTPUT_DIR, `kiem_nghiem_${networkName}_${timestamp()}.json`);

  fs.writeFileSync(file, JSON.stringify(evidence, null, 2) + '\n', 'utf8');

  const csvFile = writeCsv(evidence, file.replace(/\.json$/, '.csv'));

  const summaryRow = (name: string, current: number, previous: number) =>
    `  ${name.padEnd(24)} ${String(current).padStart(10)}   Ganache ${String(previous).padStart(10)}   lech ${current - previous >= 0 ? '+' : ''}${current - previous}`;

  console.log(`\n=== KIEM NGHIEM ON-CHAIN tren ${networkName} (chainId ${chainId}) ===`);
  console.log(`  verifier: ${verifierAddress}`);
  console.log(`  pool    : ${poolAddress}`);
  console.log(summaryRow('deploy_verifier', trienKhaiVerifier.gas_used, baselineVerifierDeployGas));
  console.log(summaryRow('deploy_pool', deployExperimentPool.gas_used, baselinePoolDeployGas));
  console.log(
    summaryRow('update_root (500)', rootApproval.gas_used, baselineRootGas) +
      `   san EIP-7623 ${calldataRoot.eip7623_floor_gas}`,
  );

  for (const r of withdrawalRun) {
    console.log(
      summaryRow(
        `verify_record sv ${r.student_index}`,
        r.verify_and_record.gas_used,
        r.verify_and_record.ganache_gas_used,
      ),
    );
    console.log(
      summaryRow(`settle sv ${r.student_index}`, r.settle.gas_used, r.settle.ganache_gas_used) +
        (r.recipient_existed_before ? '' : '   (dia chi nhan moi)'),
    );
    console.log(
      `  verify eth_call sv ${String(r.student_index).padEnd(6)} ${String(r.verify_by_call_ms).padStart(10)} ms   Ganache ${r.ganache_verify_onchain_ms} ms`,
    );
  }

  console.log(
    `  dung lai nullifier       ${criteria.replay_rejected ? 'BI TU CHOI ✅' : 'KHONG bi tu choi 🔴'}` +
      `   (${recordReplay.revert_reason || recordReplay.send_error} | ${settleReplay.revert_reason || settleReplay.send_error})`,
  );
  console.log(`  dung lai cay tu log      ${criteria.root_rebuilt_from_chain_logs ? 'KHOP ✅' : 'LECH 🔴'}`);
  console.log(
    `  tieu chi bac 2           ${allPassed ? 'DAT CA 5 ✅' : 'CHUA DAT 🔴'}${networkName === 'sepolia' ? '' : '   (chay thu — khong phai mang cong khai)'}`,
  );
  console.log(`\nDa ghi: ${file}`);
  console.log(`Da ghi: ${csvFile}`);

  if (!allPassed) {
    process.exit(1);
  }
}

main().catch((error: any) => {
  console.error(error);
  process.exit(1);
});
