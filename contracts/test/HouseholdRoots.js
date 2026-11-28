const assert = require("assert");
const { ethers } = require("hardhat");
const { expectRevert, Role } = require("./helpers/revert");

const leaf = (value) => ethers.utils.hexZeroPad(ethers.utils.hexlify(value), 32);
const ROOT_A = leaf(0xa1);
const ROOT_B = leaf(0xb2);
const LEAVES = [leaf(1), leaf(2), leaf(3)];

describe("HouseholdRoots", function () {
    let registry;
    let roots;
    let admin;
    let commune;
    let otherCommune;
    let organization;

    beforeEach(async function () {
        [admin, commune, otherCommune, organization] = await ethers.getSigners();
        registry = await (await ethers.getContractFactory("Registry", admin)).deploy();
        await registry.deployed();
        await (await registry.register(commune.address, Role.Commune, "Commune B")).wait();
        await (await registry.register(otherCommune.address, Role.Commune, "Commune C")).wait();
        await (await registry.register(organization.address, Role.Organization, "Charity A")).wait();
        roots = await (await ethers.getContractFactory("HouseholdRoots", admin)).deploy(registry.address);
        await roots.deployed();
    });

    it("publishes a root with its commitment list", async function () {
        const receipt = await (await roots.connect(commune).setRoot(ROOT_A, LEAVES)).wait();
        const published = receipt.events.find((event) => event.event === "CommitmentsPublished");
        const entry = await roots.rootAt(commune.address, 0);
        console.log(`      setRoot gas with ${LEAVES.length} commitments: ${receipt.gasUsed.toString()}`);

        assert.deepStrictEqual(published.args.commitments, LEAVES);
        assert.strictEqual(await roots.currentRoot(commune.address), ROOT_A);
        assert.strictEqual(await roots.communeOfRoot(ROOT_A), commune.address);
        assert.strictEqual(entry.count.toNumber(), LEAVES.length);
        assert.strictEqual(await roots.isCurrentRoot(ROOT_A), true);
    });

    it("keeps the history and only the newest root is current", async function () {
        await (await roots.connect(commune).setRoot(ROOT_A, LEAVES)).wait();
        await (await roots.connect(commune).setRoot(ROOT_B, [...LEAVES, leaf(4)])).wait();

        assert.strictEqual((await roots.versionCount(commune.address)).toNumber(), 2);
        assert.strictEqual((await roots.rootAt(commune.address, 0)).root, ROOT_A);
        assert.strictEqual(await roots.isCurrentRoot(ROOT_A), false);
        assert.strictEqual(await roots.isCurrentRoot(ROOT_B), true);
    });

    it("rejects a caller that is not a registered commune", async function () {
        await expectRevert(() => roots.connect(organization).setRoot(ROOT_A, LEAVES), "not a registered commune");
        await expectRevert(() => roots.connect(admin).setRoot(ROOT_A, LEAVES), "not a registered commune");
    });

    it("rejects an empty root, an empty list and more than 512 commitments", async function () {
        await expectRevert(() => roots.connect(commune).setRoot(ethers.constants.HashZero, LEAVES), "empty root");
        await expectRevert(() => roots.connect(commune).setRoot(ROOT_A, []), "empty commitment list");
        const tooMany = Array.from({ length: 513 }, (_, index) => leaf(index + 1));
        await expectRevert(() => roots.connect(commune).setRoot(ROOT_A, tooMany), "too many commitments");
    });

    it("never accepts a root twice, from the same or another commune", async function () {
        await (await roots.connect(commune).setRoot(ROOT_A, LEAVES)).wait();
        await (await roots.connect(commune).setRoot(ROOT_B, LEAVES)).wait();

        await expectRevert(() => roots.connect(commune).setRoot(ROOT_A, LEAVES), "root already published");
        await expectRevert(() => roots.connect(otherCommune).setRoot(ROOT_B, LEAVES), "root already published");
    });

    it("stops treating a root as current once its commune is revoked", async function () {
        await (await roots.connect(commune).setRoot(ROOT_A, LEAVES)).wait();
        await (await registry.revoke(commune.address)).wait();

        assert.strictEqual(await roots.isCurrentRoot(ROOT_A), false);
    });

    it("reports an unknown root as not current", async function () {
        assert.strictEqual(await roots.isCurrentRoot(ROOT_A), false);
        assert.strictEqual(await roots.currentRoot(commune.address), ethers.constants.HashZero);
    });
});
