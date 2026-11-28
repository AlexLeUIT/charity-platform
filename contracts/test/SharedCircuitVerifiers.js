const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");

const FIXTURES = path.join(__dirname, "fixtures");
const EIP170_LIMIT = 24576;
const WORD = 32;

const VERIFIERS = [
    {
        contract: "DisbursementVerifier",
        fixtures: ["disbursement_proof.json", "disbursement_proof_wasm.json"],
        publicInputs: ["root", "nf", "amount", "epoch", "org"],
    },
    {
        contract: "SlotVerifier",
        fixtures: ["slot_proof.json"],
        publicInputs: ["root", "slot", "epoch"],
    },
];

function readFixture(file) {
    return JSON.parse(fs.readFileSync(path.join(FIXTURES, file), "utf8"));
}

function flipByteAt(hexString, byteIndex) {
    const offset = 2 + byteIndex * 2;
    const flipped = (parseInt(hexString.slice(offset, offset + 2), 16) ^ 0x01).toString(16).padStart(2, "0");

    return hexString.slice(0, offset) + flipped + hexString.slice(offset + 2);
}

for (const { contract, fixtures, publicInputs } of VERIFIERS) {
    describe(`${contract} (real verifier)`, function () {
        let verifier;
        let signer;

        before(async function () {
            [signer] = await ethers.getSigners();
            const factory = await ethers.getContractFactory(contract, signer);
            verifier = await factory.deploy();
            await verifier.deployed();
        });

        async function accepts(data) {
            try {
                const receipt = await (await signer.sendTransaction({ to: verifier.address, data, gasLimit: 3000000 })).wait();

                return receipt.status === 1;
            } catch (error) {
                return false;
            }
        }

        it("fits the EIP-170 contract size limit", async function () {
            const runtimeBytes = (
                (await ethers.provider.getCode(verifier.address)).length - 2
            ) / 2;
            console.log(`      ${contract} runtime bytecode: ${runtimeBytes} B (${((runtimeBytes / EIP170_LIMIT) * 100).toFixed(1)} %)`);

            assert.ok(runtimeBytes <= EIP170_LIMIT);
        });

        for (const file of fixtures) {
            describe(file, function () {
                let calldata;

                before(function () {
                    calldata = readFixture(file).calldata;
                });

                it("accepts the real proof", async function () {
                    assert.strictEqual(await accepts(calldata), true);
                });

                publicInputs.forEach((name, index) => {
                    it(`rejects a changed public input: ${name}`, async function () {
                        assert.strictEqual(await accepts(flipByteAt(calldata, index * WORD + WORD - 1)), false);
                    });
                });

                it("rejects a changed proof byte", async function () {
                    assert.strictEqual(await accepts(flipByteAt(calldata, publicInputs.length * WORD + 100)), false);
                });
            });
        }
    });
}
