import { generateKeyPairSync } from "node:crypto";
import * as hosted from "../lib/server/hostedBudget";
import * as budget from "../lib/server/relayBudget";
import { afterEach, describe, expect, it, vi } from "vitest";
import { decodeFunctionData, encodeFunctionResult, keccak256, parseAbi, zeroHash, type Hex } from "viem";
import { generatePrivateKey } from "viem/accounts";
import {
  createLocalSecp256k1Signer, buildEip1167InitCode, buildErc20TransferOperation, computeOwnerOperationDigest,
  computeRpIdHash, WEBAUTHN_VERIFIER_ABI, decodeSponsoredTransaction, LIGHTHOUSE_WALLET_ABI, LIGHTHOUSE_WALLET_FACTORY_ABI,
  normalizeRpcReceipt, normalizeRpcTransaction, parseSpkiP256PublicKey, SPONSOR_REGISTRY_ABI,
  type JsonRpcTransport, type RawRpcReceipt, type RawRpcTransaction
} from "@lighthouse/sdk";
import { LIGHTHOUSE_WEB_CONFIG as config } from "../config/lighthouse";
import { faucet, faucetPayment } from "../lib/server/faucet";
import { checkRelayerSecurityGates, readRelayerEnvSettings, validateAndRelayDeployWallet, validateAndRelayOwnerOperation } from "../lib/server/relayer";
import evidence from "../../evidence/part06/step2-receipt-16.json";

const wallet = "0x1111111111111111111111111111111111111111";
const factory = config.deployments.walletFactory!;
const { publicKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
const { qx, qy } = parseSpkiP256PublicKey(publicKey.export({ type: "spki", format: "der" }));
const abi = [...WEBAUTHN_VERIFIER_ABI, ...LIGHTHOUSE_WALLET_FACTORY_ABI, ...LIGHTHOUSE_WALLET_ABI, ...SPONSOR_REGISTRY_ABI,
  ...parseAbi(["function maxGasPriceOf(address) view returns (uint256)",
    "function allowanceOf(address) view returns (uint256,uint256)",
    "function willPay((uint256,address,uint64,uint64,uint256,uint256,(address,uint256,bytes)[],bytes)) returns (bool)"])
] as const;

function mockFaucet() {
  const settings = readRelayerEnvSettings({ RELAYER_ENABLED: "true", RELAYER_LOCAL_WALLET: wallet,
    RELAYER_SPONSOR_ADDRESS: faucet });
  settings.signer = createLocalSecp256k1Signer(generatePrivateKey());
  const sender = settings.signer!.address;
  const op = buildErc20TransferOperation({ token: factory, recipient: sender, amount: 100n,
    nonce: 0n, deadline: 400n, allowedRelayer: sender });
  const results = {
    verifier: factory, verifyAssertion: true, factory, allowedOrigin: "http://localhost:3000",
    rpIdHash: computeRpIdHash("localhost"), implementation: wallet, predictWalletAddress: wallet as string, isDeployed: false, createWallet: wallet,
    nonce: 0n, getOperationDigest: computeOwnerOperationDigest(688689n, wallet, op), executeWithPasskey: "0x",
    cfg: wallet, paused: false, withdrawalOf: [0n, 0n], lockedBalanceOf: 10n ** 20n,
    maxGasPriceOf: 20000000000n, allowanceOf: [10n ** 16n, 1n], willPay: true
  };
  const sent: Hex[] = [];
  let previews = 0;
  const options = { changed: false, estimate: "0x186a0" };
  const transport: JsonRpcTransport = {
    endpoint: "mock",
    async request<T>(method: string, params: unknown[] = []): Promise<T> {
      if (method === "eth_chainId") return "0xa8231" as T;
      if (method === "eth_getCode") return ("0x" + buildEip1167InitCode(wallet).slice(22)) as T;
      if (method === "eth_getBalance") return "0x0" as T;
      if (method === "eth_gasPrice") return "0x2540be400" as T;
      if (method === "eth_getTransactionCount") return (options.changed && previews ? "0x1" : "0x0") as T;
      if (method === "eth_estimateGas") return options.estimate as T;
      if (method === "eth_sendRawTransaction") {
        sent.push(params[0] as Hex);
        return keccak256(params[0] as Hex) as T;
      }
      const input = params[0] as { data: Hex; from: string; to: string };
      const decoded = decodeFunctionData({ abi, data: input.data });
      if (decoded.functionName === "willPay") {
        previews++;
        expect(input.from).toBe(sender);
        expect(input.to).toBe(faucet);
        expect(decoded.args[0].slice(0, 6)).toEqual([688689n, sender, 0n, 120000n, 10000000000n, 1000000000n]);
      }
      const functionName = decoded.functionName;
      if (!(functionName in results)) throw Error(functionName);
      return encodeFunctionResult({ abi, functionName, result: results[functionName as keyof typeof results] as never }) as T;
    }
  };
  const base = { settings, transport, trustedFactoryAddress: factory, expectedChainId: 688689 };
  const deploy = (approved = false, origin = "http://localhost:3000") => validateAndRelayDeployWallet({ ...base, body: { chainId: 688689, factoryAddress: factory,
    activationDeadline: Math.floor(Date.now() / 1000) + 240,
    assertion: approved ? { authenticatorData: "0x01", clientDataJSON: "{}", r: zeroHash, s: zeroHash } : undefined,
    ownerPubKeyX: qx, ownerPubKeyY: qy, rpIdHash: computeRpIdHash(new URL(origin).hostname),
    allowedOrigin: origin, userSalt: zeroHash, preferSponsored: false } });
  const transfer = () => {
    results.isDeployed = true;
    return validateAndRelayOwnerOperation({ ...base, nowSeconds: 100n, body: { chainId: 688689,
      walletAddress: wallet, operation: { ...op, nonce: "0", value: "100", deadline: "400" },
      assertion: { authenticatorData: "0x01", clientDataJSON: "{}", r: zeroHash, s: zeroHash } } });
  };
  return { deploy, transfer, sent, results, options, settings };
}

describe("FaucetSponsor owner relay", () => {
  afterEach(() => vi.restoreAllMocks());

  it("enables only the configured production domain and uses the configured signer", () => {
    const env = { VERCEL: "1", VERCEL_ENV: "production", VERCEL_PROJECT_PRODUCTION_URL: "wallet.example",
      RELAYER_PRIVATE_KEY: generatePrivateKey(), RELAYER_ENABLED: "true", BLOB_READ_WRITE_TOKEN: "mock" };
    const settings = readRelayerEnvSettings(env);
    expect(settings).toMatchObject({ enabled: true, hostedOrigin: "https://wallet.example", sponsorAddress: faucet });
    expect(settings.signer?.address).toBe(createLocalSecp256k1Signer(env.RELAYER_PRIVATE_KEY).address);
    const gate = { settings, clientKey: "test", authTokenHeader: null, bodyBytes: 1,
      hostHeader: "wallet.example", originHeader: "https://wallet.example" };
    expect(checkRelayerSecurityGates(gate).ok).toBe(true);
    expect(checkRelayerSecurityGates({ ...gate, originHeader: "http://wallet.example" }).ok).toBe(false);
    expect(checkRelayerSecurityGates({ ...gate, hostHeader: "preview.example" }).ok).toBe(false);
    for (const override of [{ VERCEL_ENV: "preview" }, { BLOB_READ_WRITE_TOKEN: "" },
      { RELAYER_ORIGIN: "http://other.example" }, { RELAYER_SPONSOR_ADDRESS: wallet }, { RELAYER_SHARED_LOCAL: "true" }]) {
      expect(readRelayerEnvSettings({ ...env, ...override }).enabled).toBe(false);
    }
  });

  it("checks hosted passkeys and stops before sending when the shared reservation fails", async () => {
    const site = "https://wallet.example";
    const reserve = vi.spyOn(hosted, "reserveHostedFee").mockResolvedValue("Ledger busy");
    const mock = mockFaucet();
    Object.assign(mock.settings, { hostedOrigin: site, localWallet: undefined });
    expect((await mock.deploy(true)).code).toBe("ACTIVATION_REQUIRED");
    expect((await mock.deploy(true, site)).error).toBe("Ledger busy");
    expect((await mock.transfer()).code).toBe("UNTRUSTED_WALLET");
    expect(mock.sent).toHaveLength(0);
    mock.results.allowedOrigin = site;
    mock.results.rpIdHash = computeRpIdHash("wallet.example");
    reserve.mockResolvedValue(undefined);
    expect((await mock.transfer()).ok).toBe(true);
    expect(reserve).toHaveBeenLastCalledWith(mock.settings.signer!.address, wallet, 0n, 120000n * 10000000000n,
      keccak256(mock.sent[0]));
    expect(decodeSponsoredTransaction(mock.sent[0]).payer).toBe(faucet);
  });

  it("requires the faucet and rejects a mixed shared and pinned configuration", () => {
    const env = { RELAYER_SHARED_LOCAL: "true", RELAYER_ENABLED: "true" };
    expect(readRelayerEnvSettings(env).enabled).toBe(false);
    const shared = { ...env, RELAYER_SPONSOR_ADDRESS: faucet };
    expect(readRelayerEnvSettings(shared)).toMatchObject({ enabled: true, sharedLocal: true, localWallet: undefined });
    expect(readRelayerEnvSettings({ ...shared, RELAYER_LOCAL_WALLET: wallet }).enabled).toBe(false);
  });

  it("verifies activation, then budgets the predicted wallet independently of the factory", async () => {
    const reserve = vi.spyOn(budget, "reserveRelayFee").mockReturnValue(undefined);
    const mock = mockFaucet();
    Object.assign(mock.settings, { sharedLocal: true, localWallet: undefined });
    expect((await mock.deploy()).code).toBe("ACTIVATION_REQUIRED");
    mock.results.verifyAssertion = false;
    expect((await mock.deploy(true)).code).toBe("INVALID_ACTIVATION");
    mock.results.verifyAssertion = true;
    mock.results.willPay = false;
    expect((await mock.deploy(true)).ok).toBe(false);
    expect(reserve).not.toHaveBeenCalled();
    expect(mock.sent).toHaveLength(0);
    mock.results.willPay = true;
    for (const address of [wallet, mock.settings.signer!.address]) {
      mock.results.predictWalletAddress = address;
      expect((await mock.deploy(true)).ok).toBe(true);
      expect(reserve).toHaveBeenLastCalledWith(address, 120000n * 10000000000n);
    }
  });

  it("stops before broadcasting if the wallet origin or gas budget fails", async () => {
    const reserve = vi.spyOn(budget, "reserveRelayFee").mockReturnValue("Daily limit");
    const mock = mockFaucet();
    Object.assign(mock.settings, { sharedLocal: true, localWallet: undefined });
    mock.results.allowedOrigin = "https://other.example";
    expect((await mock.transfer()).code).toBe("UNTRUSTED_WALLET");
    expect(reserve).not.toHaveBeenCalled();
    mock.results.allowedOrigin = "http://localhost:3000";
    expect((await mock.transfer()).error).toBe("Daily limit");
    expect(mock.sent).toHaveLength(0);
    reserve.mockReturnValue(undefined);
    expect((await mock.transfer()).ok).toBe(true);
  });

  for (const method of ["deploy", "transfer"] as const) {
    it("sponsors " + method + " without trusting the client preference", async () => {
      const mock = mockFaucet();
      expect(await mock[method]()).toMatchObject({ ok: true, feePayerStatus: "SPONSORSHIP_REQUESTED" });
      expect(mock.sent).toHaveLength(1);
      expect(decodeSponsoredTransaction(mock.sent[0])).toMatchObject({
        payer: faucet, to: method === "deploy" ? factory : wallet, gasLimit: 120000n
      });
    });
  }
  for (const failure of ["policy", "quota", "nonce", "gas", "cap", "scope"]) {
    it("never broadcasts on failed " + failure, async () => {
      const { deploy, results, options, sent } = mockFaucet();
      if (failure === "policy") results.willPay = false;
      if (failure === "quota") results.allowanceOf = [0n, 1n];
      if (failure === "nonce") options.changed = true;
      if (failure === "gas") options.estimate = "0x90000";
      if (failure === "cap") results.maxGasPriceOf = 0n;
      if (failure === "scope") results.predictWalletAddress = factory;
      expect((await deploy()).ok).toBe(false);
      expect(sent).toHaveLength(0);
    });
  }
  it("requires the real faucet event and sender balance evidence", async () => {
    const receipt = normalizeRpcReceipt(evidence.receipt as RawRpcReceipt);
    const tx = normalizeRpcTransaction({ ...evidence.receipt, hash: evidence.hash, nonce: "0x10",
      value: "0x0", input: "0x", gas: "0x186a0" } as RawRpcTransaction);
    const rpc: JsonRpcTransport = { endpoint: "mock", async request<T>() { return "0x1" as T; } };
    expect(await faucetPayment(rpc, tx, receipt)).toBe("NATIVE_SPONSORSHIP_CONFIRMED");
    expect(await faucetPayment(rpc, tx, { ...receipt, logs: [] })).toBe("FEE_ATTRIBUTION_INCONCLUSIVE");
  });
});
