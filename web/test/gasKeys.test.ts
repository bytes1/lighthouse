import * as budget from "../lib/server/relayBudget";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseAbi, decodeFunctionData, encodeFunctionResult, keccak256, type Hex, zeroAddress } from "viem";
import { generatePrivateKey } from "viem/accounts";
import {
  computeRpIdHash, SPONSOR_REGISTRY_ABI, decodeSponsoredTransaction, PHAROS_ATLANTIC, buildEip1167InitCode, createLocalSecp256k1Signer,
  LIGHTHOUSE_GASKEY_REGISTRY_ABI, LIGHTHOUSE_WALLET_ABI, LIGHTHOUSE_WALLET_FACTORY_ABI,
  type JsonRpcTransport, SponsorApprovalStatus
} from "@lighthouse/sdk";
import { ATLANTIC_CORE } from "../config/lighthouse";
import {
  calldataFor, decodeGrant, digestFor, grantParams, grantStatus, transactionStatus,
  type Approval, type GrantForm
} from "../lib/lighthouse/gasKeys";
import { readRelayerEnvSettings, relayGasKey } from "../lib/server/relayer";

const wallet = "0x1111111111111111111111111111111111111111";
const grantId: Hex = `0x${"ab".repeat(32)}`;
const form: GrantForm = {
  agent: "0x2222222222222222222222222222222222222222",
  operation: "transfer", token: "0x3333333333333333333333333333333333333333",
  recipient: "0x4444444444444444444444444444444444444444",
  output: "", adapter: "", total: "9007199254740993", perCall: "25",
  sponsor: ATLANTIC_CORE.lighthouseSponsor, budget: "0.05", maxGas: "300000",
  quota: "2", expires: "2030-01-01T00:00:00Z"
};
const policy = grantParams(form, wallet, 100n);
const grant = {
  ...policy, wallet, grantId, createdAt: 100n, authVersion: 1, revoked: false,
  assetSpent: 3n, assetExecutions: 1, gasSpentWei: 0n, gasTxUsed: 0,
  sponsorStatus: SponsorApprovalStatus.PENDING, approvedGasBudget: 0n,
  approvedMaxGasPerTx: 0n, approvedTxQuota: 0
} as const;

describe("GasKey owner flow", () => {
  it("preserves exact base units and strips disabled fields", () => {
    expect(policy.maxAssetSpend).toBe(9007199254740993n);
    expect(policy.requestedGasBudget).toBe(50000000000000000n);
    const swap = grantParams({ ...form, operation: "swap", output: form.recipient,
      adapter: form.agent, sponsor: "" }, wallet, 100n);
    expect(swap.allowedRecipient).toBe(zeroAddress);
    expect(swap.requestedGasBudget).toBe(0n);
    expect(swap.requestedTxQuota).toBe(0);
    expect(swap.allowedOpsMask).toBe(2);
  });

  it("rejects invalid addresses, overspending, invalid scopes, expired and overflowing limits", () => {
    for (const invalid of [
      { agent: wallet }, { agent: zeroAddress }, { token: "wrong" }, { recipient: wallet },
      { total: "24" }, { perCall: "1e5" }, { sponsor: form.agent }, { budget: "0" },
      { maxGas: String(2n ** 64n) }, { quota: "4294967296" }, { expires: "1970-01-01T00:00:00Z" },
      { operation: "swap" as const, adapter: form.agent, output: form.token }
    ]) expect(() => grantParams({ ...form, ...invalid }, wallet, 100n)).toThrow();
  });

  it("decodes usage separately from sponsor consent and recognizes revoked and expired grants", () => {
    const data = encodeFunctionResult({ abi: LIGHTHOUSE_GASKEY_REGISTRY_ABI, functionName: "getGrant", result: grant });
    const view = decodeGrant(data, 110n);
    expect(view.remainingAssetSpend).toBe(policy.maxAssetSpend - 3n);
    expect(view.isSponsorApproved).toBe(false);
    expect(view.sponsorStatusLabel).toBe("PENDING");
    expect(grantStatus(view, 110n)).toBe("Active");
    expect(grantStatus(view, policy.validUntil + 1n)).toBe("Expired");
    expect(grantStatus({ ...view, revoked: true }, 110n)).toBe("Revoked");
    expect(transactionStatus("PENDING")).toBe("PENDING");
    expect(transactionStatus("REVERTED")).toBe("REVERTED");
    expect(() => transactionStatus(undefined)).toThrow();
  });

  afterEach(() => vi.restoreAllMocks());

  it.each(["direct", "scoped", "shared"])("validates both exact owner methods (%s)", async (mode) => {
    const sponsored = mode !== "direct";
    const reserve = vi.spyOn(budget, "reserveRelayFee").mockReturnValue(undefined);
    const signer = createLocalSecp256k1Signer(generatePrivateKey());
    const settings = { ...readRelayerEnvSettings({ RELAYER_LOCAL_WALLET: wallet, RELAYER_SPONSOR_ADDRESS: sponsored ? PHAROS_ATLANTIC.faucetSponsor : "" }), enabled: true, signer };
    const common = { walletAddress: wallet, allowedRelayer: signer.address, deadline: 400n, opNonce: 0n } as const;
    const create: Approval = { ...common, kind: "authorize", createParams: policy };
    const revoke: Approval = { ...common, kind: "revoke", grantId, expectedAuthVersion: 1, opNonce: 1n };
    const assertion = { r: grantId, s: grantId, authenticatorData: "0x01", clientDataJSON: "{}" } as const;
    const body = (action: Approval) => ({ walletAddress: wallet, chainId: 688689, gasKeyCalldata: calldataFor(action, assertion) });
    const abi = [...LIGHTHOUSE_WALLET_FACTORY_ABI, ...LIGHTHOUSE_WALLET_ABI, ...SPONSOR_REGISTRY_ABI,
      ...parseAbi(["function maxGasPriceOf(address) view returns (uint256)",
        "function allowanceOf(address) view returns (uint256,uint256)",
        "function willPay((uint256,address,uint64,uint64,uint256,uint256,(address,uint256,bytes)[],bytes)) returns (bool)"])] as const;
    let nonce = 0n;
    let revoked = false;
    let broadcasts = 0;
    let price = "0x2540be401";
    let pending = "0x0";
    const transport: JsonRpcTransport = {
      endpoint: "mock",
      async request<T>(method: string, params = []): Promise<T> {
        if (method === "eth_chainId") return "0xa8231" as T;
        if (method === "eth_getCode") return ("0x" + buildEip1167InitCode(wallet).slice(22)) as T;
        if (method === "eth_getBalance") return "0xde0b6b3a7640000" as T;
        if (method === "eth_gasPrice") return price as T;
        if (method === "eth_getTransactionCount") return (params[1] === "pending" ? pending : "0x0") as T;
        if (method === "eth_estimateGas") return "0x186a0" as T;
        if (method === "eth_sendRawTransaction") {
          if (sponsored) expect(decodeSponsoredTransaction(params[0] as Hex).payer).toBe(PHAROS_ATLANTIC.faucetSponsor);
          broadcasts++;
          return keccak256(params[0] as Hex) as T;
        }
        const { functionName } = decodeFunctionData({ abi, data: (params[0] as { data: Hex }).data });
        if (functionName === "revokeGasKey" && revoked) throw new Error("Already revoked");
        const results = {
          cfg: wallet, paused: false, withdrawalOf: [0n, 0n] as const, lockedBalanceOf: 10n ** 20n,
          maxGasPriceOf: 20000000000n, allowanceOf: [10n ** 16n, 1n] as const, willPay: true,
          factory: ATLANTIC_CORE.walletFactory, allowedOrigin: "http://localhost:3000", rpIdHash: computeRpIdHash("localhost"),
          implementation: wallet, gasKeyRegistry: ATLANTIC_CORE.gasKeyRegistry, nonce,
          getCreateGasKeyDigest: digestFor(create), getRevokeGasKeyDigest: digestFor(revoke),
          authorizeGasKey: grantId, revokeGasKey: undefined
        };
        if (!(functionName in results)) throw new Error("Unexpected call");
        if (functionName === "revokeGasKey") return "0x" as T;
        return encodeFunctionResult({ abi, functionName, result: results[functionName as keyof typeof results] }) as T;
      }
    };
    await expect(relayGasKey(transport, settings, { ...body(create), walletAddress: signer.address }, 100n))
      .rejects.toThrow("scope");
    if (mode === "shared") Object.assign(settings, { sharedLocal: true, localWallet: undefined });
    expect((await relayGasKey(transport, settings, body(create), 100n)).ok).toBe(false);
    price = "0x2540be400";
    pending = "0x1";
    expect((await relayGasKey(transport, settings, body(create), 100n)).ok).toBe(false);
    expect(broadcasts).toBe(0);
    pending = "0x0";
    expect((await relayGasKey(transport, settings, body(create), 100n)).grantId).toBe(grantId);
    nonce++;
    await expect(relayGasKey(transport, settings, body(create), 100n)).rejects.toThrow("Stale");
    await expect(relayGasKey(transport, settings, body({ ...revoke, expectedAuthVersion: 2 }), 100n)).rejects.toThrow("mismatched");
    await expect(relayGasKey(transport, settings, body(revoke), 401n)).rejects.toThrow("deadline");
    expect((await relayGasKey(transport, settings, body(revoke), 100n)).ok).toBe(true);
    revoked = true;
    await expect(relayGasKey(transport, settings, body(revoke), 100n)).rejects.toThrow("revoked");
    expect(broadcasts).toBe(2);
    expect(reserve).toHaveBeenCalledTimes(mode === "shared" ? 2 : 0);
  });
});
