use std::fs;

use circuits::recipient::{native_commitment, native_pk, native_view};
use halo2_base::halo2_proofs::halo2curves::bn256::Fr;
use prover::field::field_to_hex;
use serde_json::json;

fn main() {
    let out_dir = std::env::args().nth(1).expect("Usage: recipient_fixture <output dir>");
    fs::create_dir_all(&out_dir).unwrap();

    let (sk, card, amount) = (Fr::from(777), Fr::from(1), Fr::from(500_000));
    let view = native_view(sk);
    let commitments: Vec<String> = [Fr::from(111), sk, Fr::from(222)]
        .iter()
        .map(|key| field_to_hex(native_commitment(native_pk(native_view(*key)), card, amount)))
        .collect();

    let disbursement = json!({
        "sk": "777",
        "card": 1,
        "amount": "500000",
        "epoch": 10,
        "org": "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
        "merkle_index": 1,
        "commitments": commitments
    });
    let slot = json!({
        "view": field_to_hex(view),
        "card": 1,
        "amount": "500000",
        "epoch": 10,
        "merkle_index": 1,
        "commitments": commitments
    });

    fs::write(format!("{out_dir}/disbursement_input.json"), serde_json::to_string_pretty(&disbursement).unwrap())
        .unwrap();
    fs::write(format!("{out_dir}/slot_input.json"), serde_json::to_string_pretty(&slot).unwrap()).unwrap();

    println!("{}", json!({ "disbursement_input": "disbursement_input.json", "slot_input": "slot_input.json" }));
}
