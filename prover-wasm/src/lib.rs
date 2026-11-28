use halo2_base::halo2_proofs::{
    halo2curves::bn256::{Bn256, Fr, G1Affine},
    plonk::{create_proof, keygen_pk, keygen_vk},
    poly::kzg::{commitment::KZGCommitmentScheme, multiopen::ProverSHPLONK},
    transcript::TranscriptWriterBuffer,
};
use rand::{rngs::StdRng, SeedableRng};
use serde::Serialize;
use snark_verifier::loader::evm::encode_calldata;
use snark_verifier::system::halo2::transcript::evm::EvmTranscript;
use wasm_bindgen::prelude::*;

use circuits::commitment::native_pk;
use prover::field::{field_to_hex, random_field};
use prover::flow_inputs::build_inputs_from_json;
use prover::generate_proof::read_params;
use prover::field::hex_to_field;
use prover::recipient_inputs::{build_disbursement_from_json, recipient_commitment, recipient_keys, transfer_fingerprint};

#[derive(Serialize)]
pub struct WasmProofOutput {
    pub proof: String,
    pub calldata: String,
    pub root: String,
    pub nullifier: String,
    pub amount: String,
    pub recipient: String,
    pub proof_bytes: usize,
    pub calldata_bytes: usize,
    pub tree_and_witness_ms: f64,
    pub setup_ms: f64,
    pub prove_ms: f64,
}

#[cfg(target_arch = "wasm32")]
fn now_ms() -> f64 {
    let performance = js_sys::Reflect::get(&js_sys::global(), &JsValue::from_str("performance"))
        .expect("globalThis.performance is missing");

    let now = js_sys::Reflect::get(&performance, &JsValue::from_str("now")).expect("performance.now is missing");

    js_sys::Function::from(now)
        .call0(&performance)
        .expect("performance.now() failed")
        .as_f64()
        .expect("performance.now() did not return a number")
}

#[cfg(not(target_arch = "wasm32"))]
fn now_ms() -> f64 {
    use std::sync::OnceLock;
    use std::time::Instant;

    static STARTED: OnceLock<Instant> = OnceLock::new();

    STARTED.get_or_init(Instant::now).elapsed().as_secs_f64() * 1000.0
}

fn word_hex(calldata: &[u8], index: usize) -> String {
    format!("0x{}", hex::encode(&calldata[index * 32..(index + 1) * 32]))
}

pub fn prove_withdrawal_core(input_json: &str, params_bytes: &[u8]) -> Result<WasmProofOutput, String> {
    let started_tree = now_ms();

    let circuit_data = build_inputs_from_json(input_json);
    let builder = circuit_data.create_builder();

    let instances: Vec<Vec<Fr>> = builder
        .assigned_instances
        .iter()
        .map(|column| column.iter().map(|assigned| *assigned.value()).collect())
        .collect();

    let tree_and_witness_ms = now_ms() - started_tree;

    let started_setup = now_ms();

    let params = read_params(params_bytes)?;

    let vk = keygen_vk(&params, &builder).map_err(|error| format!("keygen_vk failed: {error:?}"))?;

    let pk = keygen_pk(&params, vk, &builder).map_err(|error| format!("keygen_pk failed: {error:?}"))?;

    let setup_ms = now_ms() - started_setup;

    let started_prove = now_ms();

    let instance_slices: Vec<&[Fr]> = instances.iter().map(|column| column.as_slice()).collect();

    let mut transcript = TranscriptWriterBuffer::<_, G1Affine, _>::init(Vec::new());

    create_proof::<KZGCommitmentScheme<Bn256>, ProverSHPLONK<'_, Bn256>, _, _, EvmTranscript<_, _, _, _>, _>(
        &params,
        &pk,
        &[builder],
        &[instance_slices.as_slice()],
        StdRng::from_entropy(),
        &mut transcript,
    )
    .map_err(|error| format!("create_proof failed: {error:?}"))?;

    let proof = transcript.finalize();

    let prove_ms = now_ms() - started_prove;

    let calldata = encode_calldata(&instances, &proof);

    if calldata.len() < 128 {
        return Err("Calldata does not contain root, nullifier, amount and recipient".to_string());
    }

    Ok(WasmProofOutput {
        proof: format!("0x{}", hex::encode(&proof)),
        calldata: format!("0x{}", hex::encode(&calldata)),
        root: word_hex(&calldata, 0),
        nullifier: word_hex(&calldata, 1),
        amount: word_hex(&calldata, 2),
        recipient: word_hex(&calldata, 3),
        proof_bytes: proof.len(),
        calldata_bytes: calldata.len(),
        tree_and_witness_ms,
        setup_ms,
        prove_ms,
    })
}

#[wasm_bindgen]
pub fn prove_withdrawal(input_json: &str, params_bytes: &[u8]) -> Result<String, JsValue> {
    let output = prove_withdrawal_core(input_json, params_bytes).map_err(|error| JsValue::from_str(&error))?;

    serde_json::to_string(&output).map_err(|error| JsValue::from_str(&error.to_string()))
}

#[wasm_bindgen]
pub fn sample_spending_key() -> String {
    field_to_hex(random_field())
}

pub fn spending_public_key_core(sk_hex: &str) -> Result<String, String> {
    use halo2_base::halo2_proofs::halo2curves::ff::PrimeField;

    let digits = sk_hex.strip_prefix("0x").ok_or_else(|| "sk must be a 0x-prefixed 32-byte hex word".to_string())?;
    let mut bytes = hex::decode(digits).map_err(|_| "sk must be a 0x-prefixed 32-byte hex word".to_string())?;

    if bytes.len() != 32 {
        return Err("sk must be a 0x-prefixed 32-byte hex word".to_string());
    }

    bytes.reverse();
    let mut repr = <Fr as PrimeField>::Repr::default();
    repr.as_mut().copy_from_slice(&bytes);

    let sk =
        Option::<Fr>::from(Fr::from_repr(repr)).ok_or_else(|| "sk is not a field element (value >= r)".to_string())?;

    if sk == Fr::zero() {
        return Err("sk = 0 is rejected (degenerate key, Zcash spec 4.2.2)".to_string());
    }

    Ok(field_to_hex(native_pk(sk)))
}

#[wasm_bindgen]
pub fn spending_public_key(sk_hex: &str) -> Result<String, JsValue> {
    spending_public_key_core(sk_hex).map_err(|error| JsValue::from_str(&error))
}

#[derive(Serialize)]
pub struct WasmDisbursementOutput {
    pub proof: String,
    pub calldata: String,
    pub root: String,
    pub nf: String,
    pub amount: String,
    pub epoch: String,
    pub org: String,
    pub proof_bytes: usize,
    pub calldata_bytes: usize,
    pub setup_ms: f64,
    pub prove_ms: f64,
}

pub fn prove_disbursement_core(input_json: &str, params_bytes: &[u8]) -> Result<WasmDisbursementOutput, String> {
    let builder = build_disbursement_from_json(input_json).create_builder();
    let instances: Vec<Vec<Fr>> =
        builder.assigned_instances.iter().map(|column| column.iter().map(|cell| *cell.value()).collect()).collect();

    let started_setup = now_ms();
    let params = read_params(params_bytes)?;
    let vk = keygen_vk(&params, &builder).map_err(|error| format!("keygen_vk failed: {error:?}"))?;
    let pk = keygen_pk(&params, vk, &builder).map_err(|error| format!("keygen_pk failed: {error:?}"))?;
    let setup_ms = now_ms() - started_setup;

    let started_prove = now_ms();
    let instance_slices: Vec<&[Fr]> = instances.iter().map(|column| column.as_slice()).collect();
    let mut transcript = TranscriptWriterBuffer::<_, G1Affine, _>::init(Vec::new());

    create_proof::<KZGCommitmentScheme<Bn256>, ProverSHPLONK<'_, Bn256>, _, _, EvmTranscript<_, _, _, _>, _>(
        &params,
        &pk,
        &[builder],
        &[instance_slices.as_slice()],
        StdRng::from_entropy(),
        &mut transcript,
    )
    .map_err(|error| format!("create_proof failed: {error:?}"))?;

    let proof = transcript.finalize();
    let prove_ms = now_ms() - started_prove;
    let calldata = encode_calldata(&instances, &proof);

    Ok(WasmDisbursementOutput {
        proof: format!("0x{}", hex::encode(&proof)),
        calldata: format!("0x{}", hex::encode(&calldata)),
        root: word_hex(&calldata, 0),
        nf: word_hex(&calldata, 1),
        amount: word_hex(&calldata, 2),
        epoch: word_hex(&calldata, 3),
        org: word_hex(&calldata, 4),
        proof_bytes: proof.len(),
        calldata_bytes: calldata.len(),
        setup_ms,
        prove_ms,
    })
}

#[wasm_bindgen]
pub fn prove_disbursement(input_json: &str, params_bytes: &[u8]) -> Result<String, JsValue> {
    let output = prove_disbursement_core(input_json, params_bytes).map_err(|error| JsValue::from_str(&error))?;

    serde_json::to_string(&output).map_err(|error| JsValue::from_str(&error.to_string()))
}

pub fn recipient_public_key_core(sk_hex: &str) -> Result<String, String> {
    let digits = sk_hex.strip_prefix("0x").ok_or_else(|| "sk must be a 0x-prefixed 32-byte hex word".to_string())?;
    if digits.len() != 64 || !digits.chars().all(|character| character.is_ascii_hexdigit()) {
        return Err("sk must be a 0x-prefixed 32-byte hex word".to_string());
    }
    let (view, pk) = recipient_keys(hex_to_field(sk_hex))?;

    serde_json::to_string(&serde_json::json!({ "view": field_to_hex(view), "pk": field_to_hex(pk) }))
        .map_err(|error| error.to_string())
}

#[wasm_bindgen]
pub fn recipient_public_key(sk_hex: &str) -> Result<String, JsValue> {
    recipient_public_key_core(sk_hex).map_err(|error| JsValue::from_str(&error))
}

pub fn transfer_fingerprint_core(amount: &str, transaction_code: &str) -> Result<String, String> {
    if amount.is_empty() || amount.len() > 30 || !amount.chars().all(|character| character.is_ascii_digit()) {
        return Err("amount must be an unsigned decimal string".to_string());
    }
    let value = amount.bytes().fold(Fr::zero(), |total, digit| total * Fr::from(10) + Fr::from((digit - b'0') as u64));

    Ok(field_to_hex(transfer_fingerprint(value, transaction_code)?))
}

#[wasm_bindgen]
pub fn transfer_code_fingerprint(amount: &str, transaction_code: &str) -> Result<String, JsValue> {
    transfer_fingerprint_core(amount, transaction_code).map_err(|error| JsValue::from_str(&error))
}

pub fn recipient_leaf_core(pk_hex: &str, card: u64, amount: &str) -> Result<String, String> {
    let digits = pk_hex.strip_prefix("0x").ok_or_else(|| "pk must be a 0x-prefixed 32-byte hex word".to_string())?;
    if digits.len() != 64 || !digits.chars().all(|character| character.is_ascii_hexdigit()) {
        return Err("pk must be a 0x-prefixed 32-byte hex word".to_string());
    }
    if card == 0 {
        return Err("card must be positive".to_string());
    }
    if amount.is_empty() || amount.len() > 30 || !amount.chars().all(|character| character.is_ascii_digit()) {
        return Err("amount must be an unsigned decimal string".to_string());
    }
    let value = amount.bytes().fold(Fr::zero(), |total, digit| total * Fr::from(10) + Fr::from((digit - b'0') as u64));

    Ok(field_to_hex(recipient_commitment(hex_to_field(pk_hex), Fr::from(card), value)))
}

#[wasm_bindgen]
pub fn recipient_leaf(pk_hex: &str, card: u32, amount: &str) -> Result<String, JsValue> {
    recipient_leaf_core(pk_hex, card as u64, amount).map_err(|error| JsValue::from_str(&error))
}
