// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

uint8 constant OP_ERC20_TRANSFER = 1 << 0;
uint8 constant OP_APPROVED_SWAP = 1 << 1;

enum SponsorApprovalStatus {
    NONE,
    PENDING,
    APPROVED,
    REVOKED
}

struct GasKeyCreateParams {
    address agent;
    address sponsor;
    uint8 allowedOpsMask;
    address allowedToken;
    address allowedOutputToken;
    address allowedAdapter;
    address allowedRecipient;
    uint256 maxAssetSpend;
    uint256 maxSpendPerTx;
    uint256 requestedGasBudget;
    uint64 requestedMaxGasPerTx;
    uint32 requestedTxQuota;
    uint64 validAfter;
    uint64 validUntil;
}

struct GasKeyUpdateParams {
    bytes32 grantId;
    uint32 expectedAuthVersion;
    uint8 allowedOpsMask;
    address allowedToken;
    address allowedOutputToken;
    address allowedAdapter;
    address allowedRecipient;
    uint256 maxAssetSpend;
    uint256 maxSpendPerTx;
    uint256 requestedGasBudget;
    uint64 requestedMaxGasPerTx;
    uint32 requestedTxQuota;
    uint64 validAfter;
    uint64 validUntil;
}

struct GasKeyGrant {
    bytes32 grantId;
    address wallet;
    address agent;
    address sponsor;
    uint64 createdAt;
    uint8 allowedOpsMask;
    address allowedToken;
    address allowedOutputToken;
    address allowedAdapter;
    address allowedRecipient;
    uint256 maxAssetSpend;
    uint256 maxSpendPerTx;
    uint256 requestedGasBudget;
    uint64 requestedMaxGasPerTx;
    uint32 requestedTxQuota;
    SponsorApprovalStatus sponsorStatus;
    uint256 approvedGasBudget;
    uint64 approvedMaxGasPerTx;
    uint32 approvedTxQuota;
    uint64 validAfter;
    uint64 validUntil;
    uint32 authVersion;
    bool revoked;
    uint256 assetSpent;
    uint32 assetExecutions;
    uint256 gasSpentWei;
    uint32 gasTxUsed;
}

interface IGasKeyRegistry {
    function registerGrant(GasKeyCreateParams calldata params) external returns (bytes32 grantId);

    function updateGrant(GasKeyUpdateParams calldata params) external;

    function revokeGrant(bytes32 grantId, uint32 expectedAuthVersion) external;

    function recordAssetUsage(bytes32 grantId, uint256 amount) external;

    function approveSponsorship(
        bytes32 grantId,
        uint256 approvedGasBudget,
        uint64 approvedMaxGasPerTx,
        uint32 approvedTxQuota
    ) external;

    function revokeSponsorship(bytes32 grantId) external;

    function recordGasUsage(bytes32 grantId, uint256 gasCostWei) external;

    function getGrant(bytes32 grantId) external view returns (GasKeyGrant memory);

    function activeGrantId(address wallet, address agent) external view returns (bytes32);

    function isSponsorApproved(bytes32 grantId) external view returns (bool);

    function remainingAssetAllowance(bytes32 grantId) external view returns (uint256);
}
