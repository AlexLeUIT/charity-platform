// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "./Registry.sol";
import "./HouseholdRoots.sol";
import "./PoseidonT3.sol";

contract Disbursement {
    enum Method {
        Cash,
        Transfer
    }

    enum Status {
        Recorded,
        AwaitingConfirmation,
        Confirmed,
        Disputed,
        Resolved
    }

    struct Payout {
        bytes32 nf;
        bytes32 root;
        uint256 epoch;
        address organization;
        uint256 amount;
        Method method;
        bytes32 transferFingerprint;
        Status status;
        uint256 recordedAt;
    }

    uint256 public constant SCALAR_FIELD =
        21888242871839275222246405745257275088548364400416034343698204186575808495617;
    uint256 public constant PUBLIC_INPUT_COUNT = 5;
    uint256 public constant CONFIRM_LABEL = 0x636861726974793a636f6e6669726d;
    uint256 public constant DISPUTE_LABEL = 0x636861726974793a64697370757465;

    Registry public immutable registry;
    HouseholdRoots public immutable householdRoots;
    address public immutable verifier;
    uint256 public immutable calldataBytes;
    uint256 public immutable maxPerNullifier;
    uint256 public immutable disputeWindow;
    PoseidonT3 public immutable poseidon;

    Payout[] private payouts;
    mapping(bytes32 => bool) public usedProof;
    mapping(bytes32 => uint256) public receiptCount;
    mapping(uint256 => uint256) public totalByEpoch;
    mapping(uint256 => uint256) public recipientsByEpoch;
    mapping(uint256 => uint256) public repeatRecipientsByEpoch;
    mapping(uint256 => uint256) public confirmedByEpoch;
    mapping(uint256 => uint256) public disputesByEpoch;
    mapping(uint256 => uint256) public resolvedByEpoch;
    mapping(uint256 => bytes32) public resolutionEvidence;
    uint256 public totalDisbursed;

    event PayoutRecorded(
        uint256 indexed payoutId,
        bytes32 indexed nf,
        uint256 indexed epoch,
        address organization,
        uint256 amount,
        Method method,
        bytes32 transferFingerprint,
        uint256 receiptCount
    );

    event ReceiptConfirmed(uint256 indexed payoutId, bytes32 indexed nf, uint256 indexed epoch);
    event PayoutDisputed(uint256 indexed payoutId, bytes32 indexed nf, uint256 indexed epoch);
    event DisputeResolved(uint256 indexed payoutId, address indexed resolver, bytes32 evidence);

    constructor(
        Registry registry_,
        HouseholdRoots householdRoots_,
        address verifier_,
        uint256 calldataBytes_,
        uint256 maxPerNullifier_,
        uint256 disputeWindow_,
        PoseidonT3 poseidon_
    ) {
        require(address(registry_).code.length > 0, "invalid registry");
        require(address(householdRoots_).code.length > 0, "invalid household roots");
        require(verifier_.code.length > 0, "invalid verifier");
        require(calldataBytes_ > PUBLIC_INPUT_COUNT * 32 && calldataBytes_ % 32 == 0, "invalid calldata size");
        require(disputeWindow_ > 0, "empty dispute window");
        require(address(poseidon_).code.length > 0, "invalid poseidon");

        registry = registry_;
        householdRoots = householdRoots_;
        verifier = verifier_;
        calldataBytes = calldataBytes_;
        maxPerNullifier = maxPerNullifier_;
        disputeWindow = disputeWindow_;
        poseidon = poseidon_;
    }

    function payHousehold(
        bytes calldata proofAndSignals,
        Method method,
        bytes32 transferFingerprint
    ) external returns (uint256 payoutId) {
        Payout memory payout = checkedPayout(proofAndSignals, method, transferFingerprint);
        uint256 count = verifyAndCount(proofAndSignals, payout.nf);

        payoutId = store(payout, count);
    }

    function confirmReceipt(uint256 payoutId, bytes calldata proofAndSignals) external {
        require(payoutId < payouts.length, "unknown payout");
        Payout storage payout = payouts[payoutId];

        require(payout.method == Method.Transfer, "only a transfer can be confirmed");
        require(payout.status == Status.AwaitingConfirmation, "payout is not awaiting confirmation");
        acceptRecipientProof(payout, proofAndSignals, confirmTag(payoutId), "proof is not a confirmation of this payout");

        payout.status = Status.Confirmed;
        confirmedByEpoch[payout.epoch] += 1;

        emit ReceiptConfirmed(payoutId, payout.nf, payout.epoch);
    }

    function disputePayout(uint256 payoutId, bytes calldata proofAndSignals) external {
        require(payoutId < payouts.length, "unknown payout");
        Payout storage payout = payouts[payoutId];

        require(payout.method == Method.Transfer, "only a transfer can be disputed");
        require(payout.status == Status.AwaitingConfirmation, "payout is not awaiting confirmation");
        require(block.timestamp <= payout.recordedAt + disputeWindow, "dispute window closed");
        acceptRecipientProof(payout, proofAndSignals, disputeTag(payoutId), "proof is not a dispute of this payout");

        payout.status = Status.Disputed;
        disputesByEpoch[payout.epoch] += 1;

        emit PayoutDisputed(payoutId, payout.nf, payout.epoch);
    }

    function resolveDispute(uint256 payoutId, bytes32 evidence) external {
        require(payoutId < payouts.length, "unknown payout");
        Payout storage payout = payouts[payoutId];

        require(payout.status == Status.Disputed, "payout is not disputed");
        require(evidence != bytes32(0), "empty evidence");
        require(canResolve(msg.sender, payout.root), "not allowed to resolve");

        payout.status = Status.Resolved;
        resolutionEvidence[payoutId] = evidence;
        resolvedByEpoch[payout.epoch] += 1;

        emit DisputeResolved(payoutId, msg.sender, evidence);
    }

    function canResolve(address account, bytes32 root) public view returns (bool) {
        if (account == registry.admin()) {
            return true;
        }

        return
            account == householdRoots.communeOfRoot(root) &&
            registry.hasRole(account, Registry.Role.Commune);
    }

    function disputeTag(uint256 payoutId) public view returns (uint256) {
        return poseidon.hash(DISPUTE_LABEL, uint256(uint160(address(this))), payoutId);
    }

    function confirmTag(uint256 payoutId) public view returns (uint256) {
        return poseidon.hash(CONFIRM_LABEL, uint256(uint160(address(this))), payoutId);
    }

    function payoutCount() external view returns (uint256) {
        return payouts.length;
    }

    function payoutAt(uint256 payoutId) external view returns (Payout memory) {
        return payouts[payoutId];
    }

    function checkedPayout(
        bytes calldata proofAndSignals,
        Method method,
        bytes32 transferFingerprint
    ) private view returns (Payout memory payout) {
        require(proofAndSignals.length == calldataBytes, "invalid proof calldata");
        requireCanonical(proofAndSignals);

        payout.root = bytes32(proofAndSignals[0:32]);
        payout.nf = bytes32(proofAndSignals[32:64]);
        payout.amount = uint256(bytes32(proofAndSignals[64:96]));
        payout.epoch = uint256(bytes32(proofAndSignals[96:128]));
        payout.organization = msg.sender;
        payout.method = method;
        payout.transferFingerprint = transferFingerprint;
        payout.status = method == Method.Transfer ? Status.AwaitingConfirmation : Status.Recorded;
        payout.recordedAt = block.timestamp;

        require(registry.hasRole(msg.sender, Registry.Role.Organization), "not a registered organization");
        require(uint256(bytes32(proofAndSignals[128:160])) == uint256(uint160(msg.sender)), "organization differs from proof");
        require(householdRoots.isCurrentRoot(payout.root), "root is not current");
        require(payout.amount > 0, "empty amount");
        if (method == Method.Transfer) {
            require(transferFingerprint != bytes32(0), "transfer needs a fingerprint");
        } else {
            require(transferFingerprint == bytes32(0), "cash takes no fingerprint");
        }
    }

    function verifyAndCount(bytes calldata proofAndSignals, bytes32 nf) private returns (uint256 count) {
        bytes32 proofHash = keccak256(proofAndSignals);
        require(!usedProof[proofHash], "proof already used");

        count = receiptCount[nf] + 1;
        require(maxPerNullifier == 0 || count <= maxPerNullifier, "nullifier limit reached");

        (bool ok, ) = verifier.staticcall(proofAndSignals);
        require(ok, "invalid proof");

        usedProof[proofHash] = true;
        receiptCount[nf] = count;
    }

    function store(Payout memory payout, uint256 count) private returns (uint256 payoutId) {
        totalByEpoch[payout.epoch] += payout.amount;
        totalDisbursed += payout.amount;
        if (count == 1) {
            recipientsByEpoch[payout.epoch] += 1;
        } else if (count == 2) {
            repeatRecipientsByEpoch[payout.epoch] += 1;
        }

        payoutId = payouts.length;
        payouts.push(payout);

        emit PayoutRecorded(
            payoutId,
            payout.nf,
            payout.epoch,
            payout.organization,
            payout.amount,
            payout.method,
            payout.transferFingerprint,
            count
        );
    }

    function acceptRecipientProof(
        Payout storage payout,
        bytes calldata proofAndSignals,
        uint256 tag,
        string memory tagError
    ) private {
        require(proofAndSignals.length == calldataBytes, "invalid proof calldata");
        requireCanonical(proofAndSignals);
        require(bytes32(proofAndSignals[0:32]) == payout.root, "root differs from payout");
        require(bytes32(proofAndSignals[32:64]) == payout.nf, "nf differs from payout");
        require(uint256(bytes32(proofAndSignals[64:96])) == payout.amount, "amount differs from payout");
        require(uint256(bytes32(proofAndSignals[96:128])) == payout.epoch, "epoch differs from payout");
        require(uint256(bytes32(proofAndSignals[128:160])) == tag, tagError);

        bytes32 proofHash = keccak256(proofAndSignals);
        require(!usedProof[proofHash], "proof already used");

        (bool ok, ) = verifier.staticcall(proofAndSignals);
        require(ok, "invalid proof");

        usedProof[proofHash] = true;
    }

    function requireCanonical(bytes calldata proofAndSignals) private pure {
        for (uint256 offset = 0; offset < proofAndSignals.length; offset += 32) {
            require(uint256(bytes32(proofAndSignals[offset:offset + 32])) < SCALAR_FIELD, "non-canonical proof word");
        }
    }
}
