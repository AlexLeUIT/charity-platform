use halo2_base::{halo2_proofs::halo2curves::bn256::Fr, utils::ScalarField};

pub const VIEW_KEY_PERSONALIZATION: &str = "charity:view";
pub const PUBLIC_KEY_PERSONALIZATION: &str = "charity:pk";
pub const NULLIFIER_PERSONALIZATION: &str = "charity:nf";
pub const SLOT_PERSONALIZATION: &str = "charity:slot";
pub const TRANSFER_PERSONALIZATION: &str = "charity:transfer";
pub const CONFIRM_PERSONALIZATION: &str = "charity:confirm";
pub const DISPUTE_PERSONALIZATION: &str = "charity:dispute";
pub const BATCH_PERSONALIZATION: &str = "charity:batch";
pub const EVIDENCE_PERSONALIZATION: &str = "charity:evidence";

pub fn personalization(label: &str) -> Fr {
    assert!(label.len() <= 31, "Personalization label is longer than 31 bytes: {label}");

    short_text_to_field(label)
}

pub fn short_text_to_field(text: &str) -> Fr {
    assert!(text.len() <= 31, "Text is longer than 31 bytes: {text}");

    short_bytes_to_field(text.as_bytes())
}

pub fn short_bytes_to_field(bytes: &[u8]) -> Fr {
    assert!(bytes.len() <= 31, "More than 31 bytes: {}", bytes.len());

    let little_endian: Vec<u8> = bytes.iter().rev().copied().collect();

    Fr::from_bytes_le(&little_endian)
}

pub fn text_to_fields(text: &str) -> Vec<Fr> {
    let mut fields = vec![Fr::from(text.len() as u64)];
    fields.extend(text.as_bytes().chunks(31).map(short_bytes_to_field));

    fields
}

#[cfg(test)]
mod tests {
    use super::*;
    use halo2_base::halo2_proofs::halo2curves::ff::PrimeField;

    #[test]
    fn labels_match_design_values() {
        assert_eq!(personalization(VIEW_KEY_PERSONALIZATION), Fr::from_u128(0x636861726974793a76696577));
        assert_eq!(personalization(PUBLIC_KEY_PERSONALIZATION), Fr::from_u128(0x636861726974793a706b));
        assert_eq!(personalization(NULLIFIER_PERSONALIZATION), Fr::from_u128(0x636861726974793a6e66));
        assert_eq!(personalization(SLOT_PERSONALIZATION), Fr::from_u128(0x636861726974793a736c6f74));
        assert_eq!(personalization(TRANSFER_PERSONALIZATION), Fr::from_u128(0x636861726974793a7472616e73666572));
        assert_eq!(personalization(CONFIRM_PERSONALIZATION), Fr::from_u128(0x636861726974793a636f6e6669726d));
        assert_eq!(personalization(DISPUTE_PERSONALIZATION), Fr::from_u128(0x636861726974793a64697370757465));
        assert_eq!(personalization(BATCH_PERSONALIZATION), Fr::from_u128(0x636861726974793a6261746368));
        assert_eq!(personalization(EVIDENCE_PERSONALIZATION), Fr::from_u128(0x636861726974793a65766964656e6365));
    }

    #[test]
    #[should_panic(expected = "longer than 31 bytes")]
    fn rejects_label_longer_than_31_bytes() {
        personalization("charity:this-label-is-far-too-long");
    }
}
