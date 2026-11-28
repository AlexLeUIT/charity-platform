// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./Registry.sol";

contract DonationLedger {
    struct Batch {
        address organization;
        bytes32 batchRoot;
        uint256 count;
        uint256 total;
        uint256 recordedAt;
    }

    Registry public immutable registry;

    Batch[] private batches;
    mapping(bytes32 => bool) public recordedBatchRoot;
    mapping(address => uint256) public totalByOrganization;
    uint256 public totalDonated;

    event BatchRecorded(
        uint256 indexed batchId,
        address indexed organization,
        bytes32 indexed batchRoot,
        uint256[] amounts,
        uint256 total
    );

    constructor(Registry registry_) {
        require(address(registry_).code.length > 0, "invalid registry");

        registry = registry_;
    }

    function recordBatch(bytes32 batchRoot, uint256[] calldata amounts, uint256 total) external returns (uint256 batchId) {
        require(registry.hasRole(msg.sender, Registry.Role.Organization), "not a registered organization");
        require(batchRoot != bytes32(0), "empty batch root");
        require(!recordedBatchRoot[batchRoot], "batch already recorded");
        require(amounts.length > 0, "empty batch");

        uint256 sum;
        for (uint256 i = 0; i < amounts.length; i++) {
            require(amounts[i] > 0, "empty donation");
            sum += amounts[i];
        }
        require(sum == total, "total differs from amounts");

        batchId = batches.length;
        batches.push(Batch(msg.sender, batchRoot, amounts.length, total, block.timestamp));
        recordedBatchRoot[batchRoot] = true;
        totalByOrganization[msg.sender] += total;
        totalDonated += total;

        emit BatchRecorded(batchId, msg.sender, batchRoot, amounts, total);
    }

    function batchCount() external view returns (uint256) {
        return batches.length;
    }

    function batchAt(uint256 batchId) external view returns (Batch memory) {
        return batches[batchId];
    }
}
