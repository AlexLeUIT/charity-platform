const { assert } = require("chai");
const { ethers } = require("hardhat");
const { expectRevert } = require("./helpers/revert");
const cases = require("./fixtures/answer_tags.json");

const Q = ethers.BigNumber.from("21888242871839275222246405745257275088548364400416034343698204186575808495617");
const CONFIRM_LABEL = ethers.BigNumber.from("0x636861726974793a636f6e6669726d");
const DISPUTE_LABEL = ethers.BigNumber.from("0x636861726974793a64697370757465");

describe("PoseidonT3 (same Poseidon as the circuit)", function () {
    let poseidon;

    before(async function () {
        const [admin] = await ethers.getSigners();
        poseidon = await (await ethers.getContractFactory("PoseidonT3", admin)).deploy();
        await poseidon.deployed();
    });

    it("gives the same answer tags as the Rust prover (answer-tag mode) for 16 cases", async function () {
        for (const item of cases) {
            const label = item.answer === "received" ? CONFIRM_LABEL : DISPUTE_LABEL;
            const tag = await poseidon.hash(label, ethers.BigNumber.from(item.contract), item.payoutId);
            assert.strictEqual(tag.toHexString(), ethers.BigNumber.from(item.tag).toHexString(), JSON.stringify(item));
        }
    });

    it("rejects an input that is not a field element", async function () {
        await expectRevert(() => poseidon.hash(Q, 1, 2), "input is not a field element");
        await expectRevert(() => poseidon.hash(1, Q, 2), "input is not a field element");
        await expectRevert(() => poseidon.hash(1, 2, Q), "input is not a field element");
    });

    it("costs a bounded amount of gas", async function () {
        const gas = await poseidon.estimateGas.hash(CONFIRM_LABEL, 7, 0);
        console.log("      PoseidonT3.hash gas (estimate, with call overhead):", gas.toString());
        assert.isBelow(gas.toNumber(), 200000);
    });
});
