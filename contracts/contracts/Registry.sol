// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

contract Registry {
    enum Role {
        None,
        Organization,
        Commune,
        Institution
    }

    struct Account {
        Role role;
        string name;
    }

    address public immutable admin;

    mapping(address => Account) private accounts;

    event AccountRegistered(address indexed account, Role role, string name);
    event AccountRevoked(address indexed account, Role role);

    constructor() {
        admin = msg.sender;
    }

    modifier onlyAdmin() {
        require(msg.sender == admin, "not admin");
        _;
    }

    function register(address account, Role role, string calldata name) external onlyAdmin {
        require(account != address(0), "empty account");
        require(role != Role.None, "empty role");
        require(bytes(name).length > 0, "empty name");
        require(accounts[account].role == Role.None, "account already registered");

        accounts[account] = Account(role, name);

        emit AccountRegistered(account, role, name);
    }

    function revoke(address account) external onlyAdmin {
        Role role = accounts[account].role;
        require(role != Role.None, "account not registered");

        delete accounts[account];

        emit AccountRevoked(account, role);
    }

    function hasRole(address account, Role role) external view returns (bool) {
        return role != Role.None && accounts[account].role == role;
    }

    function roleOf(address account) external view returns (Role) {
        return accounts[account].role;
    }

    function nameOf(address account) external view returns (string memory) {
        return accounts[account].name;
    }
}
