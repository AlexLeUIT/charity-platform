use halo2_base::{
    gates::{circuit::builder::BaseCircuitBuilder, flex_gate::GateChip},
    halo2_proofs::halo2curves::bn256::Fr,
    poseidon::hasher::PoseidonHasher,
    AssignedValue, Context,
};

use crate::{
    personalization::{
        personalization, NULLIFIER_PERSONALIZATION, PUBLIC_KEY_PERSONALIZATION, SLOT_PERSONALIZATION,
        TRANSFER_PERSONALIZATION, VIEW_KEY_PERSONALIZATION,
    },
    poseidon::PoseidonChip,
};

type Hasher = PoseidonHasher<Fr, 3, 2>;

pub struct RecipientChip;

impl RecipientChip {
    fn hash(
        ctx: &mut Context<Fr>,
        gate: &GateChip<Fr>,
        hasher: &mut Hasher,
        inputs: &[AssignedValue<Fr>],
    ) -> AssignedValue<Fr> {
        hasher.initialize_consts(ctx, gate);

        hasher.hash_fix_len_array(ctx, gate, inputs)
    }

    fn hash_with_label(
        ctx: &mut Context<Fr>,
        gate: &GateChip<Fr>,
        hasher: &mut Hasher,
        label: &str,
        inputs: &[AssignedValue<Fr>],
    ) -> AssignedValue<Fr> {
        let mut values = vec![ctx.load_constant(personalization(label))];
        values.extend_from_slice(inputs);

        Self::hash(ctx, gate, hasher, &values)
    }

    pub fn view(
        ctx: &mut Context<Fr>,
        gate: &GateChip<Fr>,
        hasher: &mut Hasher,
        sk: AssignedValue<Fr>,
    ) -> AssignedValue<Fr> {
        Self::hash_with_label(ctx, gate, hasher, VIEW_KEY_PERSONALIZATION, &[sk])
    }

    pub fn pk(
        ctx: &mut Context<Fr>,
        gate: &GateChip<Fr>,
        hasher: &mut Hasher,
        view: AssignedValue<Fr>,
    ) -> AssignedValue<Fr> {
        Self::hash_with_label(ctx, gate, hasher, PUBLIC_KEY_PERSONALIZATION, &[view])
    }

    pub fn commitment(
        ctx: &mut Context<Fr>,
        gate: &GateChip<Fr>,
        hasher: &mut Hasher,
        pk: AssignedValue<Fr>,
        card: AssignedValue<Fr>,
        amount: AssignedValue<Fr>,
    ) -> AssignedValue<Fr> {
        Self::hash(ctx, gate, hasher, &[pk, card, amount])
    }

    pub fn nf(
        ctx: &mut Context<Fr>,
        gate: &GateChip<Fr>,
        hasher: &mut Hasher,
        view: AssignedValue<Fr>,
        epoch: AssignedValue<Fr>,
    ) -> AssignedValue<Fr> {
        Self::hash_with_label(ctx, gate, hasher, NULLIFIER_PERSONALIZATION, &[view, epoch])
    }

    pub fn slot(
        ctx: &mut Context<Fr>,
        gate: &GateChip<Fr>,
        hasher: &mut Hasher,
        view: AssignedValue<Fr>,
        epoch: AssignedValue<Fr>,
    ) -> AssignedValue<Fr> {
        Self::hash_with_label(ctx, gate, hasher, SLOT_PERSONALIZATION, &[view, epoch])
    }

    pub fn answer_tag(
        ctx: &mut Context<Fr>,
        gate: &GateChip<Fr>,
        hasher: &mut Hasher,
        label: &str,
        contract: AssignedValue<Fr>,
        payout_id: AssignedValue<Fr>,
    ) -> AssignedValue<Fr> {
        Self::hash_with_label(ctx, gate, hasher, label, &[contract, payout_id])
    }

    pub fn transfer_fingerprint(
        ctx: &mut Context<Fr>,
        gate: &GateChip<Fr>,
        hasher: &mut Hasher,
        amount: AssignedValue<Fr>,
        transaction_code: AssignedValue<Fr>,
    ) -> AssignedValue<Fr> {
        Self::hash_with_label(ctx, gate, hasher, TRANSFER_PERSONALIZATION, &[amount, transaction_code])
    }
}

fn native<F>(compute: F) -> Fr
where
    F: FnOnce(&mut Context<Fr>, &GateChip<Fr>, &mut Hasher) -> AssignedValue<Fr>,
{
    let mut builder = BaseCircuitBuilder::<Fr>::new(false);
    let gate = GateChip::<Fr>::new();
    let mut hasher = PoseidonChip::new_hasher();

    *compute(builder.main(0), &gate, &mut hasher).value()
}

pub fn native_view(sk: Fr) -> Fr {
    native(|ctx, gate, hasher| {
        let sk = ctx.load_witness(sk);
        RecipientChip::view(ctx, gate, hasher, sk)
    })
}

pub fn native_pk(view: Fr) -> Fr {
    native(|ctx, gate, hasher| {
        let view = ctx.load_witness(view);
        RecipientChip::pk(ctx, gate, hasher, view)
    })
}

pub fn native_commitment(pk: Fr, card: Fr, amount: Fr) -> Fr {
    native(|ctx, gate, hasher| {
        let values = ctx.assign_witnesses([pk, card, amount]);
        RecipientChip::commitment(ctx, gate, hasher, values[0], values[1], values[2])
    })
}

pub fn native_nf(view: Fr, epoch: Fr) -> Fr {
    native(|ctx, gate, hasher| {
        let values = ctx.assign_witnesses([view, epoch]);
        RecipientChip::nf(ctx, gate, hasher, values[0], values[1])
    })
}

pub fn native_slot(view: Fr, epoch: Fr) -> Fr {
    native(|ctx, gate, hasher| {
        let values = ctx.assign_witnesses([view, epoch]);
        RecipientChip::slot(ctx, gate, hasher, values[0], values[1])
    })
}

pub fn native_labeled_hash(label: &str, values: &[Fr]) -> Fr {
    native(|ctx, gate, hasher| {
        let assigned = ctx.assign_witnesses(values.iter().copied());
        RecipientChip::hash_with_label(ctx, gate, hasher, label, &assigned)
    })
}

pub fn native_answer_tag(label: &str, contract: Fr, payout_id: Fr) -> Fr {
    native(|ctx, gate, hasher| {
        let values = ctx.assign_witnesses([contract, payout_id]);
        RecipientChip::answer_tag(ctx, gate, hasher, label, values[0], values[1])
    })
}

pub fn native_transfer_fingerprint(amount: Fr, transaction_code: Fr) -> Fr {
    native(|ctx, gate, hasher| {
        let values = ctx.assign_witnesses([amount, transaction_code]);
        RecipientChip::transfer_fingerprint(ctx, gate, hasher, values[0], values[1])
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn in_circuit_chain_matches_native_chain() {
        let (sk, card, amount, epoch) = (Fr::from(777), Fr::from(1), Fr::from(500_000), Fr::from(10));

        let mut builder = BaseCircuitBuilder::<Fr>::new(false);
        let gate = GateChip::<Fr>::new();
        let mut hasher = PoseidonChip::new_hasher();
        let ctx = builder.main(0);

        let values = ctx.assign_witnesses([sk, card, amount, epoch]);
        let view = RecipientChip::view(ctx, &gate, &mut hasher, values[0]);
        let pk = RecipientChip::pk(ctx, &gate, &mut hasher, view);
        let commitment = RecipientChip::commitment(ctx, &gate, &mut hasher, pk, values[1], values[2]);
        let nf = RecipientChip::nf(ctx, &gate, &mut hasher, view, values[3]);

        let native_view_value = native_view(sk);
        assert_eq!(*view.value(), native_view_value);
        assert_eq!(*commitment.value(), native_commitment(native_pk(native_view_value), card, amount));
        assert_eq!(*nf.value(), native_nf(native_view_value, epoch));
    }

    #[test]
    fn nf_and_slot_differ_for_same_view_and_epoch() {
        let view = native_view(Fr::from(777));
        let epoch = Fr::from(10);

        assert_ne!(native_nf(view, epoch), native_slot(view, epoch));
    }

    #[test]
    fn nf_is_fixed_within_an_epoch_and_changes_across_epochs() {
        let view = native_view(Fr::from(777));

        assert_eq!(native_nf(view, Fr::from(10)), native_nf(view, Fr::from(10)));
        assert_ne!(native_nf(view, Fr::from(10)), native_nf(view, Fr::from(11)));
    }

    #[test]
    fn each_key_layer_gives_a_new_value() {
        let sk = Fr::from(777);
        let view = native_view(sk);
        let pk = native_pk(view);

        assert_ne!(sk, view);
        assert_ne!(view, pk);
        assert_ne!(sk, pk);
    }

    #[test]
    fn transfer_fingerprint_changes_with_amount_and_code() {
        let base = native_transfer_fingerprint(Fr::from(500_000), Fr::from(42));

        assert_eq!(base, native_transfer_fingerprint(Fr::from(500_000), Fr::from(42)));
        assert_ne!(base, native_transfer_fingerprint(Fr::from(500_001), Fr::from(42)));
        assert_ne!(base, native_transfer_fingerprint(Fr::from(500_000), Fr::from(43)));
    }

    #[test]
    fn answer_tags_differ_by_label_contract_and_payout() {
        let confirm = native_answer_tag(crate::personalization::CONFIRM_PERSONALIZATION, Fr::from(7), Fr::from(0));

        assert_ne!(
            confirm,
            native_answer_tag(crate::personalization::DISPUTE_PERSONALIZATION, Fr::from(7), Fr::from(0))
        );
        assert_ne!(
            confirm,
            native_answer_tag(crate::personalization::CONFIRM_PERSONALIZATION, Fr::from(8), Fr::from(0))
        );
        assert_ne!(
            confirm,
            native_answer_tag(crate::personalization::CONFIRM_PERSONALIZATION, Fr::from(7), Fr::from(1))
        );
    }
}
