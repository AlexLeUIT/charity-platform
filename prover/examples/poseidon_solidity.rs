use circuits::poseidon::PoseidonChip;
use halo2_base::halo2_proofs::halo2curves::bn256::Fr;
use prover::field::field_to_hex;

const Q: &str = "21888242871839275222246405745257275088548364400416034343698204186575808495617";

fn word(value: &Fr) -> String {
    field_to_hex(*value).trim_start_matches("0x").to_string()
}

fn main() {
    let output = std::env::args().nth(1).expect("Usage: poseidon_solidity <PoseidonT3.sol>");
    let hasher = PoseidonChip::new_hasher();
    let spec = hasher.spec();
    let half_full_rounds = spec.r_f() / 2;
    let constants = spec.constants();
    let matrices = spec.mds_matrices();
    let start = constants.start();
    let pre = &start[0];

    assert_eq!(start.len(), half_full_rounds + 1, "unexpected number of first full rounds");
    assert_eq!(constants.end().len(), half_full_rounds - 1, "unexpected number of last full rounds");

    let mut words: Vec<String> = Vec::new();
    for matrix in [matrices.mds().as_ref(), matrices.pre_sparse_mds().as_ref()] {
        words.extend(matrix.iter().flat_map(|row| row.iter().map(word)));
    }
    for round in start.iter().skip(1) {
        words.extend(round.iter().map(word));
    }
    for (constant, sparse) in constants.partial().iter().zip(matrices.sparse_matrices().iter()) {
        words.push(word(constant));
        words.extend(sparse.row().iter().map(word));
        words.extend(sparse.col_hat().iter().map(word));
    }
    for round in constants.end().iter() {
        words.extend(round.iter().map(word));
    }

    let solidity = format!(
        r#"// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract PoseidonT3 {{
    uint256 private constant Q = {Q};
    uint256 private constant FIRST_FULL_ROUNDS = {first};
    uint256 private constant PARTIAL_ROUNDS = {partial};
    uint256 private constant LAST_FULL_ROUNDS = {last};
    bytes private constant CONSTANTS =
        hex"{blob}";

    function hash(uint256 first, uint256 second, uint256 third) external pure returns (uint256) {{
        require(first < Q && second < Q && third < Q, "input is not a field element");
        bytes memory constants_ = CONSTANTS;

        uint256 s0 = addmod(1 << 64, {pre0}, Q);
        uint256 s1 = addmod(first, {pre1}, Q);
        uint256 s2 = addmod(second, {pre2}, Q);
        (s0, s1, s2) = permute(constants_, s0, s1, s2);

        s0 = addmod(s0, {pre0}, Q);
        s1 = addmod(s1, addmod(third, {pre1}, Q), Q);
        s2 = addmod(s2, addmod(1, {pre2}, Q), Q);
        (, s1, ) = permute(constants_, s0, s1, s2);

        return s1;
    }}

    function permute(
        bytes memory constants_,
        uint256 a,
        uint256 b,
        uint256 c
    ) private pure returns (uint256 s0, uint256 s1, uint256 s2) {{
        assembly {{
            function pow5add(x, k, q) -> r {{
                let x2 := mulmod(x, x, q)
                r := addmod(mulmod(x, mulmod(x2, x2, q), q), k, q)
            }}

            function mix(m, x, y, z, q) -> r0, r1, r2 {{
                r0 := addmod(addmod(mulmod(x, mload(m), q), mulmod(y, mload(add(m, 32)), q), q), mulmod(z, mload(add(m, 64)), q), q)
                r1 := addmod(addmod(mulmod(x, mload(add(m, 96)), q), mulmod(y, mload(add(m, 128)), q), q), mulmod(z, mload(add(m, 160)), q), q)
                r2 := addmod(addmod(mulmod(x, mload(add(m, 192)), q), mulmod(y, mload(add(m, 224)), q), q), mulmod(z, mload(add(m, 256)), q), q)
            }}

            let q := Q
            let mds := add(constants_, 32)
            let preSparse := add(mds, 288)
            let k := add(preSparse, 288)
            s0 := a
            s1 := b
            s2 := c

            for {{ let i := 0 }} lt(i, FIRST_FULL_ROUNDS) {{ i := add(i, 1) }} {{
                s0 := pow5add(s0, mload(k), q)
                s1 := pow5add(s1, mload(add(k, 32)), q)
                s2 := pow5add(s2, mload(add(k, 64)), q)
                k := add(k, 96)
                switch eq(i, sub(FIRST_FULL_ROUNDS, 1))
                case 0 {{ s0, s1, s2 := mix(mds, s0, s1, s2, q) }}
                default {{ s0, s1, s2 := mix(preSparse, s0, s1, s2, q) }}
            }}

            for {{ let i := 0 }} lt(i, PARTIAL_ROUNDS) {{ i := add(i, 1) }} {{
                s0 := pow5add(s0, mload(k), q)
                let next := addmod(addmod(mulmod(s0, mload(add(k, 32)), q), mulmod(s1, mload(add(k, 64)), q), q), mulmod(s2, mload(add(k, 96)), q), q)
                s1 := addmod(mulmod(s0, mload(add(k, 128)), q), s1, q)
                s2 := addmod(mulmod(s0, mload(add(k, 160)), q), s2, q)
                s0 := next
                k := add(k, 192)
            }}

            for {{ let i := 0 }} lt(i, LAST_FULL_ROUNDS) {{ i := add(i, 1) }} {{
                s0 := pow5add(s0, mload(k), q)
                s1 := pow5add(s1, mload(add(k, 32)), q)
                s2 := pow5add(s2, mload(add(k, 64)), q)
                k := add(k, 96)
                s0, s1, s2 := mix(mds, s0, s1, s2, q)
            }}

            s0 := pow5add(s0, 0, q)
            s1 := pow5add(s1, 0, q)
            s2 := pow5add(s2, 0, q)
            s0, s1, s2 := mix(mds, s0, s1, s2, q)
        }}
    }}
}}
"#,
        first = half_full_rounds,
        partial = constants.partial().len(),
        last = constants.end().len(),
        blob = words.concat(),
        pre0 = field_to_hex(pre[0]),
        pre1 = field_to_hex(pre[1]),
        pre2 = field_to_hex(pre[2]),
    );

    std::fs::write(&output, solidity).unwrap();
    println!("{{\"file\":\"{output}\",\"words\":{}}}", words.len());
}
