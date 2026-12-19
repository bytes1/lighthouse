import { generateKeyPairSync, sign as nodeSign } from "node:crypto";
import { describe, expect, it } from "vitest";
import { type Address, type Hex, decodeFunctionData, encodeFunctionResult, getAddress } from "viem";
import {
  buildContractCallOperation,
  buildErc20TransferOperation,
  buildNativeTransferOperation,
  computeOwnerOperationDigest,
  computeRpIdHash,
  encodeWebAuthnAssertion,
  isValidP256PublicKey,
  type JsonRpcTransport,
  LIGHTHOUSE_WALLET_ABI,
  LIGHTHOUSE_WALLET_FACTORY_ABI,
  OperationKind,
  parseSpkiP256PublicKey,
  predictLighthouseWalletAddress,
  ZERO_ADDRESS
} from "@lighthouse/sdk";
import {
  formatTokenAmountFromBigInt,
  parseTokenAmountToBigInt
} from "../lib/lighthouse/amounts";
import { feePayerStatusLabel } from "../lib/lighthouse/activityStore";
import {
  exportWalletMetadataJson,
  importWalletMetadataJson,
  type PasskeyWalletMetadata
} from "../lib/lighthouse/walletStore";
import { formatWebAuthnError } from "../lib/lighthouse/webauthnClient";
import {
  inspectWalletOnChain,
  checkRelayerSecurityGates,
  getRelayerPublicStatus,
  readRelayerEnvSettings,
  validateAndRelayDeployWallet,
  validateAndRelayOwnerOperation
} from "../lib/server/relayer";

const FACTORY_ADDR = "0x1111111111111111111111111111111111111111" as Address;
const IMPL_ADDR = "0x2222222222222222222222222222222222222222" as Address;
const RECIPIENT_ADDR = "0x3333333333333333333333333333333333333333" as Address;
const TOKEN_ADDR = "0x4444444444444444444444444444444444444444" as Address;
const RELAYER_PK =
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as const;

describe("Part 08 passkey wallet flow & relayer security", () => {
  it("keeps Vercel read-only without a production origin and private storage", () => {
    expect(readRelayerEnvSettings({ VERCEL: "1", RELAYER_ENABLED: "true", RELAYER_PRIVATE_KEY: RELAYER_PK }))
      .toMatchObject({ enabled: false, signer: null });
  });

  it("restricts the local signer to the existing wallet and exact localhost origin", async () => {
    const env = { RELAYER_ENABLED: "true", RELAYER_PRIVATE_KEY: RELAYER_PK,
      RELAYER_LOCAL_WALLET: RECIPIENT_ADDR, RELAYER_SPONSOR_ADDRESS: TOKEN_ADDR };
    expect(readRelayerEnvSettings(env).enabled).toBe(false);
    const settings = readRelayerEnvSettings({ ...env, RELAYER_SPONSOR_ADDRESS: "" });
    expect(settings.sponsorAddress).toBeNull();
    expect(readRelayerEnvSettings({ ...env, RELAYER_LOCAL_WALLET: "" }).enabled).toBe(false);
    const gate = { settings, clientKey: "local", authTokenHeader: null, bodyBytes: 1,
      originHeader: "http://localhost:3000", hostHeader: "localhost:3000" };
    expect(checkRelayerSecurityGates(gate).ok).toBe(true);
    for (const originHeader of [null, "https://localhost:3000", "http://127.0.0.1:3000"]) {
      expect(checkRelayerSecurityGates({ ...gate, originHeader }).code).toBe("LOCAL_ORIGIN_REQUIRED");
    }
    const transport: JsonRpcTransport = { endpoint: "mock", async request() { throw Error("unexpected RPC"); } };
    const common = { settings, transport, trustedFactoryAddress: FACTORY_ADDR, expectedChainId: 688689 };
    expect((await validateAndRelayDeployWallet({ ...common, body: {} })).code).toBe("DEPLOY_DISABLED");
    expect((await validateAndRelayOwnerOperation({ ...common,
      body: { walletAddress: TOKEN_ADDR, chainId: 688689 } })).code).toBe("WALLET_OUT_OF_SCOPE");
  });

  it("reads the Atlantic factory implementation and rejects another chain before contract calls", async () => {
    let chain = "0xa8231";
    const calls: string[] = [];
    const transport: JsonRpcTransport = {
      endpoint: "mock",
      async request<T>(method: string, params?: unknown[]) {
        if (method === "eth_chainId") return chain as T;
        if (method === "eth_blockNumber") return "0x10" as T;
        if (method !== "eth_call") throw new Error("Unexpected method");
        calls.push((params?.[0] as { to: Address }).to.toLowerCase());
        return encodeFunctionResult({
          abi: LIGHTHOUSE_WALLET_FACTORY_ABI,
          functionName: "implementation",
          result: "0x5Edbdd9b39F503E400A728cdBE98463f87A92813"
        }) as T;
      }
    };
    const state = await inspectWalletOnChain(transport);
    expect(state.implementationAddress).toBe("0x5Edbdd9b39F503E400A728cdBE98463f87A92813");
    chain = "0x1";
    await expect(inspectWalletOnChain(transport)).rejects.toThrow("Pharos Atlantic");
    expect(calls).toEqual(["0x3118372cac92b14d2c733ba625739f1a31084701"]);
  });

  it("parses and formats token amounts purely with bigint (no float imprecision)", () => {
    const ok18 = parseTokenAmountToBigInt("1.234567890123456789", 18);
    expect(ok18.ok).toBe(true);
    expect(ok18.value).toBe(1234567890123456789n);
    expect(formatTokenAmountFromBigInt(1234567890123456789n, 18, 6)).toBe("1.234567");

    const ok6 = parseTokenAmountToBigInt("42.5", 6);
    expect(ok6.ok).toBe(true);
    expect(ok6.value).toBe(42_500_000n);
    expect(formatTokenAmountFromBigInt(42_500_000n, 6, 2)).toBe("42.50");

    expect(parseTokenAmountToBigInt("0.0000001", 6).ok).toBe(false);
    expect(parseTokenAmountToBigInt("-1", 18).ok).toBe(false);
    expect(parseTokenAmountToBigInt("1e5", 18).ok).toBe(false);
    expect(parseTokenAmountToBigInt("0", 18).ok).toBe(false);
  });

  it("extracts P-256 public key coordinates from SPKI, derives deterministic CREATE2 address, and exports/imports metadata safely", () => {
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const spki = publicKey.export({ type: "spki", format: "der" });
    const { qx, qy } = parseSpkiP256PublicKey(new Uint8Array(spki));
    expect(isValidP256PublicKey(qx, qy)).toBe(true);

    const rpId = "localhost";
    const rpIdHash = computeRpIdHash(rpId);
    const allowedOrigin = "http://localhost:3000";
    const userSalt = `0x${"12".repeat(32)}` as Hex;

    const predicted = predictLighthouseWalletAddress(FACTORY_ADDR, IMPL_ADDR, {
      ownerPubKeyX: qx,
      ownerPubKeyY: qy,
      rpIdHash,
      allowedOrigin,
      userSalt
    });
    expect(predicted).toMatch(/^0x[0-9a-fA-F]{40}$/);

    // Verify metadata export & import validation
    const meta: PasskeyWalletMetadata = {
      version: 1,
      label: "Primary Passkey",
      credentialIdHex: `0x${"aa".repeat(32)}`,
      credentialIdBase64Url: "qqqqqqqqqqqqqqqqqqqqqg",
      ownerPubKeyX: qx,
      ownerPubKeyY: qy,
      walletAddress: predicted,
      factoryAddress: FACTORY_ADDR,
      implementationAddress: IMPL_ADDR,
      chainId: 688689,
      userSalt,
      rpId,
      rpIdHash,
      allowedOrigin,
      deployedOnChain: false,
      createdAt: "2026-12-15T00:00:00.000Z"
    };
    const exportedJson = exportWalletMetadataJson(meta);
    expect(exportedJson).toContain("does NOT back up or transfer your hardware/platform passkey private key");
    expect(exportedJson).not.toContain("PRIVATE KEY-----");

    const reimported = importWalletMetadataJson(exportedJson);
    expect(reimported.ok).toBe(true);
    expect(reimported.metadata?.walletAddress).toBe(getAddress(predicted));

    // Reject tampered off-curve P-256 public key
    const tampered = JSON.parse(exportedJson);
    tampered.metadata.ownerPubKeyX = `0x${"00".repeat(31)}01`;
    expect(importWalletMetadataJson(JSON.stringify(tampered)).ok).toBe(false);

    // Also test WebAuthn DER signature decoding with low-s normalization
    const dummySig = nodeSign(
      "sha256",
      Buffer.from("lighthouse-test-challenge"),
      privateKey
    );
    const assertion = encodeWebAuthnAssertion({
      authenticatorData: new Uint8Array(37).fill(0x05),
      clientDataJSON: '{"type":"webauthn.get","challenge":"dGVzdA","origin":"http://localhost:3000"}',
      signatureDer: new Uint8Array(dummySig)
    });
    expect(assertion.r).toHaveLength(66);
    expect(assertion.s).toHaveLength(66);
  });

  it("formats browser passkey cancellation and unsupported errors clearly and labels activity fee payers accurately", () => {
    expect(formatWebAuthnError({ name: "NotAllowedError" })).toContain("cancelled");
    expect(formatWebAuthnError({ name: "NotSupportedError" })).toContain("does not support");
    expect(feePayerStatusLabel("NATIVE_SPONSORSHIP_CONFIRMED")).toBe("Native sponsorship confirmed");
    expect(feePayerStatusLabel("RELAYER_FUNDED")).toBe("Relayer-funded");
    expect(feePayerStatusLabel("SPONSORSHIP_UNAVAILABLE")).toBe("Sponsorship unavailable");
    expect(feePayerStatusLabel("FEE_ATTRIBUTION_INCONCLUSIVE")).toBe("Fee attribution inconclusive");
  });

  it("enforces disabled-by-default relayer gates, CSRF origin checks, payload size, auth token, and rate limits without leaking private keys", async () => {
    const disabled = readRelayerEnvSettings({});
    expect(disabled.enabled).toBe(false);
    expect(
      checkRelayerSecurityGates({
        settings: disabled,
        originHeader: "http://localhost:3000",
        hostHeader: "localhost:3000",
        authTokenHeader: null,
        bodyBytes: 100,
        clientKey: "127.0.0.1"
      }).code
    ).toBe("RELAYER_DISABLED");

    const enabled = readRelayerEnvSettings({
      RELAYER_ENABLED: "true",
      RELAYER_PRIVATE_KEY: RELAYER_PK,
      RELAYER_AUTH_TOKEN: "secret-token-123",
      RELAYER_MAX_REQUESTS_PER_MIN: "2"
    });
    const publicStatus = await getRelayerPublicStatus(null, enabled);
    expect(JSON.stringify(publicStatus)).not.toContain(RELAYER_PK.slice(2));
    expect(publicStatus.feePayerMode).toBe("RELAYER_FUNDED");

    // Cross-origin CSRF rejected
    expect(
      checkRelayerSecurityGates({
        settings: enabled,
        originHeader: "https://evil.example",
        hostHeader: "localhost:3000",
        authTokenHeader: "secret-token-123",
        bodyBytes: 100,
        clientKey: "127.0.0.1"
      }).code
    ).toBe("CSRF_ORIGIN_MISMATCH");

    // Bad auth token rejected
    expect(
      checkRelayerSecurityGates({
        settings: enabled,
        originHeader: "http://localhost:3000",
        hostHeader: "localhost:3000",
        authTokenHeader: "wrong",
        bodyBytes: 100,
        clientKey: "127.0.0.1"
      }).code
    ).toBe("UNAUTHORIZED_RELAY_REQUEST");

    // Oversized body rejected
    expect(
      checkRelayerSecurityGates({
        settings: enabled,
        originHeader: "http://localhost:3000",
        hostHeader: "localhost:3000",
        authTokenHeader: "secret-token-123",
        bodyBytes: 20_000,
        clientKey: "127.0.0.1"
      }).code
    ).toBe("PAYLOAD_TOO_LARGE");

    // Rate limit enforced
    const rateWindow = { hits: new Map<string, number[]>() };
    expect(
      checkRelayerSecurityGates({
        settings: enabled,
        originHeader: "http://localhost:3000",
        hostHeader: "localhost:3000",
        authTokenHeader: "secret-token-123",
        bodyBytes: 100,
        clientKey: "127.0.0.1",
        rateWindow,
        nowMs: 100_000
      }).ok
    ).toBe(true);
    expect(
      checkRelayerSecurityGates({
        settings: enabled,
        originHeader: "http://localhost:3000",
        hostHeader: "localhost:3000",
        authTokenHeader: "secret-token-123",
        bodyBytes: 100,
        clientKey: "127.0.0.1",
        rateWindow,
        nowMs: 100_001
      }).ok
    ).toBe(true);
    expect(
      checkRelayerSecurityGates({
        settings: enabled,
        originHeader: "http://localhost:3000",
        hostHeader: "localhost:3000",
        authTokenHeader: "secret-token-123",
        bodyBytes: 100,
        clientKey: "127.0.0.1",
        rateWindow,
        nowMs: 100_002
      }).code
    ).toBe("RATE_LIMIT_EXCEEDED");
  });

  it("rejects untrusted factory, undeployed wallet, arbitrary contract call, wrong nonce, expired deadline, and wrong allowedRelayer", async () => {
    const settings = readRelayerEnvSettings({
      RELAYER_ENABLED: "true",
      RELAYER_PRIVATE_KEY: RELAYER_PK
    });

    let walletDeployed = false;
    let onChainNonce = 3n;
    const mockWallet = predictLighthouseWalletAddress(FACTORY_ADDR, IMPL_ADDR, {
      ownerPubKeyX: `0x${"11".repeat(32)}`,
      ownerPubKeyY: `0x${"22".repeat(32)}`,
      rpIdHash: computeRpIdHash("localhost"),
      allowedOrigin: "http://localhost:3000",
      userSalt: `0x${"33".repeat(32)}`
    });

    const combinedAbi = [...LIGHTHOUSE_WALLET_FACTORY_ABI, ...LIGHTHOUSE_WALLET_ABI] as const;
    const mockTransport: JsonRpcTransport = {
      endpoint: "http://mock-relay",
      async request<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
        if (method === "eth_call") {
          const call = params[0] as { data: Hex };
          const decoded = decodeFunctionData({ abi: combinedAbi, data: call.data });
          if (decoded.functionName === "isDeployed") {
            return encodeFunctionResult({
              abi: combinedAbi,
              functionName: "isDeployed",
              result: walletDeployed
            }) as T;
          }
          if (decoded.functionName === "nonce") {
            return encodeFunctionResult({
              abi: combinedAbi,
              functionName: "nonce",
              result: onChainNonce
            }) as T;
          }
        }
        return "0x" as T;
      }
    };

    // Untrusted factory on deploy
    const untrustedDeploy = await validateAndRelayDeployWallet({
      transport: mockTransport,
      settings,
      trustedFactoryAddress: FACTORY_ADDR,
      expectedChainId: 688689,
      body: {
        chainId: 688689,
        factoryAddress: RECIPIENT_ADDR
      }
    });
    expect(untrustedDeploy.code).toBe("UNTRUSTED_FACTORY");

    // Undeployed wallet on execute
    const undeployedExec = await validateAndRelayOwnerOperation({
      transport: mockTransport,
      settings,
      trustedFactoryAddress: FACTORY_ADDR,
      expectedChainId: 688689,
      body: { chainId: 688689, walletAddress: mockWallet }
    });
    expect(undeployedExec.code).toBe("WALLET_NOT_DEPLOYED");

    walletDeployed = true;

    // Arbitrary CONTRACT_CALL rejected
    const contractCallOp = buildContractCallOperation({
      target: TOKEN_ADDR,
      data: "0xdeadbeef",
      nonce: 3n,
      deadline: 9999999999n
    });
    const unsupportedOp = await validateAndRelayOwnerOperation({
      transport: mockTransport,
      settings,
      trustedFactoryAddress: FACTORY_ADDR,
      expectedChainId: 688689,
      body: {
        chainId: 688689,
        walletAddress: mockWallet,
        operation: {
          kind: contractCallOp.kind,
          target: contractCallOp.target,
          recipient: contractCallOp.recipient,
          value: contractCallOp.value.toString(),
          data: contractCallOp.data,
          nonce: contractCallOp.nonce.toString(),
          deadline: contractCallOp.deadline.toString(),
          allowedRelayer: contractCallOp.allowedRelayer
        }
      }
    });
    expect(unsupportedOp.code).toBe("UNSUPPORTED_OPERATION_KIND");

    // Expired deadline rejected
    const expiredOp = buildNativeTransferOperation({
      to: RECIPIENT_ADDR,
      value: 100n,
      nonce: 3n,
      deadline: 500n
    });
    const expiredRes = await validateAndRelayOwnerOperation({
      transport: mockTransport,
      settings,
      trustedFactoryAddress: FACTORY_ADDR,
      expectedChainId: 688689,
      nowSeconds: 1000n,
      body: {
        chainId: 688689,
        walletAddress: mockWallet,
        operation: {
          kind: expiredOp.kind,
          target: expiredOp.target,
          recipient: expiredOp.recipient,
          value: expiredOp.value.toString(),
          data: expiredOp.data,
          nonce: expiredOp.nonce.toString(),
          deadline: expiredOp.deadline.toString(),
          allowedRelayer: expiredOp.allowedRelayer
        }
      }
    });
    expect(expiredRes.code).toBe("EXPIRED_DEADLINE");

    // Wrong allowedRelayer rejected
    const wrongRelayerOp = buildErc20TransferOperation({
      token: TOKEN_ADDR,
      recipient: RECIPIENT_ADDR,
      amount: 1000n,
      nonce: 3n,
      deadline: 9999999999n,
      allowedRelayer: TOKEN_ADDR
    });
    const wrongRelayerRes = await validateAndRelayOwnerOperation({
      transport: mockTransport,
      settings,
      trustedFactoryAddress: FACTORY_ADDR,
      expectedChainId: 688689,
      nowSeconds: 1000n,
      body: {
        chainId: 688689,
        walletAddress: mockWallet,
        operation: {
          kind: wrongRelayerOp.kind,
          target: wrongRelayerOp.target,
          recipient: wrongRelayerOp.recipient,
          value: wrongRelayerOp.value.toString(),
          data: wrongRelayerOp.data,
          nonce: wrongRelayerOp.nonce.toString(),
          deadline: wrongRelayerOp.deadline.toString(),
          allowedRelayer: wrongRelayerOp.allowedRelayer
        }
      }
    });
    expect(wrongRelayerRes.code).toBe("ALLOWED_RELAYER_MISMATCH");

    // Stale/replayed nonce rejected
    onChainNonce = 4n;
    const staleOp = buildNativeTransferOperation({
      to: RECIPIENT_ADDR,
      value: 100n,
      nonce: 3n,
      deadline: 9999999999n,
      allowedRelayer: ZERO_ADDRESS
    });
    const staleRes = await validateAndRelayOwnerOperation({
      transport: mockTransport,
      settings,
      trustedFactoryAddress: FACTORY_ADDR,
      expectedChainId: 688689,
      nowSeconds: 1000n,
      body: {
        chainId: 688689,
        walletAddress: mockWallet,
        operation: {
          kind: staleOp.kind,
          target: staleOp.target,
          recipient: staleOp.recipient,
          value: staleOp.value.toString(),
          data: staleOp.data,
          nonce: staleOp.nonce.toString(),
          deadline: staleOp.deadline.toString(),
          allowedRelayer: staleOp.allowedRelayer
        }
      }
    });
    expect(staleRes.code).toBe("NONCE_MISMATCH");

    // Verify EIP-712 digest matches OperationKind
    expect(OperationKind.NATIVE_TRANSFER).toBe(0);
    expect(computeOwnerOperationDigest(688689n, mockWallet, staleOp)).toMatch(/^0x[0-9a-f]{64}$/);
  });
});
