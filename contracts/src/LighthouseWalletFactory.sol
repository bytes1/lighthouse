// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Clones} from "@openzeppelin/contracts/proxy/Clones.sol";
import {IWebAuthnVerifier} from "./interfaces/IWebAuthnVerifier.sol";
import {LighthouseWallet} from "./LighthouseWallet.sol";

/// @title LighthouseWalletFactory
/// @notice Deploys deterministic EIP-1167 LighthouseWallet clones with atomic initialization.
contract LighthouseWalletFactory {
    address public immutable verifier;
    address public immutable gasKeyRegistry;
    address public immutable implementation;

    error ZeroAddress();
    error InvalidPublicKey();
    error InvalidRpIdHash();
    error InvalidOrigin();

    event WalletCreated(
        address indexed wallet,
        bytes32 indexed ownerPubKeyX,
        bytes32 indexed ownerPubKeyY,
        bytes32 rpIdHash,
        string allowedOrigin,
        bytes32 userSalt,
        address deployer
    );

    constructor(address _verifier, address _gasKeyRegistry) {
        if (_verifier == address(0) || _gasKeyRegistry == address(0)) {
            revert ZeroAddress();
        }
        verifier = _verifier;
        gasKeyRegistry = _gasKeyRegistry;
        implementation = address(new LighthouseWallet(_verifier, address(this), _gasKeyRegistry));
    }

    function computeSalt(
        bytes32 ownerPubKeyX,
        bytes32 ownerPubKeyY,
        bytes32 rpIdHash,
        string calldata allowedOrigin,
        bytes32 userSalt
    ) public pure returns (bytes32) {
        return
            keccak256(
                abi.encode(
                    ownerPubKeyX,
                    ownerPubKeyY,
                    rpIdHash,
                    keccak256(bytes(allowedOrigin)),
                    userSalt
                )
            );
    }

    function predictWalletAddress(
        bytes32 ownerPubKeyX,
        bytes32 ownerPubKeyY,
        bytes32 rpIdHash,
        string calldata allowedOrigin,
        bytes32 userSalt
    ) external view returns (address) {
        bytes32 effectiveSalt = computeSalt(
            ownerPubKeyX,
            ownerPubKeyY,
            rpIdHash,
            allowedOrigin,
            userSalt
        );
        return Clones.predictDeterministicAddress(implementation, effectiveSalt, address(this));
    }

    function createWallet(
        bytes32 ownerPubKeyX,
        bytes32 ownerPubKeyY,
        bytes32 rpIdHash,
        string calldata allowedOrigin,
        bytes32 userSalt
    ) external returns (address wallet) {
        if (!IWebAuthnVerifier(verifier).isValidPublicKey(ownerPubKeyX, ownerPubKeyY)) {
            revert InvalidPublicKey();
        }
        if (rpIdHash == bytes32(0)) {
            revert InvalidRpIdHash();
        }
        if (bytes(allowedOrigin).length == 0 || bytes(allowedOrigin).length > 256) {
            revert InvalidOrigin();
        }

        bytes32 effectiveSalt = computeSalt(
            ownerPubKeyX,
            ownerPubKeyY,
            rpIdHash,
            allowedOrigin,
            userSalt
        );
        wallet = Clones.cloneDeterministic(implementation, effectiveSalt);
        LighthouseWallet(payable(wallet)).initialize(
            ownerPubKeyX,
            ownerPubKeyY,
            rpIdHash,
            allowedOrigin
        );

        emit WalletCreated(
            wallet,
            ownerPubKeyX,
            ownerPubKeyY,
            rpIdHash,
            allowedOrigin,
            userSalt,
            msg.sender
        );
    }

    function isDeployed(address wallet) external view returns (bool) {
        return wallet.code.length > 0;
    }
}
