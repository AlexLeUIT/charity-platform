const { ethers } = require("hardhat");

async function main() {
    const Verifier = await ethers.getContractFactory("Halo2Verifier");
    const verifier = await Verifier.deploy();
    await verifier.deployed();

    const MyZkApp = await ethers.getContractFactory("MyZkApp");
    const app = await MyZkApp.deploy(verifier.address);
    await app.deployed();

    console.log("Verifier:", verifier.address);
    console.log("MyZkApp:", app.address);
}

main(); 