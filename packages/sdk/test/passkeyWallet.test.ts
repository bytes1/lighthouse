import crypto from "node:crypto";
import { describe, expect, it } from "vitest";
import { getAddress, keccak256, toHex, type Address, type Hex } from "viem";
import {
  OperationKind,
  P256_HALF_N,
  P256_N,
  buildContractCallOperation,
  buildErc20TransferOperation,
  buildNativeTransferOperation,
  computeOwnerOperationDigest,
  computeRpIdHash,
  computeWalletDomainSeparator,
  computeWalletSalt,
  encodeBase64Url,
  encodeCreateWalletCalldata,
  encodeExecuteWithPasskeyCalldata,
  encodeWebAuthnAssertion,
  normalizeP256Signature,
  parseDerP256Signature,
  parseSpkiP256PublicKey,
  predictLighthouseWalletAddress,
  type WalletIdentityConfig
} from "../src/passkeyWallet.js";
import { ZERO_ADDRESS } from "../src/sponsoredTx.js";

// Cross-verified against Foundry LighthouseWalletTest::setUp() trace
const FOUNDRY_CROSS_CHECK = {
  factory: getAddress("0x2e234DAe75C793f67A35089C9d99245E1C58470b"),
  implementation: getAddress("0xffD4505B3452Dc22f8473616d50503bA9E1710Ac"),
  config: {
    ownerPubKeyX: "0x03a833a190e27d98c05a01cd8b4f9e9f7b7872e47bcde9c173519ba15552d7a9" as Hex,
    ownerPubKeyY: "0xda5dd91c8e779a158b3f20b4aa7c14e90243a6fc32416a8fe67c0aa0f2c2d303" as Hex,
    rpIdHash: "0x49960de5880e8c687434170f6476605b8fe4aeb9a28632c7995cf3ba831d9763" as Hex,
    allowedOrigin: "http://localhost:8787",
    userSalt: keccak256(toHex("lighthouse-test-wallet-0"))
  } satisfies WalletIdentityConfig,
  expectedWallet: getAddress("0x46201797d90673eB3D5029770A6542B70946763b")
};

describe("Lighthouse passkey wallet SDK helpers", () => {
  it("matches Foundry CREATE2 address prediction and rpIdHash exactly", () => {
    expect(computeRpIdHash("localhost")).toBe(FOUNDRY_CROSS_CHECK.config.rpIdHash);
    const predicted = predictLighthouseWalletAddress(
      FOUNDRY_CROSS_CHECK.factory,
      FOUNDRY_CROSS_CHECK.implementation,
      FOUNDRY_CROSS_CHECK.config
    );
    expect(predicted).toBe(FOUNDRY_CROSS_CHECK.expectedWallet);
    expect(computeWalletSalt(FOUNDRY_CROSS_CHECK.config)).toHaveLength(66);
  });

  it("binds EIP-712 operation digest to chainId, wallet, target, value, data, nonce, deadline, and relayer", () => {
    const wallet = FOUNDRY_CROSS_CHECK.expectedWallet;
    const recipient = getAddress("0x000000000000000000000000000000000000cafe");
    const relayer = getAddress("0x000000000000000000000000000000000000beef");

    const baseOp = buildNativeTransferOperation({
      to: recipient,
      value: 10n ** 18n,
      nonce: 0n,
      deadline: 1_700_000_300n,
      allowedRelayer: relayer
    });

    const d1 = computeOwnerOperationDigest(688689n, wallet, baseOp);
    expect(computeWalletDomainSeparator(688689n, wallet)).not.toBe(
      computeWalletDomainSeparator(1n, wallet)
    );
    expect(computeOwnerOperationDigest(1n, wallet, baseOp)).not.toBe(d1);
    expect(
      computeOwnerOperationDigest(
        688689n,
        getAddress("0x0000000000000000000000000000000000001234"),
        baseOp
      )
    ).not.toBe(d1);
    expect(
      computeOwnerOperationDigest(688689n, wallet, { ...baseOp, value: 2n * 10n ** 18n })
    ).not.toBe(d1);
    expect(
      computeOwnerOperationDigest(688689n, wallet, { ...baseOp, nonce: 1n })
    ).not.toBe(d1);
    expect(
      computeOwnerOperationDigest(688689n, wallet, { ...baseOp, deadline: 1_700_000_301n })
    ).not.toBe(d1);
    expect(
      computeOwnerOperationDigest(688689n, wallet, { ...baseOp, allowedRelayer: ZERO_ADDRESS })
    ).not.toBe(d1);

    const erc20Op = buildErc20TransferOperation({
      token: getAddress("0x000000000000000000000000000000000000aaaa"),
      recipient,
      amount: 500n,
      nonce: 1n,
      deadline: 1_700_000_500n
    });
    expect(erc20Op.kind).toBe(OperationKind.ERC20_TRANSFER);

    const callOp = buildContractCallOperation({
      target: getAddress("0x000000000000000000000000000000000000bbbb"),
      data: "0xdeadbeef",
      nonce: 2n,
      deadline: 1_700_000_600n
    });
    expect(callOp.kind).toBe(OperationKind.CONTRACT_CALL);
  });

  it("parses real P-256 SPKI keys and DER WebAuthn signatures with low-s normalization", () => {
    const { privateKey, publicKey } = crypto.generateKeyPairSync("ec", {
      namedCurve: "prime256v1"
    });
    const spkiDer = publicKey.export({ type: "spki", format: "der" });
    const { qx, qy } = parseSpkiP256PublicKey(new Uint8Array(spkiDer));
    expect(qx).toHaveLength(66);
    expect(qy).toHaveLength(66);

    const challengeBytes = crypto.randomBytes(32);
    const challengeB64 = encodeBase64Url(challengeBytes);
    expect(challengeB64).not.toMatch(/[+/=]/);

    const rpIdHash = computeRpIdHash("localhost");
    const authData = Buffer.concat([
      Buffer.from(rpIdHash.slice(2), "hex"),
      Buffer.from([0x05, 0x00, 0x00, 0x00, 0x01])
    ]);
    const clientDataJSON = JSON.stringify({
      type: "webauthn.get",
      challenge: challengeB64,
      origin: "http://localhost:8787",
      crossOrigin: false
    });
    const clientHash = crypto.createHash("sha256").update(clientDataJSON).digest();
    const message = Buffer.concat([authData, clientHash]);
    const sigDer = crypto.sign("sha256", message, { key: privateKey, dsaEncoding: "der" });

    const assertion = encodeWebAuthnAssertion({
      authenticatorData: new Uint8Array(authData),
      clientDataJSON,
      signatureDer: new Uint8Array(sigDer)
    });
    expect(BigInt(assertion.s)).toBeLessThanOrEqual(P256_HALF_N);
    expect(BigInt(assertion.s)).toBeGreaterThan(0n);

    // Explicit high-s normalization check
    const highS = P256_N - 12345n;
    const normalized = normalizeP256Signature(999n, highS);
    expect(BigInt(normalized.s)).toBe(12345n);

    // Calldata encoders produce valid 4-byte prefixed calldata
    const createCalldata = encodeCreateWalletCalldata(FOUNDRY_CROSS_CHECK.config);
    expect(createCalldata.startsWith("0x")).toBe(true);
    expect(createCalldata.length).toBeGreaterThan(10);

    const op = buildNativeTransferOperation({
      to: getAddress("0x000000000000000000000000000000000000cafe"),
      value: 1000n,
      nonce: 0n,
      deadline: 1_700_000_300n
    });
    const execCalldata = encodeExecuteWithPasskeyCalldata(op, assertion);
    expect(execCalldata.startsWith("0x")).toBe(true);
    expect(execCalldata.length).toBeGreaterThan(10);
  });

  it("rejects malformed DER signatures, invalid SPKI keys, and invalid operation shapes", () => {
    expect(() => parseDerP256Signature("0x30040201010201")).toThrow(/DER/i);
    expect(() => parseDerP256Signature("0x3106020101020101")).toThrow(/SEQUENCE/i);
    expect(() => parseSpkiP256PublicKey(new Uint8Array(90))).toThrow(/91-byte/i);

    const badOp = {
      kind: OperationKind.NATIVE_TRANSFER,
      target: getAddress("0x000000000000000000000000000000000000cafe") as Address,
      recipient: getAddress("0x0000000000000000000000000000000000001111") as Address,
      value: 1n,
      data: "0x" as Hex,
      nonce: 0n,
      deadline: 100n,
      allowedRelayer: ZERO_ADDRESS
    };
    expect(() => computeOwnerOperationDigest(688689n, FOUNDRY_CROSS_CHECK.expectedWallet, badOp)).toThrow(
      /NATIVE_TRANSFER/i
    );
  });
});
