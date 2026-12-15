// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IERC165, ISponsor, PaymentContext} from "./interfaces/ISponsor.sol";
import {ISponsorRegistry} from "./interfaces/ISponsorRegistry.sol";
import {
    GasKeyGrant,
    IGasKeyRegistry,
    SponsorApprovalStatus
} from "./interfaces/IGasKeyRegistry.sol";
import {LighthouseWallet} from "./LighthouseWallet.sol";
import {LighthouseWalletFactory} from "./LighthouseWalletFactory.sol";

/// @title LighthouseSponsor
/// @notice Pharos native `willPay(PaymentContext)` sponsorship policy enforcing independent sponsor
///         consent, per-wallet/per-agent gas budgets, strict call isolation, and atomic concurrency pools.
/// @dev Pinned to PharosNetwork/pharos-proposal commit 64682a4369f17d061ebabb3bc8e3eddc4a39bb46.
///      Conservative accounting caveat: the pinned EIP provides no post-execution refund/settlement
///      callback and no EVM-level signal separating native 0x53 `willPay` from a direct self-paid
///      EOA call (`msg.sender == tx.origin == ctx.sender`). Therefore, `willPay` conservatively
///      reserves worst-case `gasLimit * maxFeePerGas` per accepted call and enforces `tx.origin == ctx.sender`
///      and `msg.sender == ctx.sender` to block third-party and contract-mediated spoofing.
contract LighthouseSponsor is ISponsor, IERC165, ReentrancyGuard {
    uint256 public constant MAX_PAYER_DATA_LENGTH = 256;
    /// @dev 4-byte selector + 9 static 32-byte words for `LighthouseWallet.AgentOperation`.
    uint256 public constant EXPECTED_EXEC_GASKEY_CALLDATA_LEN = 4 + 9 * 32;

    bytes32 public constant REASON_OK = "OK";
    bytes32 public constant REASON_PAUSED = "PAUSED";
    bytes32 public constant REASON_WRONG_CHAIN = "WRONG_CHAIN";
    bytes32 public constant REASON_CALLER_MISMATCH = "CALLER_MISMATCH";
    bytes32 public constant REASON_NESTED_CALL = "NESTED_CALL";
    bytes32 public constant REASON_PAYER_DATA_TOO_LARGE = "PAYER_DATA_TOO_LARGE";
    bytes32 public constant REASON_INVALID_CALL_COUNT = "INVALID_CALL_COUNT";
    bytes32 public constant REASON_INVALID_TARGET = "INVALID_TARGET";
    bytes32 public constant REASON_NONZERO_VALUE = "NONZERO_VALUE";
    bytes32 public constant REASON_INVALID_ENTRYPOINT = "INVALID_ENTRYPOINT";
    bytes32 public constant REASON_INVALID_CALLDATA_LEN = "INVALID_CALLDATA_LEN";
    bytes32 public constant REASON_INVALID_ACTION_CALLDATA = "INVALID_ACTION_CALLDATA";
    bytes32 public constant REASON_NO_ACTIVE_GRANT = "NO_ACTIVE_GRANT";
    bytes32 public constant REASON_CALLDATA_GRANT_MISMATCH = "CALLDATA_GRANT_MISMATCH";
    bytes32 public constant REASON_WRONG_SPONSOR = "WRONG_SPONSOR";
    bytes32 public constant REASON_SPONSOR_NOT_APPROVED = "SPONSOR_NOT_APPROVED";
    bytes32 public constant REASON_GRANT_REVOKED = "GRANT_REVOKED";
    bytes32 public constant REASON_OUTSIDE_VALIDITY_WINDOW = "OUTSIDE_VALIDITY_WINDOW";
    bytes32 public constant REASON_AUTH_VERSION_MISMATCH = "AUTH_VERSION_MISMATCH";
    bytes32 public constant REASON_INVALID_FEE_PARAMS = "INVALID_FEE_PARAMS";
    bytes32 public constant REASON_GAS_PRICE_TOO_HIGH = "GAS_PRICE_TOO_HIGH";
    bytes32 public constant REASON_GAS_LIMIT_EXCEEDED = "GAS_LIMIT_EXCEEDED";
    bytes32 public constant REASON_NONCE_ALREADY_USED = "NONCE_ALREADY_USED";
    bytes32 public constant REASON_TX_QUOTA_EXCEEDED = "TX_QUOTA_EXCEEDED";
    bytes32 public constant REASON_GAS_BUDGET_EXCEEDED = "GAS_BUDGET_EXCEEDED";
    bytes32 public constant REASON_POOL_EXHAUSTED = "POOL_EXHAUSTED";
    bytes32 public constant REASON_PENDING_WITHDRAWAL = "PENDING_WITHDRAWAL";
    bytes32 public constant REASON_INSUFFICIENT_VAULT = "INSUFFICIENT_VAULT";

    struct SponsorGrantPolicy {
        bool active;
        uint32 approvedAuthVersion;
        uint64 approvedMaxGasPerTx;
        uint32 txQuota;
        uint32 txUsed;
        uint256 gasBudgetWei;
        uint256 gasReservedWei;
        bytes32 poolId;
    }

    struct ConcurrencyPool {
        uint32 maxSlots;
        uint32 usedSlots;
        bool active;
    }

    ISponsorRegistry public immutable sponsorRegistry;
    IGasKeyRegistry public immutable gasKeyRegistry;
    LighthouseWalletFactory public immutable walletFactory;

    address public admin;
    bool public paused;
    uint256 public maxAllowedGasPrice;
    uint256 public totalCommittedBudgetWei;
    uint256 public totalReservedGasWei;

    mapping(bytes32 => SponsorGrantPolicy) private _policies;
    mapping(bytes32 => ConcurrencyPool) private _pools;
    mapping(bytes32 => mapping(uint64 => bool)) public consumedGrantNonces;

    error ZeroAddress();
    error UnauthorizedAdmin();
    error InvalidAmount();
    error InvalidPoolConfig();
    error PoolNotActive();
    error InvalidGrant();
    error InvalidApprovalBounds();
    error PendingWithdrawalActive();
    error InsufficientBackingFunds(uint256 available, uint256 required);
    error WithdrawalExceedsUncommitted(uint256 uncommitted, uint256 requested);
    error NativeTransferFailed();

    event AdminTransferred(address indexed previousAdmin, address indexed newAdmin);
    event PausedSet(bool paused);
    event MaxAllowedGasPriceUpdated(uint256 maxAllowedGasPrice);
    event VaultFundedAndLocked(address indexed sender, uint256 amountWei);
    event UncommittedWithdrawRequested(uint256 amountWei);
    event WithdrawClaimed(address indexed recipient, uint256 amountWei);
    event ConcurrencyPoolConfigured(bytes32 indexed poolId, uint32 maxSlots, bool active);
    event SponsorPolicyApproved(
        bytes32 indexed grantId,
        address indexed wallet,
        address indexed agent,
        uint32 authVersion,
        uint256 approvedGasBudget,
        uint64 approvedMaxGasPerTx,
        uint32 approvedTxQuota,
        bytes32 poolId
    );
    event SponsorPolicyRevoked(bytes32 indexed grantId, uint256 releasedBudgetWei);
    event SponsorshipAuthorized(
        bytes32 indexed grantId,
        address indexed wallet,
        address indexed agent,
        uint64 txNonce,
        uint64 gasLimit,
        uint256 maxFeePerGas,
        uint256 reservedMaxFeeWei,
        uint32 txUsed,
        uint256 gasReservedWei,
        bytes32 poolId
    );
    event SponsorshipRejected(
        address indexed caller,
        address indexed claimedSender,
        uint64 txNonce,
        bytes32 reasonCode
    );

    modifier onlyAdmin() {
        if (msg.sender != admin) {
            revert UnauthorizedAdmin();
        }
        _;
    }

    constructor(
        address _sponsorRegistry,
        address _gasKeyRegistry,
        address _walletFactory,
        uint256 _maxAllowedGasPrice
    ) {
        if (
            _sponsorRegistry == address(0) ||
            _gasKeyRegistry == address(0) ||
            _walletFactory == address(0)
        ) {
            revert ZeroAddress();
        }
        if (_maxAllowedGasPrice == 0) {
            revert InvalidAmount();
        }
        sponsorRegistry = ISponsorRegistry(_sponsorRegistry);
        gasKeyRegistry = IGasKeyRegistry(_gasKeyRegistry);
        walletFactory = LighthouseWalletFactory(_walletFactory);
        admin = msg.sender;
        maxAllowedGasPrice = _maxAllowedGasPrice;
    }

    function transferAdmin(address newAdmin) external onlyAdmin {
        if (newAdmin == address(0)) revert ZeroAddress();
        address prev = admin;
        admin = newAdmin;
        emit AdminTransferred(prev, newAdmin);
    }

    function setPaused(bool _paused) external onlyAdmin {
        paused = _paused;
        emit PausedSet(_paused);
    }

    function setRegistryMaxGasPrice(uint256 newMaxGasPrice) external onlyAdmin {
        if (newMaxGasPrice == 0) revert InvalidAmount();
        maxAllowedGasPrice = newMaxGasPrice;
        sponsorRegistry.setMaxGasPrice(newMaxGasPrice);
        emit MaxAllowedGasPriceUpdated(newMaxGasPrice);
    }

    function fundAndLock() external payable onlyAdmin {
        if (msg.value == 0) revert InvalidAmount();
        sponsorRegistry.lock{value: msg.value}();
        emit VaultFundedAndLocked(msg.sender, msg.value);
    }

    /// @notice Withdraws only uncommitted vault funds, protecting existing A/B allocations.
    function requestUncommittedWithdraw(uint256 amount) external onlyAdmin {
        if (amount == 0) revert InvalidAmount();
        uint256 locked = sponsorRegistry.lockedBalanceOf(address(this));
        uint256 uncommitted = locked > totalCommittedBudgetWei
            ? locked - totalCommittedBudgetWei
            : 0;
        if (amount > uncommitted) {
            revert WithdrawalExceedsUncommitted(uncommitted, amount);
        }
        sponsorRegistry.withdraw(amount);
        emit UncommittedWithdrawRequested(amount);
    }

    function claimWithdraw(address payable to) external onlyAdmin nonReentrant {
        if (to == address(0)) revert ZeroAddress();
        uint256 beforeBal = address(this).balance;
        sponsorRegistry.claim();
        uint256 claimed = address(this).balance - beforeBal;
        if (claimed > 0) {
            (bool ok, ) = to.call{value: claimed}("");
            if (!ok) revert NativeTransferFailed();
        }
        emit WithdrawClaimed(to, claimed);
    }

    /// @notice Configures an optional concurrency micro-pool (e.g., maxSlots = 1 for Challenge 5C).
    function configurePool(bytes32 poolId, uint32 maxSlots, bool active) external onlyAdmin {
        if (poolId == bytes32(0)) revert InvalidPoolConfig();
        ConcurrencyPool storage pool = _pools[poolId];
        if (maxSlots < pool.usedSlots) revert InvalidPoolConfig();
        pool.maxSlots = maxSlots;
        pool.active = active;
        emit ConcurrencyPoolConfigured(poolId, maxSlots, active);
    }

    /// @notice Independently approves a pending/updated GasKey sponsorship allocation.
    function approveGasKeySponsorship(
        bytes32 grantId,
        uint256 approvedGasBudget,
        uint64 approvedMaxGasPerTx,
        uint32 approvedTxQuota,
        bytes32 poolId
    ) external onlyAdmin {
        GasKeyGrant memory grant = gasKeyRegistry.getGrant(grantId);
        if (
            grant.wallet == address(0) ||
            !walletFactory.isDeployed(grant.wallet) ||
            grant.sponsor != address(this) ||
            grant.revoked ||
            block.timestamp > grant.validUntil ||
            gasKeyRegistry.activeGrantId(grant.wallet, grant.agent) != grantId
        ) {
            revert InvalidGrant();
        }
        if (
            approvedGasBudget == 0 ||
            approvedMaxGasPerTx == 0 ||
            approvedTxQuota == 0 ||
            approvedGasBudget > grant.requestedGasBudget ||
            approvedMaxGasPerTx > grant.requestedMaxGasPerTx ||
            approvedTxQuota > grant.requestedTxQuota ||
            approvedGasBudget < grant.gasSpentWei ||
            approvedTxQuota < grant.gasTxUsed
        ) {
            revert InvalidApprovalBounds();
        }
        if (poolId != bytes32(0) && !_pools[poolId].active) {
            revert PoolNotActive();
        }

        (uint256 pendingWithdraw, ) = sponsorRegistry.withdrawalOf(address(this));
        if (pendingWithdraw != 0) {
            revert PendingWithdrawalActive();
        }

        SponsorGrantPolicy storage policy = _policies[grantId];
        uint256 prevRemaining = policy.active && policy.gasBudgetWei > policy.gasReservedWei
            ? policy.gasBudgetWei - policy.gasReservedWei
            : 0;
        uint256 newRemaining = approvedGasBudget - grant.gasSpentWei;
        uint256 nextCommitted = totalCommittedBudgetWei - prevRemaining + newRemaining;

        uint256 locked = sponsorRegistry.lockedBalanceOf(address(this));
        if (locked < nextCommitted) {
            revert InsufficientBackingFunds(locked, nextCommitted);
        }

        totalCommittedBudgetWei = nextCommitted;
        policy.active = true;
        policy.approvedAuthVersion = grant.authVersion;
        policy.approvedMaxGasPerTx = approvedMaxGasPerTx;
        policy.txQuota = approvedTxQuota;
        policy.txUsed = grant.gasTxUsed;
        policy.gasBudgetWei = approvedGasBudget;
        policy.gasReservedWei = grant.gasSpentWei;
        policy.poolId = poolId;

        gasKeyRegistry.approveSponsorship(
            grantId,
            approvedGasBudget,
            approvedMaxGasPerTx,
            approvedTxQuota
        );

        emit SponsorPolicyApproved(
            grantId,
            grant.wallet,
            grant.agent,
            grant.authVersion,
            approvedGasBudget,
            approvedMaxGasPerTx,
            approvedTxQuota,
            poolId
        );
    }

    /// @notice Revokes sponsorship for a grant and releases its remaining uncommitted budget.
    function revokeGasKeySponsorship(bytes32 grantId) external onlyAdmin {
        SponsorGrantPolicy storage policy = _policies[grantId];
        uint256 released = 0;
        if (policy.active) {
            if (policy.gasBudgetWei > policy.gasReservedWei) {
                released = policy.gasBudgetWei - policy.gasReservedWei;
                totalCommittedBudgetWei -= released;
            }
            policy.active = false;
        }
        gasKeyRegistry.revokeSponsorship(grantId);
        emit SponsorPolicyRevoked(grantId, released);
    }

    /// @notice Non-mutating preflight evaluation for SDK / diagnostic checks.
    function preflightWillPay(
        PaymentContext calldata ctx
    )
        external
        view
        returns (bool willing, bytes32 reasonCode, bytes32 grantId, uint256 maxFeeWei)
    {
        return _evaluateWillPay(ctx, ctx.sender, false);
    }

    /// @inheritdoc ISponsor
    function willPay(PaymentContext calldata ctx) external override nonReentrant returns (bool willing) {
        (
            bool ok,
            bytes32 reasonCode,
            bytes32 grantId,
            uint256 maxFeeWei
        ) = _evaluateWillPay(ctx, msg.sender, true);

        if (!ok) {
            emit SponsorshipRejected(msg.sender, ctx.sender, ctx.nonce, reasonCode);
            return false;
        }

        SponsorGrantPolicy storage policy = _policies[grantId];
        consumedGrantNonces[grantId][ctx.nonce] = true;
        unchecked {
            policy.txUsed += 1;
        }
        policy.gasReservedWei += maxFeeWei;
        totalCommittedBudgetWei -= maxFeeWei;
        totalReservedGasWei += maxFeeWei;

        if (policy.poolId != bytes32(0)) {
            unchecked {
                _pools[policy.poolId].usedSlots += 1;
            }
        }

        gasKeyRegistry.recordGasUsage(grantId, maxFeeWei);

        emit SponsorshipAuthorized(
            grantId,
            ctx.calls[0].to,
            msg.sender,
            ctx.nonce,
            ctx.gasLimit,
            ctx.maxFeePerGas,
            maxFeeWei,
            policy.txUsed,
            policy.gasReservedWei,
            policy.poolId
        );
        return true;
    }

    function _evaluateWillPay(
        PaymentContext calldata ctx,
        address authenticatedCaller,
        bool enforceCallerContext
    )
        private
        view
        returns (bool ok, bytes32 reasonCode, bytes32 grantId, uint256 maxFeeWei)
    {
        if (paused) return (false, REASON_PAUSED, bytes32(0), 0);
        if (ctx.chainId != block.chainid) return (false, REASON_WRONG_CHAIN, bytes32(0), 0);
        if (enforceCallerContext) {
            if (authenticatedCaller != ctx.sender || authenticatedCaller == address(0)) {
                return (false, REASON_CALLER_MISMATCH, bytes32(0), 0);
            }
            if (tx.origin != authenticatedCaller) {
                return (false, REASON_NESTED_CALL, bytes32(0), 0);
            }
        } else if (ctx.sender == address(0)) {
            return (false, REASON_CALLER_MISMATCH, bytes32(0), 0);
        }

        if (ctx.payerData.length > MAX_PAYER_DATA_LENGTH) {
            return (false, REASON_PAYER_DATA_TOO_LARGE, bytes32(0), 0);
        }

        (bool callOk, bytes32 callErr, bytes32 resolvedGrantId) = _validateCallTargetAndData(
            ctx,
            authenticatedCaller
        );
        if (!callOk) {
            return (false, callErr, resolvedGrantId, 0);
        }

        return _validateGrantPolicyAndVault(ctx, resolvedGrantId);
    }

    function _validateCallTargetAndData(
        PaymentContext calldata ctx,
        address agent
    ) private view returns (bool ok, bytes32 reasonCode, bytes32 grantId) {
        if (ctx.calls.length != 1) {
            return (false, REASON_INVALID_CALL_COUNT, bytes32(0));
        }

        address targetWallet = ctx.calls[0].to;
        if (targetWallet == address(0) || !walletFactory.isDeployed(targetWallet)) {
            return (false, REASON_INVALID_TARGET, bytes32(0));
        }
        if (ctx.calls[0].value != 0) {
            return (false, REASON_NONZERO_VALUE, bytes32(0));
        }

        bytes calldata callData = ctx.calls[0].data;
        if (callData.length != EXPECTED_EXEC_GASKEY_CALLDATA_LEN) {
            return (false, REASON_INVALID_CALLDATA_LEN, bytes32(0));
        }
        if (bytes4(callData[:4]) != LighthouseWallet.executeWithGasKey.selector) {
            return (false, REASON_INVALID_ENTRYPOINT, bytes32(0));
        }

        uint256 rawKind = uint256(bytes32(callData[36:68]));
        uint256 rawDeadline = uint256(bytes32(callData[260:292]));
        if (rawKind > 1 || rawDeadline == 0 || rawDeadline > type(uint64).max || block.timestamp > rawDeadline) {
            return (false, REASON_INVALID_ACTION_CALLDATA, bytes32(0));
        }

        grantId = gasKeyRegistry.activeGrantId(targetWallet, agent);
        if (grantId == bytes32(0)) {
            return (false, REASON_NO_ACTIVE_GRANT, bytes32(0));
        }

        bytes32 calldataGrantId = bytes32(callData[4:36]);
        if (calldataGrantId != grantId) {
            return (false, REASON_CALLDATA_GRANT_MISMATCH, grantId);
        }

        return (true, REASON_OK, grantId);
    }

    function _validateGrantPolicyAndVault(
        PaymentContext calldata ctx,
        bytes32 grantId
    )
        private
        view
        returns (bool ok, bytes32 reasonCode, bytes32 outGrantId, uint256 maxFeeWei)
    {
        outGrantId = grantId;
        GasKeyGrant memory grant = gasKeyRegistry.getGrant(grantId);
        if (grant.sponsor != address(this)) {
            return (false, REASON_WRONG_SPONSOR, grantId, 0);
        }
        if (grant.revoked) {
            return (false, REASON_GRANT_REVOKED, grantId, 0);
        }
        if (block.timestamp < grant.validAfter || block.timestamp > grant.validUntil) {
            return (false, REASON_OUTSIDE_VALIDITY_WINDOW, grantId, 0);
        }
        if (grant.sponsorStatus != SponsorApprovalStatus.APPROVED) {
            return (false, REASON_SPONSOR_NOT_APPROVED, grantId, 0);
        }

        SponsorGrantPolicy storage policy = _policies[grantId];
        if (!policy.active) {
            return (false, REASON_SPONSOR_NOT_APPROVED, grantId, 0);
        }
        if (policy.approvedAuthVersion != grant.authVersion) {
            return (false, REASON_AUTH_VERSION_MISMATCH, grantId, 0);
        }
        if (ctx.gasLimit == 0 || ctx.gasLimit > policy.approvedMaxGasPerTx) {
            return (false, REASON_GAS_LIMIT_EXCEEDED, grantId, 0);
        }
        if (ctx.maxFeePerGas == 0 || ctx.maxFeePerGas < ctx.maxPriorityFeePerGas) {
            return (false, REASON_INVALID_FEE_PARAMS, grantId, 0);
        }
        if (ctx.maxFeePerGas > maxAllowedGasPrice) {
            return (false, REASON_GAS_PRICE_TOO_HIGH, grantId, 0);
        }
        if (consumedGrantNonces[grantId][ctx.nonce]) {
            return (false, REASON_NONCE_ALREADY_USED, grantId, 0);
        }
        if (uint256(policy.txUsed) + 1 > policy.txQuota) {
            return (false, REASON_TX_QUOTA_EXCEEDED, grantId, 0);
        }

        if (ctx.maxFeePerGas > type(uint256).max / uint256(ctx.gasLimit)) {
            return (false, REASON_INVALID_FEE_PARAMS, grantId, 0);
        }
        maxFeeWei = uint256(ctx.gasLimit) * ctx.maxFeePerGas;
        if (policy.gasReservedWei + maxFeeWei > policy.gasBudgetWei) {
            return (false, REASON_GAS_BUDGET_EXCEEDED, grantId, maxFeeWei);
        }

        if (policy.poolId != bytes32(0)) {
            ConcurrencyPool storage pool = _pools[policy.poolId];
            if (!pool.active || uint256(pool.usedSlots) + 1 > pool.maxSlots) {
                return (false, REASON_POOL_EXHAUSTED, grantId, maxFeeWei);
            }
        }

        (uint256 pendingWithdraw, ) = sponsorRegistry.withdrawalOf(address(this));
        if (pendingWithdraw != 0) {
            return (false, REASON_PENDING_WITHDRAWAL, grantId, maxFeeWei);
        }
        if (sponsorRegistry.lockedBalanceOf(address(this)) < maxFeeWei) {
            return (false, REASON_INSUFFICIENT_VAULT, grantId, maxFeeWei);
        }

        return (true, REASON_OK, grantId, maxFeeWei);
    }

    function getPolicy(bytes32 grantId) external view returns (SponsorGrantPolicy memory) {
        return _policies[grantId];
    }

    function getPool(bytes32 poolId) external view returns (ConcurrencyPool memory) {
        return _pools[poolId];
    }

    function remainingGrantGasBudget(bytes32 grantId) external view returns (uint256) {
        SponsorGrantPolicy storage policy = _policies[grantId];
        if (!policy.active || policy.gasReservedWei >= policy.gasBudgetWei) {
            return 0;
        }
        return policy.gasBudgetWei - policy.gasReservedWei;
    }

    function remainingGrantTxQuota(bytes32 grantId) external view returns (uint32) {
        SponsorGrantPolicy storage policy = _policies[grantId];
        if (!policy.active || policy.txUsed >= policy.txQuota) {
            return 0;
        }
        return policy.txQuota - policy.txUsed;
    }

    function uncommittedVaultBalance() external view returns (uint256) {
        uint256 locked = sponsorRegistry.lockedBalanceOf(address(this));
        return locked > totalCommittedBudgetWei ? locked - totalCommittedBudgetWei : 0;
    }

    /// @inheritdoc IERC165
    function supportsInterface(bytes4 interfaceId) external pure override returns (bool) {
        return interfaceId == type(IERC165).interfaceId || interfaceId == type(ISponsor).interfaceId;
    }

    receive() external payable {}
}
