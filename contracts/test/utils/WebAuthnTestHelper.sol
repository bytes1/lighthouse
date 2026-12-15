// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {P256} from "@openzeppelin/contracts/utils/cryptography/P256.sol";
import {WebAuthnAssertion} from "../../src/interfaces/IWebAuthnVerifier.sol";
import {VmAddress} from "./Vm.sol";

/// @notice Synthetic P-256 WebAuthn assertion generator for local Foundry tests ONLY.
/// @dev Uses Foundry `vm.signP256` to produce valid secp256r1 signatures; this is a synthetic
///      test fixture and MUST NOT be confused with a real browser authenticator ceremony.
library WebAuthnTestHelper {
    bytes1 internal constant FLAG_UP = 0x01;
    bytes1 internal constant FLAG_UV = 0x04;
    bytes1 internal constant FLAG_BE = 0x08;
    bytes1 internal constant FLAG_BS = 0x10;

    function buildAuthenticatorData(
        bytes32 rpIdHash,
        bytes1 flags,
        uint32 signCount
    ) internal pure returns (bytes memory) {
        return abi.encodePacked(rpIdHash, flags, signCount);
    }

    function buildClientDataJSON(
        bytes32 challenge,
        string memory origin
    ) internal pure returns (string memory) {
        string memory challengeB64 = Base64.encodeURL(abi.encodePacked(challenge));
        return
            string.concat(
                '{"type":"webauthn.get","challenge":"',
                challengeB64,
                '","origin":"',
                origin,
                '","crossOrigin":false}'
            );
    }

    function normalizeLowS(bytes32 s) internal pure returns (bytes32) {
        uint256 halfN = P256.N / 2;
        uint256 sVal = uint256(s);
        if (sVal > halfN) {
            return bytes32(P256.N - sVal);
        }
        return s;
    }

    function signAssertionWithCustomData(
        uint256 privateKey,
        bytes memory authenticatorData,
        string memory clientDataJSON
    ) internal pure returns (WebAuthnAssertion memory) {
        bytes32 clientHash = sha256(bytes(clientDataJSON));
        bytes32 messageHash = sha256(abi.encodePacked(authenticatorData, clientHash));
        (bytes32 r, bytes32 s) = VmAddress.vm.signP256(privateKey, messageHash);
        s = normalizeLowS(s);
        return
            WebAuthnAssertion({
                authenticatorData: authenticatorData,
                clientDataJSON: clientDataJSON,
                r: r,
                s: s
            });
    }

    function signAssertion(
        uint256 privateKey,
        bytes32 challenge,
        bytes32 rpIdHash,
        string memory origin
    ) internal pure returns (WebAuthnAssertion memory) {
        bytes memory authData = buildAuthenticatorData(
            rpIdHash,
            FLAG_UP | FLAG_UV | FLAG_BE | FLAG_BS,
            1
        );
        string memory clientDataJSON = buildClientDataJSON(challenge, origin);
        return signAssertionWithCustomData(privateKey, authData, clientDataJSON);
    }
}
