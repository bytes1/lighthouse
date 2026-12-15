// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {P256} from "@openzeppelin/contracts/utils/cryptography/P256.sol";
import {IWebAuthnVerifier, WebAuthnAssertion} from "./interfaces/IWebAuthnVerifier.sol";

/// @title WebAuthnVerifier
/// @notice Verifies WebAuthn `webauthn.get` assertions on Pharos using EIP-7951 precompile 0x100.
/// @dev Parses top-level `clientDataJSON` strictly per RFC 8259, rejecting duplicate critical keys,
///      trailing bytes, escaped critical keys/values, missing UP/UV bits, or crossOrigin=true.
contract WebAuthnVerifier is IWebAuthnVerifier {
    bytes1 internal constant AUTH_DATA_FLAGS_UP = 0x01;
    bytes1 internal constant AUTH_DATA_FLAGS_UV = 0x04;
    bytes1 internal constant AUTH_DATA_FLAGS_BE = 0x08;
    bytes1 internal constant AUTH_DATA_FLAGS_BS = 0x10;

    uint256 internal constant MAX_CLIENT_DATA_LEN = 2048;
    uint256 internal constant MAX_JSON_DEPTH = 4;

    /// @inheritdoc IWebAuthnVerifier
    function isValidPublicKey(bytes32 qx, bytes32 qy) external pure override returns (bool) {
        return P256.isValidPublicKey(qx, qy);
    }

    /// @inheritdoc IWebAuthnVerifier
    function verifyAssertion(
        bytes32 challenge,
        WebAuthnAssertion calldata assertion,
        bytes32 qx,
        bytes32 qy,
        bytes32 expectedRpIdHash,
        string calldata expectedOrigin
    ) external view override returns (bool) {
        if (
            assertion.authenticatorData.length < 37 ||
            expectedRpIdHash == bytes32(0) ||
            bytes(expectedOrigin).length == 0
        ) {
            return false;
        }

        bytes memory clientDataBytes = bytes(assertion.clientDataJSON);
        if (clientDataBytes.length < 2 || clientDataBytes.length > MAX_CLIENT_DATA_LEN) {
            return false;
        }

        // Verify RP ID hash (bytes 0..32 of authenticatorData)
        bytes32 actualRpIdHash = bytes32(assertion.authenticatorData[:32]);
        if (actualRpIdHash != expectedRpIdHash) {
            return false;
        }

        // Verify UP, UV, and BE/BS consistency on flags byte (offset 32)
        bytes1 flags = assertion.authenticatorData[32];
        if ((flags & AUTH_DATA_FLAGS_UP) != AUTH_DATA_FLAGS_UP) {
            return false;
        }
        if ((flags & AUTH_DATA_FLAGS_UV) != AUTH_DATA_FLAGS_UV) {
            return false;
        }
        if ((flags & AUTH_DATA_FLAGS_BE) == 0 && (flags & AUTH_DATA_FLAGS_BS) != 0) {
            return false;
        }

        string memory expectedChallengeB64 = Base64.encodeURL(abi.encodePacked(challenge));
        if (
            !_validateClientDataJson(
                clientDataBytes,
                bytes(expectedChallengeB64),
                bytes(expectedOrigin)
            )
        ) {
            return false;
        }

        bytes32 clientDataHash = sha256(clientDataBytes);
        bytes32 messageHash = sha256(abi.encodePacked(assertion.authenticatorData, clientDataHash));

        return P256.verifyNative(messageHash, assertion.r, assertion.s, qx, qy);
    }

    struct JsonExpectations {
        bytes challenge;
        bytes origin;
    }

    function _validateClientDataJson(
        bytes memory b,
        bytes memory expectedChallenge,
        bytes memory expectedOrigin
    ) private pure returns (bool) {
        uint256 len = b.length;
        uint256 pos = _skipWs(b, 0);
        if (pos >= len || b[pos] != "{") {
            return false;
        }
        pos = _skipWs(b, pos + 1);
        if (pos >= len || b[pos] == "}") {
            return false;
        }

        JsonExpectations memory exp = JsonExpectations({
            challenge: expectedChallenge,
            origin: expectedOrigin
        });
        // Bitmask: 0x01=type, 0x02=challenge, 0x04=origin, 0x08=crossOrigin
        uint8 seenMask;

        while (pos < len) {
            (bool ok, uint256 nextPos, uint8 newMask) = _parseAndValidateTopLevelPair(
                b,
                pos,
                seenMask,
                exp
            );
            if (!ok) {
                return false;
            }
            seenMask = newMask;

            pos = _skipWs(b, nextPos);
            if (pos >= len) {
                return false;
            }
            if (b[pos] == ",") {
                pos = _skipWs(b, pos + 1);
                continue;
            }
            if (b[pos] == "}") {
                pos = _skipWs(b, pos + 1);
                break;
            }
            return false;
        }

        return pos == len && (seenMask & 0x07) == 0x07;
    }

    function _parseAndValidateTopLevelPair(
        bytes memory b,
        uint256 pos,
        uint8 seenMask,
        JsonExpectations memory exp
    ) private pure returns (bool ok, uint256 nextPos, uint8 newMask) {
        (bool keyOk, uint256 valPos, uint256 kStart, uint256 kEnd) = _parseObjectKeyAndColon(b, pos);
        if (!keyOk) {
            return (false, pos, seenMask);
        }
        if (_eqSlice(b, kStart, kEnd, "type")) {
            if ((seenMask & 0x01) != 0) return (false, pos, seenMask);
            (ok, nextPos) = _expectUnescapedJsonString(b, valPos, "webauthn.get");
            return (ok, nextPos, seenMask | 0x01);
        }
        if (_eqSlice(b, kStart, kEnd, "challenge")) {
            if ((seenMask & 0x02) != 0) return (false, pos, seenMask);
            (ok, nextPos) = _expectUnescapedJsonString(b, valPos, exp.challenge);
            return (ok, nextPos, seenMask | 0x02);
        }
        if (_eqSlice(b, kStart, kEnd, "origin")) {
            if ((seenMask & 0x04) != 0) return (false, pos, seenMask);
            (ok, nextPos) = _expectUnescapedJsonString(b, valPos, exp.origin);
            return (ok, nextPos, seenMask | 0x04);
        }
        if (_eqSlice(b, kStart, kEnd, "crossOrigin")) {
            if ((seenMask & 0x08) != 0) return (false, pos, seenMask);
            if (valPos + 5 > b.length || !_eqSlice(b, valPos, valPos + 5, "false")) {
                return (false, pos, seenMask);
            }
            return (true, valPos + 5, seenMask | 0x08);
        }
        (ok, nextPos) = _skipJsonValue(b, valPos, 0);
        return (ok, nextPos, seenMask);
    }

    function _parseObjectKeyAndColon(
        bytes memory b,
        uint256 pos
    ) private pure returns (bool ok, uint256 valPos, uint256 kStart, uint256 kEnd) {
        bool keyHasEscape;
        uint256 afterKey;
        (ok, afterKey, kStart, kEnd, keyHasEscape) = _parseJsonString(b, pos);
        // Reject escapes in top-level keys to eliminate \uXXXX key-aliasing attacks.
        if (!ok || keyHasEscape) {
            return (false, 0, 0, 0);
        }
        uint256 colonPos = _skipWs(b, afterKey);
        if (colonPos >= b.length || b[colonPos] != ":") {
            return (false, 0, 0, 0);
        }
        valPos = _skipWs(b, colonPos + 1);
        if (valPos >= b.length) {
            return (false, 0, 0, 0);
        }
        return (true, valPos, kStart, kEnd);
    }

    function _expectUnescapedJsonString(
        bytes memory b,
        uint256 pos,
        bytes memory expected
    ) private pure returns (bool ok, uint256 nextPos) {
        (bool valOk, uint256 afterVal, uint256 vStart, uint256 vEnd, bool valHasEscape) =
            _parseJsonString(b, pos);
        if (!valOk || valHasEscape || !_eqSlice(b, vStart, vEnd, expected)) {
            return (false, pos);
        }
        return (true, afterVal);
    }

    function _skipWs(bytes memory b, uint256 pos) private pure returns (uint256) {
        uint256 len = b.length;
        while (pos < len) {
            bytes1 c = b[pos];
            if (c == 0x20 || c == 0x09 || c == 0x0A || c == 0x0D) {
                unchecked {
                    pos += 1;
                }
            } else {
                break;
            }
        }
        return pos;
    }

    function _parseJsonString(
        bytes memory b,
        uint256 pos
    )
        private
        pure
        returns (bool ok, uint256 nextPos, uint256 start, uint256 end, bool hasEscape)
    {
        uint256 len = b.length;
        if (pos >= len || b[pos] != '"') {
            return (false, pos, 0, 0, false);
        }
        unchecked {
            pos += 1;
        }
        start = pos;

        while (pos < len) {
            bytes1 c = b[pos];
            if (uint8(c) < 0x20) {
                return (false, pos, 0, 0, false);
            }
            if (c == '"') {
                return (true, pos + 1, start, pos, hasEscape);
            }
            if (c == "\\") {
                hasEscape = true;
                unchecked {
                    pos += 1;
                }
                if (pos >= len) {
                    return (false, pos, 0, 0, false);
                }
                bytes1 esc = b[pos];
                if (esc == "u") {
                    if (pos + 4 >= len) {
                        return (false, pos, 0, 0, false);
                    }
                    for (uint256 i = 1; i <= 4; ++i) {
                        if (!_isHexDigit(b[pos + i])) {
                            return (false, pos, 0, 0, false);
                        }
                    }
                    unchecked {
                        pos += 5;
                    }
                } else if (
                    esc == '"' ||
                    esc == "\\" ||
                    esc == "/" ||
                    esc == "b" ||
                    esc == "f" ||
                    esc == "n" ||
                    esc == "r" ||
                    esc == "t"
                ) {
                    unchecked {
                        pos += 1;
                    }
                } else {
                    return (false, pos, 0, 0, false);
                }
            } else {
                unchecked {
                    pos += 1;
                }
            }
        }

        return (false, pos, 0, 0, false);
    }

    function _skipJsonValue(
        bytes memory b,
        uint256 pos,
        uint256 depth
    ) private pure returns (bool, uint256) {
        if (depth > MAX_JSON_DEPTH || pos >= b.length) {
            return (false, pos);
        }
        bytes1 c = b[pos];
        if (c == '"') {
            (bool ok, uint256 nextPos,,,) = _parseJsonString(b, pos);
            return (ok, nextPos);
        }
        if (c == "{") {
            pos = _skipWs(b, pos + 1);
            if (pos >= b.length) return (false, pos);
            if (b[pos] == "}") return (true, pos + 1);
            while (pos < b.length) {
                (bool kOk, uint256 afterKey,,,) = _parseJsonString(b, pos);
                if (!kOk) return (false, pos);
                pos = _skipWs(b, afterKey);
                if (pos >= b.length || b[pos] != ":") return (false, pos);
                pos = _skipWs(b, pos + 1);
                (bool vOk, uint256 afterVal) = _skipJsonValue(b, pos, depth + 1);
                if (!vOk) return (false, pos);
                pos = _skipWs(b, afterVal);
                if (pos >= b.length) return (false, pos);
                if (b[pos] == ",") {
                    pos = _skipWs(b, pos + 1);
                    continue;
                }
                if (b[pos] == "}") {
                    return (true, pos + 1);
                }
                return (false, pos);
            }
            return (false, pos);
        }
        if (c == "[") {
            pos = _skipWs(b, pos + 1);
            if (pos >= b.length) return (false, pos);
            if (b[pos] == "]") return (true, pos + 1);
            while (pos < b.length) {
                (bool vOk, uint256 afterVal) = _skipJsonValue(b, pos, depth + 1);
                if (!vOk) return (false, pos);
                pos = _skipWs(b, afterVal);
                if (pos >= b.length) return (false, pos);
                if (b[pos] == ",") {
                    pos = _skipWs(b, pos + 1);
                    continue;
                }
                if (b[pos] == "]") {
                    return (true, pos + 1);
                }
                return (false, pos);
            }
            return (false, pos);
        }
        if (c == "t") {
            if (pos + 4 <= b.length && _eqSlice(b, pos, pos + 4, "true")) {
                return (true, pos + 4);
            }
            return (false, pos);
        }
        if (c == "f") {
            if (pos + 5 <= b.length && _eqSlice(b, pos, pos + 5, "false")) {
                return (true, pos + 5);
            }
            return (false, pos);
        }
        if (c == "n") {
            if (pos + 4 <= b.length && _eqSlice(b, pos, pos + 4, "null")) {
                return (true, pos + 4);
            }
            return (false, pos);
        }
        if (c == "-" || (c >= "0" && c <= "9")) {
            return _skipJsonNumber(b, pos);
        }
        return (false, pos);
    }

    function _skipJsonNumber(bytes memory b, uint256 pos) private pure returns (bool, uint256) {
        uint256 len = b.length;
        if (pos < len && b[pos] == "-") {
            unchecked {
                pos += 1;
            }
        }
        if (pos >= len) return (false, pos);
        if (b[pos] == "0") {
            unchecked {
                pos += 1;
            }
            if (pos < len && b[pos] >= "0" && b[pos] <= "9") {
                return (false, pos);
            }
        } else if (b[pos] >= "1" && b[pos] <= "9") {
            while (pos < len && b[pos] >= "0" && b[pos] <= "9") {
                unchecked {
                    pos += 1;
                }
            }
        } else {
            return (false, pos);
        }

        if (pos < len && b[pos] == ".") {
            unchecked {
                pos += 1;
            }
            if (pos >= len || b[pos] < "0" || b[pos] > "9") return (false, pos);
            while (pos < len && b[pos] >= "0" && b[pos] <= "9") {
                unchecked {
                    pos += 1;
                }
            }
        }

        if (pos < len && (b[pos] == "e" || b[pos] == "E")) {
            unchecked {
                pos += 1;
            }
            if (pos < len && (b[pos] == "+" || b[pos] == "-")) {
                unchecked {
                    pos += 1;
                }
            }
            if (pos >= len || b[pos] < "0" || b[pos] > "9") return (false, pos);
            while (pos < len && b[pos] >= "0" && b[pos] <= "9") {
                unchecked {
                    pos += 1;
                }
            }
        }

        return (true, pos);
    }

    function _isHexDigit(bytes1 c) private pure returns (bool) {
        return
            (c >= "0" && c <= "9") ||
            (c >= "a" && c <= "f") ||
            (c >= "A" && c <= "F");
    }

    function _eqSlice(
        bytes memory b,
        uint256 start,
        uint256 end,
        bytes memory expected
    ) private pure returns (bool) {
        uint256 sliceLen = end - start;
        if (sliceLen != expected.length) {
            return false;
        }
        for (uint256 i = 0; i < sliceLen; ++i) {
            if (b[start + i] != expected[i]) {
                return false;
            }
        }
        return true;
    }
}
