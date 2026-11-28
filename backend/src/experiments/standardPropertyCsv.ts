import fs from 'fs';
import path from 'path';

const PASS = 'pass';

const PARTIAL_PASS = 'partial';

const FAIL_BY_DESIGN = 'by_design_not_met';

const MEASURED_ELSEWHERE = 'not_measured_here';

const N_TOO_SMALL = 'n_too_small';

const OUT_OF_SCOPE = 'out_of_scope';

const TICK_YES = '✓';
const TICK_NO = '✗';

function isTick(value: unknown): boolean {
  return String(value ?? '')
    .trim()
    .startsWith(TICK_YES);
}

function tickOnly(value: unknown): string {
  const s = String(value ?? '').trim();

  if (s.startsWith(TICK_YES)) {
    return TICK_YES;
  }

  if (s.startsWith(TICK_NO)) {
    return TICK_NO;
  }

  return s;
}

function withdrawStats(artifact: any) {
  const events = artifact?.privacy?.inspectedPublicArtifact?.events;
  const list = Array.isArray(events) ? events : [];

  const withdraws = list.filter((e: any) => e?.event === 'Withdraw');
  const amountLevels = new Set<string>();
  const recipientAddress = new Set<string>();

  for (const e of withdraws) {
    const rv = e?.returnValues || {};
    amountLevels.add(String(rv.amount ?? ''));
    recipientAddress.add(String(rv.recipient ?? ''));
  }

  return {
    soLanRut: withdraws.length,
    soNguoiNhan: recipientAddress.size,
    mucTien: Array.from(amountLevels),
    mau: withdraws
      .slice(0, 3)
      .map((e: any) => {
        const rv = e?.returnValues || {};
        return String(rv.recipient ?? '').slice(0, 10) + '... = ' + String(rv.amount ?? '');
      })
      .join(' | '),
  };
}

function timingStats(artifact: any) {
  const events = artifact?.privacy?.inspectedPublicArtifact?.events;
  const list = Array.isArray(events) ? events : [];

  const blocks = list.filter((e: any) => e?.event === 'Withdraw').map((e: any) => Number(e?.blockNumber));

  const count = new Map<number, number>();

  for (const b of blocks) {
    count.set(b, (count.get(b) || 0) + 1);
  }

  let monotonic = true;

  for (let i = 1; i < blocks.length; i += 1) {
    if (Number(blocks[i]) < Number(blocks[i - 1])) {
      monotonic = false;
    }
  }

  return {
    soLanRut: blocks.length,
    soBlockRieng: count.size,
    nhieuNhatMoiBlock: count.size === 0 ? 0 : Math.max(...Array.from(count.values())),
    donDieu: monotonic,
  };
}

function csvCell(value: unknown): string {
  const text = String(value ?? '')
    .replace(/\r?\n/g, ' ')
    .trim();

  return /[",;]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function csvTable(header: string[], rows: string[][]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

const CC = 'ISO/IEC 15408-2 (Common Criteria) CC:2022 Release 1';
const CC_REF = 'commoncriteriaportal.org, 297-page PDF';

const NIST = 'NIST IR 8202 - Blockchain Technology Overview';
const NIST_REF = 'DOI 10.6028/NIST.IR.8202';

const RFC = 'RFC 6973 - Privacy Considerations for Internet Protocols';
const RFC_REF = 'DOI 10.17487/RFC6973';

const VERBATIM = 'verbatim';

const HEADER = [
  'branch',
  'run_at',
  'git_commit',
  'chain_id',
  'condition',
  'condition_name',
  'standard_id',
  'standard_ref',
  'standard_clause',
  'standard_quote',
  'quote_status',
  'verdict',
  'evidence_name',
  'value',
  'meaning',
];

type Row = {
  dieuKien: string;
  ten: string;
  chuan: string;
  chuanRef: string;
  muc: string;
  trichDan: string;
  trangThaiTrich: string;
  ketLuan: string;
  bangChung: [string, unknown, string][];
};

function countCellsWithReason(criteria: any): { coLyDo: number; tong: number; viDu: string } {
  let hasReason = 0;
  let total = 0;
  let example = '';

  for (const key of Object.keys(criteria || {})) {
    const evidence = criteria[key]?.evidence || {};

    for (const name of Object.keys(evidence)) {
      const value = String(evidence[name] ?? '');
      total += 1;

      if (value.startsWith(TICK_YES) || value.startsWith('✗')) {
        hasReason += 1;

        if (!example) {
          example = name + ' = ' + value;
        }
      }
    }
  }

  return { coLyDo: hasReason, tong: total, viDu: example };
}

function countOnChainCommitments(artifact: any): number | null {
  const events = artifact?.withdrawal?.events || [];

  for (const e of events) {
    if (e?.event === 'CommitmentsPublished') {
      const arr = e?.returnValues?.commitments;

      if (Array.isArray(arr)) {
        return arr.length;
      }
    }
  }

  return null;
}

function withdrawEventFields(artifact: any): string {
  const events = artifact?.withdrawal?.events || [];

  for (const e of events) {
    if (e?.event === 'Withdraw') {
      return Object.keys(e?.returnValues || {})
        .filter((k) => !/^\d+$/.test(k) && k !== '__length__')
        .join(' | ');
    }
  }

  return '(khong tim thay su kien Withdraw)';
}

function getRootRebuildCheck(artifact: any) {
  const seen = artifact?.rootRebuildCheck_M4;

  if (seen && seen.rebuiltRoot) {
    return {
      leafCount: Number(seen.leafCount || 0),
      rebuiltRoot: String(seen.rebuiltRoot),
      onChainRoot: String(seen.onChainRoot || ''),
      matches: seen.rebuiltRootMatchesOnChain === true,
      nguon: 'runner, in this run',
    };
  }

  const surface = artifact?.privacy?.inspectedPublicArtifact;
  const events = Array.isArray(surface?.events) ? surface.events : [];

  const published = events.filter((e: any) => e?.event === 'CommitmentsPublished');

  if (published.length === 0) {
    return null;
  }

  const commitmentList = ((published[0]?.returnValues || {}).commitments || []).map((x: any) => String(x));

  if (commitmentList.length === 0) {
    return null;
  }

  try {
    const { spawnSync } = require('child_process');

    const root = path.resolve(__dirname, '../../..');
    const binary = path.join(root, 'target', 'release', process.platform === 'win32' ? 'prover.exe' : 'prover');

    if (!fs.existsSync(binary)) {
      return null;
    }

    const rootResult = spawnSync(binary, ['root'], {
      cwd: path.join(root, 'backend'),
      input: JSON.stringify({ commitments: commitmentList }),
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
    });

    if (rootResult.status !== 0) {
      return null;
    }

    const row = String(rootResult.stdout || '')
      .split(/\r?\n/)
      .map((x: string) => x.trim())
      .filter(Boolean);

    let output: any = null;

    for (let i = row.length - 1; i >= 0; i -= 1) {
      try {
        output = JSON.parse(String(row[i]));
        break;
      } catch (_) {}
    }

    if (!output || !output.root) {
      return null;
    }

    const onChain = String(surface?.contractState?.currentRoot || '').toLowerCase();

    return {
      leafCount: commitmentList.length,
      rebuiltRoot: String(output.root),
      onChainRoot: String(surface?.contractState?.currentRoot || ''),
      matches: String(output.root).toLowerCase() === onChain,
      nguon: 'rebuilt here from the saved event log',
    };
  } catch (_) {
    return null;
  }
}

function buildTableA(artifact: any): Row[] {
  const c = artifact?.qualitativeCriteria_2_1_3 || {};
  const e2a = c['2a_state_readable']?.evidence || {};
  const e2b = c['2b_state_verifiable']?.evidence || {};
  const count = countCellsWithReason(c);
  const commitmentCount = countOnChainCommitments(artifact);

  const m3Passed = isTick(e2b.proofVerifiedOnChain);
  const reused = getRootRebuildCheck(artifact);

  const m4Passed = isTick(e2b.commitmentPublishedOnChain) && reused?.matches === true;

  return [
    {
      dieuKien: 'M1',
      ten: 'State readability',
      chuan: CC,
      chuanRef: CC_REF,
      muc: 'Sect. 8.5.8, FAU_SAR.1.1 (Audit review)',
      trichDan: 'provide ... the capability to read ... from the audit data',
      trangThaiTrich: VERBATIM,
      ketLuan: c['2a_state_readable']?.verdict === PASS ? PASS : PARTIAL_PASS,
      bangChung: [
        ['currentRoot', e2a.currentRoot, 'root hien tai doc thang tu contract'],
        ['validRoot', tickOnly(e2a.validRoot), 'contract tu xac nhan root nay da duoc duyet'],
        ['usedNullifier', tickOnly(e2a.usedNullifier), 'contract tu bao nullifier nay da tieu'],
        ['contractEvents', e2a.contractEvents, 'chuoi su kien nguoi ngoai doc duoc'],
        ['transactionHash', e2a.transactionHash, 'giao dich rut - tra nguoc duoc tren explorer'],
      ],
    },
    {
      dieuKien: 'M2',
      ten: 'Interpretable presentation',
      chuan: CC,
      chuanRef: CC_REF,
      muc: 'Sect. 8.5.8, FAU_SAR.1.2 (Audit review)',
      trichDan: 'provide the audit data in a manner suitable for the user to' + ' interpret the information',
      trangThaiTrich: VERBATIM,
      ketLuan: count.coLyDo > 0 ? PASS : PARTIAL_PASS,
      bangChung: [
        [
          'evidenceCellsWithReason',
          count.coLyDo + ' / ' + count.tong,
          'so o bang chung ghi dang dau tick KEM LY DO, khong phai true/false tran',
        ],
        ['example', count.viDu, 'mot o lam vi du - doc la hieu, khong phai tra bang'],
      ],
    },
    {
      dieuKien: 'M3',
      ten: 'No trusted third party',
      chuan: NIST,
      chuanRef: NIST_REF,
      muc: 'Sect. 4 (Consensus Models), p. 18',
      trichDan:
        'there is no need to have a trusted third party provide the' +
        ' state of the system - every user within the system can verify' +
        " the system's integrity",
      trangThaiTrich: VERBATIM,
      ketLuan: m3Passed ? PASS : FAIL_BY_DESIGN,
      bangChung: [
        [
          'proofVerifiedOnChain',
          tickOnly(e2b.proofVerifiedOnChain),
          'hop dong co tu kiem proof khong - doc tu ABI ham withdraw',
        ],
        ['verifiedBy', e2b.verifiedBy, 'ai la ben thuc su kiem proof'],
        [
          'verifiableAxesPassed',
          e2b.verifiableAxesPassed,
          'so truc kiem chung dat: A = proof kiem lai duoc, B = root dung lai duoc',
        ],
      ],
    },
    {
      dieuKien: 'M4',
      ten: 'Independent state agreement',
      chuan: NIST,
      chuanRef: NIST_REF,
      muc: 'Sect. 4 (Consensus Models), p. 18',
      trichDan:
        'By combining the initial state and the ability to verify every' +
        ' block since then, users can independently agree on the current' +
        ' state of the blockchain',
      trangThaiTrich: VERBATIM,
      ketLuan: m4Passed ? PASS : PARTIAL_PASS,
      bangChung: [
        ['commitmentPublishedOnChain', tickOnly(e2b.commitmentPublishedOnChain), 'tap commitment co len chuoi khong'],
        [
          'rootRebuiltFromChainData',
          reused ? (reused.matches ? TICK_YES : TICK_NO) : '(luot nay khong dung lai)',
          'DA dung lai cay tu commitment tren chuoi va so voi `currentRoot`' +
            ' - khong phai chi do ten tham so trong ABI',
        ],
        [
          'rebuiltRoot',
          reused ? reused.rebuiltRoot : '(khong co)',
          'goc bam lai tu ' + String(reused?.leafCount ?? 0) + ' commitment, bang mode `root` cua prover',
        ],
        [
          'rebuildMeasuredBy',
          reused ? reused.nguon : '(khong co)',
          'runner tu do luc chay, hay dung lai tu log da luu',
        ],
        ['rootPublishingEvents', e2b.rootPublishingEvents, 'su kien nao mang du lieu de dung lai cay'],
        [
          'commitmentsInPublishedRoot',
          commitmentCount === null ? '(khong co su kien CommitmentsPublished)' : commitmentCount,
          'so la trong root - DEM TU SU KIEN tren chuoi, khong lay tu bao cao cua runner',
        ],
        ['currentRoot', e2a.currentRoot, 'root de doi chieu sau khi dung lai cay tu tap commitment tren'],
      ],
    },
  ];
}

function buildTableB(artifact: any): Row[] {
  const c = artifact?.qualitativeCriteria_2_1_3 || {};
  const c4 = c['4_private_witness'] || {};
  const e4 = c4.evidence || {};
  const audit = artifact?.publicSurfaceAudit_K7 || {};
  const commitmentCount = countOnChainCommitments(artifact);
  const wd = withdrawStats(artifact);
  const runnerChannels = artifact?.linkabilityChannels_R4;
  const timing = timingStats(artifact);

  const walletNotReused = wd.soLanRut > 0 && wd.soNguoiNhan === wd.soLanRut;
  const withdrawFields = withdrawEventFields(artifact);

  const denomRaw = artifact?.privacy?.inspectedPublicArtifact?.contractState?.denomination;
  const denom = denomRaw === undefined || denomRaw === null ? null : String(denomRaw);
  const denominationEnforced = denom !== null && denom !== '0';

  const order = artifact?.withdrawOrderChannel_R4;
  const rowOrderChannel = Boolean(order && order.verdict === PASS);

  const measuredOrder = Boolean(order && Number(order.withdrawalsCompared ?? 0) >= 2);

  const r1Verdict =
    commitmentCount === null
      ? MEASURED_ELSEWHERE
      : commitmentCount <= 1
        ? N_TOO_SMALL
        : denominationEnforced
          ? PASS
          : PARTIAL_PASS;

  return [
    {
      dieuKien: 'R1',
      ten: 'Anonymity set',
      chuan: RFC,
      chuanRef: RFC_REF,
      muc: 'Sect. 3.3 (Terminology), definition of "Anonymity set"',
      trichDan:
        'A set of individuals that have the same attributes, making them' +
        ' indistinguishable from each other from the perspective of a' +
        ' particular attacker or observer',
      trangThaiTrich: VERBATIM,
      ketLuan: r1Verdict,
      bangChung: [
        [
          'anonymitySetFromChain',
          commitmentCount === null ? '(khong do duoc)' : commitmentCount,
          'so la trong root da cong bo = CAN TREN cua tap an danh, dem tu su kien chu khong tu runner',
        ],
        ['withdrawEventsObserved', wd.soLanRut, 'so su kien Withdraw dem duoc tren chuoi'],
        ['distinctRecipients', wd.soNguoiNhan, 'so dia chi nhan KHAC NHAU trong so su kien do'],
        [
          'distinctAmounts',
          wd.mucTien.length + ' (' + wd.mucTien.join(' | ') + ')',
          'so MUC TIEN khac nhau. Bang 1 nghia la so tien khong phan biet duoc ai voi ai',
        ],
        ['withdrawSample', wd.mau, 'ba su kien dau: dia chi nhan = so tien. Doi chieu tay duoc'],
        [
          'denominationFromContract',
          denom === null ? '(luot chay nay khong ghi lai)' : denom,
          'muc tien hop dong bat buoc, doc NGUOC tu ham `denomination()`.' +
            ' Khac 0 nghia la hop dong TU CHOI moi lan nop sai muc',
        ],
      ],
    },
    {
      dieuKien: 'R2',
      ten: 'An danh - do ti le anh xa dung sinh vien <-> lan rut',
      chuan: RFC,
      chuanRef: RFC_REF,
      muc: 'muc 3.3 (Terminology), dinh nghia "Anonymity"',
      trichDan: '',
      trangThaiTrich: OUT_OF_SCOPE,
      ketLuan: OUT_OF_SCOPE,
      bangChung: [
        [
          'reason',
          'trung noi dung voi R1 - ca hai cung tra loi "co chi duoc ai khong",' +
            ' nhung R2 dua tren 3 mau con R1 dua tren co tap 500, tat dinh',
          'da bo khoi pham vi bai 2026-09-05',
        ],
        [
          'scopeNote',
          'bo dieu kien rieng tu chot lai con BON: R1 R4 R6 R7',
          'KHONG phai viec dang cho lam - dung doc o trong nhu la thieu sot',
        ],
      ],
    },
    {
      dieuKien: 'R3',
      ten: 'Khong lien ket duoc - VE XAC SUAT',
      chuan: RFC,
      chuanRef: RFC_REF,
      muc: 'muc 3.3 (Terminology), dinh nghia "Unlinkability"',
      trichDan:
        'Within a particular set of information, the inability of an' +
        ' observer or attacker to distinguish whether two items of interest' +
        ' are related or not (with a high enough degree of probability to be' +
        ' useful to the observer or attacker)',
      trangThaiTrich: VERBATIM,
      ketLuan: OUT_OF_SCOPE,
      bangChung: [
        [
          'reason',
          'chua chot duoc nguong tham chieu p0; va o n = 500 can 1 497 mau,' +
            ' nhieu hon so sinh vien co trong pool nen khong thuc hien duoc',
          'da bo khoi pham vi bai 2026-09-05',
        ],
        ['scopeNote', 'cam viet bat ky cau nao co chu "voi xac suat" ve unlinkability', 'xem muc Gioi han trong bai'],
      ],
    },
    {
      dieuKien: 'R4',
      ten: 'Unlinkability (FPR_UNL.1) - four channels: amount, wallet, payout order, block position',
      chuan: CC,
      chuanRef: CC_REF,
      muc: 'Sect. 14.4.5, NOTE under FPR_UNL.1.1 (Unlinkability)',
      trichDan:
        'This SFR intends to look at a chain of interlinked operations by' +
        ' multiple entities. This chain can be subsumed as a transaction',
      trangThaiTrich: VERBATIM,
      ketLuan:
        denominationEnforced && rowOrderChannel && walletNotReused ? PASS : measuredOrder ? PARTIAL_PASS : N_TOO_SMALL,
      bangChung: [
        [
          'denominationFromContract',
          denom === null ? '(luot chay nay khong ghi lai)' : denom,
          'kenh 1 - so tien. Hop dong bat buoc dung muc nay, doc nguoc bang `denomination()`',
        ],
        [
          'distinctAmounts',
          wd.mucTien.length + ' (' + wd.mucTien.join(' | ') + ')',
          'kenh 1 - so muc tien khac nhau tren chuoi. Bang 1 la kenh nay khong con phan biet duoc ai',
        ],
        [
          'measuredBy',
          runnerChannels ? 'runner, in this run' : 're-derived from the saved event log',
          'nguon cua ba o duoi: runner tu do luc chay, hay suy lai tu log da luu',
        ],
        [
          'walletReuseObserved',
          runnerChannels ? runnerChannels.walletReuseObserved : wd.soLanRut - wd.soNguoiNhan,
          'kenh 2 - so lan MOT dia chi nhan tien hai lan tro len.' +
            ' Bang 0 la khong ghep duoc hai lan rut qua vi.' +
            ' Chan o tang CSDL bang A21, kiem boi poolAndWalletConstraints.test.ts',
        ],
        [
          'shuffleSeed',
          order ? order.shuffleSeed : '(khong co)',
          'kenh 3 - hat giong xao tron. Ghi lai de luot chay LAP LAI duoc',
        ],
        [
          'withdrawalsCompared',
          order ? order.withdrawalsCompared : 0,
          'kenh 3 - so lan rut duoc doi chieu vi tri nop don voi vi tri tren chuoi',
        ],
        [
          'matchingPositions',
          order ? order.matchingPositions : '(khong do duoc)',
          'kenh 3 - so vi tri TRUNG nhau. Bang so lan rut la lo nguyen thu tu',
        ],
        [
          'expectedIfRandom',
          order ? order.expectedIfRandom : '(khong do duoc)',
          'kenh 3 - ky vong ly thuyet neu thu tu la ngau nhien: diem bat dong cua hoan vi ngau nhien = 1',
        ],
        [
          'orderSample',
          (order?.sample || [])
            .slice(0, 3)
            .map((x: any) => String(x.studentId) + ': ' + String(x.viTriNop) + ' -> ' + String(x.viTriChuoi))
            .join(' | '),
          'kenh 3 - ba dong dau: ma sinh vien, vi tri nop don, vi tri tren chuoi',
        ],
        [
          'chainCrossCheckAgrees',
          order?.crossCheckFromChain
            ? order.crossCheckFromChain.agreesWithRunnerBookkeeping
              ? TICK_YES
              : TICK_NO
            : '(luot nay khong co doi chung)',
          'kenh 3 - dem LAI `matchingPositions` tu su kien tren chuoi.' +
            ' ✓ nghia la so sach runner khop chuoi;' +
            ' ✗ la phat hien that, phai dieu tra',
        ],
        [
          'maxWithdrawalsPerBlock',
          runnerChannels
            ? runnerChannels.maxWithdrawalsPerBlock
            : timing.soLanRut === 0
              ? '(khong do duoc)'
              : timing.nhieuNhatMoiBlock,
          'kenh 4 - nhieu nhat bao nhieu lan rut trong CUNG mot block.' +
            ' Bang 1 la truong hop LO NHIEU NHAT cua kenh nay',
        ],
        [
          'distinctBlocks',
          runnerChannels
            ? runnerChannels.distinctBlocks + ' / ' + runnerChannels.withdrawEventsObserved
            : timing.soLanRut === 0
              ? '(khong do duoc)'
              : timing.soBlockRieng + ' / ' + timing.soLanRut,
          'kenh 4 - so block rieng biet tren so lan rut',
        ],
        [
          'blockOrderMatchesChainOrder',
          runnerChannels
            ? runnerChannels.blockOrderMatchesChainOrder
              ? TICK_YES
              : TICK_NO
            : timing.soLanRut === 0
              ? '(khong do duoc)'
              : timing.donDieu
                ? TICK_YES
                : TICK_NO,
          'kenh 4 - thu tu block co don dieu theo thu tu giao dich khong.' +
            ' Dung nghia la VI TRI BLOCK khong mang them thong tin nao ngoai thu tu.' +
            ' KHONG phai phep do thoi gian dong ho: artifact khong luu timestamp,' +
            ' va tren chuoi thu nghiem timestamp chi phan anh toc do vong lap runner',
        ],
      ],
    },
    {
      dieuKien: 'R5',
      ten: 'Chong cau ket giua nhung nguoi dung',
      chuan: CC,
      chuanRef: CC_REF,
      muc: 'Annex I.4.2.2, EXAMPLE 1 (rang buoc phu cua FPR_UNL.1)',
      trichDan:
        '...the TSF must not only provide protection against each' +
        ' individual user or subject but must protect with respect to' +
        ' cooperating users and/or subjects',
      trangThaiTrich: VERBATIM,
      ketLuan: OUT_OF_SCOPE,
      bangChung: [
        [
          'reason',
          'la EXAMPLE trong phu luc CC, khong phai yeu cau chinh; va voi' +
            ' 3 nguoi rut thi tap chi co tu 500 xuong 498 - gan nhu vo nghia',
          'da bo khoi pham vi bai 2026-09-05',
        ],
        ['scopeNote', 'kenh cau ket cua R4 cung bo theo - hai thu la CUNG MOT phep do', 'xem muc Gioi han trong bai'],
      ],
    },
    {
      dieuKien: 'R6',
      ten: 'Anonymity of student identity (FPR_ANO.1)',
      chuan: CC,
      chuanRef: CC_REF,
      muc: 'Sect. 14.2.5 FPR_ANO.1; family behaviour in Sect. 14.2.1',
      trichDan: 'anonymity ... is not intended to protect the subject identity',
      trangThaiTrich: VERBATIM,
      ketLuan: audit.allClean === true ? PASS : PARTIAL_PASS,
      bangChung: [
        ['studentsAudited', audit.studentsAudited, 'so sinh vien duoc soi bang chung'],
        ['studentsLeaked', audit.studentsLeaked, 'so sinh vien bi lo dinh danh tren be mat cong khai'],
        ['totalEncodingsChecked', audit.totalEncodingsChecked, 'so cach ma hoa da thu cho moi gia tri bi mat'],
        ['student_id_traces', e4.student_id_traces, 'vet cua ma sinh vien tren be mat cong khai - rong la dat'],
        ['publicSurfacesAudited', e4.publicSurfacesAudited, 'nhung be mat da soi'],
        [
          'surfaceSizeChars',
          artifact?.privacy?.coverage?.serializedBytes ?? '(khong ghi lai)',
          'co be mat cong khai da soi, tinh bang ky tu',
        ],
        [
          'minimumSearchableLength',
          artifact?.privacy?.coverage?.minimumSearchableLength ?? '(khong ghi lai)',
          'do dai chuoi hex ngan nhat con dam bao do duoc, TINH TU co be mat tren',
        ],
        [
          'expectedFalseMatchRate',
          artifact?.privacy?.coverage?.expectedFalseMatchRate ?? '(khong ghi lai)',
          'ti le trung ngau nhien ky vong o nguong do dai tren - de biet 0 ro ri co nghia',
        ],
      ],
    },
    {
      dieuKien: 'R7',
      ten: 'Unobservability (FPR_UNO.1)',
      chuan: CC,
      chuanRef: CC_REF,
      muc: 'Sect. 14.5.9 FPR_UNO.1.1; family behaviour in Sect. 14.5.1',
      trichDan:
        '...without others, especially third parties, being able to' +
        ' observe that the resource or service is being used',
      trangThaiTrich: VERBATIM,
      ketLuan: FAIL_BY_DESIGN,
      bangChung: [
        ['withdrawEventFields', withdrawFields, 'su kien Withdraw phat cong khai nhung truong nay'],
        ['withdrawEventsObserved', wd.soLanRut, 'so lan rut nguoi ngoai DEM DUOC - dung bang so lan that su xay ra'],
        ['distinctRecipients', wd.soNguoiNhan, 'so dia chi nhan hien ro. Dia chi la cong khai theo thiet ke'],
      ],
    },
  ];
}

function notMeasured(value: unknown): boolean {
  return /^(NGOAI PHAM VI|CHUA DO)\b/.test(String(value ?? '').trim());
}

function buildCsv(branch: string, artifact: any, csvRows: Row[]): string {
  const meta = artifact?.metadata || {};
  const rows: string[][] = [];

  for (const d of csvRows) {
    if (d.ketLuan === OUT_OF_SCOPE) {
      continue;
    }

    for (const [name, value, meaning] of d.bangChung) {
      if (notMeasured(value)) {
        continue;
      }

      if (!Array.isArray(value) && String(value ?? '').trim() === '') {
        continue;
      }

      rows.push([
        branch,
        String(meta.finishedAt ?? meta.startedAt ?? ''),
        String(meta.gitCommit ?? ''),
        String(meta.chainId ?? ''),
        d.dieuKien,
        d.ten,
        d.chuan,
        d.chuanRef,
        d.muc,
        d.trichDan,
        d.trangThaiTrich,
        d.ketLuan,
        name,
        Array.isArray(value) ? (value.length === 0 ? '(empty)' : value.join(' | ')) : String(value ?? ''),
        meaning,
      ]);
    }
  }

  return csvTable(HEADER, rows);
}

function buildStandardPropertyCsvs(branch: string, artifact: any) {
  return {
    transparency: buildCsv(branch, artifact, buildTableA(artifact)),
    privacy: buildCsv(branch, artifact, buildTableB(artifact)),
  };
}

function writeStandardPropertyCsvs(branch: string, jsonPath: string) {
  const artifact = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));

  const csvs = buildStandardPropertyCsvs(branch, artifact);
  const base = jsonPath.replace(/\.json$/, '');

  const BOM = '﻿';

  const paths = {
    transparency: base + '-A-minhbach.csv',
    privacy: base + '-B-riengtu.csv',
  };

  fs.writeFileSync(paths.transparency, BOM + csvs.transparency, 'utf8');
  fs.writeFileSync(paths.privacy, BOM + csvs.privacy, 'utf8');

  return paths;
}

if (require.main === module) {
  const jsonPath = process.argv[2];
  const branch = process.argv[3] || 'off-chain (ADV)';

  if (!jsonPath) {
    console.error(
      'Dung: npx ts-node src/experiments/standardPropertyCsv.ts' + ' <duong-dan-qualitative-*.json> [nhan-nhanh]',
    );
    process.exitCode = 1;
  } else {
    const paths = writeStandardPropertyCsvs(branch, path.resolve(jsonPath));

    console.log(JSON.stringify(paths, null, 2));
  }
}

export { buildStandardPropertyCsvs, writeStandardPropertyCsvs };
