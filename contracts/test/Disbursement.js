const assert = require("assert");
const fs = require("fs");
const path = require("path");
const { ethers } = require("hardhat");
const { expectRevert, Role } = require("./helpers/revert");

const FIXTURES = path.join(__dirname, "fixtures");
const SCALAR_FIELD = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
const Method = { Cash: 0, Transfer: 1 };
const Status = { Recorded: 0, AwaitingConfirmation: 1, Confirmed: 2, Disputed: 3, Resolved: 4 };
const FINGERPRINT = ethers.utils.hexZeroPad("0xf1", 32);
const DISPUTE_WINDOW = 30 * 24 * 60 * 60;

const readFixture = (file) => JSON.parse(fs.readFileSync(path.join(FIXTURES, file), "utf8"));
const input = readFixture("disbursement_input.json");
const nativeProof = readFixture("disbursement_proof.json");
const wasmProof = readFixture("disbursement_proof_wasm.json");
const disputeProof = readFixture("dispute_proof.json");
const disputeProofForPayoutOne = readFixture("dispute_proof_1.json");
const thirdProof = readFixture("disbursement_proof_2.json");
const confirmProofForPayoutTwo = readFixture("confirm_proof_2.json");
const EVIDENCE = ethers.utils.hexZeroPad("0xe1", 32);

function addToWord(hex, index, delta) {
    const start = 2 + index * 64;
    const value = BigInt("0x" + hex.slice(start, start + 64)) + delta;

    return hex.slice(0, start) + value.toString(16).padStart(64, "0") + hex.slice(start + 64);
}

function flipLastByteOfWord(hex, index) {
    const offset = 2 + index * 64 + 62;
    const flipped = (parseInt(hex.slice(offset, offset + 2), 16) ^ 0x01).toString(16).padStart(2, "0");

    return hex.slice(0, offset) + flipped + hex.slice(offset + 2);
}

describe("Disbursement.payHousehold (real verifier)", function () {
    let admin;
    let commune;
    let organization;
    let otherOrganization;
    let relayer;
    let disputeDeployer;
    let registry;
    let roots;
    let verifier;
    let poseidon;

    async function deployDisbursement(maxPerNullifier, deployer = admin) {
        const factory = await ethers.getContractFactory("Disbursement", deployer);
        const disbursement = await factory.deploy(
            registry.address,
            roots.address,
            verifier.address,
            nativeProof.calldata_bytes,
            maxPerNullifier,
            DISPUTE_WINDOW,
            poseidon.address
        );
        await disbursement.deployed();

        return disbursement;
    }

    before(async function () {
        const signers = await ethers.getSigners();
        [admin, commune, organization, otherOrganization, , relayer] = signers;
        disputeDeployer = signers[9];
        assert.strictEqual(organization.address.toLowerCase(), input.org.toLowerCase());
        assert.strictEqual(wasmProof.nf, nativeProof.nf);
        assert.notStrictEqual(wasmProof.calldata, nativeProof.calldata);
        verifier = await (await ethers.getContractFactory("DisbursementVerifier", admin)).deploy();
        await verifier.deployed();
        poseidon = await (await ethers.getContractFactory("PoseidonT3", admin)).deploy();
        await poseidon.deployed();
    });

    beforeEach(async function () {
        registry = await (await ethers.getContractFactory("Registry", admin)).deploy();
        await registry.deployed();
        await (await registry.register(commune.address, Role.Commune, "Commune B")).wait();
        await (await registry.register(organization.address, Role.Organization, "Charity A")).wait();
        await (await registry.register(otherOrganization.address, Role.Organization, "Charity C")).wait();
        roots = await (await ethers.getContractFactory("HouseholdRoots", admin)).deploy(registry.address);
        await roots.deployed();
        await (await roots.connect(commune).setRoot(nativeProof.root, input.commitments)).wait();
    });

    describe("show, do not block (maxPerNullifier = 0)", function () {
        let disbursement;

        beforeEach(async function () {
            disbursement = await deployDisbursement(0);
        });

        it("records a cash payout from the organization named in the proof", async function () {
            const receipt = await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero)).wait();
            const payout = await disbursement.payoutAt(0);
            const recorded = receipt.events.find((event) => event.event === "PayoutRecorded");
            console.log(`      payHousehold gas (cash): ${receipt.gasUsed.toString()}`);

            assert.strictEqual(payout.nf, nativeProof.nf);
            assert.strictEqual(payout.root, nativeProof.root);
            assert.strictEqual(payout.epoch.toNumber(), input.epoch);
            assert.strictEqual(payout.organization, organization.address);
            assert.strictEqual(payout.amount.toString(), input.amount);
            assert.strictEqual(payout.method, Method.Cash);
            assert.strictEqual(payout.status, Status.Recorded);
            assert.strictEqual(recorded.args.receiptCount.toNumber(), 1);
            assert.strictEqual((await disbursement.receiptCount(nativeProof.nf)).toNumber(), 1);
            assert.strictEqual((await disbursement.totalByEpoch(input.epoch)).toString(), input.amount);
            assert.strictEqual((await disbursement.recipientsByEpoch(input.epoch)).toNumber(), 1);
            assert.strictEqual((await disbursement.repeatRecipientsByEpoch(input.epoch)).toNumber(), 0);
        });

        it("records a transfer payout as awaiting the recipient's confirmation", async function () {
            const receipt = await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Transfer, FINGERPRINT)).wait();
            const payout = await disbursement.payoutAt(0);
            console.log(`      payHousehold gas (transfer): ${receipt.gasUsed.toString()}`);

            assert.strictEqual(payout.method, Method.Transfer);
            assert.strictEqual(payout.transferFingerprint, FINGERPRINT);
            assert.strictEqual(payout.status, Status.AwaitingConfirmation);
        });

        it("rejects a transfer without a fingerprint and cash with one", async function () {
            await expectRevert(() => disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Transfer, ethers.constants.HashZero), "transfer needs a fingerprint");
            await expectRevert(() => disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, FINGERPRINT), "cash takes no fingerprint");
        });

        it("counts a second payout to the same person in the same epoch", async function () {
            await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero)).wait();
            const receipt = await (await disbursement.connect(organization).payHousehold(wasmProof.calldata, Method.Cash, ethers.constants.HashZero)).wait();
            const recorded = receipt.events.find((event) => event.event === "PayoutRecorded");

            assert.strictEqual(recorded.args.receiptCount.toNumber(), 2);
            assert.strictEqual((await disbursement.receiptCount(nativeProof.nf)).toNumber(), 2);
            assert.strictEqual((await disbursement.recipientsByEpoch(input.epoch)).toNumber(), 1);
            assert.strictEqual((await disbursement.repeatRecipientsByEpoch(input.epoch)).toNumber(), 1);
            assert.strictEqual((await disbursement.totalByEpoch(input.epoch)).toString(), String(2 * Number(input.amount)));
        });

        it("rejects the same proof submitted again", async function () {
            await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero)).wait();
            await expectRevert(() => disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero), "proof already used");
        });

        it("rejects the same proof with extra bytes appended", async function () {
            await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero)).wait();
            await expectRevert(() => disbursement.connect(organization).payHousehold(nativeProof.calldata + "00".repeat(32), Method.Cash, ethers.constants.HashZero), "invalid proof calldata");
        });

        it("rejects the same proof re-encoded by adding the field size to a word", async function () {
            await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero)).wait();
            for (const index of [1, 60, 151]) {
                await expectRevert(() => disbursement.connect(organization).payHousehold(addToWord(nativeProof.calldata, index, SCALAR_FIELD), Method.Cash, ethers.constants.HashZero), "non-canonical proof word");
            }
        });

        it("rejects a sender that is not the organization in the proof", async function () {
            await expectRevert(() => disbursement.connect(otherOrganization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero), "organization differs from proof");
        });

        it("rejects an organization that is no longer registered", async function () {
            await (await registry.revoke(organization.address)).wait();
            await expectRevert(() => disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero), "not a registered organization");
        });

        it("rejects a root that the commune has replaced", async function () {
            await (await roots.connect(commune).setRoot(ethers.utils.hexZeroPad("0x01", 32), input.commitments)).wait();
            await expectRevert(() => disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero), "root is not current");
        });

        it("rejects a root whose commune was revoked", async function () {
            await (await registry.revoke(commune.address)).wait();
            await expectRevert(() => disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero), "root is not current");
        });

        it("rejects a changed public input", async function () {
            for (const index of [2, 3]) {
                await expectRevert(() => disbursement.connect(organization).payHousehold(flipLastByteOfWord(nativeProof.calldata, index), Method.Cash, ethers.constants.HashZero), "invalid proof");
            }
        });

        it("rejects a changed proof byte", async function () {
            await expectRevert(() => disbursement.connect(organization).payHousehold(flipLastByteOfWord(nativeProof.calldata, 8), Method.Cash, ethers.constants.HashZero), "invalid proof");
        });
    });

    describe("one payout per person per epoch (maxPerNullifier = 1)", function () {
        it("rejects a second, different proof for the same nf", async function () {
            const disbursement = await deployDisbursement(1);
            await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero)).wait();
            await expectRevert(() => disbursement.connect(organization).payHousehold(wasmProof.calldata, Method.Cash, ethers.constants.HashZero), "nullifier limit reached");
        });
    });

    describe("recipient confirms or disputes a transfer", function () {
        it("raises disputes sent by anyone, and only the commune or the regulator resolves them", async function () {
            const disbursement = await deployDisbursement(0, disputeDeployer);
            assert.strictEqual(disbursement.address.toLowerCase(), "0x700b6a60ce7eaaea56f065753d8dcb9653dbad35");
            assert.strictEqual(ethers.BigNumber.from(disputeProof.org).toString(), (await disbursement.disputeTag(0)).toString());
            assert.strictEqual(ethers.BigNumber.from(disputeProofForPayoutOne.org).toString(), (await disbursement.disputeTag(1)).toString());

            await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Transfer, FINGERPRINT)).wait();
            await (await disbursement.connect(organization).payHousehold(wasmProof.calldata, Method.Transfer, FINGERPRINT)).wait();
            const receipt = await (await disbursement.connect(relayer).disputePayout(0, disputeProof.calldata)).wait();
            const disputed = receipt.events.find((event) => event.event === "PayoutDisputed");
            console.log(`      disputePayout gas: ${receipt.gasUsed.toString()}`);

            assert.strictEqual(disputed.args.payoutId.toNumber(), 0);
            assert.strictEqual(disputed.args.nf, nativeProof.nf);
            assert.strictEqual((await disbursement.payoutAt(0)).status, Status.Disputed);
            assert.strictEqual((await disbursement.disputesByEpoch(input.epoch)).toNumber(), 1);
            await expectRevert(() => disbursement.connect(relayer).disputePayout(0, disputeProof.calldata), "payout is not awaiting confirmation");
            await (await disbursement.connect(relayer).disputePayout(1, disputeProofForPayoutOne.calldata)).wait();

            const [, , , , , , otherCommune] = await ethers.getSigners();
            await (await registry.register(otherCommune.address, Role.Commune, "Commune C")).wait();
            await expectRevert(() => disbursement.connect(organization).resolveDispute(0, EVIDENCE), "not allowed to resolve");
            await expectRevert(() => disbursement.connect(otherCommune).resolveDispute(0, EVIDENCE), "not allowed to resolve");
            await expectRevert(() => disbursement.connect(commune).resolveDispute(0, ethers.constants.HashZero), "empty evidence");

            const resolved = await (await disbursement.connect(commune).resolveDispute(0, EVIDENCE)).wait();
            const event = resolved.events.find((item) => item.event === "DisputeResolved");
            console.log(`      resolveDispute gas: ${resolved.gasUsed.toString()}`);
            assert.strictEqual(event.args.resolver, commune.address);
            assert.strictEqual((await disbursement.payoutAt(0)).status, Status.Resolved);
            assert.strictEqual(await disbursement.resolutionEvidence(0), EVIDENCE);
            await expectRevert(() => disbursement.connect(commune).resolveDispute(0, EVIDENCE), "payout is not disputed");

            await (await disbursement.connect(admin).resolveDispute(1, EVIDENCE)).wait();
            assert.strictEqual((await disbursement.payoutAt(1)).status, Status.Resolved);
            assert.strictEqual((await disbursement.resolvedByEpoch(input.epoch)).toNumber(), 2);
            assert.strictEqual((await disbursement.disputesByEpoch(input.epoch)).toNumber(), 2);

            assert.strictEqual(ethers.BigNumber.from(confirmProofForPayoutTwo.org).toString(), (await disbursement.confirmTag(2)).toString());
            await (await disbursement.connect(organization).payHousehold(thirdProof.calldata, Method.Transfer, FINGERPRINT)).wait();
            await expectRevert(() => disbursement.connect(relayer).disputePayout(2, confirmProofForPayoutTwo.calldata), "proof is not a dispute of this payout");
            const confirmed = await (await disbursement.connect(relayer).confirmReceipt(2, confirmProofForPayoutTwo.calldata)).wait();
            const confirmEvent = confirmed.events.find((item) => item.event === "ReceiptConfirmed");
            console.log(`      confirmReceipt gas: ${confirmed.gasUsed.toString()}`);
            assert.strictEqual(confirmEvent.args.payoutId.toNumber(), 2);
            assert.strictEqual((await disbursement.payoutAt(2)).status, Status.Confirmed);
            assert.strictEqual((await disbursement.confirmedByEpoch(input.epoch)).toNumber(), 1);
            await expectRevert(() => disbursement.connect(relayer).confirmReceipt(2, confirmProofForPayoutTwo.calldata), "payout is not awaiting confirmation");
            await expectRevert(() => disbursement.connect(relayer).disputePayout(2, disputeProof.calldata), "payout is not awaiting confirmation");
        });

        it("rejects confirming cash and the payout proof itself as a confirmation", async function () {
            const disbursement = await deployDisbursement(0);
            await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero)).wait();
            await (await disbursement.connect(organization).payHousehold(wasmProof.calldata, Method.Transfer, FINGERPRINT)).wait();

            await expectRevert(() => disbursement.connect(relayer).confirmReceipt(0, confirmProofForPayoutTwo.calldata), "only a transfer can be confirmed");
            await expectRevert(() => disbursement.connect(relayer).confirmReceipt(1, thirdProof.calldata), "proof is not a confirmation of this payout");
            await expectRevert(() => disbursement.connect(relayer).confirmReceipt(7, thirdProof.calldata), "unknown payout");
        });

        it("rejects resolving a payout that was never disputed", async function () {
            const disbursement = await deployDisbursement(0);
            await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Transfer, FINGERPRINT)).wait();

            await expectRevert(() => disbursement.connect(commune).resolveDispute(0, EVIDENCE), "payout is not disputed");
            await expectRevert(() => disbursement.connect(commune).resolveDispute(5, EVIDENCE), "unknown payout");
        });

        it("rejects a dispute proof made for another payout or another campaign", async function () {
            const disbursement = await deployDisbursement(0);
            await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Transfer, FINGERPRINT)).wait();

            await expectRevert(() => disbursement.connect(relayer).disputePayout(0, disputeProof.calldata), "proof is not a dispute of this payout");
        });

        it("rejects the payout proof itself as a dispute", async function () {
            const disbursement = await deployDisbursement(0);
            await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Transfer, FINGERPRINT)).wait();

            await expectRevert(() => disbursement.connect(relayer).disputePayout(0, wasmProof.calldata), "proof is not a dispute of this payout");
        });

        it("rejects a dispute proof used as a payout", async function () {
            const disbursement = await deployDisbursement(0);

            await expectRevert(() => disbursement.connect(organization).payHousehold(disputeProof.calldata, Method.Transfer, FINGERPRINT), "organization differs from proof");
        });

        it("rejects a dispute of cash, of an unknown payout and after the window", async function () {
            const disbursement = await deployDisbursement(0);
            await (await disbursement.connect(organization).payHousehold(nativeProof.calldata, Method.Cash, ethers.constants.HashZero)).wait();
            await (await disbursement.connect(organization).payHousehold(wasmProof.calldata, Method.Transfer, FINGERPRINT)).wait();

            await expectRevert(() => disbursement.connect(relayer).disputePayout(0, disputeProof.calldata), "only a transfer can be disputed");
            await expectRevert(() => disbursement.connect(relayer).disputePayout(2, disputeProof.calldata), "unknown payout");
            await ethers.provider.send("evm_increaseTime", [DISPUTE_WINDOW + 1]);
            await ethers.provider.send("evm_mine", []);
            await expectRevert(() => disbursement.connect(relayer).disputePayout(1, disputeProof.calldata), "dispute window closed");
        });
    });

    it("rejects a constructor calldata size that cannot hold the five public inputs, an empty dispute window, and a missing Poseidon contract", async function () {
        const factory = await ethers.getContractFactory("Disbursement", admin);
        await expectRevert(() => factory.deploy(registry.address, roots.address, verifier.address, 160, 0, DISPUTE_WINDOW, poseidon.address), "invalid calldata size");
        await expectRevert(() => factory.deploy(registry.address, roots.address, verifier.address, 4992, 0, 0, poseidon.address), "empty dispute window");
        await expectRevert(() => factory.deploy(registry.address, roots.address, verifier.address, 4992, 0, DISPUTE_WINDOW, admin.address), "invalid poseidon");
    });
});
