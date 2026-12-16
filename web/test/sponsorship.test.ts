import { describe, expect, it } from "vitest";
import { decodeFunctionData, encodeAbiParameters, encodeFunctionResult, zeroAddress, zeroHash, type Hex } from "viem";
import { LIGHTHOUSE_GASKEY_REGISTRY_ABI, LIGHTHOUSE_SPONSOR_ABI, OFFICIAL_CHALLENGE_SPONSOR_ABI, type JsonRpcTransport } from "@lighthouse/sdk";
import { ATLANTIC_CORE } from "../config/lighthouse";
import { boundaryHistory } from "../lib/lighthouse/boundaryHistory";
import { parseSponsorQuery, readSponsorship } from "../lib/server/sponsorship";

const a = "0x1111111111111111111111111111111111111111";
const b = "0x2222222222222222222222222222222222222222";
const hash = (digit: string) => "0x" + digit.repeat(64);

describe("sponsor read model", () => {
  it("rejects malformed and duplicate public accounts", () => {
    for (const query of [`a=${a}&b=${a}`, "a=bad", `grant=${a}`]) {
      expect(() => parseSponsorQuery(new URLSearchParams(query))).toThrow();
    }
  });

  it("keeps independent allowances exact, pins calls and distinguishes unavailable from zero", async () => {
    const methods: string[] = [];
    const tags: unknown[] = [];
    const rpc: JsonRpcTransport = {
      endpoint: "mock",
      async request<T>(method: string, params: unknown[] = []) {
        methods.push(method);
        if (method === "eth_chainId") return "0xa8231" as T;
        if (method === "eth_getBlockByNumber") return { number: "0x13", timestamp: "0x32" } as T;
        if (method === "eth_gasPrice") return "0xa" as T;
        tags.push(params[1]);
        if (method === "eth_getCode") return "0x" as T;
        const call = params[0] as { data: Hex };
        const decoded = decodeFunctionData({ abi: OFFICIAL_CHALLENGE_SPONSOR_ABI, data: call.data });
        return encodeAbiParameters([{ type: "uint256" }], [decoded.args?.[0] === a ? 0n : 9007199254740993n]) as T;
      }
    };
    const data = await readSponsorship(rpc, parseSponsorQuery(new URLSearchParams({ a, b })));
    expect(data.a).toBe("0");
    expect(data.b).toBe("9007199254740993");
    expect(data.custom.locked).toBeNull();
    expect(data.custom.uncommitted).toBeNull();
    expect(new Set(tags)).toEqual(new Set(["0x13"]));
    expect(methods).not.toContain("eth_sendRawTransaction");
  });

  it("fails closed before querying any account on the wrong chain", async () => {
    const rpc: JsonRpcTransport = { endpoint: "mock", async request<T>() { return "0x1" as T; } };
    await expect(readSponsorship(rpc, { a, b, grant: null })).rejects.toThrow("Wrong chain");
  });

  it("checks approval version, expiration and remaining policy limits independently", async () => {
    const id = hash("1") as Hex;
    let version = 1;
    let timestamp = 100;
    const rpc: JsonRpcTransport = {
      endpoint: "mock",
      async request<T>(method: string, params: unknown[] = []) {
        if (method === "eth_chainId") return "0xa8231" as T;
        if (method === "eth_getBlockByNumber") return { number: "0x13", timestamp } as T;
        if (method === "eth_getCode") return "0x" as T;
        if (method === "eth_gasPrice") return "0x1" as T;
        const abi = [...LIGHTHOUSE_GASKEY_REGISTRY_ABI, ...LIGHTHOUSE_SPONSOR_ABI] as const;
        const { functionName } = decodeFunctionData({ abi, data: (params[0] as { data: Hex }).data });
        if (functionName === "getGrant") return encodeFunctionResult({ abi, functionName, result: {
          grantId: id, wallet: a, agent: b, sponsor: ATLANTIC_CORE.lighthouseSponsor, createdAt: 1n,
          allowedOpsMask: 1, allowedToken: a, allowedOutputToken: zeroAddress, allowedAdapter: zeroAddress,
          allowedRecipient: b, maxAssetSpend: 500n, maxSpendPerTx: 5n, requestedGasBudget: 100n,
          requestedMaxGasPerTx: 200000n, requestedTxQuota: 3, sponsorStatus: 2, approvedGasBudget: 90n,
          approvedMaxGasPerTx: 200000n, approvedTxQuota: 2, validAfter: 1n, validUntil: 200n,
          authVersion: 1, revoked: false, assetSpent: 1n, assetExecutions: 1, gasSpentWei: 30n, gasTxUsed: 1
        } }) as T;
        if (functionName === "getPolicy") return encodeFunctionResult({ abi, functionName, result: {
          active: true, approvedAuthVersion: version, approvedMaxGasPerTx: 200000n,
          txQuota: 2, txUsed: 1, gasBudgetWei: 90n, gasReservedWei: 30n, poolId: zeroHash
        } }) as T;
        return encodeAbiParameters([{ type: "uint256" }], [functionName === "remainingGrantGasBudget" ? 60n : 1n]) as T;
      }
    };
    const load = async () => (await readSponsorship(rpc, { a: null, b: null, grant: id })).grant;
    expect(await load()).toMatchObject({ approved: true, allocated: "90", reserved: "30", remaining: "60", callsLeft: 1 });
    version = 2;
    expect((await load())?.approved).toBe(false);
    version = 1;
    timestamp = 201;
    expect((await load())?.approved).toBe(false);
  });
});

const step = (id: string, digit: string) => ({
  caseId: id, stepId: id + digit, txHash: hash(digit), status: "CONFIRMED_SUCCESS"
});
const manifest = { chainId: "688689", steps: {
  last: step("B", "3"), second: step("5C", "2"), first: step("5C", "1"),
  fail: { ...step("5B", "4"), status: "CONFIRMED_REVERT" }
} };
const cases = {
  "5A": { status: "NOT RUN" },
  "5B": { caseId: "5B", status: "FAILED", steps: [{ txHash: hash("4"), attribution: {
    category: "SPONSORED_REVERTED_OP", actualPayer: "SPONSOR", quotaAccounting: { maxGasReservationWei: "99" }
  } }] },
  "5C": { caseId: "5C", status: "ATLANTIC CONFIRMED", txHashes: [hash("2"), hash("1")],
    sameBlockConcurrencyDemonstrated: true, evidence: {
      slotInvariantPreserved: true, winningTxHashes: [hash("1")], rejectedOrFallbackTxHashes: [hash("2")]
    } },
  B: { caseId: "B", status: "ATLANTIC CONFIRMED", txHash: hash("3"), controlPassed: true,
    attribution: { actualPayer: "SPONSOR", category: "SPONSORED_SUCCESS" } }
};
function artifact(txHash: string) {
  return { receipt: { txHash, blockNumber: txHash === hash("3") ? "10" : "9",
    transactionIndex: Number(txHash[2]), status: txHash === hash("4") ? "0x0" : "0x1",
    gasUsed: "7", effectiveGasPrice: "3" } };
}

describe("preserved Part 06 evidence", () => {
  it("sorts confirmed receipts by block and index, preserving reverted fees separately from reservations", () => {
    const result = boundaryHistory(manifest, cases, artifact);
    expect(result.receipts.map(row => row.index)).toEqual(["1", "2", "4", "3"]);
    expect(result.receipts[0].category).toBe("REPORTED_SPONSORED");
    expect(result.receipts[1].payer).toBe("UNKNOWN");
    expect(result.receipts[2]).toMatchObject({ succeeded: false, fee: "21", reserved: "99", settlement: null });
    expect(result.statuses).toEqual({ "5A": "NOT RUN", "5B": "FAILED", B: "ATLANTIC CONFIRMED", "5C": "ATLANTIC CONFIRMED" });
  });

  it("does not confirm a 5B report with missing payer attribution or a split-block race", () => {
    const report = { caseId: "5B", status: "ATLANTIC CONFIRMED", steps: [{ receiptStatus: "0x0", txHash: hash("4") }] };
    const result = boundaryHistory(manifest, { ...cases, "5B": report }, txHash => {
      const file = artifact(txHash);
      if (txHash === hash("2")) file.receipt.blockNumber = "10";
      return file;
    });
    expect(result.statuses["5B"]).toBe("BLOCKED");
    expect(result.statuses["5C"]).toBe("BLOCKED");
  });

  it("requires valid receipt provenance, matching hashes and a proven sponsor for B", () => {
    for (const file of [null, artifact(hash("9")), { ...artifact(hash("3")), status: "SIMULATED" }]) {
      const result = boundaryHistory(manifest, cases, () => file);
      expect(result.receipts).toHaveLength(0);
      expect(result.statuses.B).toBe("BLOCKED");
    }
    const noPayer = boundaryHistory(manifest, { ...cases, B: { ...cases.B, attribution: {} } }, artifact);
    expect(noPayer.statuses.B).toBe("BLOCKED");
    expect(boundaryHistory({ ...manifest, chainId: "1" }, cases, artifact).receipts).toHaveLength(0);
    expect(boundaryHistory(manifest, { ...cases, "5C": { status: "SIMULATED" } }, artifact).receipts).toHaveLength(2);
  });

  it("never treats an ambiguous or rejected request as an ordered receipt", () => {
    const result = boundaryHistory({ ...manifest, steps: {
      pending: { ...step("B", "3"), status: "AMBIGUOUS" },
      rejected: { ...step("5A", "1"), status: "RPC_REJECTED" }
    } }, cases, artifact);
    expect(result.receipts).toHaveLength(0);
    expect(result.unconfirmed).toHaveLength(2);
  });
});
