const { spawnSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const PROVER_EXE = path.join(REPO, "target", "release", "prover.exe");
const PROVER_DIR = path.join(REPO, "prover");
const CONTRACTS_DIR = path.join(REPO, "contracts");
const PARAMS_FILE = path.join(REPO, "shared", "kzg_bn254_13.srs");

const { prove_withdrawal } = require("../pkg/prover_wasm.js");

function runProver(mode, payload, cwd = PROVER_DIR) {
    const result = spawnSync(PROVER_EXE, [mode], {
        cwd,
        input: JSON.stringify(payload),
        encoding: "utf8",
    });

    if (result.status !== 0) {
        throw new Error(`prover ${mode} failed: ${result.stderr}`);
    }

    return JSON.parse(result.stdout.trim().split("\n").pop());
}

function runVerifierGate(calldata, label) {
    const fixturePath = path.join(os.tmpdir(), `onc_${label}_${process.pid}.json`);
    fs.writeFileSync(fixturePath, JSON.stringify({ calldata }));

    const result = spawnSync("npx hardhat test test/Halo2VerifierGate.js", {
        cwd: CONTRACTS_DIR,
        env: { ...process.env, ONC_PROOF_FIXTURE: fixturePath },
        encoding: "utf8",
        shell: true,
    });

    fs.unlinkSync(fixturePath);

    const output = `${result.stdout}\n${result.stderr}`;
    const count = (word) => Number((output.match(new RegExp(`(\\d+) ${word}`)) || [])[1] || 0);
    const gate = {
        passing: count("passing"),
        failing: count("failing"),
        pending: count("pending"),
    };
    gate.accepted = gate.passing === 5 && gate.failing === 0 && gate.pending === 0;

    return gate;
}

const note = {
    student_id: 24560001,
    amount: "100000000000000000",
    rho: "7",
};
const sk = "123";
const recipient = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";

const pk = String(runProver("pk", { ...note, sk }).pk);
const leaf = String(runProver("commitment", { ...note, pk }).commitment);
const root = String(runProver("root", { commitments: [leaf] }).root);

const input = {
    ...note,
    sk,
    merkle_index: 0,
    commitments: [leaf],
    expected_root: root,
    recipient,
};

const startedAll = performance.now();
const output = JSON.parse(prove_withdrawal(JSON.stringify(input), fs.readFileSync(PARAMS_FILE)));
const totalMs = performance.now() - startedAll;

console.log(`wasm proof_bytes       = ${output.proof_bytes}`);
console.log(`wasm calldata_bytes    = ${output.calldata_bytes}`);
console.log(`tree_and_witness_ms    = ${output.tree_and_witness_ms.toFixed(1)}`);
console.log(`setup_ms               = ${output.setup_ms.toFixed(1)}`);
console.log(`prove_ms               = ${output.prove_ms.toFixed(1)}`);
console.log(`total_ms (from JS)     = ${totalMs.toFixed(1)}`);
console.log(`root matches expected  = ${output.root.toLowerCase() === root.toLowerCase()}`);

const nativeDir = fs.mkdtempSync(path.join(os.tmpdir(), "onc_native_"));
const nativeOutput = runProver("prove", input, nativeDir);
fs.rmSync(nativeDir, { recursive: true, force: true });

const wasmGate = runVerifierGate(output.calldata, "wasm");
const nativeGate = runVerifierGate(nativeOutput.calldata, "native");

const show = (gate) => `${gate.passing} passing, ${gate.failing} failing, ${gate.pending} pending`;
console.log(`Halo2VerifierGate WASM   = ${show(wasmGate)}`);
console.log(`Halo2VerifierGate NATIVE = ${show(nativeGate)}`);

if (wasmGate.accepted) {
    console.log("WASM CHECK OK");
    process.exit(0);
}

if (nativeGate.accepted) {
    console.error("WASM CHECK FAILED — native proof is accepted, WASM proof is not");
    process.exit(1);
}

console.error(
    "WASM CHECK INCONCLUSIVE — native proof is ALSO rejected:"
    + " contracts/contracts/Halo2Verifier.sol does not match the current circuit"
);
process.exit(2);
