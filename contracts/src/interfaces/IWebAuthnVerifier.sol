// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

struct WebAuthnAssertion {
    bytes authenticatorData;
    string clientDataJSON;
    bytes32 r;
    bytes32 s;
}

interface IWebAuthnVerifier {
    /// @notice Verifies a WebAuthn ES256 (P-256) authentication assertion for an exact 32-byte challenge.
    /// @dev Enforces rpIdHash, UP/UV flags, BE/BS consistency, strict RFC 8259 clientDataJSON structure,
    ///      exact type/challenge/origin matching without duplicate critical keys, and EIP-7951 0x100 verification.
    function verifyAssertion(
        bytes32 challenge,
        WebAuthnAssertion calldata assertion,
        bytes32 qx,
        bytes32 qy,
        bytes32 expectedRpIdHash,
        string calldata expectedOrigin
    ) external view returns (bool);

    /// @notice Returns true if (qx, qy) lies on the secp256r1 curve within field bounds.
    function isValidPublicKey(bytes32 qx, bytes32 qy) external pure returns (bool);
}
