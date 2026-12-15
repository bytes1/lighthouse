// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IWebAuthnVerifier, WebAuthnAssertion} from "./interfaces/IWebAuthnVerifier.sol";
import {
    GasKeyCreateParams,
    GasKeyGrant,
    GasKeyUpdateParams,
    IGasKeyRegistry,
    OP_APPROVED_SWAP,
    OP_ERC20_TRANSFER
} from "./interfaces/IGasKeyRegistry.sol";
import {IDemoSwap} from "./interfaces/IDemoSwap.sol";

/// @title LighthouseWallet
/// @notice Passkey-controlled smart contract wallet on Pharos with unified, scoped agent GasKeys.
/// @dev Owner operations require WebAuthn P-256 assertions. Agent operations authenticate via
///      `msg.sender` against `LighthouseGasKeyRegistry` and enforce typed, wallet-proceeds-only
///      actions with zero arbitrary calls, approvals, ownership updates, or delegatecall.
contract LighthouseWallet is ReentrancyGuard {
    using SafeERC20 for IERC20;

    enum OperationKind {
        NATIVE_TRANSFER,
        ERC20_TRANSFER,
        CONTRACT_CALL
    }

    struct OwnerOperation {
        OperationKind kind;
        address target;
        address recipient;
        uint256 value;
        bytes data;
        uint256 nonce;
        uint64 deadline;
        address allowedRelayer;
    }

    enum AgentActionKind {
        ERC20_TRANSFER,
        APPROVED_SWAP
    }

    struct AgentOperation {
        bytes32 grantId;
        AgentActionKind kind;
        address tokenIn;
        address tokenOut;
        address adapter;
        address recipient;
        uint256 amountIn;
        uint256 minAmountOut;
        uint64 deadline;
    }

    bytes32 public constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 public constant DOMAIN_NAME_HASH = keccak256("LighthouseWallet");
    bytes32 public constant DOMAIN_VERSION_HASH = keccak256("1");

    bytes32 public constant OPERATION_TYPEHASH =
        keccak256(
            "OwnerOperation(uint8 kind,address target,address recipient,uint256 value,bytes32 dataHash,uint256 nonce,uint64 deadline,address allowedRelayer)"
        );
    bytes32 public constant GASKEY_CREATE_TYPEHASH =
        keccak256(
            "AuthorizeGasKey(address agent,address sponsor,uint8 allowedOpsMask,address allowedToken,address allowedOutputToken,address allowedAdapter,address allowedRecipient,uint256 maxAssetSpend,uint256 maxSpendPerTx,uint256 requestedGasBudget,uint64 requestedMaxGasPerTx,uint32 requestedTxQuota,uint64 validAfter,uint64 validUntil,uint256 opNonce,uint64 deadline,address allowedRelayer)"
        );
    bytes32 public constant GASKEY_UPDATE_TYPEHASH =
        keccak256(
            "UpdateGasKey(bytes32 grantId,uint32 expectedAuthVersion,uint8 allowedOpsMask,address allowedToken,address allowedOutputToken,address allowedAdapter,address allowedRecipient,uint256 maxAssetSpend,uint256 maxSpendPerTx,uint256 requestedGasBudget,uint64 requestedMaxGasPerTx,uint32 requestedTxQuota,uint64 validAfter,uint64 validUntil,uint256 opNonce,uint64 deadline,address allowedRelayer)"
        );
    bytes32 public constant GASKEY_REVOKE_TYPEHASH =
        keccak256(
            "RevokeGasKey(bytes32 grantId,uint32 expectedAuthVersion,uint256 opNonce,uint64 deadline,address allowedRelayer)"
        );

    address public immutable verifier;
    address public immutable factory;
    address public immutable gasKeyRegistry;

    bool private _initialized;
    bytes32 public ownerPubKeyX;
    bytes32 public ownerPubKeyY;
    bytes32 public rpIdHash;
    string public allowedOrigin;
    uint256 private _nonce;

    error ZeroAddress();
    error AlreadyInitialized();
    error UnauthorizedInitializer();
    error NotInitialized();
    error InvalidPublicKey();
    error InvalidRpIdHash();
    error InvalidOrigin();
    error OperationExpired();
    error InvalidNonce();
    error UnauthorizedRelayer();
    error InvalidOperation();
    error InvalidPasskeyAssertion();
    error ExecutionFailed(bytes returnData);
    error InvalidAgentCaller();
    error InactiveGasKey();
    error UnexpectedTokenOutflow(uint256 actualSpent, uint256 maxAllowed);
    error InsufficientOutputAmount(uint256 actualReceived, uint256 minExpected);

    event WalletInitialized(
        bytes32 indexed ownerPubKeyX,
        bytes32 indexed ownerPubKeyY,
        bytes32 rpIdHash,
        string allowedOrigin
    );
    event NativeReceived(address indexed sender, uint256 amount);
    event OwnerOperationExecuted(
        uint256 indexed nonce,
        OperationKind indexed kind,
        address indexed target,
        address recipient,
        uint256 value,
        address relayer,
        bytes32 digest
    );
    event GasKeyExecuted(
        bytes32 indexed grantId,
        address indexed agent,
        AgentActionKind indexed kind,
        address tokenIn,
        address tokenOut,
        address recipient,
        uint256 amountIn,
        uint256 amountOut
    );

    constructor(address _verifier, address _factory, address _gasKeyRegistry) {
        if (_verifier == address(0) || _factory == address(0) || _gasKeyRegistry == address(0)) {
            revert ZeroAddress();
        }
        verifier = _verifier;
        factory = _factory;
        gasKeyRegistry = _gasKeyRegistry;
        // Permanently lock the implementation contract against direct initialization.
        _initialized = true;
    }

    /// @notice Initializes a cloned wallet atomically during factory deployment.
    function initialize(
        bytes32 _ownerPubKeyX,
        bytes32 _ownerPubKeyY,
        bytes32 _rpIdHash,
        string calldata _allowedOrigin
    ) external {
        if (msg.sender != factory) {
            revert UnauthorizedInitializer();
        }
        if (_initialized) {
            revert AlreadyInitialized();
        }
        if (!IWebAuthnVerifier(verifier).isValidPublicKey(_ownerPubKeyX, _ownerPubKeyY)) {
            revert InvalidPublicKey();
        }
        if (_rpIdHash == bytes32(0)) {
            revert InvalidRpIdHash();
        }
        if (bytes(_allowedOrigin).length == 0 || bytes(_allowedOrigin).length > 256) {
            revert InvalidOrigin();
        }

        _initialized = true;
        ownerPubKeyX = _ownerPubKeyX;
        ownerPubKeyY = _ownerPubKeyY;
        rpIdHash = _rpIdHash;
        allowedOrigin = _allowedOrigin;

        emit WalletInitialized(_ownerPubKeyX, _ownerPubKeyY, _rpIdHash, _allowedOrigin);
    }

    function initialized() external view returns (bool) {
        return _initialized;
    }

    function nonce() external view returns (uint256) {
        return _nonce;
    }

    function ownerPublicKey() external view returns (bytes32 qx, bytes32 qy) {
        return (ownerPubKeyX, ownerPubKeyY);
    }

    function domainSeparator() public view returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    DOMAIN_TYPEHASH,
                    DOMAIN_NAME_HASH,
                    DOMAIN_VERSION_HASH,
                    block.chainid,
                    address(this)
                )
            );
    }

    function getOperationDigest(OwnerOperation calldata op) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                OPERATION_TYPEHASH,
                uint8(op.kind),
                op.target,
                op.recipient,
                op.value,
                keccak256(op.data),
                op.nonce,
                op.deadline,
                op.allowedRelayer
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
    }

    function getCreateGasKeyDigest(
        GasKeyCreateParams calldata params,
        uint256 opNonce,
        uint64 deadline,
        address allowedRelayer
    ) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            bytes.concat(
                abi.encode(
                    GASKEY_CREATE_TYPEHASH,
                    params.agent,
                    params.sponsor,
                    params.allowedOpsMask,
                    params.allowedToken,
                    params.allowedOutputToken,
                    params.allowedAdapter,
                    params.allowedRecipient,
                    params.maxAssetSpend,
                    params.maxSpendPerTx
                ),
                abi.encode(
                    params.requestedGasBudget,
                    params.requestedMaxGasPerTx,
                    params.requestedTxQuota,
                    params.validAfter,
                    params.validUntil,
                    opNonce,
                    deadline,
                    allowedRelayer
                )
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
    }

    function getUpdateGasKeyDigest(
        GasKeyUpdateParams calldata params,
        uint256 opNonce,
        uint64 deadline,
        address allowedRelayer
    ) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            bytes.concat(
                abi.encode(
                    GASKEY_UPDATE_TYPEHASH,
                    params.grantId,
                    params.expectedAuthVersion,
                    params.allowedOpsMask,
                    params.allowedToken,
                    params.allowedOutputToken,
                    params.allowedAdapter,
                    params.allowedRecipient,
                    params.maxAssetSpend,
                    params.maxSpendPerTx
                ),
                abi.encode(
                    params.requestedGasBudget,
                    params.requestedMaxGasPerTx,
                    params.requestedTxQuota,
                    params.validAfter,
                    params.validUntil,
                    opNonce,
                    deadline,
                    allowedRelayer
                )
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
    }

    function getRevokeGasKeyDigest(
        bytes32 grantId,
        uint32 expectedAuthVersion,
        uint256 opNonce,
        uint64 deadline,
        address allowedRelayer
    ) public view returns (bytes32) {
        bytes32 structHash = keccak256(
            abi.encode(
                GASKEY_REVOKE_TYPEHASH,
                grantId,
                expectedAuthVersion,
                opNonce,
                deadline,
                allowedRelayer
            )
        );
        return keccak256(abi.encodePacked("\x19\x01", domainSeparator(), structHash));
    }

    /// @notice Executes an owner-signed operation verified by the owner's WebAuthn passkey.
    function executeWithPasskey(
        OwnerOperation calldata op,
        WebAuthnAssertion calldata assertion
    ) external nonReentrant returns (bytes memory result) {
        _validateOperationShape(op);
        bytes32 digest = getOperationDigest(op);
        uint256 currentNonce = _verifyPasskeyAndConsumeNonce(
            digest,
            op.nonce,
            op.deadline,
            op.allowedRelayer,
            assertion
        );

        if (op.kind == OperationKind.NATIVE_TRANSFER) {
            (bool ok, bytes memory ret) = op.target.call{value: op.value}("");
            if (!ok) {
                revert ExecutionFailed(ret);
            }
            result = ret;
        } else if (op.kind == OperationKind.ERC20_TRANSFER) {
            IERC20(op.target).safeTransfer(op.recipient, op.value);
            result = "";
        } else {
            (bool ok, bytes memory ret) = op.target.call{value: op.value}(op.data);
            if (!ok) {
                revert ExecutionFailed(ret);
            }
            result = ret;
        }

        emit OwnerOperationExecuted(
            currentNonce,
            op.kind,
            op.target,
            op.recipient,
            op.value,
            msg.sender,
            digest
        );
    }

    /// @notice Registers a unified GasKey grant authorized by the owner's passkey.
    function authorizeGasKey(
        GasKeyCreateParams calldata params,
        uint256 opNonce,
        uint64 deadline,
        address allowedRelayer,
        WebAuthnAssertion calldata assertion
    ) external nonReentrant returns (bytes32 grantId) {
        bytes32 digest = getCreateGasKeyDigest(params, opNonce, deadline, allowedRelayer);
        _verifyPasskeyAndConsumeNonce(digest, opNonce, deadline, allowedRelayer, assertion);
        grantId = IGasKeyRegistry(gasKeyRegistry).registerGrant(params);
    }

    /// @notice Updates an existing GasKey's permissions/limits authorized by the owner's passkey.
    function updateGasKey(
        GasKeyUpdateParams calldata params,
        uint256 opNonce,
        uint64 deadline,
        address allowedRelayer,
        WebAuthnAssertion calldata assertion
    ) external nonReentrant {
        bytes32 digest = getUpdateGasKeyDigest(params, opNonce, deadline, allowedRelayer);
        _verifyPasskeyAndConsumeNonce(digest, opNonce, deadline, allowedRelayer, assertion);
        IGasKeyRegistry(gasKeyRegistry).updateGrant(params);
    }

    /// @notice Permanently revokes a GasKey grant authorized by the owner's passkey.
    function revokeGasKey(
        bytes32 grantId,
        uint32 expectedAuthVersion,
        uint256 opNonce,
        uint64 deadline,
        address allowedRelayer,
        WebAuthnAssertion calldata assertion
    ) external nonReentrant {
        bytes32 digest = getRevokeGasKeyDigest(
            grantId,
            expectedAuthVersion,
            opNonce,
            deadline,
            allowedRelayer
        );
        _verifyPasskeyAndConsumeNonce(digest, opNonce, deadline, allowedRelayer, assertion);
        IGasKeyRegistry(gasKeyRegistry).revokeGrant(grantId, expectedAuthVersion);
    }

    /// @notice Executes a typed, bounded operation authenticated via the agent's secp256k1 msg.sender.
    /// @dev Enforces asset limits on-chain independently of gas sponsorship status.
    function executeWithGasKey(
        AgentOperation calldata op
    ) external nonReentrant returns (uint256 amountOut) {
        if (!_initialized) {
            revert NotInitialized();
        }
        if (op.deadline == 0 || block.timestamp > op.deadline) {
            revert OperationExpired();
        }
        if (op.amountIn == 0) {
            revert InvalidOperation();
        }

        GasKeyGrant memory grant = IGasKeyRegistry(gasKeyRegistry).getGrant(op.grantId);
        if (grant.wallet != address(this) || grant.agent != msg.sender) {
            revert InvalidAgentCaller();
        }
        if (
            IGasKeyRegistry(gasKeyRegistry).activeGrantId(address(this), msg.sender) != op.grantId ||
            grant.revoked ||
            block.timestamp < grant.validAfter ||
            block.timestamp > grant.validUntil
        ) {
            revert InactiveGasKey();
        }
        if (op.tokenIn != grant.allowedToken || op.amountIn > grant.maxSpendPerTx) {
            revert InvalidOperation();
        }

        _validateAgentActionShape(op, grant);

        uint256 tokenInBefore = IERC20(op.tokenIn).balanceOf(address(this));
        if (tokenInBefore < op.amountIn) {
            revert InvalidOperation();
        }

        // CEI: update lifetime asset accounting before external token/swap interactions.
        IGasKeyRegistry(gasKeyRegistry).recordAssetUsage(op.grantId, op.amountIn);

        if (op.kind == AgentActionKind.ERC20_TRANSFER) {
            IERC20(op.tokenIn).safeTransfer(op.recipient, op.amountIn);
            amountOut = 0;
        } else {
            amountOut = _executeAgentSwap(op);
        }

        uint256 tokenInAfter = IERC20(op.tokenIn).balanceOf(address(this));
        if (tokenInBefore > tokenInAfter) {
            uint256 actualSpent = tokenInBefore - tokenInAfter;
            if (actualSpent > op.amountIn) {
                revert UnexpectedTokenOutflow(actualSpent, op.amountIn);
            }
        }

        emit GasKeyExecuted(
            op.grantId,
            msg.sender,
            op.kind,
            op.tokenIn,
            op.tokenOut,
            op.recipient,
            op.amountIn,
            amountOut
        );
    }

    function _verifyPasskeyAndConsumeNonce(
        bytes32 digest,
        uint256 opNonce,
        uint64 deadline,
        address allowedRelayer,
        WebAuthnAssertion calldata assertion
    ) private returns (uint256 currentNonce) {
        if (!_initialized) {
            revert NotInitialized();
        }
        if (deadline == 0 || block.timestamp > deadline) {
            revert OperationExpired();
        }
        currentNonce = _nonce;
        if (opNonce != currentNonce) {
            revert InvalidNonce();
        }
        if (allowedRelayer != address(0) && msg.sender != allowedRelayer) {
            revert UnauthorizedRelayer();
        }

        bool valid = IWebAuthnVerifier(verifier).verifyAssertion(
            digest,
            assertion,
            ownerPubKeyX,
            ownerPubKeyY,
            rpIdHash,
            allowedOrigin
        );
        if (!valid) {
            revert InvalidPasskeyAssertion();
        }

        unchecked {
            _nonce = currentNonce + 1;
        }
    }

    function _validateOperationShape(OwnerOperation calldata op) private view {
        if (op.target == address(0) || op.target == address(this)) {
            revert InvalidOperation();
        }
        if (op.kind == OperationKind.NATIVE_TRANSFER) {
            if (op.recipient != address(0) || op.data.length != 0) {
                revert InvalidOperation();
            }
        } else if (op.kind == OperationKind.ERC20_TRANSFER) {
            if (op.recipient == address(0) || op.data.length != 0) {
                revert InvalidOperation();
            }
        } else if (op.kind == OperationKind.CONTRACT_CALL) {
            if (op.recipient != address(0)) {
                revert InvalidOperation();
            }
        } else {
            revert InvalidOperation();
        }
    }

    function _validateAgentActionShape(
        AgentOperation calldata op,
        GasKeyGrant memory grant
    ) private view {
        if (op.kind == AgentActionKind.ERC20_TRANSFER) {
            if (
                (grant.allowedOpsMask & OP_ERC20_TRANSFER) == 0 ||
                op.tokenOut != address(0) ||
                op.adapter != address(0) ||
                op.minAmountOut != 0 ||
                op.recipient != grant.allowedRecipient ||
                op.recipient == address(0)
            ) {
                revert InvalidOperation();
            }
        } else if (op.kind == AgentActionKind.APPROVED_SWAP) {
            if (
                (grant.allowedOpsMask & OP_APPROVED_SWAP) == 0 ||
                op.adapter != grant.allowedAdapter ||
                op.adapter == address(0) ||
                op.adapter == address(this) ||
                op.tokenOut != grant.allowedOutputToken ||
                op.tokenOut == address(0) ||
                op.recipient != address(this) ||
                op.minAmountOut == 0
            ) {
                revert InvalidOperation();
            }
        } else {
            revert InvalidOperation();
        }
    }

    function _executeAgentSwap(AgentOperation calldata op) private returns (uint256 amountOut) {
        uint256 tokenOutBefore = IERC20(op.tokenOut).balanceOf(address(this));

        IERC20(op.tokenIn).forceApprove(op.adapter, op.amountIn);
        amountOut = IDemoSwap(op.adapter).swapExactTokensForTokens(
            op.tokenIn,
            op.tokenOut,
            op.amountIn,
            op.minAmountOut,
            address(this),
            op.deadline
        );
        IERC20(op.tokenIn).forceApprove(op.adapter, 0);

        uint256 tokenOutAfter = IERC20(op.tokenOut).balanceOf(address(this));
        uint256 actualReceived = tokenOutAfter >= tokenOutBefore
            ? tokenOutAfter - tokenOutBefore
            : 0;
        if (actualReceived < op.minAmountOut || amountOut < op.minAmountOut) {
            revert InsufficientOutputAmount(actualReceived, op.minAmountOut);
        }
    }

    receive() external payable {
        emit NativeReceived(msg.sender, msg.value);
    }
}
