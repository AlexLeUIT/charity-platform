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

pub const DISBURSEMENT_INSTANCE_COUNT: usize = 5;

#[derive(Clone, Debug)]
pub struct DisbursementCircuit {
    pub sk: Fr,
    pub card: Fr,
    pub path: MerkleWitness,
    pub amount: Fr,
    pub epoch: Fr,
    pub org: Fr,
}

impl DisbursementCircuit {
    pub fn build_constraints(&self, builder: &mut BaseCircuitBuilder<Fr>) {
        let ctx = builder.main(0);
        let gate = GateChip::<Fr>::new();
        let mut hasher = PoseidonChip::new_hasher();

        let sk = ctx.load_witness(self.sk);
        let card = ctx.load_witness(self.card);
        let amount = ctx.load_witness(self.amount);
        let epoch = ctx.load_witness(self.epoch);
        let org = ctx.load_witness(self.org);

        let view = RecipientChip::view(ctx, &gate, &mut hasher, sk);
        let pk = RecipientChip::pk(ctx, &gate, &mut hasher, view);
        let commitment = RecipientChip::commitment(ctx, &gate, &mut hasher, pk, card, amount);
        let nf = RecipientChip::nf(ctx, &gate, &mut hasher, view, epoch);

        let path = MerkleProof::from_witness(ctx, &self.path);
        let root = MerkleTreeChip::compute_root(ctx, &gate, &mut hasher, commitment, &path);

        builder.assigned_instances[0].push(root);
        builder.assigned_instances[1].push(nf);
        builder.assigned_instances[2].push(amount);
        builder.assigned_instances[3].push(epoch);
        builder.assigned_instances[4].push(org);
    }

    pub fn create_builder(&self) -> BaseCircuitBuilder<Fr> {
        let mut builder =
            BaseCircuitBuilder::<Fr>::new(false).use_k(k()).use_instance_columns(DISBURSEMENT_INSTANCE_COUNT);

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

    fn honest_circuit() -> DisbursementCircuit {
        let (sk, card, amount) = (Fr::from(777), Fr::from(1), Fr::from(500_000));

        let mut tree = MerkleTree::new(DEPTH);
        tree.insert(native_commitment(native_pk(native_view(Fr::from(111))), Fr::from(1), Fr::from(300_000)));
        tree.insert(native_commitment(native_pk(native_view(sk)), card, amount));
        tree.insert(native_commitment(native_pk(native_view(Fr::from(222))), Fr::from(1), Fr::from(300_000)));

        DisbursementCircuit {
            sk,
            card,
            path: tree.create_witness(1),
            amount,
            epoch: Fr::from(10),
            org: Fr::from(0xabc),
        }
    }

    fn instance_values(circuit: &DisbursementCircuit) -> Vec<Vec<Fr>> {
        let builder = circuit.create_builder();

        builder.assigned_instances.iter().map(|column| column.iter().map(|cell| *cell.value()).collect()).collect()
    }

    fn accepts(circuit: &DisbursementCircuit, instances: Vec<Vec<Fr>>) -> bool {
        MockProver::run(k() as u32, &circuit.create_builder(), instances).unwrap().verify().is_ok()
    }

    #[test]
    fn honest_disbursement_is_accepted() {
        let circuit = honest_circuit();
        let instances = instance_values(&circuit);
        let nf = native_nf(native_view(circuit.sk), circuit.epoch);

        assert_eq!(
            instances,
            vec![vec![circuit.path.root], vec![nf], vec![circuit.amount], vec![circuit.epoch], vec![circuit.org]]
        );
        assert!(accepts(&circuit, instances));
    }

    #[test]
    fn wrong_sk_is_rejected() {
        let circuit = DisbursementCircuit { sk: Fr::from(778), ..honest_circuit() };

        assert!(!accepts(&circuit, instance_values(&honest_circuit())));
    }

    #[test]
    fn commitment_outside_the_tree_is_rejected() {
        let circuit = DisbursementCircuit { card: Fr::from(2), ..honest_circuit() };

        assert!(!accepts(&circuit, instance_values(&honest_circuit())));
    }

    #[test]
    fn amount_above_approved_is_rejected() {
        let circuit = DisbursementCircuit { amount: Fr::from(600_000), ..honest_circuit() };
        let mut instances = instance_values(&honest_circuit());
        instances[2][0] = Fr::from(600_000);

        assert!(!accepts(&circuit, instances));
    }

    #[test]
    fn amount_below_approved_is_rejected() {
        let circuit = DisbursementCircuit { amount: Fr::from(200_000), ..honest_circuit() };
        let mut instances = instance_values(&honest_circuit());
        instances[2][0] = Fr::from(200_000);

        assert!(!accepts(&circuit, instances));
    }

    #[test]
    fn changed_amount_is_rejected() {
        let mut instances = instance_values(&honest_circuit());
        instances[2][0] = Fr::from(250_000);

        assert!(!accepts(&honest_circuit(), instances));
    }

    #[test]
    fn changed_epoch_is_rejected() {
        let mut instances = instance_values(&honest_circuit());
        instances[3][0] = Fr::from(11);

        assert!(!accepts(&honest_circuit(), instances));
    }

    #[test]
    fn changed_org_is_rejected() {
        let mut instances = instance_values(&honest_circuit());
        instances[4][0] = Fr::from(0xdef);

        assert!(!accepts(&honest_circuit(), instances));
    }

    #[test]
    fn nf_from_another_epoch_is_rejected() {
        let circuit = DisbursementCircuit { epoch: Fr::from(11), ..honest_circuit() };
        let mut instances = instance_values(&honest_circuit());
        instances[3][0] = Fr::from(11);

        assert!(!accepts(&circuit, instances));
    }

    #[test]
    fn slot_cannot_stand_in_for_nf() {
        let circuit = honest_circuit();
        let mut instances = instance_values(&circuit);
        instances[1][0] = native_slot(native_view(circuit.sk), circuit.epoch);

        assert!(!accepts(&circuit, instances));
    }
}
