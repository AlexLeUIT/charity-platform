use halo2_base::{
    gates::{circuit::builder::BaseCircuitBuilder, flex_gate::GateChip},
    halo2_proofs::halo2curves::bn256::Fr,
    AssignedValue, Context,
};

use crate::{
    note::{AssignedNote, Note},
    poseidon::PoseidonChip,
};

pub struct CommitmentChip;

impl CommitmentChip {
    pub fn create_commitment(
        ctx: &mut Context<Fr>,
        gate: &GateChip<Fr>,
        hasher: &mut halo2_base::poseidon::hasher::PoseidonHasher<Fr, 3, 2>,
        note: &AssignedNote,
    ) -> AssignedValue<Fr> {
        let pk = PoseidonChip::hash_pk(ctx, gate, hasher, note.sk);

        PoseidonChip::hash_note(ctx, gate, hasher, &[note.student_id, pk, note.amount, note.rho])
    }

    pub fn create_nullifier(
        ctx: &mut Context<Fr>,
        gate: &GateChip<Fr>,
        hasher: &mut halo2_base::poseidon::hasher::PoseidonHasher<Fr, 3, 2>,
        sk: AssignedValue<Fr>,
        rho: AssignedValue<Fr>,
    ) -> AssignedValue<Fr> {
        PoseidonChip::hash_nullifier(ctx, gate, hasher, sk, rho)
    }
}

pub fn native_pk(sk: Fr) -> Fr {
    let mut builder = BaseCircuitBuilder::<Fr>::new(false);
    let mut ctx = builder.main(0);
    let gate = GateChip::<Fr>::new();
    let mut hasher = PoseidonChip::new_hasher();

    let sk_assigned = ctx.load_witness(sk);
    let pk = PoseidonChip::hash_pk(&mut ctx, &gate, &mut hasher, sk_assigned);

    *pk.value()
}

pub fn native_commitment(student_id: Fr, pk: Fr, amount: Fr, rho: Fr) -> Fr {
    let mut builder = BaseCircuitBuilder::<Fr>::new(false);
    let mut ctx = builder.main(0);
    let gate = GateChip::<Fr>::new();
    let mut hasher = PoseidonChip::new_hasher();

    let a = ctx.load_witness(student_id);
    let b = ctx.load_witness(pk);
    let c = ctx.load_witness(amount);
    let d = ctx.load_witness(rho);

    let hash = PoseidonChip::hash_note(&mut ctx, &gate, &mut hasher, &[a, b, c, d]);

    *hash.value()
}

pub fn native_note_commitment(note: &Note) -> Fr {
    let mut builder = BaseCircuitBuilder::<Fr>::new(false);
    let mut ctx = builder.main(0);
    let gate = GateChip::<Fr>::new();
    let mut hasher = PoseidonChip::new_hasher();

    let note_assigned = AssignedNote {
        student_id: ctx.load_witness(note.student_id),
        amount: ctx.load_witness(note.amount),
        rho: ctx.load_witness(note.rho),
        sk: ctx.load_witness(note.sk),
    };

    let commitment = CommitmentChip::create_commitment(&mut ctx, &gate, &mut hasher, &note_assigned);

    *commitment.value()
}

pub fn native_nullifier(sk: Fr, rho: Fr) -> Fr {
    let mut builder = BaseCircuitBuilder::<Fr>::new(false);
    let mut ctx = builder.main(0);
    let gate = GateChip::<Fr>::new();
    let mut hasher = PoseidonChip::new_hasher();

    let sk_assigned = ctx.load_witness(sk);
    let rho_assigned = ctx.load_witness(rho);
    let nullifier = CommitmentChip::create_nullifier(&mut ctx, &gate, &mut hasher, sk_assigned, rho_assigned);

    *nullifier.value()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn commitment_flow() {
        let mut builder = BaseCircuitBuilder::<Fr>::new(false);
        let mut ctx = builder.main(0);

        let gate = GateChip::<Fr>::new();

        let mut hasher = PoseidonChip::new_hasher();

        let student_id = ctx.load_witness(Fr::from(1));
        let amount = ctx.load_witness(Fr::from(100));
        let rho = ctx.load_witness(Fr::from(999));

        let sk = ctx.load_witness(Fr::from(777));

        let note = AssignedNote { student_id, amount, rho, sk };

        let commitment = CommitmentChip::create_commitment(&mut ctx, &gate, &mut hasher, &note);

        let _nullifier = CommitmentChip::create_nullifier(&mut ctx, &gate, &mut hasher, note.sk, note.rho);

        builder.assigned_instances.push(vec![commitment]);

        eprintln!("commitment generated");
    }

    #[test]
    fn note_commitment_matches_commitment_from_pk() {
        let note = Note { student_id: Fr::from(1), amount: Fr::from(100), rho: Fr::from(999), sk: Fr::from(777) };

        assert_eq!(
            native_note_commitment(&note),
            native_commitment(note.student_id, native_pk(note.sk), note.amount, note.rho)
        );
    }
}
