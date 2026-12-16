import type { TruthfulStatusLabel } from "./types";

type Doc = Record<string, unknown>;
type Case = "5A" | "5B" | "B" | "5C";
const object = (value: unknown): Doc =>
  value && typeof value === "object" && !Array.isArray(value) ? value as Doc : {};
const rows = (value: unknown) => Array.isArray(value) ? value.map(object) : [];
const uint = (value: unknown) =>
  (typeof value === "string" || Number.isSafeInteger(value)) && /^\d{1,78}$/.test(String(value))
    ? String(value) : null;

export interface ReceiptRow {
  caseId: Case;
  step: string;
  hash: string;
  block: string;
  index: string;
  succeeded: boolean;
  fee: string | null;
  reserved: string | null;
  payer: string;
  category: string;
  settlement: string | null;
  refunded: string | null;
  senderDelta: string | null;
}

const labels: Record<Case, string> = {
  "5A": "Identity spoofing",
  "5B": "Fee reconciliation",
  B: "Account B control",
  "5C": "Concurrent requests"
};

function delta(value: unknown) {
  return typeof value === "string" && /^-?\d{1,78}$/.test(value) ? value : null;
}

// Only manifest-linked, locally preserved receipts can enter the execution timeline.
export function boundaryHistory(
  manifest: Doc | null,
  cases: Record<Case, Doc | null>,
  readReceipt: (hash: string) => Doc | null
) {
  const receipts: ReceiptRow[] = [];
  const unconfirmed: string[] = [];
  const validNetwork = String(manifest?.chainId) === "688689" && manifest?.provenance !== "SYNTHETIC_DRY_RUN";
  const seen = new Set<string>();
  const steps = validNetwork ? Object.values(object(manifest?.steps)).map(object) : [];
  for (const step of steps) {
    const id = step.caseId as Case;
    if (!Object.hasOwn(labels, id)) continue;
    const doc = cases[id];
    const ev = object(doc?.evidence);
    if (doc?.status === "SIMULATED" || doc?.status === "LOCAL PASS" ||
        ev.status === "SIMULATED" || step.status === "SIMULATED" ||
        object(object(manifest?.cases)[id]).status === "SIMULATED") continue;
    const label = typeof step.stepId === "string" ? step.stepId : labels[id];
    const hash = step.txHash;
    if (typeof hash !== "string" || !/^0x[0-9a-f]{64}$/i.test(hash) ||
        !["CONFIRMED_SUCCESS", "CONFIRMED_REVERT"].includes(String(step.status))) {
      unconfirmed.push(`${label} · ${String(step.status ?? "unknown")}`);
      continue;
    }
    if (seen.has(hash.toLowerCase())) continue;
    const file = readReceipt(hash);
    const receipt = object(file?.receipt);
    const tx = object(file?.tx);
    const block = uint(receipt.blockNumber);
    const index = uint(receipt.transactionIndex);
    const success = step.status === "CONFIRMED_SUCCESS";
    if (block === null || index === null || receipt.txHash !== hash ||
        receipt.status !== (success ? "0x1" : "0x0") ||
        (tx.chainId != null && String(tx.chainId) !== "688689") ||
        (tx.hash != null && tx.hash !== hash) ||
        file?.status === "SIMULATED" || file?.provenance === "SYNTHETIC_DRY_RUN") {
      unconfirmed.push(`${label} · missing or inconsistent receipt`);
      continue;
    }
    seen.add(hash.toLowerCase());
    const entry = id === "5B" ? rows(doc?.steps).find(row => row.txHash === hash) : doc;
    const report = object(id === "5A" ? ev.outcome : entry?.attribution);
    const attr = entry?.txHash === hash && (!report.txHash || report.txHash === hash) ? report : {};
    const settlement = object(attr.verifiedSettlementRecord);
    const winner = id === "5C" && Array.isArray(ev.winningTxHashes) && ev.winningTxHashes.includes(hash);
    const other = id === "5C" && Array.isArray(ev.rejectedOrFallbackTxHashes) && ev.rejectedOrFallbackTxHashes.includes(hash);
    const gas = uint(receipt.gasUsed);
    const price = uint(receipt.effectiveGasPrice);
    receipts.push({
      caseId: id, step: label, hash, block, index, succeeded: success,
      fee: gas !== null && price !== null ? (BigInt(gas) * BigInt(price)).toString() : null,
      reserved: uint(object(attr.quotaAccounting).maxGasReservationWei),
      payer: ["SPONSOR", "SENDER"].includes(String(attr.actualPayer)) ? String(attr.actualPayer) : "UNKNOWN",
      category: winner ? "REPORTED_SPONSORED" : other ? "REJECTED_OR_FALLBACK"
        : typeof attr.category === "string" ? attr.category : "INCONCLUSIVE",
      settlement: settlement.txHash === hash ? uint(settlement.chargedAmountWei) : null,
      refunded: settlement.txHash === hash ? uint(settlement.refundedAmountWei) : null,
      senderDelta: delta(attr.senderNetBalanceDeltaWei)
    });
  }
  receipts.sort((a, b) => Number(BigInt(a.block) - BigInt(b.block)) || Number(BigInt(a.index) - BigInt(b.index)));

  function status(id: Case): TruthfulStatusLabel {
    const doc = cases[id];
    const raw = doc?.status;
    if (raw === "SIMULATED" || raw === "LOCAL PASS" || raw === "NOT RUN" || raw === "FAILED" || raw === "BLOCKED") return raw;
    if (raw !== "ATLANTIC CONFIRMED" || doc?.caseId !== id) return "UNKNOWN";
    const matched = receipts.filter(r => r.caseId === id);
    const has = (hash: unknown) => matched.some(r => r.hash === hash);
    const ev = object(doc.evidence);
    if (id === "5A" && !(has(doc.txHash) && ev.isolationVerified === true)) return "BLOCKED";
    if (id === "B" && !(doc.controlPassed === true && matched.some(r => r.hash === doc.txHash &&
        r.succeeded && r.payer === "SPONSOR" && r.category === "SPONSORED_SUCCESS"))) return "BLOCKED";
    if (id === "5B") {
      const included = rows(doc.steps).filter(s => s.receiptStatus !== "NOT_INCLUDED");
      if (doc.anomalyHalted || !included.length || !included.every(s => matched.some(r =>
        r.hash === s.txHash && r.payer !== "UNKNOWN" && r.category !== "INCONCLUSIVE" &&
        s.receiptStatus === (r.succeeded ? "0x1" : "0x0")))) return "BLOCKED";
    }
    if (id === "5C" && !(doc.sameBlockConcurrencyDemonstrated === true && matched.length === 2 &&
        matched[0].block === matched[1].block && matched[0].index !== matched[1].index &&
        Array.isArray(doc.txHashes) && new Set(doc.txHashes).size === 2 && doc.txHashes.every(has) &&
        ev.slotInvariantPreserved === true && Array.isArray(ev.winningTxHashes) &&
        ev.winningTxHashes.length <= 1 && ev.winningTxHashes.every(has))) return "BLOCKED";
    return "ATLANTIC CONFIRMED";
  }
  const statuses = { "5A": status("5A"), "5B": status("5B"), B: status("B"), "5C": status("5C") };
  return { receipts, unconfirmed, statuses };
}

export type BoundaryHistory = ReturnType<typeof boundaryHistory>;
