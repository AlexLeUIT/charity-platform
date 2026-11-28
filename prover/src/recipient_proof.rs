use std::time::Instant;

use circuits::{circuit::k, disbursement::DISBURSEMENT_INSTANCE_COUNT, slot::SLOT_INSTANCE_COUNT};
use ff_ce::hex;
use halo2_base::{
    gates::circuit::builder::BaseCircuitBuilder,
    halo2_proofs::{
        halo2curves::bn256::Fr,
        plonk::{keygen_pk, keygen_vk},
    },
};
use serde::Deserialize;
use serde_json::json;
use snark_verifier::loader::evm::encode_calldata;
use snark_verifier_sdk::evm::gen_evm_proof_shplonk;

use crate::{
    export_verifier::write_verifier,
    field::{decimal_input_to_field, decimal_or_hex_to_field, field_to_hex, random_field, DecimalInput},
    flow_inputs::{read_stdin, MERKLE_DEPTH},
    generate_proof::load_params,
    recipient_inputs::{
        build_disbursement_from_json, build_slot_from_json, disbursement_keygen_circuit, recipient_commitment,
        recipient_keys, slot_keygen_circuit, transfer_fingerprint, answer_tag, batch_root, evidence_hash,
    },
};

#[derive(Deserialize)]
struct RecipientKeysRequest {
    #[serde(default)]
    sk: Option<String>,
}

#[derive(Deserialize)]
struct RecipientCommitmentRequest {
    pk: String,
    card: DecimalInput,
    amount: DecimalInput,
}

#[derive(Deserialize)]
struct TransferFingerprintRequest {
    amount: DecimalInput,
    transaction_code: String,
}

#[derive(Deserialize)]
struct EvidenceHashRequest {
    evidence: String,
}

#[derive(Deserialize)]
struct BatchRootRequest {
    reference: String,
    amounts: Vec<DecimalInput>,
}

pub fn run_evidence_hash() {
    let request: EvidenceHashRequest = serde_json::from_str(&read_stdin()).expect("Invalid evidence hash JSON");
    let hash = evidence_hash(&request.evidence).unwrap_or_else(|error| panic!("{error}"));

    println!("{}", json!({ "evidence_hash": field_to_hex(hash) }));
}

pub fn run_batch_root() {
    let request: BatchRootRequest = serde_json::from_str(&read_stdin()).expect("Invalid batch root JSON");
    let amounts: Vec<_> = request.amounts.iter().map(decimal_input_to_field).collect();
    let root = batch_root(&request.reference, &amounts).unwrap_or_else(|error| panic!("{error}"));

    println!("{}", json!({ "batch_root": field_to_hex(root) }));
}

#[derive(Deserialize)]
struct AnswerTagRequest {
    contract: String,
    payout_id: u64,
    answer: String,
}

pub fn run_answer_tag() {
    let request: AnswerTagRequest = serde_json::from_str(&read_stdin()).expect("Invalid answer tag JSON");
    let tag =
        answer_tag(&request.contract, request.payout_id, &request.answer).unwrap_or_else(|error| panic!("{error}"));

    println!("{}", json!({ "tag": field_to_hex(tag) }));
}

pub fn run_recipient_keys() {
    let request: RecipientKeysRequest = serde_json::from_str(&read_stdin()).expect("Invalid recipient keys JSON");
    let sk = match &request.sk {
        Some(value) => decimal_or_hex_to_field(value, "sk"),
        None => random_field(),
    };
    let (view, pk) = recipient_keys(sk).unwrap_or_else(|error| panic!("{error}"));
    let mut output = json!({ "view": field_to_hex(view), "pk": field_to_hex(pk) });
    if request.sk.is_none() {
        output["sk"] = json!(field_to_hex(sk));
    }

    println!("{output}");
}

pub fn run_recipient_commitment() {
    let request: RecipientCommitmentRequest =
        serde_json::from_str(&read_stdin()).expect("Invalid recipient commitment JSON");
    let commitment = recipient_commitment(
        decimal_or_hex_to_field(&request.pk, "pk"),
        decimal_input_to_field(&request.card),
        decimal_input_to_field(&request.amount),
    );

    println!("{}", json!({ "commitment": field_to_hex(commitment) }));
}

pub fn run_transfer_fingerprint() {
    let request: TransferFingerprintRequest =
        serde_json::from_str(&read_stdin()).expect("Invalid transfer fingerprint JSON");
    let fingerprint = transfer_fingerprint(decimal_input_to_field(&request.amount), &request.transaction_code)
        .unwrap_or_else(|error| panic!("{error}"));

    println!("{}", json!({ "fingerprint": field_to_hex(fingerprint) }));
}

fn instance_values(builder: &BaseCircuitBuilder<Fr>) -> Vec<Vec<Fr>> {
    builder.assigned_instances.iter().map(|column| column.iter().map(|cell| *cell.value()).collect()).collect()
}

fn word(calldata: &[u8], index: usize) -> String {
    format!("0x{}", hex::encode(&calldata[index * 32..(index + 1) * 32]))
}

fn prove(builder: BaseCircuitBuilder<Fr>) -> (Vec<u8>, Vec<u8>) {
    let instances = instance_values(&builder);
    let params = load_params();
    let vk = keygen_vk(&params, &builder).expect("keygen_vk failed");
    let pk = keygen_pk(&params, vk, &builder).expect("keygen_pk failed");
    let proof = gen_evm_proof_shplonk(&params, &pk, builder, instances.clone());
    let calldata = encode_calldata(&instances, &proof);

    (proof, calldata)
}

pub fn run_prove_disbursement() {
    let circuit = build_disbursement_from_json(&read_stdin());
    let (proof, calldata) = prove(circuit.create_builder());

    println!(
        "{}",
        json!({
            "proof": format!("0x{}", hex::encode(&proof)),
            "calldata": format!("0x{}", hex::encode(&calldata)),
            "root": word(&calldata, 0),
            "nf": word(&calldata, 1),
            "amount": word(&calldata, 2),
            "epoch": word(&calldata, 3),
            "org": word(&calldata, 4),
            "proof_bytes": proof.len(),
            "calldata_bytes": calldata.len()
        })
    );
}

pub fn run_prove_slot() {
    let circuit = build_slot_from_json(&read_stdin());
    let (proof, calldata) = prove(circuit.create_builder());

    println!(
        "{}",
        json!({
            "proof": format!("0x{}", hex::encode(&proof)),
            "calldata": format!("0x{}", hex::encode(&calldata)),
            "root": word(&calldata, 0),
            "slot": word(&calldata, 1),
            "epoch": word(&calldata, 2),
            "proof_bytes": proof.len(),
            "calldata_bytes": calldata.len()
        })
    );
}

pub fn run_export_disbursement_verifier() {
    let params = load_params();
    let vk = keygen_vk(&params, &disbursement_keygen_circuit().create_builder()).expect("keygen_vk failed");
    let file = write_verifier(&params, &vk, vec![1; DISBURSEMENT_INSTANCE_COUNT], "DisbursementVerifier");

    println!("{}", json!({ "success": true, "file": file }));
}

pub fn run_export_slot_verifier() {
    let params = load_params();
    let vk = keygen_vk(&params, &slot_keygen_circuit().create_builder()).expect("keygen_vk failed");
    let file = write_verifier(&params, &vk, vec![1; SLOT_INSTANCE_COUNT], "SlotVerifier");

    println!("{}", json!({ "success": true, "file": file }));
}

pub fn run_check_k_disbursement() {
    let started = Instant::now();
    let builder = disbursement_keygen_circuit().create_builder();
    let params = load_params();

    if let Err(error) = keygen_vk(&params, &builder) {
        panic!("K = {} is too small for the disbursement circuit at merkle_depth = {}: {:?}", k(), MERKLE_DEPTH, error);
    }

    println!(
        "{}",
        json!({
            "k": k(),
            "merkle_depth": MERKLE_DEPTH,
            "ok": true,
            "num_advice": builder.config_params.num_advice_per_phase,
            "check_ms": started.elapsed().as_secs_f64() * 1000.0
        })
    );
}
