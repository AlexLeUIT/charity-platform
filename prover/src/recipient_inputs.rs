use circuits::{
    disbursement::DisbursementCircuit,
    merkle_tree::{native_merkle_root, MerkleTree, MerkleWitness},
    personalization::{
        short_text_to_field, text_to_fields, BATCH_PERSONALIZATION, CONFIRM_PERSONALIZATION, DISPUTE_PERSONALIZATION,
        EVIDENCE_PERSONALIZATION,
    },
    recipient::{
        native_answer_tag, native_commitment, native_labeled_hash, native_pk, native_transfer_fingerprint, native_view,
    },
    slot::SlotCircuit,
};
use halo2_base::halo2_proofs::halo2curves::bn256::Fr;
use serde::Deserialize;

use crate::{
    field::{decimal_input_to_field, decimal_or_hex_to_field, hex_to_field, recipient_to_field, DecimalInput},
    flow_inputs::{checked_tree, MERKLE_DEPTH},
};

#[derive(Deserialize)]
struct MerklePathRequest {
    merkle_index: usize,
    #[serde(default)]
    commitments: Vec<String>,
    #[serde(default)]
    siblings: Vec<String>,
    #[serde(default)]
    directions: Vec<bool>,
}

#[derive(Deserialize)]
struct DisbursementRequest {
    sk: String,
    card: DecimalInput,
    amount: DecimalInput,
    epoch: DecimalInput,
    org: String,
    #[serde(flatten)]
    path: MerklePathRequest,
}

#[derive(Deserialize)]
struct SlotRequest {
    view: String,
    card: DecimalInput,
    amount: DecimalInput,
    epoch: DecimalInput,
    #[serde(flatten)]
    path: MerklePathRequest,
}

fn merkle_path(request: &MerklePathRequest, commitment: Fr) -> MerkleWitness {
    if request.siblings.len() == MERKLE_DEPTH && request.directions.len() == MERKLE_DEPTH {
        let mut witness = MerkleWitness {
            leaf: commitment,
            siblings: request.siblings.iter().map(|value| hex_to_field(value)).collect(),
            directions: request.directions.clone(),
            root: Fr::zero(),
        };
        witness.root = native_merkle_root(commitment, &witness);

        return witness;
    }

    let (tree, commitments) = checked_tree(&request.commitments);

    if request.merkle_index >= commitments.len() {
        panic!("merkle_index is outside the approved commitment list");
    }
    if commitments[request.merkle_index] != commitment {
        panic!("The commitment at merkle_index does not match the recipient key, card and amount");
    }

    tree.create_witness(request.merkle_index)
}

pub fn build_disbursement_from_json(raw: &str) -> DisbursementCircuit {
    let request: DisbursementRequest = serde_json::from_str(raw).expect("Invalid disbursement JSON");
    let sk = decimal_or_hex_to_field(&request.sk, "sk");
    let card = decimal_input_to_field(&request.card);
    let amount = decimal_input_to_field(&request.amount);
    let commitment = native_commitment(native_pk(native_view(sk)), card, amount);

    DisbursementCircuit {
        sk,
        card,
        path: merkle_path(&request.path, commitment),
        amount,
        epoch: decimal_input_to_field(&request.epoch),
        org: org_to_field(&request.org),
    }
}

pub fn org_to_field(value: &str) -> Fr {
    if value.strip_prefix("0x").unwrap_or(value).len() == 40 {
        return recipient_to_field(value);
    }

    hex_to_field(value)
}

pub fn recipient_keys(sk: Fr) -> Result<(Fr, Fr), String> {
    if sk == Fr::zero() {
        return Err("sk = 0 is rejected".to_string());
    }
    let view = native_view(sk);

    Ok((view, native_pk(view)))
}

pub fn recipient_commitment(pk: Fr, card: Fr, amount: Fr) -> Fr {
    native_commitment(pk, card, amount)
}

pub fn transfer_code_to_field(code: &str) -> Result<Fr, String> {
    let trimmed = code.trim();
    if trimmed.is_empty() || trimmed.len() > 31 {
        return Err("transaction_code must be 1 to 31 bytes".to_string());
    }

    Ok(short_text_to_field(trimmed))
}

pub fn transfer_fingerprint(amount: Fr, code: &str) -> Result<Fr, String> {
    if amount == Fr::zero() {
        return Err("amount must be positive".to_string());
    }

    Ok(native_transfer_fingerprint(amount, transfer_code_to_field(code)?))
}

pub fn evidence_hash(evidence: &str) -> Result<Fr, String> {
    let trimmed = evidence.trim();
    if trimmed.is_empty() || trimmed.len() > 4096 {
        return Err("evidence must be 1 to 4096 bytes".to_string());
    }

    Ok(native_labeled_hash(EVIDENCE_PERSONALIZATION, &text_to_fields(trimmed)))
}

pub fn batch_root(reference: &str, amounts: &[Fr]) -> Result<Fr, String> {
    let trimmed = reference.trim();
    if trimmed.is_empty() || trimmed.len() > 256 {
        return Err("reference must be 1 to 256 bytes".to_string());
    }
    if amounts.is_empty() || amounts.len() > 200 {
        return Err("a batch holds 1 to 200 amounts".to_string());
    }
    if amounts.iter().any(|amount| *amount == Fr::zero()) {
        return Err("every amount must be positive".to_string());
    }
    let mut values = text_to_fields(trimmed);
    values.push(Fr::from(amounts.len() as u64));
    values.extend_from_slice(amounts);

    Ok(native_labeled_hash(BATCH_PERSONALIZATION, &values))
}

pub fn answer_tag(contract: &str, payout_id: u64, answer: &str) -> Result<Fr, String> {
    let digits = contract.strip_prefix("0x").unwrap_or(contract);
    if digits.len() != 40 || !digits.chars().all(|character| character.is_ascii_hexdigit()) {
        return Err("contract must be a 20-byte address".to_string());
    }
    let label = match answer {
        "received" => CONFIRM_PERSONALIZATION,
        "not_received" => DISPUTE_PERSONALIZATION,
        _ => return Err("answer must be received or not_received".to_string()),
    };

    Ok(native_answer_tag(label, recipient_to_field(contract), Fr::from(payout_id)))
}

pub fn build_slot_from_json(raw: &str) -> SlotCircuit {
    let request: SlotRequest = serde_json::from_str(raw).expect("Invalid slot JSON");
    let view = decimal_or_hex_to_field(&request.view, "view");
    let card = decimal_input_to_field(&request.card);
    let commitment_amount = decimal_input_to_field(&request.amount);
    let commitment = native_commitment(native_pk(view), card, commitment_amount);

    SlotCircuit {
        view,
        card,
        commitment_amount,
        path: merkle_path(&request.path, commitment),
        epoch: decimal_input_to_field(&request.epoch),
    }
}

fn keygen_tree(first: Fr, second: Fr) -> MerkleWitness {
    let mut tree = MerkleTree::new(MERKLE_DEPTH);
    tree.insert(first);
    tree.insert(second);

    tree.create_witness(0)
}

pub fn disbursement_keygen_circuit() -> DisbursementCircuit {
    let (sk, card, amount) = (Fr::from(1), Fr::from(1), Fr::from(1));
    let commitment = native_commitment(native_pk(native_view(sk)), card, amount);

    DisbursementCircuit {
        sk,
        card,
        path: keygen_tree(commitment, Fr::from(2)),
        amount,
        epoch: Fr::from(1),
        org: Fr::from(0),
    }
}

pub fn slot_keygen_circuit() -> SlotCircuit {
    let (view, card, commitment_amount) = (Fr::from(1), Fr::from(1), Fr::from(1));
    let commitment = native_commitment(native_pk(view), card, commitment_amount);

    SlotCircuit { view, card, commitment_amount, path: keygen_tree(commitment, Fr::from(2)), epoch: Fr::from(1) }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::field::field_to_hex;

    fn commitments() -> Vec<String> {
        [111, 777, 222]
            .iter()
            .map(|sk| {
                field_to_hex(native_commitment(native_pk(native_view(Fr::from(*sk))), Fr::from(1), Fr::from(500_000)))
            })
            .collect()
    }

    fn disbursement_json(amount: &str, path: serde_json::Value) -> String {
        let mut request = serde_json::json!({
            "sk": "777",
            "card": 1,
            "amount": amount,
            "epoch": 10,
            "org": "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC",
            "merkle_index": 1
        });
        request.as_object_mut().unwrap().extend(path.as_object().unwrap().clone());

        request.to_string()
    }

    #[test]
    fn stored_path_and_rebuilt_tree_give_the_same_root() {
        let rebuilt = build_disbursement_from_json(&disbursement_json(
            "500000",
            serde_json::json!({ "commitments": commitments() }),
        ));
        let siblings: Vec<String> = rebuilt.path.siblings.iter().map(|value| field_to_hex(*value)).collect();
        let stored = build_disbursement_from_json(&disbursement_json(
            "500000",
            serde_json::json!({ "siblings": siblings, "directions": rebuilt.path.directions }),
        ));

        assert_eq!(rebuilt.path.root, stored.path.root);
        assert_eq!(rebuilt.org, recipient_to_field("0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC"));
    }

    #[test]
    #[should_panic(expected = "does not match the recipient key, card and amount")]
    fn rejects_amount_that_differs_from_the_commitment() {
        build_disbursement_from_json(&disbursement_json("600000", serde_json::json!({ "commitments": commitments() })));
    }

    #[test]
    fn org_takes_an_address_or_a_dispute_tag_word() {
        let address = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
        let padded = "0x0000000000000000000000003c44cdddb6a900fa2b585dd299e03d12fa4293bc";
        let tag = "0x1d2a6f0b7c3e9a4b5c6d7e8f90a1b2c3d4e5f60718293a4b5c6d7e8f90a1b2c3";

        assert_eq!(org_to_field(address), recipient_to_field(address));
        assert_eq!(org_to_field(padded), recipient_to_field(address));
        assert_eq!(field_to_hex(org_to_field(tag)), tag);
    }

    #[test]
    #[should_panic(expected = "not a canonical BN254 scalar")]
    fn org_rejects_a_word_outside_the_field() {
        org_to_field("0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff");
    }

    #[test]
    fn slot_request_builds_the_same_commitment_from_view() {
        let request = serde_json::json!({
            "view": field_to_hex(native_view(Fr::from(777))),
            "card": 1,
            "amount": 500000,
            "epoch": 10,
            "merkle_index": 1,
            "commitments": commitments()
        });

        let circuit = build_slot_from_json(&request.to_string());

        assert_eq!(field_to_hex(circuit.path.leaf), commitments()[1]);
    }

    #[test]
    fn fingerprint_ignores_surrounding_spaces_and_rejects_bad_codes() {
        let amount = Fr::from(500_000);

        assert_eq!(transfer_fingerprint(amount, "FT2611280001"), transfer_fingerprint(amount, " FT2611280001 "));
        assert_ne!(transfer_fingerprint(amount, "FT2611280001"), transfer_fingerprint(amount, "FT2611280002"));
        assert!(transfer_fingerprint(amount, "").is_err());
        assert!(transfer_fingerprint(amount, &"9".repeat(32)).is_err());
        assert!(transfer_fingerprint(Fr::zero(), "FT2611280001").is_err());
    }

    #[test]
    fn keys_chain_into_the_commitment_used_by_the_circuit() {
        let (view, pk) = recipient_keys(Fr::from(777)).unwrap();

        assert_eq!(view, native_view(Fr::from(777)));
        assert_eq!(
            recipient_commitment(pk, Fr::from(1), Fr::from(500_000)),
            native_commitment(pk, Fr::from(1), Fr::from(500_000))
        );
        assert!(recipient_keys(Fr::zero()).is_err());
    }

    #[test]
    fn evidence_hash_binds_the_whole_text() {
        let base = evidence_hash("Bank confirmed FT2611280002 bounced, organization resent as FT2611280003").unwrap();

        assert_eq!(
            base,
            evidence_hash("  Bank confirmed FT2611280002 bounced, organization resent as FT2611280003 ").unwrap()
        );
        assert_ne!(
            base,
            evidence_hash("Bank confirmed FT2611280002 bounced, organization resent as FT2611280004").unwrap()
        );
        assert_ne!(evidence_hash(&"a".repeat(31)).unwrap(), evidence_hash(&"a".repeat(32)).unwrap());
        assert!(evidence_hash(" ").is_err());
    }

    #[test]
    fn batch_root_binds_reference_order_and_amounts() {
        let amounts = [Fr::from(1_000_000), Fr::from(600_000), Fr::from(300_000)];
        let base = batch_root("STATEMENT-2026-11-A", &amounts).unwrap();

        assert_ne!(base, batch_root("STATEMENT-2026-11-B", &amounts).unwrap());
        assert_ne!(base, batch_root("STATEMENT-2026-11-A", &[amounts[1], amounts[0], amounts[2]]).unwrap());
        assert_ne!(base, batch_root("STATEMENT-2026-11-A", &amounts[..2]).unwrap());
        assert!(batch_root("STATEMENT-2026-11-A", &[Fr::zero()]).is_err());
        assert!(batch_root("STATEMENT-2026-11-A", &[]).is_err());
    }
}
