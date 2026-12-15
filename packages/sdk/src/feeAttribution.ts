import { type Address, type Hex, decodeEventLog, getAddress } from "viem";
import {
  type JsonRpcTransport,
  type NormalizedRpcTransaction,
  type NormalizedTransactionReceipt,
  type SubmissionOutcome,
  getBalance,
  getTransactionByHash,
  getTransactionReceipt
} from "./rpcTransport.js";
import {
  LIGHTHOUSE_SPONSOR_ABI,
  type LighthouseSponsorPolicyView,
  decodeBytes32Reason,
  readLighthousePolicyAndPool,
  readSponsorRegistryAccount
} from "./sponsor.js";
import {
  type DecodedSponsoredTxInspection,
  ZERO_ADDRESS,
  inspectSignedSponsoredTransaction
} from "./sponsoredTx.js";

export type FeeOutcomeCategory =
  | "SPONSORED_SUCCESS"
  | "SPONSORED_REVERTED_OP"
  | "SENDER_PAID_FALLBACK"
  | "DIRECT_SELF_PAID_WILLPAY"
  | "POLICY_REJECTED"
  | "RPC_REJECTED"
  | "AMBIGUOUS_SUBMISSION"
  | "INCONCLUSIVE";

export type ActualPayerConclusion = "SPONSOR" | "SENDER" | "NONE" | "UNKNOWN";

export interface ParsedSponsorshipAuthorizedLog {
  contractAddress: Address;
  grantId: Hex;
  wallet: Address;
  agent: Address;
  txNonce: bigint;
  gasLimit: bigint;
  maxFeePerGas: bigint;
  reservedMaxFeeWei: bigint;
  txUsed: number;
  gasReservedWei: bigint;
  poolId: Hex;
}

export interface ParsedSponsorshipRejectedLog {
  contractAddress: Address;
  caller: Address;
  claimedSender: Address;
  txNonce: bigint;
  reasonCode: string;
}

export interface VerifiedSettlementRecord {
  source: string;
  txHash: Hex;
  chargedPayer: Address;
  chargedAmountWei: bigint;
  refundedAmountWei?: bigint;
}

export interface BalanceSnapshot {
  blockNumber?: bigint;
  senderBalanceBeforeWei?: bigint;
  senderBalanceAfterWei?: bigint;
  sponsorLockedBeforeWei?: bigint;
  sponsorLockedAfterWei?: bigint;
  knownOtherSenderDeltaWei?: bigint;
  knownOtherSponsorLockedDeltaWei?: bigint;
  sameBlockSenderTxHashes?: Hex[];
  sameBlockSponsorTxHashes?: Hex[];
}

export interface QuotaAccountingBreakdown {
  policyQuotaConsumed?: number;
  maxGasReservationWei?: bigint;
  actualGasFeePaidWei?: bigint;
  unrefundedReservationDeltaWei?: bigint;
  remainingApprovedGasBudgetWei?: bigint;
  remainingApprovedTxQuota?: number;
  directWillPayConsumedPolicyWithoutVaultCharge: boolean;
  notes: string[];
}

export interface FeeAttributionInput {
  rawTx?: Hex;
  rpcTx?: NormalizedRpcTransaction | null;
  receipt?: NormalizedTransactionReceipt | null;
  submissionOutcome?: SubmissionOutcome;
  sponsorAddress?: Address;
  balances?: BalanceSnapshot;
  verifiedSettlementRecord?: VerifiedSettlementRecord | null;
  postTxPolicy?: LighthouseSponsorPolicyView;
  txTypeLabel?: string;
}

export interface FeeAttributionReport {
  category: FeeOutcomeCategory;
  actualPayer: ActualPayerConclusion;
  requestedPayer?: Address;
  txType?: string;
  txHash?: Hex;
  receiptStatus?: "0x1" | "0x0" | "NOT_INCLUDED";
  blockNumber?: bigint;
  transactionIndex?: number;
  gasLimit?: bigint;
  maxFeePerGasWei?: bigint;
  gasUsed?: bigint;
  effectiveGasPriceWei?: bigint;
  actualTransactionFeeWei?: bigint;
  senderNetBalanceDeltaWei?: bigint;
  sponsorLockedDeltaWei?: bigint;
  sponsorshipAuthorizedLogs: ParsedSponsorshipAuthorizedLog[];
  sponsorshipRejectedLogs: ParsedSponsorshipRejectedLog[];
  verifiedSettlementRecord: VerifiedSettlementRecord | null;
  quotaAccounting: QuotaAccountingBreakdown;
  confidenceNotes: string[];
  evidenceGaps: string[];
}

const SPONSOR_WILLPAY_SELECTOR = "0x1e0cf379";

export function extractSponsorshipLogs(
  receipt: NormalizedTransactionReceipt,
  sponsorAddress?: Address
): {
  authorized: ParsedSponsorshipAuthorizedLog[];
  rejected: ParsedSponsorshipRejectedLog[];
} {
  const authorized: ParsedSponsorshipAuthorizedLog[] = [];
  const rejected: ParsedSponsorshipRejectedLog[] = [];
  const filterSponsor = sponsorAddress ? getAddress(sponsorAddress).toLowerCase() : undefined;

  for (const log of receipt.logs) {
    if (filterSponsor && log.address.toLowerCase() !== filterSponsor) {
      continue;
    }
    try {
      const decoded = decodeEventLog({
        abi: LIGHTHOUSE_SPONSOR_ABI,
        data: log.data,
        topics: log.topics as [Hex, ...Hex[]]
      });
      if (decoded.eventName === "SponsorshipAuthorized") {
        const args = decoded.args;
        authorized.push({
          contractAddress: log.address,
          grantId: args.grantId,
          wallet: getAddress(args.wallet),
          agent: getAddress(args.agent),
          txNonce: BigInt(args.txNonce),
          gasLimit: BigInt(args.gasLimit),
          maxFeePerGas: BigInt(args.maxFeePerGas),
          reservedMaxFeeWei: BigInt(args.reservedMaxFeeWei),
          txUsed: Number(args.txUsed),
          gasReservedWei: BigInt(args.gasReservedWei),
          poolId: args.poolId
        });
      } else if (decoded.eventName === "SponsorshipRejected") {
        const args = decoded.args;
        rejected.push({
          contractAddress: log.address,
          caller: getAddress(args.caller),
          claimedSender: getAddress(args.claimedSender),
          txNonce: BigInt(args.txNonce),
          reasonCode: decodeBytes32Reason(args.reasonCode)
        });
      }
    } catch {
      // Ignore unrelated events
    }
  }

  return { authorized, rejected };
}

/**
 * Reconciles raw tx body, RPC receipt, balance deltas, sponsor events, and verified settlement records.
 * Returns INCONCLUSIVE/UNKNOWN whenever evidence is missing or confounded (never infers confirmed
 * sponsorship from vault balance alone, and never fabricates protocol settlement records).
 */
export async function analyzeTransactionFeeAttribution(
  input: FeeAttributionInput
): Promise<FeeAttributionReport> {
  const confidenceNotes: string[] = [];
  const evidenceGaps: string[] = [];

  let decodedRaw: DecodedSponsoredTxInspection | undefined;
  if (input.rawTx) {
    decodedRaw = await inspectSignedSponsoredTransaction(input.rawTx);
  }

  const txHash = input.receipt?.txHash ?? input.rpcTx?.hash ?? decodedRaw?.txHash;
  const requestedPayer = input.rpcTx?.payer ?? decodedRaw?.tx.payer;
  const txType =
    input.rpcTx?.type ?? input.receipt?.type ?? input.txTypeLabel ?? (decodedRaw ? "0x53" : undefined);
  const gasLimit = input.rpcTx?.gas ?? decodedRaw?.tx.gasLimit;
  const maxFeePerGasWei = input.rpcTx?.maxFeePerGas ?? decodedRaw?.tx.maxFeePerGas;

  // Handle pre-inclusion failures cleanly
  if (input.submissionOutcome && input.submissionOutcome.status === "RPC_REJECTED" && !input.receipt) {
    return {
      category: "RPC_REJECTED",
      actualPayer: "NONE",
      requestedPayer,
      txType,
      txHash,
      receiptStatus: "NOT_INCLUDED",
      gasLimit,
      maxFeePerGasWei,
      sponsorshipAuthorizedLogs: [],
      sponsorshipRejectedLogs: [],
      verifiedSettlementRecord: null,
      quotaAccounting: {
        policyQuotaConsumed: 0,
        directWillPayConsumedPolicyWithoutVaultCharge: false,
        notes: [
          `RPC rejected submission before on-chain inclusion: ${input.submissionOutcome.message}`
        ]
      },
      confidenceNotes: ["Transaction was rejected at RPC layer; no gas settled on-chain."],
      evidenceGaps: []
    };
  }

  if (
    input.submissionOutcome &&
    input.submissionOutcome.status === "AMBIGUOUS_SUBMISSION" &&
    !input.receipt
  ) {
    return {
      category: "AMBIGUOUS_SUBMISSION",
      actualPayer: "UNKNOWN",
      requestedPayer,
      txType,
      txHash,
      receiptStatus: "NOT_INCLUDED",
      gasLimit,
      maxFeePerGasWei,
      sponsorshipAuthorizedLogs: [],
      sponsorshipRejectedLogs: [],
      verifiedSettlementRecord: null,
      quotaAccounting: {
        directWillPayConsumedPolicyWithoutVaultCharge: false,
        notes: [
          "Submission result was ambiguous (timeout/transport uncertainty); verify nonce and receipt before assuming outcome."
        ]
      },
      confidenceNotes: [],
      evidenceGaps: ["Confirmed receipt unavailable after ambiguous submission."]
    };
  }

  if (!input.receipt) {
    evidenceGaps.push("Confirmed transaction receipt missing; fee payer cannot be established.");
    return {
      category: "INCONCLUSIVE",
      actualPayer: "UNKNOWN",
      requestedPayer,
      txType,
      txHash,
      receiptStatus: "NOT_INCLUDED",
      gasLimit,
      maxFeePerGasWei,
      sponsorshipAuthorizedLogs: [],
      sponsorshipRejectedLogs: [],
      verifiedSettlementRecord: input.verifiedSettlementRecord ?? null,
      quotaAccounting: {
        directWillPayConsumedPolicyWithoutVaultCharge: false,
        notes: ["Receipt required to measure gasUsed and effectiveGasPrice."]
      },
      confidenceNotes,
      evidenceGaps
    };
  }

  const receipt = input.receipt;
  const actualTransactionFeeWei = receipt.gasUsed * receipt.effectiveGasPrice;
  const { authorized, rejected } = extractSponsorshipLogs(receipt, input.sponsorAddress);

  const b = input.balances;
  const txValueWei = input.rpcTx?.value ?? decodedRaw?.tx.value ?? 0n;
  const knownOtherSenderDelta = b?.knownOtherSenderDeltaWei ?? 0n;
  const knownOtherSponsorDelta = b?.knownOtherSponsorLockedDeltaWei ?? 0n;

  const senderNetDelta =
    b?.senderBalanceBeforeWei !== undefined && b?.senderBalanceAfterWei !== undefined
      ? b.senderBalanceBeforeWei - b.senderBalanceAfterWei - txValueWei - knownOtherSenderDelta
      : undefined;

  const sponsorLockedDelta =
    b?.sponsorLockedBeforeWei !== undefined && b?.sponsorLockedAfterWei !== undefined
      ? b.sponsorLockedBeforeWei - b.sponsorLockedAfterWei - knownOtherSponsorDelta
      : undefined;

  if (b?.sameBlockSenderTxHashes && b.sameBlockSenderTxHashes.length > 0) {
    evidenceGaps.push(
      `Sender had ${b.sameBlockSenderTxHashes.length} other transaction(s) in block ${receipt.blockNumber.toString()}; balance diff may be confounded.`
    );
  }
  if (b?.sameBlockSponsorTxHashes && b.sameBlockSponsorTxHashes.length > 0) {
    evidenceGaps.push(
      `Sponsor vault had ${b.sameBlockSponsorTxHashes.length} other transaction(s) in block ${receipt.blockNumber.toString()}; vault balance diff alone is insufficient.`
    );
  }
  if (input.verifiedSettlementRecord === undefined || input.verifiedSettlementRecord === null) {
    evidenceGaps.push(
      "No protocol-native settlement RPC record present (Part 01 verified 0x53 receipts omit payer field)."
    );
  }

  const isSponsoredTxType =
    txType?.toLowerCase() === "0x53" || txType === "83" || decodedRaw !== undefined;
  const isDirectWillPayCall =
    !isSponsoredTxType &&
    input.sponsorAddress !== undefined &&
    input.rpcTx?.to?.toLowerCase() === getAddress(input.sponsorAddress).toLowerCase() &&
    input.rpcTx.input.toLowerCase().startsWith(SPONSOR_WILLPAY_SELECTOR);

  // Determine actual payer from independent evidence
  let actualPayer: ActualPayerConclusion = "UNKNOWN";
  const sameBlockAmbiguity =
    (b?.sameBlockSenderTxHashes?.length ?? 0) > 0 ||
    (b?.sameBlockSponsorTxHashes?.length ?? 0) > 0;

  if (input.verifiedSettlementRecord) {
    const settledPayer = getAddress(input.verifiedSettlementRecord.chargedPayer);
    const senderAddr = input.rpcTx?.from ?? receipt.from;
    if (
      requestedPayer &&
      settledPayer.toLowerCase() === requestedPayer.toLowerCase() &&
      settledPayer.toLowerCase() !== senderAddr.toLowerCase()
    ) {
      actualPayer = "SPONSOR";
      confidenceNotes.push(
        `Verified settlement record (${input.verifiedSettlementRecord.source}) confirms sponsor ${settledPayer} paid.`
      );
    } else if (settledPayer.toLowerCase() === senderAddr.toLowerCase()) {
      actualPayer = "SENDER";
      confidenceNotes.push(
        `Verified settlement record (${input.verifiedSettlementRecord.source}) confirms sender ${settledPayer} paid.`
      );
    }
  } else if (!sameBlockAmbiguity && actualTransactionFeeWei > 0n) {
    const senderPaidExact = senderNetDelta !== undefined && senderNetDelta === actualTransactionFeeWei;
    const senderPaidZero = senderNetDelta !== undefined && senderNetDelta === 0n;
    const sponsorPaidExact =
      sponsorLockedDelta !== undefined && sponsorLockedDelta === actualTransactionFeeWei;
    const sponsorPaidZero = sponsorLockedDelta !== undefined && sponsorLockedDelta === 0n;

    if (senderPaidZero && sponsorPaidExact && !isDirectWillPayCall) {
      actualPayer = "SPONSOR";
      confidenceNotes.push(
        `Reconciled exact fee (${actualTransactionFeeWei.toString()} wei): sender net gas delta = 0, SponsorRegistry locked balance delta = exact fee.`
      );
    } else if (senderPaidExact && (sponsorPaidZero || sponsorLockedDelta === undefined)) {
      actualPayer = "SENDER";
      confidenceNotes.push(
        `Reconciled exact fee (${actualTransactionFeeWei.toString()} wei) deducted from sender balance.`
      );
    } else if (sponsorLockedDelta !== undefined && senderNetDelta === undefined) {
      evidenceGaps.push(
        "Sponsor locked balance changed, but sender before/after balance is missing; vault balance alone does not prove sponsorship attribution."
      );
    }
  } else if (actualTransactionFeeWei === 0n && isSponsoredTxType) {
    evidenceGaps.push("effectiveGasPrice * gasUsed is 0; zero-fee receipt cannot distinguish payer via balance delta.");
  }

  // Classify outcome category
  let category: FeeOutcomeCategory = "INCONCLUSIVE";
  if (isDirectWillPayCall) {
    if (rejected.length > 0 && authorized.length === 0) {
      category = "POLICY_REJECTED";
    } else if (authorized.length > 0) {
      category = "DIRECT_SELF_PAID_WILLPAY";
      if (actualPayer === "UNKNOWN" && senderNetDelta === actualTransactionFeeWei) {
        actualPayer = "SENDER";
      }
      confidenceNotes.push(
        "Direct non-0x53 call to LighthouseSponsor.willPay(): sender paid EVM gas directly while sponsor policy counter/reservation updated."
      );
    }
  } else if (rejected.length > 0 && authorized.length === 0 && actualPayer === "SENDER") {
    category = "SENDER_PAID_FALLBACK";
  } else if (rejected.length > 0 && authorized.length === 0) {
    category = "POLICY_REJECTED";
  } else if (actualPayer === "SENDER" && isSponsoredTxType && requestedPayer && requestedPayer !== ZERO_ADDRESS) {
    category = "SENDER_PAID_FALLBACK";
    confidenceNotes.push(
      `Transaction requested sponsor ${requestedPayer}, but reconciled evidence indicates sender paid ${actualTransactionFeeWei.toString()} wei.`
    );
  } else if (actualPayer === "SPONSOR") {
    category = receipt.succeeded ? "SPONSORED_SUCCESS" : "SPONSORED_REVERTED_OP";
  }

  const maxGasReservationWei =
    authorized.length > 0
      ? authorized.reduce((acc, log) => acc + log.reservedMaxFeeWei, 0n)
      : undefined;
  const unrefundedReservationDeltaWei =
    maxGasReservationWei !== undefined && maxGasReservationWei >= actualTransactionFeeWei
      ? maxGasReservationWei - actualTransactionFeeWei
      : undefined;

  const accountingNotes: string[] = [
    "No post-execution refund callback exists in pinned EIP 64682a43; policy reservation uses worst-case gasLimit * maxFeePerGas and does not auto-restore (reserved - actual)."
  ];
  if (isDirectWillPayCall && authorized.length > 0) {
    accountingNotes.push(
      "Direct self-paid willPay call consumed sponsor policy txQuota/gasReservedWei without debiting SponsorRegistry locked balance."
    );
  }

  return {
    category,
    actualPayer,
    requestedPayer,
    txType,
    txHash,
    receiptStatus: receipt.status,
    blockNumber: receipt.blockNumber,
    transactionIndex: receipt.transactionIndex,
    gasLimit,
    maxFeePerGasWei,
    gasUsed: receipt.gasUsed,
    effectiveGasPriceWei: receipt.effectiveGasPrice,
    actualTransactionFeeWei,
    senderNetBalanceDeltaWei: senderNetDelta,
    sponsorLockedDeltaWei: sponsorLockedDelta,
    sponsorshipAuthorizedLogs: authorized,
    sponsorshipRejectedLogs: rejected,
    verifiedSettlementRecord: input.verifiedSettlementRecord ?? null,
    quotaAccounting: {
      policyQuotaConsumed: authorized.length > 0 ? authorized.length : rejected.length > 0 ? 0 : undefined,
      maxGasReservationWei,
      actualGasFeePaidWei: actualTransactionFeeWei,
      unrefundedReservationDeltaWei,
      remainingApprovedGasBudgetWei: input.postTxPolicy?.remainingGasBudgetWei,
      remainingApprovedTxQuota: input.postTxPolicy?.remainingTxQuota,
      directWillPayConsumedPolicyWithoutVaultCharge:
        isDirectWillPayCall && authorized.length > 0,
      notes: accountingNotes
    },
    confidenceNotes,
    evidenceGaps
  };
}

export async function collectAndAnalyzeTransaction(
  transport: JsonRpcTransport,
  params: {
    txHash: Hex;
    sponsorAddress?: Address;
    sponsorRegistryAddress?: Address;
    grantId?: Hex;
    senderBalanceBeforeWei?: bigint;
    sponsorLockedBeforeWei?: bigint;
    rawTx?: Hex;
  }
): Promise<FeeAttributionReport> {
  const [rpcTx, receipt] = await Promise.all([
    getTransactionByHash(transport, params.txHash),
    getTransactionReceipt(transport, params.txHash)
  ]);

  let senderBalanceAfterWei: bigint | undefined;
  let sponsorLockedAfterWei: bigint | undefined;
  let postTxPolicy: LighthouseSponsorPolicyView | undefined;

  if (receipt) {
    const senderAddr = rpcTx?.from ?? receipt.from;
    senderBalanceAfterWei = await getBalance(transport, senderAddr, "latest").catch(
      () => undefined
    );
    if (params.sponsorAddress && params.sponsorRegistryAddress) {
      const regState = await readSponsorRegistryAccount(
        transport,
        params.sponsorRegistryAddress,
        params.sponsorAddress
      ).catch(() => undefined);
      sponsorLockedAfterWei = regState?.lockedBalanceWei;
    }
    if (params.sponsorAddress && params.grantId) {
      postTxPolicy = await readLighthousePolicyAndPool(
        transport,
        params.sponsorAddress,
        params.grantId
      ).catch(() => undefined);
    }
  }

  return analyzeTransactionFeeAttribution({
    rawTx: params.rawTx,
    rpcTx,
    receipt,
    sponsorAddress: params.sponsorAddress,
    balances: {
      blockNumber: receipt?.blockNumber,
      senderBalanceBeforeWei: params.senderBalanceBeforeWei,
      senderBalanceAfterWei,
      sponsorLockedBeforeWei: params.sponsorLockedBeforeWei,
      sponsorLockedAfterWei
    },
    postTxPolicy
  });
}
