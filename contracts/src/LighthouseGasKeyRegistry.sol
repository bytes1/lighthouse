// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {
    GasKeyCreateParams,
    GasKeyGrant,
    GasKeyUpdateParams,
    IGasKeyRegistry,
    OP_APPROVED_SWAP,
    OP_ERC20_TRANSFER,
    SponsorApprovalStatus
} from "./interfaces/IGasKeyRegistry.sol";

/// @title LighthouseGasKeyRegistry
/// @notice Canonical on-chain registry for unified agent GasKeys, asset limits, and independent sponsor consent.
/// @dev Asset permissions are controlled solely by the owning LighthouseWallet (`msg.sender == grant.wallet`).
///      Gas sponsorship permissions remain PENDING until independently approved by `grant.sponsor`.
contract LighthouseGasKeyRegistry is IGasKeyRegistry {
    uint8 internal constant VALID_OPS_MASK = OP_ERC20_TRANSFER | OP_APPROVED_SWAP;

    mapping(bytes32 => GasKeyGrant) private _grants;
    mapping(address => mapping(address => bytes32)) public override activeGrantId;
    mapping(address => uint256) public walletGrantNonces;

    error InvalidAgentAddress();
    error ActiveGrantAlreadyExists();
    error GrantNotFound();
    error UnauthorizedWallet();
    error UnauthorizedSponsor();
    error GrantRevoked();
    error GrantNotActiveYet();
    error GrantExpired();
    error InvalidOperationScope();
    error InvalidTokenConfig();
    error InvalidRecipientConfig();
    error InvalidAdapterConfig();
    error InvalidAssetLimits();
    error InvalidValidityWindow();
    error InvalidGasConfig();
    error AuthVersionMismatch();
    error AssetCapBelowSpent();
    error AssetLimitExceeded();
    error SponsorNotConfigured();
    error SponsorNotApproved();
    error ApprovedGasExceedsRequested();
    error ApprovedGasBelowUsed();
    error GasQuotaExceeded();
    error GasBudgetExceeded();

    event GasKeyRegistered(
        bytes32 indexed grantId,
        address indexed wallet,
        address indexed agent,
        address sponsor,
        uint8 allowedOpsMask,
        address allowedToken,
        uint256 maxAssetSpend,
        uint256 requestedGasBudget,
        uint64 validAfter,
        uint64 validUntil
    );
    event GasKeyUpdated(
        bytes32 indexed grantId,
        address indexed wallet,
        uint32 authVersion,
        uint256 maxAssetSpend,
        uint256 requestedGasBudget,
        SponsorApprovalStatus sponsorStatus
    );
    event GasKeyRevoked(
        bytes32 indexed grantId,
        address indexed wallet,
        address indexed agent,
        uint32 authVersion
    );
    event GasKeyAssetUsed(
        bytes32 indexed grantId,
        address indexed wallet,
        uint256 amount,
        uint256 totalAssetSpent,
        uint32 assetExecutions
    );
    event GasKeySponsorshipApproved(
        bytes32 indexed grantId,
        address indexed sponsor,
        uint256 approvedGasBudget,
        uint64 approvedMaxGasPerTx,
        uint32 approvedTxQuota
    );
    event GasKeySponsorshipRevoked(bytes32 indexed grantId, address indexed sponsor);
    event GasKeyGasUsed(
        bytes32 indexed grantId,
        address indexed sponsor,
        uint256 gasCostWei,
        uint256 totalGasSpentWei,
        uint32 gasTxUsed
    );

    /// @inheritdoc IGasKeyRegistry
    function registerGrant(
        GasKeyCreateParams calldata params
    ) external override returns (bytes32 grantId) {
        if (
            params.agent == address(0) ||
            params.agent == msg.sender ||
            params.agent == params.sponsor
        ) {
            revert InvalidAgentAddress();
        }
        if (activeGrantId[msg.sender][params.agent] != bytes32(0)) {
            revert ActiveGrantAlreadyExists();
        }

        _validatePolicyFields(
            msg.sender,
            params.sponsor,
            params.allowedOpsMask,
            params.allowedToken,
            params.allowedOutputToken,
            params.allowedAdapter,
            params.allowedRecipient,
            params.maxAssetSpend,
            params.maxSpendPerTx,
            params.requestedGasBudget,
            params.requestedMaxGasPerTx,
            params.requestedTxQuota,
            params.validAfter,
            params.validUntil
        );

        uint256 walletNonce = walletGrantNonces[msg.sender];
        unchecked {
            walletGrantNonces[msg.sender] = walletNonce + 1;
        }
        grantId = keccak256(
            abi.encode(block.chainid, msg.sender, params.agent, params.sponsor, walletNonce)
        );

        SponsorApprovalStatus initialStatus = params.sponsor == address(0)
            ? SponsorApprovalStatus.NONE
            : SponsorApprovalStatus.PENDING;

        _grants[grantId] = GasKeyGrant({
            grantId: grantId,
            wallet: msg.sender,
            agent: params.agent,
            sponsor: params.sponsor,
            createdAt: uint64(block.timestamp),
            allowedOpsMask: params.allowedOpsMask,
            allowedToken: params.allowedToken,
            allowedOutputToken: params.allowedOutputToken,
            allowedAdapter: params.allowedAdapter,
            allowedRecipient: params.allowedRecipient,
            maxAssetSpend: params.maxAssetSpend,
            maxSpendPerTx: params.maxSpendPerTx,
            requestedGasBudget: params.requestedGasBudget,
            requestedMaxGasPerTx: params.requestedMaxGasPerTx,
            requestedTxQuota: params.requestedTxQuota,
            sponsorStatus: initialStatus,
            approvedGasBudget: 0,
            approvedMaxGasPerTx: 0,
            approvedTxQuota: 0,
            validAfter: params.validAfter,
            validUntil: params.validUntil,
            authVersion: 1,
            revoked: false,
            assetSpent: 0,
            assetExecutions: 0,
            gasSpentWei: 0,
            gasTxUsed: 0
        });

        activeGrantId[msg.sender][params.agent] = grantId;

        emit GasKeyRegistered(
            grantId,
            msg.sender,
            params.agent,
            params.sponsor,
            params.allowedOpsMask,
            params.allowedToken,
            params.maxAssetSpend,
            params.requestedGasBudget,
            params.validAfter,
            params.validUntil
        );
    }

    /// @inheritdoc IGasKeyRegistry
    function updateGrant(GasKeyUpdateParams calldata params) external override {
        GasKeyGrant storage grant = _requireWalletGrant(params.grantId);
        if (grant.revoked) {
            revert GrantRevoked();
        }
        if (grant.authVersion != params.expectedAuthVersion) {
            revert AuthVersionMismatch();
        }
        if (params.maxAssetSpend < grant.assetSpent) {
            revert AssetCapBelowSpent();
        }

        _validatePolicyFields(
            msg.sender,
            grant.sponsor,
            params.allowedOpsMask,
            params.allowedToken,
            params.allowedOutputToken,
            params.allowedAdapter,
            params.allowedRecipient,
            params.maxAssetSpend,
            params.maxSpendPerTx,
            params.requestedGasBudget,
            params.requestedMaxGasPerTx,
            params.requestedTxQuota,
            params.validAfter,
            params.validUntil
        );

        bool gasChanged = grant.requestedGasBudget != params.requestedGasBudget ||
            grant.requestedMaxGasPerTx != params.requestedMaxGasPerTx ||
            grant.requestedTxQuota != params.requestedTxQuota;

        grant.allowedOpsMask = params.allowedOpsMask;
        grant.allowedToken = params.allowedToken;
        grant.allowedOutputToken = params.allowedOutputToken;
        grant.allowedAdapter = params.allowedAdapter;
        grant.allowedRecipient = params.allowedRecipient;
        grant.maxAssetSpend = params.maxAssetSpend;
        grant.maxSpendPerTx = params.maxSpendPerTx;
        grant.requestedGasBudget = params.requestedGasBudget;
        grant.requestedMaxGasPerTx = params.requestedMaxGasPerTx;
        grant.requestedTxQuota = params.requestedTxQuota;
        grant.validAfter = params.validAfter;
        grant.validUntil = params.validUntil;
        unchecked {
            grant.authVersion += 1;
        }

        // Changing requested gas bounds invalidates prior sponsor consent until sponsor re-approves.
        if (grant.sponsor != address(0) && gasChanged) {
            grant.sponsorStatus = SponsorApprovalStatus.PENDING;
            grant.approvedGasBudget = 0;
            grant.approvedMaxGasPerTx = 0;
            grant.approvedTxQuota = 0;
        }

        emit GasKeyUpdated(
            params.grantId,
            msg.sender,
            grant.authVersion,
            params.maxAssetSpend,
            params.requestedGasBudget,
            grant.sponsorStatus
        );
    }

    /// @inheritdoc IGasKeyRegistry
    function revokeGrant(bytes32 grantId, uint32 expectedAuthVersion) external override {
        GasKeyGrant storage grant = _requireWalletGrant(grantId);
        if (grant.revoked) {
            revert GrantRevoked();
        }
        if (grant.authVersion != expectedAuthVersion) {
            revert AuthVersionMismatch();
        }

        grant.revoked = true;
        unchecked {
            grant.authVersion += 1;
        }
        if (activeGrantId[msg.sender][grant.agent] == grantId) {
            activeGrantId[msg.sender][grant.agent] = bytes32(0);
        }
        if (
            grant.sponsorStatus == SponsorApprovalStatus.PENDING ||
            grant.sponsorStatus == SponsorApprovalStatus.APPROVED
        ) {
            grant.sponsorStatus = SponsorApprovalStatus.REVOKED;
        }

        emit GasKeyRevoked(grantId, msg.sender, grant.agent, grant.authVersion);
    }

    /// @inheritdoc IGasKeyRegistry
    function recordAssetUsage(bytes32 grantId, uint256 amount) external override {
        GasKeyGrant storage grant = _requireWalletGrant(grantId);
        if (grant.revoked) {
            revert GrantRevoked();
        }
        if (block.timestamp < grant.validAfter) {
            revert GrantNotActiveYet();
        }
        if (block.timestamp > grant.validUntil) {
            revert GrantExpired();
        }
        if (amount == 0 || amount > grant.maxSpendPerTx) {
            revert AssetLimitExceeded();
        }
        uint256 newSpent = grant.assetSpent + amount;
        if (newSpent > grant.maxAssetSpend) {
            revert AssetLimitExceeded();
        }

        grant.assetSpent = newSpent;
        unchecked {
            grant.assetExecutions += 1;
        }

        emit GasKeyAssetUsed(grantId, msg.sender, amount, newSpent, grant.assetExecutions);
    }

    /// @inheritdoc IGasKeyRegistry
    function approveSponsorship(
        bytes32 grantId,
        uint256 approvedGasBudget,
        uint64 approvedMaxGasPerTx,
        uint32 approvedTxQuota
    ) external override {
        GasKeyGrant storage grant = _grants[grantId];
        if (grant.wallet == address(0)) {
            revert GrantNotFound();
        }
        if (grant.sponsor == address(0)) {
            revert SponsorNotConfigured();
        }
        if (msg.sender != grant.sponsor) {
            revert UnauthorizedSponsor();
        }
        if (grant.revoked) {
            revert GrantRevoked();
        }
        if (block.timestamp > grant.validUntil) {
            revert GrantExpired();
        }
        if (approvedGasBudget == 0 || approvedMaxGasPerTx == 0 || approvedTxQuota == 0) {
            revert InvalidGasConfig();
        }
        if (
            approvedGasBudget > grant.requestedGasBudget ||
            approvedMaxGasPerTx > grant.requestedMaxGasPerTx ||
            approvedTxQuota > grant.requestedTxQuota
        ) {
            revert ApprovedGasExceedsRequested();
        }
        if (approvedGasBudget < grant.gasSpentWei || approvedTxQuota < grant.gasTxUsed) {
            revert ApprovedGasBelowUsed();
        }

        grant.sponsorStatus = SponsorApprovalStatus.APPROVED;
        grant.approvedGasBudget = approvedGasBudget;
        grant.approvedMaxGasPerTx = approvedMaxGasPerTx;
        grant.approvedTxQuota = approvedTxQuota;

        emit GasKeySponsorshipApproved(
            grantId,
            msg.sender,
            approvedGasBudget,
            approvedMaxGasPerTx,
            approvedTxQuota
        );
    }

    /// @inheritdoc IGasKeyRegistry
    function revokeSponsorship(bytes32 grantId) external override {
        GasKeyGrant storage grant = _grants[grantId];
        if (grant.wallet == address(0)) {
            revert GrantNotFound();
        }
        if (grant.sponsor == address(0)) {
            revert SponsorNotConfigured();
        }
        if (msg.sender != grant.sponsor) {
            revert UnauthorizedSponsor();
        }

        grant.sponsorStatus = SponsorApprovalStatus.REVOKED;
        emit GasKeySponsorshipRevoked(grantId, msg.sender);
    }

    /// @inheritdoc IGasKeyRegistry
    function recordGasUsage(bytes32 grantId, uint256 gasCostWei) external override {
        GasKeyGrant storage grant = _grants[grantId];
        if (grant.wallet == address(0)) {
            revert GrantNotFound();
        }
        if (grant.sponsor == address(0)) {
            revert SponsorNotConfigured();
        }
        if (msg.sender != grant.sponsor) {
            revert UnauthorizedSponsor();
        }
        if (grant.sponsorStatus != SponsorApprovalStatus.APPROVED) {
            revert SponsorNotApproved();
        }
        if (grant.revoked) {
            revert GrantRevoked();
        }
        if (block.timestamp < grant.validAfter) {
            revert GrantNotActiveYet();
        }
        if (block.timestamp > grant.validUntil) {
            revert GrantExpired();
        }
        if (uint256(grant.gasTxUsed) + 1 > grant.approvedTxQuota) {
            revert GasQuotaExceeded();
        }
        uint256 newGasSpent = grant.gasSpentWei + gasCostWei;
        if (newGasSpent > grant.approvedGasBudget) {
            revert GasBudgetExceeded();
        }

        grant.gasSpentWei = newGasSpent;
        unchecked {
            grant.gasTxUsed += 1;
        }

        emit GasKeyGasUsed(grantId, msg.sender, gasCostWei, newGasSpent, grant.gasTxUsed);
    }

    /// @inheritdoc IGasKeyRegistry
    function getGrant(bytes32 grantId) external view override returns (GasKeyGrant memory) {
        return _grants[grantId];
    }

    /// @inheritdoc IGasKeyRegistry
    function isSponsorApproved(bytes32 grantId) external view override returns (bool) {
        GasKeyGrant storage grant = _grants[grantId];
        return
            grant.wallet != address(0) &&
            !grant.revoked &&
            grant.sponsorStatus == SponsorApprovalStatus.APPROVED &&
            block.timestamp >= grant.validAfter &&
            block.timestamp <= grant.validUntil;
    }

    /// @inheritdoc IGasKeyRegistry
    function remainingAssetAllowance(bytes32 grantId) external view override returns (uint256) {
        GasKeyGrant storage grant = _grants[grantId];
        if (grant.wallet == address(0) || grant.revoked || block.timestamp > grant.validUntil) {
            return 0;
        }
        return grant.maxAssetSpend - grant.assetSpent;
    }

    function _requireWalletGrant(bytes32 grantId) private view returns (GasKeyGrant storage grant) {
        grant = _grants[grantId];
        if (grant.wallet == address(0)) {
            revert GrantNotFound();
        }
        if (grant.wallet != msg.sender) {
            revert UnauthorizedWallet();
        }
    }

    function _validatePolicyFields(
        address wallet,
        address sponsor,
        uint8 allowedOpsMask,
        address allowedToken,
        address allowedOutputToken,
        address allowedAdapter,
        address allowedRecipient,
        uint256 maxAssetSpend,
        uint256 maxSpendPerTx,
        uint256 requestedGasBudget,
        uint64 requestedMaxGasPerTx,
        uint32 requestedTxQuota,
        uint64 validAfter,
        uint64 validUntil
    ) private view {
        if (allowedOpsMask == 0 || (allowedOpsMask & ~VALID_OPS_MASK) != 0) {
            revert InvalidOperationScope();
        }
        if (allowedToken == address(0)) {
            revert InvalidTokenConfig();
        }
        if ((allowedOpsMask & OP_ERC20_TRANSFER) != 0) {
            if (allowedRecipient == address(0) || allowedRecipient == wallet) {
                revert InvalidRecipientConfig();
            }
        } else if (allowedRecipient != address(0)) {
            revert InvalidRecipientConfig();
        }

        if ((allowedOpsMask & OP_APPROVED_SWAP) != 0) {
            if (allowedOutputToken == address(0) || allowedOutputToken == allowedToken) {
                revert InvalidTokenConfig();
            }
            if (allowedAdapter == address(0) || allowedAdapter == wallet) {
                revert InvalidAdapterConfig();
            }
        } else {
            if (allowedOutputToken != address(0)) {
                revert InvalidTokenConfig();
            }
            if (allowedAdapter != address(0)) {
                revert InvalidAdapterConfig();
            }
        }

        if (maxAssetSpend == 0 || maxSpendPerTx == 0 || maxSpendPerTx > maxAssetSpend) {
            revert InvalidAssetLimits();
        }
        if (validUntil <= block.timestamp || validUntil <= validAfter) {
            revert InvalidValidityWindow();
        }

        if (sponsor == address(0)) {
            if (requestedGasBudget != 0 || requestedMaxGasPerTx != 0 || requestedTxQuota != 0) {
                revert InvalidGasConfig();
            }
        } else {
            if (requestedGasBudget == 0 || requestedMaxGasPerTx == 0 || requestedTxQuota == 0) {
                revert InvalidGasConfig();
            }
        }
    }
}
