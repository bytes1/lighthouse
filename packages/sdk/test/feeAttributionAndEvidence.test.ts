import { describe, expect, it } from "vitest";
import { type Hex, encodeEventTopics, encodeAbiParameters, stringToHex } from "viem";
import {
  LIGHTHOUSE_SPONSOR_ABI,
  type NormalizedRpcTransaction,
  type NormalizedTransactionReceipt,
  analyzeTransactionFeeAttribution,
  buildChallenge5AEvidence,
  buildChallenge5BEvidence,
  buildChallenge5CEvidence,
  createLocalSecp256k1Signer,
  encodeContractPayerData,
  orderConfirmedReceipts,
  serializeEvidenceReport
} from "../src/index.js";

const SENDER_A = "0x1111111111111111111111111111111111111111" as const;
const SENDER_C = "0x9999999999999999999999999999999999999999" as const;
const WALLET = "0x2222222222222222222222222222222222222222" as const;
const SPONSOR = "0x3333333333333333333333333333333333333333" as const;
const SPONSOR_REGISTRY = "0x4444444444444444444444444444444444444444" as const;
const GRANT_ID = `0x${"ab".repeat(32)}` as Hex;
const POOL_ID = `0x${"cd".repeat(32)}` as Hex;

function makeAuthorizedLog(reservedWei: bigint) {
  const topics = encodeEventTopics({
    abi: LIGHTHOUSE_SPONSOR_ABI,
    eventName: "SponsorshipAuthorized",
    args: { grantId: GRANT_ID, wallet: WALLET, agent: SENDER_A }
  }) as Hex[];
  const data = encodeAbiParameters(
    [
      { type: "uint64" },
      { type: "uint64" },
      { type: "uint256" },
      { type: "uint256" },
      { type: "uint32" },
      { type: "uint256" },
      { type: "bytes32" }
    ],
    [1n, 300_000n, 1_000_000_000n, reservedWei, 1, reservedWei, POOL_ID]
  );
  return { address: SPONSOR, topics, data };
}

function makeRejectedLog(caller: typeof SENDER_C, reason: string) {
  const topics = encodeEventTopics({
    abi: LIGHTHOUSE_SPONSOR_ABI,
    eventName: "SponsorshipRejected",
    args: { caller, claimedSender: SENDER_A }
  }) as Hex[];
  const data = encodeAbiParameters(
    [{ type: "uint64" }, { type: "bytes32" }],
    [1n, stringToHex(reason, { size: 32 })]
  );
  return { address: SPONSOR, topics, data };
}

describe("feeAttributionAndEvidence (Part 05 — SYNTHETIC_FIXTURE)", () => {
  it("[SYNTHETIC_FIXTURE] attributes confirmed sponsored success & unrefunded reservation delta", async () => {
    const gasUsed = 120_000n;
    const effectiveGasPrice = 1_000_000_000n;
    const actualFee = gasUsed * effectiveGasPrice;
    const reservedWei = 300_000n * 1_000_000_000n;

    const rpcTx: NormalizedRpcTransaction = {
      hash: `0x${"01".repeat(32)}`,
      type: "0x53",
      nonce: 1n,
      from: SENDER_A,
      to: WALLET,
      value: 0n,
      input: "0xdeadbeef",
      gas: 300_000n,
      maxFeePerGas: 1_000_000_000n,
      payer: SPONSOR
    };

    const receipt: NormalizedTransactionReceipt = {
      txHash: rpcTx.hash,
      blockNumber: 100n,
      transactionIndex: 0,
      status: "0x1",
      succeeded: true,
      gasUsed,
      effectiveGasPrice,
      cumulativeGasUsed: gasUsed,
      from: SENDER_A,
      to: WALLET,
      type: "0x53",
      logs: [makeAuthorizedLog(reservedWei)]
    };

    const report = await analyzeTransactionFeeAttribution({
      rpcTx,
      receipt,
      sponsorAddress: SPONSOR,
      balances: {
        senderBalanceBeforeWei: 1_000_000_000_000_000_000n,
        senderBalanceAfterWei: 1_000_000_000_000_000_000n,
        sponsorLockedBeforeWei: 5_000_000_000_000_000_000n,
        sponsorLockedAfterWei: 5_000_000_000_000_000_000n - actualFee
      }
    });

    expect(report.category).toBe("SPONSORED_SUCCESS");
    expect(report.actualPayer).toBe("SPONSOR");
    expect(report.actualTransactionFeeWei).toBe(actualFee);
    expect(report.quotaAccounting.maxGasReservationWei).toBe(reservedWei);
    expect(report.quotaAccounting.unrefundedReservationDeltaWei).toBe(reservedWei - actualFee);
    expect(report.verifiedSettlementRecord).toBeNull();
  });

  it("[SYNTHETIC_FIXTURE] classifies reverted sponsored operation separately from successful op", async () => {
    const gasUsed = 90_000n;
    const effectiveGasPrice = 1_000_000_000n;
    const actualFee = gasUsed * effectiveGasPrice;

    const report = await analyzeTransactionFeeAttribution({
      rpcTx: {
        hash: `0x${"02".repeat(32)}`,
        type: "0x53",
        nonce: 2n,
        from: SENDER_A,
        to: WALLET,
        value: 0n,
        input: "0xdeadbeef",
        gas: 300_000n,
        maxFeePerGas: 1_000_000_000n,
        payer: SPONSOR
      },
      receipt: {
        txHash: `0x${"02".repeat(32)}`,
        blockNumber: 101n,
        transactionIndex: 1,
        status: "0x0",
        succeeded: false,
        gasUsed,
        effectiveGasPrice,
        cumulativeGasUsed: gasUsed,
        from: SENDER_A,
        to: WALLET,
        type: "0x53",
        logs: [makeAuthorizedLog(300_000n * 1_000_000_000n)]
      },
      sponsorAddress: SPONSOR,
      balances: {
        senderBalanceBeforeWei: 100n,
        senderBalanceAfterWei: 100n,
        sponsorLockedBeforeWei: 1_000_000_000_000_000n,
        sponsorLockedAfterWei: 1_000_000_000_000_000n - actualFee
      }
    });

    expect(report.category).toBe("SPONSORED_REVERTED_OP");
    expect(report.actualPayer).toBe("SPONSOR");
    expect(report.receiptStatus).toBe("0x0");
  });

  it("[SYNTHETIC_FIXTURE] detects SENDER_PAID_FALLBACK when requested payer did not pay", async () => {
    const fee = 80_000n * 1_000_000_000n;
    const report = await analyzeTransactionFeeAttribution({
      rpcTx: {
        hash: `0x${"03".repeat(32)}`,
        type: "0x53",
        nonce: 3n,
        from: SENDER_C,
        to: WALLET,
        value: 0n,
        input: "0xdeadbeef",
        gas: 300_000n,
        maxFeePerGas: 1_000_000_000n,
        payer: SPONSOR
      },
      receipt: {
        txHash: `0x${"03".repeat(32)}`,
        blockNumber: 102n,
        transactionIndex: 0,
        status: "0x0",
        succeeded: false,
        gasUsed: 80_000n,
        effectiveGasPrice: 1_000_000_000n,
        cumulativeGasUsed: 80_000n,
        from: SENDER_C,
        to: WALLET,
        type: "0x53",
        logs: [makeRejectedLog(SENDER_C, "NO_ACTIVE_GRANT")]
      },
      sponsorAddress: SPONSOR,
      balances: {
        senderBalanceBeforeWei: fee + 1_000n,
        senderBalanceAfterWei: 1_000n,
        sponsorLockedBeforeWei: 5_000_000_000_000_000n,
        sponsorLockedAfterWei: 5_000_000_000_000_000n
      }
    });

    expect(report.category).toBe("SENDER_PAID_FALLBACK");
    expect(report.actualPayer).toBe("SENDER");
    expect(report.sponsorshipRejectedLogs[0]?.reasonCode).toBe("NO_ACTIVE_GRANT");
  });

  it("[SYNTHETIC_FIXTURE] identifies DIRECT_SELF_PAID_WILLPAY consuming policy quota without vault debit", async () => {
    const fee = 60_000n * 1_000_000_000n;
    const report = await analyzeTransactionFeeAttribution({
      rpcTx: {
        hash: `0x${"04".repeat(32)}`,
        type: "0x2",
        nonce: 4n,
        from: SENDER_A,
        to: SPONSOR,
        value: 0n,
        input: "0x1e0cf379000000",
        gas: 300_000n,
        maxFeePerGas: 1_000_000_000n
      },
      receipt: {
        txHash: `0x${"04".repeat(32)}`,
        blockNumber: 103n,
        transactionIndex: 0,
        status: "0x1",
        succeeded: true,
        gasUsed: 60_000n,
        effectiveGasPrice: 1_000_000_000n,
        cumulativeGasUsed: 60_000n,
        from: SENDER_A,
        to: SPONSOR,
        type: "0x2",
        logs: [makeAuthorizedLog(300_000n * 1_000_000_000n)]
      },
      sponsorAddress: SPONSOR,
      balances: {
        senderBalanceBeforeWei: fee + 500n,
        senderBalanceAfterWei: 500n,
        sponsorLockedBeforeWei: 5_000_000_000_000_000n,
        sponsorLockedAfterWei: 5_000_000_000_000_000n
      }
    });

    expect(report.category).toBe("DIRECT_SELF_PAID_WILLPAY");
    expect(report.actualPayer).toBe("SENDER");
    expect(report.quotaAccounting.directWillPayConsumedPolicyWithoutVaultCharge).toBe(true);
    expect(report.quotaAccounting.policyQuotaConsumed).toBe(1);
  });

  it("[SYNTHETIC_FIXTURE] returns INCONCLUSIVE when only vault balance exists or same-block interference occurs", async () => {
    const fee = 50_000n * 1_000_000_000n;
    const baseReceipt: NormalizedTransactionReceipt = {
      txHash: `0x${"05".repeat(32)}`,
      blockNumber: 104n,
      transactionIndex: 2,
      status: "0x1",
      succeeded: true,
      gasUsed: 50_000n,
      effectiveGasPrice: 1_000_000_000n,
      cumulativeGasUsed: 150_000n,
      from: SENDER_A,
      to: WALLET,
      type: "0x53",
      logs: []
    };

    const vaultOnly = await analyzeTransactionFeeAttribution({
      receipt: baseReceipt,
      sponsorAddress: SPONSOR,
      balances: {
        sponsorLockedBeforeWei: 1_000_000_000_000_000n,
        sponsorLockedAfterWei: 1_000_000_000_000_000n - fee
      }
    });
    expect(vaultOnly.category).toBe("INCONCLUSIVE");
    expect(vaultOnly.actualPayer).toBe("UNKNOWN");

    const sameBlockConfounded = await analyzeTransactionFeeAttribution({
      receipt: baseReceipt,
      sponsorAddress: SPONSOR,
      balances: {
        senderBalanceBeforeWei: 10_000n,
        senderBalanceAfterWei: 10_000n,
        sponsorLockedBeforeWei: 1_000_000_000_000_000n,
        sponsorLockedAfterWei: 1_000_000_000_000_000n - fee,
        sameBlockSponsorTxHashes: [`0x${"ff".repeat(32)}`]
      }
    });
    expect(sameBlockConfounded.category).toBe("INCONCLUSIVE");
    expect(sameBlockConfounded.evidenceGaps.length).toBeGreaterThan(0);
  });

  it("[SYNTHETIC_FIXTURE] orders concurrent receipts by blockNumber + transactionIndex and redacts secrets in Challenge 5A/5B/5C reports", async () => {
    const receiptLate: NormalizedTransactionReceipt = {
      txHash: `0x${"b2".repeat(32)}`,
      blockNumber: 200n,
      transactionIndex: 5,
      status: "0x1",
      succeeded: true,
      gasUsed: 21_000n,
      effectiveGasPrice: 1_000_000_000n,
      cumulativeGasUsed: 42_000n,
      from: SENDER_C,
      to: WALLET,
      logs: []
    };
    const receiptEarlySameBlock: NormalizedTransactionReceipt = {
      ...receiptLate,
      txHash: `0x${"a1".repeat(32)}`,
      transactionIndex: 1
    };

    const ordered = orderConfirmedReceipts([
      { label: "second", receipt: receiptLate },
      { label: "first", receipt: receiptEarlySameBlock }
    ]);
    expect(ordered.map((x) => x.label)).toEqual(["first", "second"]);

    const spoofReport = await analyzeTransactionFeeAttribution({
      rpcTx: {
        hash: `0x${"c3".repeat(32)}`,
        type: "0x53",
        nonce: 0n,
        from: SENDER_C,
        to: WALLET,
        value: 0n,
        input: "0xdead",
        gas: 300_000n,
        maxFeePerGas: 1_000_000_000n,
        payer: SPONSOR
      },
      receipt: { ...receiptLate, txHash: `0x${"c3".repeat(32)}` },
      sponsorAddress: SPONSOR,
      balances: {
        senderBalanceBeforeWei: 50_000_000_000_000_000n,
        senderBalanceAfterWei: 50_000_000_000_000_000n - 21_000n * 1_000_000_000n,
        sponsorLockedBeforeWei: 1_000_000_000_000_000n,
        sponsorLockedAfterWei: 1_000_000_000_000_000n
      }
    });

    const ev5A = buildChallenge5AEvidence({
      status: "SIMULATED",
      accountA: SENDER_A,
      accountC: SENDER_C,
      grantIdAccountA: GRANT_ID,
      spoofedPayerData: encodeContractPayerData({ claimedSender: SENDER_A, grantId: GRANT_ID }),
      authenticatedSender: SENDER_C,
      requestedPayerDataClaimedAddress: SENDER_A,
      accountAGasBudgetBeforeWei: 1_000_000n,
      accountAGasBudgetAfterWei: 1_000_000n,
      accountATxUsedBefore: 0,
      accountATxUsedAfter: 0,
      outcome: spoofReport
    });
    expect(ev5A.isolationVerified).toBe(true);

    const ev5B = buildChallenge5BEvidence({
      status: "SIMULATED",
      sponsorAddress: SPONSOR,
      sponsorRegistryAddress: SPONSOR_REGISTRY,
      entries: [{ label: "spoof_test", txHash: spoofReport.txHash, attribution: spoofReport }],
      balances: [
        {
          accountLabel: "A",
          address: SENDER_A,
          balanceBeforeWei: 100n,
          balanceAfterWei: 100n
        }
      ]
    });
    expect(ev5B.entries).toHaveLength(1);

    const attrMap = new Map();
    attrMap.set(receiptEarlySameBlock.txHash, { category: "SPONSORED_SUCCESS" });
    attrMap.set(receiptLate.txHash, { category: "SENDER_PAID_FALLBACK" });
    const ev5C = buildChallenge5CEvidence({
      status: "SIMULATED",
      poolId: POOL_ID,
      poolMaxSlots: 1,
      confirmedItems: [
        { label: "late", receipt: receiptLate },
        { label: "early", receipt: receiptEarlySameBlock }
      ],
      attributions: attrMap
    });
    expect(ev5C.slotInvariantPreserved).toBe(true);
    expect(ev5C.winningTxHashes).toEqual([receiptEarlySameBlock.txHash]);

    const signer = createLocalSecp256k1Signer(
      "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d"
    );
    const json = serializeEvidenceReport({
      ev5A,
      privateKey: "0xdeadbeef",
      signer
    });
    expect(json).not.toContain("0xdeadbeef");
    expect(json).toContain("[REDACTED]");
    expect(json).not.toContain("59c6995e998f97a5");
  });
});
