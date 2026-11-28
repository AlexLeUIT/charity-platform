// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./Registry.sol";

contract HouseholdRoots {
    struct RootEntry {
        bytes32 root;
        uint256 count;
        uint256 publishedAt;
    }

    uint256 public constant MAX_LEAVES = 512;

    Registry public immutable registry;

    mapping(address => RootEntry[]) private history;
    mapping(bytes32 => address) public communeOfRoot;

    event RootPublished(address indexed commune, uint256 indexed version, bytes32 indexed root, uint256 count);
    event CommitmentsPublished(bytes32 indexed root, bytes32[] commitments);

    constructor(Registry registry_) {
        require(address(registry_).code.length > 0, "invalid registry");

        registry = registry_;
    }

    function setRoot(bytes32 root, bytes32[] calldata commitments) external {
        require(registry.hasRole(msg.sender, Registry.Role.Commune), "not a registered commune");
        require(root != bytes32(0), "empty root");
        require(commitments.length > 0, "empty commitment list");
        require(commitments.length <= MAX_LEAVES, "too many commitments");
        require(communeOfRoot[root] == address(0), "root already published");

        communeOfRoot[root] = msg.sender;
        history[msg.sender].push(RootEntry(root, commitments.length, block.timestamp));

        emit RootPublished(msg.sender, history[msg.sender].length - 1, root, commitments.length);
        emit CommitmentsPublished(root, commitments);
    }

    function currentRoot(address commune) public view returns (bytes32) {
        RootEntry[] storage entries = history[commune];

        if (entries.length == 0) {
            return bytes32(0);
        }

        return entries[entries.length - 1].root;
    }

    function isCurrentRoot(bytes32 root) external view returns (bool) {
        address commune = communeOfRoot[root];

        return
            commune != address(0) &&
            registry.hasRole(commune, Registry.Role.Commune) &&
            currentRoot(commune) == root;
    }

    function versionCount(address commune) external view returns (uint256) {
        return history[commune].length;
    }

    function rootAt(address commune, uint256 version) external view returns (RootEntry memory) {
        return history[commune][version];
    }
}
