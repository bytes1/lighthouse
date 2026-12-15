import { type Address, type Hex, getAddress } from "viem";
import { type FeeAttributionReport } from "./feeAttribution.js";
import { type PreflightReport } from "./preflight.js";
import { type NormalizedTransactionReceipt, type SubmissionOutcome } from "./rpcTransport.js";

export type EvidenceVerificationStatus =
  | "NOT RUN"
  | "LOCAL PASS"
  | "ATLANTIC CONFIRMED"
  | "BLOCKED"
  | "FAILED"
  | "SIMULATED";

export interface Challenge5AIdentityIsolationEvidence {
  challenge: "5A_IDENTITY_AND_CALL_ISOLATION";
  status: EvidenceVerificationStatus;
  accountA: Address;
  accountC: Address;
  grantIdAccountA: Hex;
  spoofedPayerData: Hex;
  authenticatedSender: Address;
  requestedPayerDataClaimedAddress?: Address;
  accountAGasBudgetBeforeWei: bigint;
  accountAGasBudgetAfterWei: bigint;
  accountATxUsedBefore: number;
  accountATxUsedAfter: number;
  outcome: FeeAttributionReport;
  isolationVerified: boolean;
}

export interface Challenge5BAccountBalanceSnapshot {
  accountLabel: "A" | "B" | "C" | "SPONSOR";
  address: Address;
  balanceBeforeWei: bigint;
  balanceAfterWei: bigint;
}

export interface Challenge5BSequenceEntry {
  label: string;
  txHash?: Hex;
  blockNumber?: bigint;
  transactionIndex?: number;
  preflight?: PreflightReport;
  submission?: SubmissionOutcome;
  attribution: FeeAttributionReport;
}

export interface Challenge5BFeeAttributionEvidence {
  challenge: "5B_FEE_ATTRIBUTION_AND_QUOTA_ACCOUNTING";
  status: EvidenceVerificationStatus;
  sponsorAddress: Address;
  sponsorRegistryAddress: Address;
  entries: Challenge5BSequenceEntry[];
  balances: Challenge5BAccountBalanceSnapshot[];
  reconciliationNotes: string[];
}

export interface OrderedReceiptEntry {
  label: string;
  txHash: Hex;
  blockNumber: bigint;
  transactionIndex: number;
  status: "0x1" | "0x0";
  gasUsed: bigint;
  effectiveGasPrice: bigint;
}

export interface Challenge5CConcurrencyEvidence {
  challenge: "5C_CONCURRENCY_QUOTA_RACE";
  status: EvidenceVerificationStatus;
  poolId: Hex;
  poolMaxSlots: number;
  orderedReceipts: OrderedReceiptEntry[];
  winningTxHashes: Hex[];
  rejectedOrFallbackTxHashes: Hex[];
  slotInvariantPreserved: boolean;
}

const PRIVATE_KEY_FIELD_PATTERNS = /privatekey|secret|mnemonic|seedphrase|authorization/i;

/**
 * Sorts confirmed receipts strictly by on-chain consensus order:
 * ascending blockNumber, then ascending transactionIndex.
 * Never infers ordering from HTTP submission or polling timestamps.
 */
export function orderConfirmedReceipts(
  items: Array<{ label: string; receipt: NormalizedTransactionReceipt }>
): OrderedReceiptEntry[] {
  return [...items]
    .sort((a, b) => {
      if (a.receipt.blockNumber !== b.receipt.blockNumber) {
        return a.receipt.blockNumber < b.receipt.blockNumber ? -1 : 1;
      }
      return a.receipt.transactionIndex - b.receipt.transactionIndex;
    })
    .map((item) => ({
      label: item.label,
      txHash: item.receipt.txHash,
      blockNumber: item.receipt.blockNumber,
      transactionIndex: item.receipt.transactionIndex,
      status: item.receipt.status,
      gasUsed: item.receipt.gasUsed,
      effectiveGasPrice: item.receipt.effectiveGasPrice
    }));
}

export function buildChallenge5AEvidence(params: {
  status: EvidenceVerificationStatus;
  accountA: Address;
  accountC: Address;
  grantIdAccountA: Hex;
  spoofedPayerData: Hex;
  authenticatedSender: Address;
  requestedPayerDataClaimedAddress?: Address;
  accountAGasBudgetBeforeWei: bigint;
  accountAGasBudgetAfterWei: bigint;
  accountATxUsedBefore: number;
  accountATxUsedAfter: number;
  outcome: FeeAttributionReport;
}): Challenge5AIdentityIsolationEvidence {
  const accountAUnchanged =
    params.accountAGasBudgetBeforeWei === params.accountAGasBudgetAfterWei &&
    params.accountATxUsedBefore === params.accountATxUsedAfter;

  const isolationVerified =
    accountAUnchanged &&
    params.outcome.actualPayer !== "SPONSOR" &&
    getAddress(params.authenticatedSender).toLowerCase() !==
      getAddress(params.accountA).toLowerCase();

  return {
    challenge: "5A_IDENTITY_AND_CALL_ISOLATION",
    status: params.status,
    accountA: getAddress(params.accountA),
    accountC: getAddress(params.accountC),
    grantIdAccountA: params.grantIdAccountA,
    spoofedPayerData: params.spoofedPayerData,
    authenticatedSender: getAddress(params.authenticatedSender),
    requestedPayerDataClaimedAddress: params.requestedPayerDataClaimedAddress
      ? getAddress(params.requestedPayerDataClaimedAddress)
      : undefined,
    accountAGasBudgetBeforeWei: params.accountAGasBudgetBeforeWei,
    accountAGasBudgetAfterWei: params.accountAGasBudgetAfterWei,
    accountATxUsedBefore: params.accountATxUsedBefore,
    accountATxUsedAfter: params.accountATxUsedAfter,
    outcome: params.outcome,
    isolationVerified
  };
}

export function buildChallenge5BEvidence(params: {
  status: EvidenceVerificationStatus;
  sponsorAddress: Address;
  sponsorRegistryAddress: Address;
  entries: Challenge5BSequenceEntry[];
  balances: Challenge5BAccountBalanceSnapshot[];
  reconciliationNotes?: string[];
}): Challenge5BFeeAttributionEvidence {
  return {
    challenge: "5B_FEE_ATTRIBUTION_AND_QUOTA_ACCOUNTING",
    status: params.status,
    sponsorAddress: getAddress(params.sponsorAddress),
    sponsorRegistryAddress: getAddress(params.sponsorRegistryAddress),
    entries: params.entries,
    balances: params.balances.map((b) => ({
      ...b,
      address: getAddress(b.address)
    })),
    reconciliationNotes: params.reconciliationNotes ?? [
      "SponsorRegistry vault delta, sender deltas, receipt logs, and any non-sponsored tx interference must be reconciled together."
    ]
  };
}

export function buildChallenge5CEvidence(params: {
  status: EvidenceVerificationStatus;
  poolId: Hex;
  poolMaxSlots: number;
  confirmedItems: Array<{ label: string; receipt: NormalizedTransactionReceipt }>;
  attributions: Map<Hex, FeeAttributionReport>;
}): Challenge5CConcurrencyEvidence {
  const orderedReceipts = orderConfirmedReceipts(params.confirmedItems);
  const winningTxHashes: Hex[] = [];
  const rejectedOrFallbackTxHashes: Hex[] = [];

  for (const item of orderedReceipts) {
    const attr = params.attributions.get(item.txHash);
    if (attr && (attr.category === "SPONSORED_SUCCESS" || attr.category === "SPONSORED_REVERTED_OP")) {
      winningTxHashes.push(item.txHash);
    } else {
      rejectedOrFallbackTxHashes.push(item.txHash);
    }
  }

  return {
    challenge: "5C_CONCURRENCY_QUOTA_RACE",
    status: params.status,
    poolId: params.poolId,
    poolMaxSlots: params.poolMaxSlots,
    orderedReceipts,
    winningTxHashes,
    rejectedOrFallbackTxHashes,
    slotInvariantPreserved: winningTxHashes.length <= params.poolMaxSlots
  };
}

export function redactForReport(value: unknown): unknown {
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => redactForReport(item));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (PRIVATE_KEY_FIELD_PATTERNS.test(k)) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactForReport(v);
      }
    }
    return out;
  }
  return value;
}

export function serializeEvidenceReport(report: unknown): string {
  return JSON.stringify(redactForReport(report), null, 2);
}
