// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

contract MyZkApp {
    address public verifierAddress;

    constructor(address _verifier) {
        verifierAddress = _verifier;
    }

    function verifyProof(bytes calldata proofAndSignals) external view returns (bool) {
        // Gọi thẳng vào fallback của verifier
        (bool success, ) = verifierAddress.staticcall(proofAndSignals);
        return success;
    }
}