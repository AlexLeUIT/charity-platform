use halo2_base::{
    gates::{circuit::builder::BaseCircuitBuilder, flex_gate::GateChip},
    halo2_proofs::halo2curves::bn256::Fr,
};

use crate::{
    circuit::k,
    merkle_tree::{MerkleProof, MerkleTreeChip, MerkleWitness},
    poseidon::PoseidonChip,
    recipient::RecipientChip,
};

pub const SLOT_INSTANCE_COUNT: usize = 3;

#[derive(Clone, Debug)]
pub struct SlotCircuit {
    pub view: Fr,
    pub card: Fr,
    pub commitment_amount: Fr,
    pub path: MerkleWitness,
    pub epoch: Fr,
}

impl SlotCircuit {
    pub fn build_constraints(&self, builder: &mut BaseCircuitBuilder<Fr>) {
        let ctx = builder.main(0);
        let gate = GateChip::<Fr>::new();
        let mut hasher = PoseidonChip::new_hasher();

        let view = ctx.load_witness(self.view);
        let card = ctx.load_witness(self.card);
        let commitment_amount = ctx.load_witness(self.commitment_amount);
        let epoch = ctx.load_witness(self.epoch);

        let pk = RecipientChip::pk(ctx, &gate, &mut hasher, view);
        let commitment = RecipientChip::commitment(ctx, &gate, &mut hasher, pk, card, commitment_amount);
        let slot = RecipientChip::slot(ctx, &gate, &mut hasher, view, epoch);

        let path = MerkleProof::from_witness(ctx, &self.path);
        let root = MerkleTreeChip::compute_root(ctx, &gate, &mut hasher, commitment, &path);

        builder.assigned_instances[0].push(root);
        builder.assigned_instances[1].push(slot);
        builder.assigned_instances[2].push(epoch);
    }

    pub fn create_builder(&self) -> BaseCircuitBuilder<Fr> {
        let mut builder = BaseCircuitBuilder::<Fr>::new(false).use_k(k()).use_instance_columns(SLOT_INSTANCE_COUNT);

        self.build_constraints(&mut builder);
        builder.calculate_params(None);
        builder
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{
        merkle_tree::MerkleTree,
        recipient::{native_commitment, native_nf, native_pk, native_slot, native_view},
    };
    use halo2_base::halo2_proofs::dev::MockProver;

    const DEPTH: usize = 9;

    fn honest_circuit() -> SlotCircuit {
        let (view, card, commitment_amount) = (native_view(Fr::from(777)), Fr::from(1), Fr::from(500_000));

        let mut tree = MerkleTree::new(DEPTH);
        tree.insert(native_commitment(native_pk(native_view(Fr::from(111))), Fr::from(1), Fr::from(300_000)));
        tree.insert(native_commitment(native_pk(view), card, commitment_amount));

        SlotCircuit { view, card, commitment_amount, path: tree.create_witness(1), epoch: Fr::from(10) }
    }

    fn instance_values(circuit: &SlotCircuit) -> Vec<Vec<Fr>> {
        let builder = circuit.create_builder();

        builder.assigned_instances.iter().map(|column| column.iter().map(|cell| *cell.value()).collect()).collect()
    }

    fn accepts(circuit: &SlotCircuit, instances: Vec<Vec<Fr>>) -> bool {
        MockProver::run(k() as u32, &circuit.create_builder(), instances).unwrap().verify().is_ok()
    }

    #[test]
    fn honest_slot_is_accepted() {
        let circuit = honest_circuit();
        let instances = instance_values(&circuit);

        assert_eq!(
            instances,
            vec![vec![circuit.path.root], vec![native_slot(circuit.view, circuit.epoch)], vec![circuit.epoch]]
        );
        assert!(accepts(&circuit, instances));
    }

    #[test]
    fn wrong_view_is_rejected() {
        let circuit = SlotCircuit { view: native_view(Fr::from(778)), ..honest_circuit() };

        assert!(!accepts(&circuit, instance_values(&honest_circuit())));
    }

    #[test]
    fn commitment_outside_the_tree_is_rejected() {
        let circuit = SlotCircuit { card: Fr::from(2), ..honest_circuit() };

        assert!(!accepts(&circuit, instance_values(&honest_circuit())));
    }

    #[test]
    fn changed_epoch_is_rejected() {
        let mut instances = instance_values(&honest_circuit());
        instances[2][0] = Fr::from(11);

        assert!(!accepts(&honest_circuit(), instances));
    }

    #[test]
    fn nf_cannot_stand_in_for_slot() {
        let circuit = honest_circuit();
        let mut instances = instance_values(&circuit);
        instances[1][0] = native_nf(circuit.view, circuit.epoch);

        assert!(!accepts(&circuit, instances));
    }
}
