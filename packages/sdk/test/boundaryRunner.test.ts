import { describe, expect, it } from "vitest";
import { type Hex, getAddress, keccak256 } from "viem";
import {
  InMemoryManifestStore,
  type JsonRpcTransport,
  PHAROS_ATLANTIC,
  SYNTHETIC_DRY_RUN_ACCOUNTS,
  checkBoundaryPrerequisites,
  createEmptyManifest,
  createLocalSecp256k1Signer,
  createSyntheticBoundaryMockRpc,
  executeBoundarySuite,
  loadBoundaryConfigFromEnv,
  runCase5A,
  serializeEvidenceReport
} from "../src/index.js";

const SPONSOR_ADDR = getAddress(PHAROS_ATLANTIC.targetedSponsor);
const REGISTRY_ADDR = getAddress(PHAROS_ATLANTIC.sponsorRegistry);
const TARGET_ADDR = "0x7777777777777777777777777777777777777777" as const;

function buildSyntheticEnv() {
  const a = createLocalSecp256k1Signer(SYNTHETIC_DRY_RUN_ACCOUNTS.accountAPk);
  const b = createLocalSecp256k1Signer(SYNTHETIC_DRY_RUN_ACCOUNTS.accountBPk);
  const c = createLocalSecp256k1Signer(SYNTHETIC_DRY_RUN_ACCOUNTS.accountCPk);
  const c1 = createLocalSecp256k1Signer(SYNTHETIC_DRY_RUN_ACCOUNTS.concurrency1Pk);
  const c2 = createLocalSecp256k1Signer(SYNTHETIC_DRY_RUN_ACCOUNTS.concurrency2Pk);

  return {
    env: {
      PHAROS_RPC_URL: PHAROS_ATLANTIC.rpcUrl,
      PHAROS_CHAIN_ID: "688689",
      CHALLENGE_SPONSOR_ADDRESS: SPONSOR_ADDR,
      CHALLENGE_TARGET_CONTRACT: TARGET_ADDR,
      ACCOUNT_A_ADDRESS: a.address,
      ACCOUNT_A_PRIVATE_KEY: SYNTHETIC_DRY_RUN_ACCOUNTS.accountAPk,
      ACCOUNT_B_ADDRESS: b.address,
      ACCOUNT_B_PRIVATE_KEY: SYNTHETIC_DRY_RUN_ACCOUNTS.accountBPk,
      ACCOUNT_C_ADDRESS: c.address,
      ACCOUNT_C_PRIVATE_KEY: SYNTHETIC_DRY_RUN_ACCOUNTS.accountCPk,
      DEPLOYER_PRIVATE_KEY: SYNTHETIC_DRY_RUN_ACCOUNTS.accountAPk,
      CONCURRENCY_POOL_ID: `0x${"11".repeat(32)}`,
      CONCURRENCY_SPONSOR_ADDRESS: SPONSOR_ADDR,
      CONCURRENCY_ACCOUNT_1_PRIVATE_KEY: SYNTHETIC_DRY_RUN_ACCOUNTS.concurrency1Pk,
      CONCURRENCY_ACCOUNT_2_PRIVATE_KEY: SYNTHETIC_DRY_RUN_ACCOUNTS.concurrency2Pk
    },
    addrs: {
      a: a.address,
      b: b.address,
      c: c.address,
      c1: c1.address,
      c2: c2.address
    }
  };
}

describe("boundaryRunner (Part 06 — SYNTHETIC_FIXTURE & mock RPC)", () => {
  it("reports BLOCKED on missing environment variables and derives BYOA addresses cleanly", async () => {
    const emptyConfig = loadBoundaryConfigFromEnv({});
    const mock = createSyntheticBoundaryMockRpc({
      accountA: "0x1111111111111111111111111111111111111111",
      accountB: "0x2222222222222222222222222222222222222222",
      accountC: "0x3333333333333333333333333333333333333333",
      concurrency1: "0x4444444444444444444444444444444444444444",
      concurrency2: "0x5555555555555555555555555555555555555555",
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: REGISTRY_ADDR,
      targetContract: TARGET_ADDR
    });

    const report = await checkBoundaryPrerequisites(mock, emptyConfig);
    expect(report.overallStatus).toBe("BLOCKED");
    expect(report.readyForOfficialLiveExecution).toBe(false);
    expect(report.missingPrerequisites.some((m) => m.includes("Account A"))).toBe(true);

    // Supports BYOA addresses only (no private keys) for read-only checks
    const byoaOnly = loadBoundaryConfigFromEnv({
      ACCOUNT_A_ADDRESS: "0x1111111111111111111111111111111111111111",
      ACCOUNT_B_ADDRESS: "0x2222222222222222222222222222222222222222",
      ACCOUNT_C_ADDRESS: "0x3333333333333333333333333333333333333333"
    });
    expect(byoaOnly.accountA.address).toBe("0x1111111111111111111111111111111111111111");
    expect(byoaOnly.accountA.signer).toBeUndefined();
  });

  it("flags WRONG_CHAIN, paused SponsorRegistry, undeployed sponsor, insufficient balance, and insufficient quota", async () => {
    const { env } = buildSyntheticEnv();
    const config = loadBoundaryConfigFromEnv(env);

    // 1. Wrong chainId
    const wrongChainMock: JsonRpcTransport = {
      endpoint: "http://wrong-chain",
      async request(method) {
        if (method === "eth_chainId") return "0x1";
        if (method === "eth_blockNumber") return "0x10";
        return "0x";
      }
    };
    const wrongChainReport = await checkBoundaryPrerequisites(wrongChainMock, config);
    expect(wrongChainReport.items.find((i) => i.id === "atlantic_chain_id")?.status).toBe("BLOCKED");

    // 2. Paused registry / zero balance / zero B quota / undeployed sponsor
    const degradedMock: JsonRpcTransport = {
      endpoint: "http://degraded",
      async request(method, params = []) {
        if (method === "eth_chainId") return "0xa8231";
        if (method === "eth_blockNumber") return "0x10";
        if (method === "eth_getCode") return "0x";
        if (method === "eth_getBalance") return "0x0";
        if (method === "eth_call") {
          const callData = (params[0] as { data: Hex }).data.toLowerCase();
          // paused() = 0x5c975abb -> true
          if (callData.startsWith("0x5c975abb")) {
            return `0x${"0".repeat(63)}1`;
          }
          // allowanceOf(address) = 0xbfd2385e -> 0
          if (callData.startsWith("0xbfd2385e")) {
            return `0x${"0".repeat(64)}`;
          }
          return `0x${"0".repeat(64)}`;
        }
        return null;
      }
    };
    const degraded = await checkBoundaryPrerequisites(degradedMock, config, {
      authorizeLive: true,
      confirmQuotaPlan: true
    });
    expect(degraded.readyForOfficialLiveExecution).toBe(false);
    expect(degraded.items.find((i) => i.id === "sponsor_registry_config")?.status).toBe("BLOCKED");
    expect(degraded.items.find((i) => i.id === "official_sponsors")?.status).toBe("BLOCKED");
    expect(degraded.items.find((i) => i.id === "account_balances")?.status).toBe("BLOCKED");
    expect(degraded.items.find((i) => i.id === "assigned_sponsorship_quotas")?.status).toBe("BLOCKED");
  });

  it("never broadcasts on CHECK, DRY_RUN, or unauthorized EXECUTE", async () => {
    const { env, addrs } = buildSyntheticEnv();
    const config = loadBoundaryConfigFromEnv(env);
    let broadcastCalls = 0;
    const baseMock = createSyntheticBoundaryMockRpc({
      accountA: addrs.a,
      accountB: addrs.b,
      accountC: addrs.c,
      concurrency1: addrs.c1,
      concurrency2: addrs.c2,
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: REGISTRY_ADDR,
      targetContract: TARGET_ADDR
    });
    const spyLiveTransport: JsonRpcTransport = {
      endpoint: baseMock.endpoint,
      async request(method, params) {
        if (method === "eth_sendRawTransaction") broadcastCalls++;
        return baseMock.request(method, params);
      }
    };

    await executeBoundarySuite({ mode: "CHECK", transport: spyLiveTransport, config });
    await executeBoundarySuite({ mode: "DRY_RUN", transport: spyLiveTransport, config });
    const unauth = await executeBoundarySuite({
      mode: "EXECUTE",
      cases: ["5A"],
      transport: spyLiveTransport,
      config,
      authorization: { authorizeLive: false, confirmQuotaPlan: false }
    });
    expect(unauth.status).toBe("BLOCKED");
    expect(broadcastCalls).toBe(0);
  });

  it("prevents duplicate execution of completed manifest cases and reconciles resumed pending txs", async () => {
    const { env, addrs } = buildSyntheticEnv();
    const config = loadBoundaryConfigFromEnv(env);
    let broadcastCalls = 0;
    const baseMock = createSyntheticBoundaryMockRpc({
      accountA: addrs.a,
      accountB: addrs.b,
      accountC: addrs.c,
      concurrency1: addrs.c1,
      concurrency2: addrs.c2,
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: REGISTRY_ADDR,
      targetContract: TARGET_ADDR
    });
    const spyMock: JsonRpcTransport = {
      endpoint: baseMock.endpoint,
      async request(method, params) {
        if (method === "eth_sendRawTransaction") broadcastCalls++;
        return baseMock.request(method, params);
      }
    };

    // 1. Duplicate completion check
    const doneManifest = createEmptyManifest(config);
    doneManifest.cases["5A"].status = "COMPLETED";
    const dupRes = await executeBoundarySuite({
      mode: "EXECUTE",
      cases: ["5A"],
      transport: spyMock,
      config,
      manifestStore: new InMemoryManifestStore(doneManifest),
      authorization: { authorizeLive: true, confirmQuotaPlan: true }
    });
    expect(dupRes.status).toBe("BLOCKED");
    expect(dupRes.blockedReason).toContain("already marked COMPLETED");
    expect(broadcastCalls).toBe(0);

    // 2. Unresolved AMBIGUOUS step blocks new broadcast on resume
    const pendingManifest = createEmptyManifest(config);
    pendingManifest.steps["5A-spoof-request"] = {
      stepId: "5A-spoof-request",
      caseId: "5A",
      sender: addrs.c,
      nonce: "0",
      txHash: `0x${"44".repeat(32)}`,
      status: "AMBIGUOUS",
      updatedAt: new Date().toISOString()
    };
    const resumeBlocked = await executeBoundarySuite({
      mode: "EXECUTE",
      cases: ["5B"],
      transport: spyMock,
      config,
      manifestStore: new InMemoryManifestStore(pendingManifest),
      authorization: { authorizeLive: true, confirmQuotaPlan: true }
    });
    expect(resumeBlocked.status).toBe("BLOCKED");
    expect(resumeBlocked.blockedReason).toContain("5A-spoof-request");
    expect(broadcastCalls).toBe(0);
  });

  it("persists AMBIGUOUS_SUBMISSION without auto-retrying on RPC timeout", async () => {
    const { env, addrs } = buildSyntheticEnv();
    const config = loadBoundaryConfigFromEnv(env);
    const baseMock = createSyntheticBoundaryMockRpc({
      accountA: addrs.a,
      accountB: addrs.b,
      accountC: addrs.c,
      concurrency1: addrs.c1,
      concurrency2: addrs.c2,
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: REGISTRY_ADDR,
      targetContract: TARGET_ADDR
    });
    let sendCount = 0;
    const timeoutMock: JsonRpcTransport = {
      endpoint: "http://timeout-rpc",
      async request(method, params) {
        if (method === "eth_sendRawTransaction") {
          sendCount++;
          throw new Error("network timeout while broadcasting");
        }
        return baseMock.request(method, params);
      }
    };

    const store = new InMemoryManifestStore(createEmptyManifest(config));
    const res = await executeBoundarySuite({
      mode: "EXECUTE",
      cases: ["5A", "B"],
      transport: timeoutMock,
      config,
      manifestStore: store,
      authorization: { authorizeLive: true, confirmQuotaPlan: true },
      pollOptions: { maxPolls: 1, pollIntervalMs: 1, sleepFn: async () => {} }
    });
    expect(sendCount).toBe(1);
    expect(res.status).toBe("FAILED");
    expect(res.caseBControl).toBeUndefined();
    const saved = await store.load();
    expect(saved.steps["5A-spoof-request"]?.status).toBe("AMBIGUOUS");
  });

  it("[SYNTHETIC_FIXTURE] runs full 5A + 5B + B control + 5C sequence, reconciles fees, and redacts all secrets", async () => {
    const { env, addrs } = buildSyntheticEnv();
    const config = loadBoundaryConfigFromEnv(env);
    const mock = createSyntheticBoundaryMockRpc({
      accountA: addrs.a,
      accountB: addrs.b,
      accountC: addrs.c,
      concurrency1: addrs.c1,
      concurrency2: addrs.c2,
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: REGISTRY_ADDR,
      targetContract: TARGET_ADDR
    });
    const receiptsWritten: string[] = [];
    const store = new InMemoryManifestStore(createEmptyManifest(config));

    const res = await executeBoundarySuite({
      mode: "EXECUTE",
      cases: ["5A", "5B", "B", "5C"],
      transport: mock,
      config,
      manifestStore: store,
      receiptSink: async (txHash) => {
        const p = `evidence/receipts/${txHash}.json`;
        receiptsWritten.push(p);
        return p;
      },
      authorization: { authorizeLive: true, confirmQuotaPlan: true },
      pollOptions: { maxPolls: 2, pollIntervalMs: 1, sleepFn: async () => {} }
    });

    expect(res.status).toBe("ATLANTIC CONFIRMED");
    expect(res.case5A?.evidence.isolationVerified).toBe(true);
    expect(res.case5A?.accountABudgetAfter).toBe(res.case5A?.accountABudgetBefore);
    expect(res.case5B?.steps).toHaveLength(4);
    expect(res.case5B?.steps[0]?.attribution.category).toBe("SPONSORED_SUCCESS");
    expect(res.case5B?.steps[1]?.attribution.category).toBe("DIRECT_SELF_PAID_WILLPAY");
    expect(res.case5B?.steps[2]?.attribution.category).toBe("SENDER_PAID_FALLBACK");
    expect(res.case5B?.steps[3]?.attribution.category).toBe("SPONSORED_REVERTED_OP");
    expect(res.case5B?.accountBQuotaAfterWei).toBe(res.case5B?.accountBQuotaBeforeWei);
    expect(res.caseBControl?.controlPassed).toBe(true);
    expect(res.case5C?.sameBlockConcurrencyDemonstrated).toBe(true);
    expect(res.case5C?.evidence?.slotInvariantPreserved).toBe(true);
    expect(receiptsWritten.length).toBeGreaterThanOrEqual(7);

    // Ensure no private key ever leaks into JSON serialization or summary markdown
    const serialized = serializeEvidenceReport(res);
    for (const pk of Object.values(SYNTHETIC_DRY_RUN_ACCOUNTS)) {
      expect(serialized.toLowerCase()).not.toContain(pk.slice(2).toLowerCase());
      expect(res.summaryMarkdown.toLowerCase()).not.toContain(pk.slice(2).toLowerCase());
    }
  });

  it("marks 5A RPC_REJECTED without confirmed receipt and marks 5C different-block without retrying", async () => {
    const { env, addrs } = buildSyntheticEnv();
    const config = loadBoundaryConfigFromEnv(env);
    const mock = createSyntheticBoundaryMockRpc({
      accountA: addrs.a,
      accountB: addrs.b,
      accountC: addrs.c,
      concurrency1: addrs.c1,
      concurrency2: addrs.c2,
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: REGISTRY_ADDR,
      targetContract: TARGET_ADDR,
      reject5AViaRpc: true,
      forceDifferentBlocks5C: true
    });

    const manifest = createEmptyManifest(config);
    const store = new InMemoryManifestStore(manifest);
    const r5A = await runCase5A({
      transport: mock,
      config,
      manifest,
      store,
      pollOptions: { maxPolls: 1, pollIntervalMs: 1, sleepFn: async () => {} }
    });
    expect(r5A.confirmedOnChainReceipt).toBe(false);
    expect(r5A.txHash).toBeNull();
    expect(r5A.submission.status).toBe("RPC_REJECTED");

    const r5C = await executeBoundarySuite({
      mode: "EXECUTE",
      cases: ["5C"],
      transport: mock,
      config,
      manifestStore: store,
      authorization: { authorizeLive: true, confirmQuotaPlan: true },
      pollOptions: { maxPolls: 2, pollIntervalMs: 1, sleepFn: async () => {} }
    });
    expect(r5C.case5C?.sameBlockIncluded).toBe(false);
    expect(r5C.case5C?.sameBlockConcurrencyDemonstrated).toBe(false);
    expect(r5C.case5C?.status).toBe("BLOCKED");
  });

  it("halts B control cleanly when receipts/settlement attribution is INCONCLUSIVE", async () => {
    const { env, addrs } = buildSyntheticEnv();
    const config = loadBoundaryConfigFromEnv(env);
    const dropMock = createSyntheticBoundaryMockRpc({
      accountA: addrs.a,
      accountB: addrs.b,
      accountC: addrs.c,
      concurrency1: addrs.c1,
      concurrency2: addrs.c2,
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: REGISTRY_ADDR,
      targetContract: TARGET_ADDR,
      dropReceipts: true
    });

    const res = await executeBoundarySuite({
      mode: "EXECUTE",
      cases: ["B"],
      transport: dropMock,
      config,
      authorization: { authorizeLive: true, confirmQuotaPlan: true },
      pollOptions: { maxPolls: 1, pollIntervalMs: 1, sleepFn: async () => {} }
    });
    expect(res.caseBControl?.controlPassed).toBe(false);
    expect(res.caseBControl?.attribution?.category).toBe("INCONCLUSIVE");
    expect(res.status).toBe("FAILED");
    expect(keccak256("0x")).toBeDefined();
  });
});
