import fs from 'fs';
import path from 'path';

const COLUMNS = [
  'loai',
  'mechanism',
  'network',
  'chain_id',
  'buoc',
  'student_index',
  'gas_used',
  'ganache_gas_used',
  'delta_vs_ganache',
  'thoi_gian_ms',
  'block',
  'status',
  'tx_hash',
  'ghi_chu',
];

function cells(cellValue: any): string {
  if (cellValue === null || cellValue === undefined) {
    return '';
  }

  const s = String(cellValue).replace(/"/g, "'");

  return /[,"\n]/.test(s) ? `"${s}"` : s;
}

function row(r: any): string {
  return COLUMNS.map((c) => cells(r[c])).join(',');
}

function writeCsv(evidence: any, file: string): string {
  const m = evidence.metadata;

  const common = {
    mechanism: m.mechanism,
    network: m.network,
    chain_id: m.chain_id,
  };

  const rows: any[] = [];

  rows.push({
    ...common,
    loai: 'trien_khai',
    buoc: 'deploy_verifier',
    gas_used: evidence.deploy_verifier.gas_used,
    ganache_gas_used: evidence.deploy_verifier.ganache_gas_used,
    delta_vs_ganache: evidence.deploy_verifier.delta_vs_ganache,
    block: evidence.deploy_verifier.block,
    status: evidence.deploy_verifier.status,
    tx_hash: evidence.deploy_verifier.hash,
    ghi_chu: `Halo2Verifier ${evidence.contracts.halo2_verifier}`,
  });

  rows.push({
    ...common,
    loai: 'trien_khai',
    buoc: 'deploy_pool',
    gas_used: evidence.deploy_pool.gas_used,
    ganache_gas_used: evidence.deploy_pool.ganache_gas_used,
    delta_vs_ganache: evidence.deploy_pool.delta_vs_ganache,
    block: evidence.deploy_pool.block,
    status: evidence.deploy_pool.status,
    tx_hash: evidence.deploy_pool.hash,
    ghi_chu: `ShieldedPool ${evidence.contracts.shielded_pool}`,
  });

  const u = evidence.update_root;

  rows.push({
    ...common,
    loai: 'duyet_root',
    buoc: 'updateRoot',
    gas_used: u.gas_used,
    ganache_gas_used: u.ganache_gas_used,
    delta_vs_ganache: u.delta_vs_ganache,
    block: u.block,
    status: u.status,
    tx_hash: u.hash,
    ghi_chu:
      `${u.commitments} commitment; calldata ${u.calldata.calldata_bytes} B;` +
      ` san EIP-7623 ${u.calldata.eip7623_floor_gas};` +
      ` gas bang san: ${u.gas_equals_eip7623_floor}`,
  });

  for (const r of evidence.withdrawals) {
    rows.push({
      ...common,
      loai: 'rut',
      buoc: 'verifyAndRecord',
      student_index: r.student_index,
      gas_used: r.verify_and_record.gas_used,
      ganache_gas_used: r.verify_and_record.ganache_gas_used,
      delta_vs_ganache: r.verify_and_record.delta_vs_ganache,
      thoi_gian_ms: r.verify_by_call_ms,
      block: r.verify_and_record.block,
      status: r.verify_and_record.status,
      tx_hash: r.verify_and_record.hash,
      ghi_chu:
        `vi nhan ${r.recipient}; vi da ton tai: ${r.recipient_existed_before};` +
        ` thoi_gian_ms la eth_call toi verifier (Ganache ${r.ganache_verify_onchain_ms} ms)`,
    });

    rows.push({
      ...common,
      loai: 'rut',
      buoc: 'settle',
      student_index: r.student_index,
      gas_used: r.settle.gas_used,
      ganache_gas_used: r.settle.ganache_gas_used,
      delta_vs_ganache: r.settle.delta_vs_ganache,
      block: r.settle.block,
      status: r.settle.status,
      tx_hash: r.settle.hash,
      ghi_chu: `nullifier danh dau da dung: ${r.nullifier_marked_used}`,
    });
  }

  const dl = evidence.nullifier_replay;

  rows.push({
    ...common,
    loai: 'dung_lai',
    buoc: 'verifyAndRecord_lai',
    student_index: dl.student_index,
    gas_used: dl.verify_and_record_again.gas_used,
    block: dl.verify_and_record_again.block,
    status: dl.verify_and_record_again.status,
    tx_hash: dl.verify_and_record_again.hash,
    ghi_chu: `PHAI bi tu choi: ${dl.verify_and_record_again.revert_reason || dl.verify_and_record_again.send_error}`,
  });

  rows.push({
    ...common,
    loai: 'dung_lai',
    buoc: 'settle_lai',
    student_index: dl.student_index,
    gas_used: dl.settle_again.gas_used,
    block: dl.settle_again.block,
    status: dl.settle_again.status,
    tx_hash: dl.settle_again.hash,
    ghi_chu: `PHAI bi tu choi: ${dl.settle_again.revert_reason || dl.settle_again.send_error}`,
  });

  for (const [name, passed] of Object.entries(evidence.level2_criteria)) {
    rows.push({
      ...common,
      loai: 'tieu_chi',
      buoc: name,
      ghi_chu: passed ? 'DAT' : 'KHONG DAT',
    });
  }

  const rb = evidence.root_rebuild_from_logs;

  rows.push({
    ...common,
    loai: 'tong_hop',
    buoc: 'level2_reached',
    ghi_chu:
      `${evidence.level2_reached};` +
      ` dung lai cay tu log: ${rb.commitments_in_log} commitment, khop root: ${rb.matches_current_root};` +
      ` nguon proof: ${evidence.metadata.proof_source};` +
      ` baseline_same_circuit: ${evidence.metadata.baseline_same_circuit}`,
  });

  fs.writeFileSync(file, COLUMNS.join(',') + '\n' + rows.map(row).join('\n') + '\n', 'utf8');

  return file;
}

function writeCsvFromJson(jsonPath: string): string {
  const evidence = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
  const file = jsonPath.replace(/\.json$/, '.csv');

  return writeCsv(evidence, file);
}

if (require.main === module) {
  const dd = process.argv[2];

  if (!dd) {
    console.error('can duong dan toi tep kiem_nghiem_*.json');
    process.exit(1);
  }

  console.log(writeCsvFromJson(path.resolve(dd)));
}

export { writeCsv, writeCsvFromJson };
