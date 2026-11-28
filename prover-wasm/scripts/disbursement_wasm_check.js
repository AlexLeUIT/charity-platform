const fs = require("fs");
const path = require("path");

const REPO = path.join(__dirname, "..", "..");
const FIXTURES = path.join(REPO, "contracts", "test", "fixtures");
const PARAMS_FILE = path.join(REPO, "shared", "kzg_bn254_13.srs");
const PACKAGE_DIR = process.env.WASM_PKG_DIR || path.join(__dirname, "..", "pkg");
const PUBLIC_INPUTS = ["root", "nf", "amount", "epoch", "org"];

const { prove_disbursement } = require(path.join(PACKAGE_DIR, "prover_wasm.js"));

const input = fs.readFileSync(path.join(FIXTURES, "disbursement_input.json"), "utf8");
const native = JSON.parse(fs.readFileSync(path.join(FIXTURES, "disbursement_proof.json"), "utf8"));
const output = JSON.parse(prove_disbursement(input, fs.readFileSync(PARAMS_FILE)));

const mismatched = PUBLIC_INPUTS.filter((name) => output[name] !== native[name]);
fs.writeFileSync(path.join(FIXTURES, "disbursement_proof_wasm.json"), JSON.stringify(output));

console.log(
    JSON.stringify({
        publicInputsMatchNative: mismatched.length === 0,
        mismatched,
        proofBytes: output.proof_bytes,
        calldataBytes: output.calldata_bytes,
        setupMs: Math.round(output.setup_ms),
        proveMs: Math.round(output.prove_ms),
    })
);

process.exit(mismatched.length === 0 ? 0 : 1);
