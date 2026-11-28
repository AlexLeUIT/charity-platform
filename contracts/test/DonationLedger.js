const assert = require("assert");
const { ethers } = require("hardhat");
const { expectRevert, Role } = require("./helpers/revert");

const BATCH_ROOT = ethers.utils.hexZeroPad("0xd1", 32);
const OTHER_BATCH_ROOT = ethers.utils.hexZeroPad("0xd2", 32);

describe("DonationLedger", function () {
    let registry;
    let ledger;
    let admin;
    let organization;
    let commune;

    beforeEach(async function () {
        [admin, organization, commune] = await ethers.getSigners();
        registry = await (await ethers.getContractFactory("Registry", admin)).deploy();
        await registry.deployed();
        await (await registry.register(organization.address, Role.Organization, "Charity A")).wait();
        await (await registry.register(commune.address, Role.Commune, "Commune B")).wait();
        ledger = await (await ethers.getContractFactory("DonationLedger", admin)).deploy(registry.address);
        await ledger.deployed();
    });

    it("records a batch and keeps the totals", async function () {
        const receipt = await (await ledger.connect(organization).recordBatch(BATCH_ROOT, [200000, 300000, 500000], 1000000)).wait();
        const recorded = receipt.events.find((event) => event.event === "BatchRecorded");
        const batch = await ledger.batchAt(0);
        console.log(`      recordBatch gas with 3 donations: ${receipt.gasUsed.toString()}`);

        assert.deepStrictEqual(recorded.args.amounts.map((amount) => amount.toNumber()), [200000, 300000, 500000]);
        assert.strictEqual(batch.organization, organization.address);
        assert.strictEqual(batch.count.toNumber(), 3);
        assert.strictEqual(batch.total.toNumber(), 1000000);
        assert.strictEqual((await ledger.totalByOrganization(organization.address)).toNumber(), 1000000);
        assert.strictEqual((await ledger.totalDonated()).toNumber(), 1000000);

        await (await ledger.connect(organization).recordBatch(OTHER_BATCH_ROOT, [50000], 50000)).wait();
        assert.strictEqual((await ledger.batchCount()).toNumber(), 2);
        assert.strictEqual((await ledger.totalDonated()).toNumber(), 1050000);
    });

    it("rejects a caller that is not a registered organization", async function () {
        await expectRevert(() => ledger.connect(commune).recordBatch(BATCH_ROOT, [1], 1), "not a registered organization");
    });

    it("rejects a total that differs from the donations", async function () {
        await expectRevert(() => ledger.connect(organization).recordBatch(BATCH_ROOT, [200000, 300000], 400000), "total differs from amounts");
    });

    it("rejects an empty batch, an empty donation and an empty batch root", async function () {
        await expectRevert(() => ledger.connect(organization).recordBatch(BATCH_ROOT, [], 0), "empty batch");
        await expectRevert(() => ledger.connect(organization).recordBatch(BATCH_ROOT, [100, 0], 100), "empty donation");
        await expectRevert(() => ledger.connect(organization).recordBatch(ethers.constants.HashZero, [1], 1), "empty batch root");
    });

    it("rejects the same batch root twice", async function () {
        await (await ledger.connect(organization).recordBatch(BATCH_ROOT, [1], 1)).wait();
        await expectRevert(() => ledger.connect(organization).recordBatch(BATCH_ROOT, [2], 2), "batch already recorded");
    });
});
