// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {SafeERC20} from "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import {ReentrancyGuard} from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import {IWebAuthnVerifier, WebAuthnAssertion} from "./interfaces/IWebAuthnVerifier.sol";

/// @title LighthouseWallet
/// @notice Passkey-controlled smart contract wallet on Pharos.
/// @dev Controlled exclusively by a single WebAuthn P-256 passkey (no relayer ownership, no ERC-4337,
///      no delegatecall, no mutable ownership). Deployed as EIP-1167 clones via LighthouseWalletFactory.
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

    bytes32 public constant DOMAIN_TYPEHASH =
        keccak256("EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)");
    bytes32 public constant DOMAIN_NAME_HASH = keccak256("LighthouseWallet");
    bytes32 public constant DOMAIN_VERSION_HASH = keccak256("1");
    bytes32 public constant OPERATION_TYPEHASH =
        keccak256(
            "OwnerOperation(uint8 kind,address target,address recipient,uint256 value,bytes32 dataHash,uint256 nonce,uint64 deadline,address allowedRelayer)"
        );

    address public immutable verifier;
    address public immutable factory;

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

    constructor(address _verifier, address _factory) {
        if (_verifier == address(0) || _factory == address(0)) {
            revert ZeroAddress();
        }
        verifier = _verifier;
        factory = _factory;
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

    /// @notice Executes an owner-signed operation verified by the owner's WebAuthn passkey.
    /// @dev Any relayer may submit when `op.allowedRelayer == address(0)`, or only `op.allowedRelayer`
    ///      otherwise. Relayers cannot mutate any operation field without invalidating the digest.
    function executeWithPasskey(
        OwnerOperation calldata op,
        WebAuthnAssertion calldata assertion
    ) external nonReentrant returns (bytes memory result) {
        if (!_initialized) {
            revert NotInitialized();
        }
        if (op.deadline == 0 || block.timestamp > op.deadline) {
            revert OperationExpired();
        }
        if (op.nonce != _nonce) {
            revert InvalidNonce();
        }
        if (op.allowedRelayer != address(0) && msg.sender != op.allowedRelayer) {
            revert UnauthorizedRelayer();
        }

        _validateOperationShape(op);

        bytes32 digest = getOperationDigest(op);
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

        uint256 currentNonce = _nonce;
        unchecked {
            _nonce = currentNonce + 1;
        }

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

    receive() external payable {
        emit NativeReceived(msg.sender, msg.value);
    }
}
