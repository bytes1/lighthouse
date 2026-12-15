// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {Base64} from "@openzeppelin/contracts/utils/Base64.sol";
import {P256} from "@openzeppelin/contracts/utils/cryptography/P256.sol";
import {WebAuthnVerifier} from "../src/WebAuthnVerifier.sol";
import {WebAuthnAssertion} from "../src/interfaces/IWebAuthnVerifier.sol";
import {VmAddress} from "./utils/Vm.sol";
import {WebAuthnTestHelper} from "./utils/WebAuthnTestHelper.sol";

contract WebAuthnVerifierTest {
    WebAuthnVerifier internal verifier;

    uint256 internal constant OWNER_PK =
        0x5f2d8b7e91c43a6d8e1f02b4c5d6e7f8a9b0c1d2e3f405162738495a6b7c8d9e;
    bytes32 internal ownerQx;
    bytes32 internal ownerQy;
    bytes32 internal constant RP_ID_HASH = sha256("localhost");
    string internal constant ORIGIN = "http://localhost:8787";

    function setUp() public {
        verifier = new WebAuthnVerifier();
        (uint256 x, uint256 y) = VmAddress.vm.publicKeyP256(OWNER_PK);
        ownerQx = bytes32(x);
        ownerQy = bytes32(y);
    }

    function testValidStandardAssertion() public view {
        bytes32 challenge = keccak256("lighthouse-valid-challenge");
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            challenge,
            RP_ID_HASH,
            ORIGIN
        );
        bool ok = verifier.verifyAssertion(
            challenge,
            assertion,
            ownerQx,
            ownerQy,
            RP_ID_HASH,
            ORIGIN
        );
        require(ok, "expected valid assertion");
    }

    function testValidAssertionWithExtraFieldsAndWhitespace() public view {
        bytes32 challenge = keccak256("lighthouse-extra-fields");
        string memory challengeB64 = Base64.encodeURL(abi.encodePacked(challenge));
        string memory json = string.concat(
            ' { "crossOrigin" : false , "type" : "webauthn.get" , "tokenBinding" : { "status" : "present" , "id" : "ab\\nc" , "nums" : [ 1 , -2.5e10 , true , null ] } , "challenge" : "',
            challengeB64,
            '" , "origin" : "',
            ORIGIN,
            '" } '
        );

        bytes memory extAuthData = abi.encodePacked(
            RP_ID_HASH,
            bytes1(0x05), // UP + UV (BE=0, BS=0)
            uint32(42),
            hex"deadbeefcafebabe"
        );

        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertionWithCustomData(
            OWNER_PK,
            extAuthData,
            json
        );
        bool ok = verifier.verifyAssertion(
            challenge,
            assertion,
            ownerQx,
            ownerQy,
            RP_ID_HASH,
            ORIGIN
        );
        require(ok, "expected valid extended assertion");
    }

    function testRejectsWrongChallenge() public view {
        bytes32 challenge = keccak256("expected");
        bytes32 wrongChallenge = keccak256("wrong");
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            wrongChallenge,
            RP_ID_HASH,
            ORIGIN
        );
        require(
            !verifier.verifyAssertion(challenge, assertion, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "wrong challenge must fail"
        );
    }

    function testRejectsPaddedBase64Challenge() public view {
        bytes32 challenge = keccak256("padded-challenge");
        string memory paddedB64 = string.concat(Base64.encodeURL(abi.encodePacked(challenge)), "=");
        string memory json = string.concat(
            '{"type":"webauthn.get","challenge":"',
            paddedB64,
            '","origin":"',
            ORIGIN,
            '"}'
        );
        bytes memory authData = WebAuthnTestHelper.buildAuthenticatorData(RP_ID_HASH, 0x05, 1);
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertionWithCustomData(
            OWNER_PK,
            authData,
            json
        );
        require(
            !verifier.verifyAssertion(challenge, assertion, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "padded challenge must fail"
        );
    }

    function testRejectsWrongType() public view {
        bytes32 challenge = keccak256("wrong-type");
        string memory challengeB64 = Base64.encodeURL(abi.encodePacked(challenge));
        string memory json = string.concat(
            '{"type":"webauthn.create","challenge":"',
            challengeB64,
            '","origin":"',
            ORIGIN,
            '"}'
        );
        bytes memory authData = WebAuthnTestHelper.buildAuthenticatorData(RP_ID_HASH, 0x05, 1);
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertionWithCustomData(
            OWNER_PK,
            authData,
            json
        );
        require(
            !verifier.verifyAssertion(challenge, assertion, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "wrong type must fail"
        );
    }

    function testRejectsWrongAndSpoofedOrigin() public view {
        bytes32 challenge = keccak256("origin-check");
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            challenge,
            RP_ID_HASH,
            "http://localhost:8787.evil.test"
        );
        require(
            !verifier.verifyAssertion(challenge, assertion, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "spoofed suffix origin must fail"
        );

        WebAuthnAssertion memory subAssertion = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            challenge,
            RP_ID_HASH,
            "http://sub.localhost:8787"
        );
        require(
            !verifier.verifyAssertion(challenge, subAssertion, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "subdomain origin must fail"
        );
    }

    function testRejectsWrongRpIdHash() public view {
        bytes32 challenge = keccak256("rp-check");
        bytes32 wrongRp = sha256("evil.local");
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            challenge,
            wrongRp,
            ORIGIN
        );
        require(
            !verifier.verifyAssertion(challenge, assertion, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "wrong rpIdHash must fail"
        );
    }

    function testRejectsMissingUpOrUvOrInvalidBackupFlags() public view {
        bytes32 challenge = keccak256("flags-check");
        string memory json = WebAuthnTestHelper.buildClientDataJSON(challenge, ORIGIN);

        // UP=0, UV=1 (0x04)
        WebAuthnAssertion memory noUp = WebAuthnTestHelper.signAssertionWithCustomData(
            OWNER_PK,
            WebAuthnTestHelper.buildAuthenticatorData(RP_ID_HASH, 0x04, 1),
            json
        );
        require(!verifier.verifyAssertion(challenge, noUp, ownerQx, ownerQy, RP_ID_HASH, ORIGIN), "UP=0 must fail");

        // UP=1, UV=0 (0x01)
        WebAuthnAssertion memory noUv = WebAuthnTestHelper.signAssertionWithCustomData(
            OWNER_PK,
            WebAuthnTestHelper.buildAuthenticatorData(RP_ID_HASH, 0x01, 1),
            json
        );
        require(!verifier.verifyAssertion(challenge, noUv, ownerQx, ownerQy, RP_ID_HASH, ORIGIN), "UV=0 must fail");

        // UP=1, UV=1, BE=0, BS=1 (0x15)
        WebAuthnAssertion memory badBeBs = WebAuthnTestHelper.signAssertionWithCustomData(
            OWNER_PK,
            WebAuthnTestHelper.buildAuthenticatorData(RP_ID_HASH, 0x15, 1),
            json
        );
        require(!verifier.verifyAssertion(challenge, badBeBs, ownerQx, ownerQy, RP_ID_HASH, ORIGIN), "BE=0,BS=1 must fail");
    }

    function testRejectsTruncatedAuthenticatorData() public view {
        bytes32 challenge = keccak256("short-authdata");
        bytes memory shortData = new bytes(36);
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertionWithCustomData(
            OWNER_PK,
            shortData,
            WebAuthnTestHelper.buildClientDataJSON(challenge, ORIGIN)
        );
        require(
            !verifier.verifyAssertion(challenge, assertion, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "36-byte authenticatorData must fail"
        );
    }

    function testRejectsMalformedAndDuplicateAndCrossOriginClientDataJson() public view {
        bytes32 challenge = keccak256("json-security");
        string memory b64 = Base64.encodeURL(abi.encodePacked(challenge));
        bytes memory authData = WebAuthnTestHelper.buildAuthenticatorData(RP_ID_HASH, 0x05, 1);

        string[8] memory badJsons = [
            // Duplicate challenge
            string.concat('{"type":"webauthn.get","challenge":"', b64, '","challenge":"', b64, '","origin":"', ORIGIN, '"}'),
            // Duplicate origin
            string.concat('{"type":"webauthn.get","challenge":"', b64, '","origin":"', ORIGIN, '","origin":"https://evil"}'),
            // Duplicate type
            string.concat('{"type":"webauthn.get","type":"webauthn.get","challenge":"', b64, '","origin":"', ORIGIN, '"}'),
            // crossOrigin: true
            string.concat('{"type":"webauthn.get","challenge":"', b64, '","origin":"', ORIGIN, '","crossOrigin":true}'),
            // Escaped key alias (\u0074ype)
            string.concat('{"\\u0074ype":"webauthn.get","challenge":"', b64, '","origin":"', ORIGIN, '"}'),
            // Trailing comma
            string.concat('{"type":"webauthn.get","challenge":"', b64, '","origin":"', ORIGIN, '",}'),
            // Trailing garbage after closing brace
            string.concat('{"type":"webauthn.get","challenge":"', b64, '","origin":"', ORIGIN, '"}junk'),
            // Unescaped control character in extra string
            string.concat('{"type":"webauthn.get","challenge":"', b64, '","origin":"', ORIGIN, '","extra":"\n"}')
        ];

        for (uint256 i = 0; i < badJsons.length; ++i) {
            WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertionWithCustomData(
                OWNER_PK,
                authData,
                badJsons[i]
            );
            require(
                !verifier.verifyAssertion(challenge, assertion, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
                "malformed/duplicate clientDataJSON must fail"
            );
        }
    }

    function testRejectsHighSZeroSigAndInvalidPublicKey() public view {
        bytes32 challenge = keccak256("sig-malleability");
        WebAuthnAssertion memory valid = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            challenge,
            RP_ID_HASH,
            ORIGIN
        );

        // Malleable high-s: s' = N - s
        WebAuthnAssertion memory highS = WebAuthnAssertion({
            authenticatorData: valid.authenticatorData,
            clientDataJSON: valid.clientDataJSON,
            r: valid.r,
            s: bytes32(P256.N - uint256(valid.s))
        });
        require(
            !verifier.verifyAssertion(challenge, highS, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "high-s signature must fail"
        );

        // Corrupted r
        WebAuthnAssertion memory badR = WebAuthnAssertion({
            authenticatorData: valid.authenticatorData,
            clientDataJSON: valid.clientDataJSON,
            r: bytes32(uint256(valid.r) ^ 1),
            s: valid.s
        });
        require(
            !verifier.verifyAssertion(challenge, badR, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "corrupted r must fail"
        );

        // Zero r
        WebAuthnAssertion memory zeroR = WebAuthnAssertion({
            authenticatorData: valid.authenticatorData,
            clientDataJSON: valid.clientDataJSON,
            r: bytes32(0),
            s: valid.s
        });
        require(
            !verifier.verifyAssertion(challenge, zeroR, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "zero r must fail"
        );

        // Off-curve key
        require(!verifier.isValidPublicKey(bytes32(uint256(1)), bytes32(uint256(1))), "off-curve key must be invalid");
        require(
            !verifier.verifyAssertion(
                challenge,
                valid,
                bytes32(uint256(1)),
                bytes32(uint256(1)),
                RP_ID_HASH,
                ORIGIN
            ),
            "off-curve key assertion must fail"
        );
    }

    function testFuzzValidAssertion(bytes32 challenge) public view {
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            challenge,
            RP_ID_HASH,
            ORIGIN
        );
        require(
            verifier.verifyAssertion(challenge, assertion, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "fuzz valid assertion failed"
        );
    }

    function testFuzzRejectsHighS(bytes32 challenge) public view {
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            challenge,
            RP_ID_HASH,
            ORIGIN
        );
        assertion.s = bytes32(P256.N - uint256(assertion.s));
        require(
            !verifier.verifyAssertion(challenge, assertion, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "fuzz high-s must fail"
        );
    }

    function testFuzzRejectsWrongChallenge(bytes32 challenge, bytes32 wrongChallenge) public view {
        VmAddress.vm.assume(challenge != wrongChallenge);
        WebAuthnAssertion memory assertion = WebAuthnTestHelper.signAssertion(
            OWNER_PK,
            wrongChallenge,
            RP_ID_HASH,
            ORIGIN
        );
        require(
            !verifier.verifyAssertion(challenge, assertion, ownerQx, ownerQy, RP_ID_HASH, ORIGIN),
            "fuzz wrong challenge must fail"
        );
    }
}
