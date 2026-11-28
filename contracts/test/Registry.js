const assert = require("assert");
const { ethers } = require("hardhat");
const { expectRevert, Role } = require("./helpers/revert");

describe("Registry", function () {
    let registry;
    let admin;
    let organization;
    let commune;
    let stranger;

    beforeEach(async function () {
        [admin, organization, commune, stranger] = await ethers.getSigners();
        registry = await (await ethers.getContractFactory("Registry", admin)).deploy();
        await registry.deployed();
    });

    it("lets the admin register an account with one role", async function () {
        await (await registry.register(organization.address, Role.Organization, "Charity A")).wait();

        assert.strictEqual(await registry.hasRole(organization.address, Role.Organization), true);
        assert.strictEqual(await registry.hasRole(organization.address, Role.Commune), false);
        assert.strictEqual(await registry.roleOf(organization.address), Role.Organization);
        assert.strictEqual(await registry.nameOf(organization.address), "Charity A");
    });

    it("rejects a register call from anyone but the admin", async function () {
        await expectRevert(() => registry.connect(stranger).register(stranger.address, Role.Commune, "Fake commune"), "not admin");
    });

    it("rejects an empty role, an empty name and a second registration", async function () {
        await expectRevert(() => registry.register(commune.address, Role.None, "Commune B"), "empty role");
        await expectRevert(() => registry.register(commune.address, Role.Commune, ""), "empty name");
        await (await registry.register(commune.address, Role.Commune, "Commune B")).wait();
        await expectRevert(() => registry.register(commune.address, Role.Organization, "Commune B"), "account already registered");
    });

    it("never reports the None role as held", async function () {
        assert.strictEqual(await registry.hasRole(stranger.address, Role.None), false);
    });

    it("revokes an account", async function () {
        await (await registry.register(commune.address, Role.Commune, "Commune B")).wait();
        await (await registry.revoke(commune.address)).wait();

        assert.strictEqual(await registry.hasRole(commune.address, Role.Commune), false);
        await expectRevert(() => registry.revoke(commune.address), "account not registered");
        await expectRevert(() => registry.connect(stranger).revoke(commune.address), "not admin");
    });
});
