const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");
const { expectRevert } = require("./helpers/revert");

const SCALAR_FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
const proof = JSON.parse(fs.readFileSync(path.join(__dirname, "fixtures", "scholarship_proof.json"), "utf8"));

function addToWord(hex, index, delta) {
    const start = 2 + index * 64;
    const value = BigInt("0x" + hex.slice(start, start + 64)) + delta;

    return hex.slice(0, start) + value.toString(16).padStart(64, "0") + hex.slice(start + 64);
}

function wordAt(hex, index) {
    return "0x" + hex.slice(2 + index * 64, 2 + index * 64 + 64);
}

describe("ShieldedPool rejects public inputs re-encoded with + r (real verifier)", function () {
    let pool;
    let recipient;
    let amount;

    beforeEach(async function () {
        const verifier = await (await ethers.getContractFactory("Halo2Verifier")).deploy();
        await verifier.deployed();
        pool = await (await ethers.getContractFactory("ShieldedPool")).deploy(verifier.address, 0, {
            value: ethers.utils.parseEther("1"),
        });
        await pool.deployed();
        await (await pool.updateRoot(proof.root, [])).wait();
        recipient = ethers.utils.getAddress("0x" + proof.recipient.slice(26));
        amount = ethers.BigNumber.from(proof.amount);
    });

    it("settles the real proof once", async function () {
        const before = await ethers.provider.getBalance(recipient);
        await (await pool.verifyAndRecord(proof.calldata, proof.root, proof.nullifier, recipient, amount, { gasLimit: 5000000 })).wait();
        await (await pool.settle(proof.nullifier)).wait();

        assert.ok((await ethers.provider.getBalance(recipient)).sub(before).eq(amount));
    });

    it("rejects the same proof with nullifier + r after it was settled", async function () {
        await (await pool.verifyAndRecord(proof.calldata, proof.root, proof.nullifier, recipient, amount, { gasLimit: 5000000 })).wait();
        await (await pool.settle(proof.nullifier)).wait();
        const shifted = addToWord(proof.calldata, 1, SCALAR_FIELD);

        await expectRevert(
            () => pool.verifyAndRecord(shifted, proof.root, wordAt(shifted, 1), recipient, amount, { gasLimit: 5000000 }),
            "non-canonical public input"
        );
    });

    it("rejects root + r", async function () {
        const shifted = addToWord(proof.calldata, 0, SCALAR_FIELD);
        await (await pool.updateRoot(wordAt(shifted, 0), [])).wait();

        await expectRevert(
            () => pool.verifyAndRecord(shifted, wordAt(shifted, 0), proof.nullifier, recipient, amount, { gasLimit: 5000000 }),
            "non-canonical public input"
        );
    });
});
