import type { Address, Hex } from "viem";

export const ACTIVITY_STORAGE_KEY = "lighthouse.txActivity.v1";

export type FeePayerStatus =
  | "SPONSORSHIP_AVAILABLE"
  | "SPONSORSHIP_REQUESTED"
  | "AGENT_PAID"
  | "SENDER_PAID"
  | "NATIVE_SPONSORSHIP_CONFIRMED"
  | "RELAYER_FUNDED"
  | "SPONSORSHIP_UNAVAILABLE"
  | "FEE_ATTRIBUTION_INCONCLUSIVE";

export type ActivityTxKind = "DEPLOY_WALLET" | "NATIVE_TRANSFER" | "ERC20_TRANSFER"
  | "AGENT_TRANSFER" | "AGENT_SWAP" | "GASKEY_CREATED" | "GASKEY_REVOKED";
export type ActivityTxStatus = "PENDING" | "CONFIRMED" | "REVERTED" | "FAILED";

export interface WalletActivityRecord {
  id: string;
  txHash: Hex | null;
  kind: ActivityTxKind;
  walletAddress: Address | null;
  tokenSymbol: string;
  tokenAddress: Address | null;
  amountRaw: string;
  decimals: number;
  recipient: Address | null;
  status: ActivityTxStatus;
  feePayerStatus: FeePayerStatus;
  actualFeeWei: string | null;
  blockNumber: string | null;
  explorerUrl: string | null;
  submittedAt: string;
  agent?: Address;
  grantId?: Hex;
  error?: string;
}

export function feePayerStatusLabel(status: FeePayerStatus): string {
  switch (status) {
    case "SPONSORSHIP_AVAILABLE":
      return "Sponsorship available for review";
    case "SPONSORSHIP_REQUESTED":
      return "Sponsorship requested";
    case "AGENT_PAID":
      return "Agent paid gas";
    case "SENDER_PAID":
      return "Sender paid gas";
    case "NATIVE_SPONSORSHIP_CONFIRMED":
      return "Native sponsorship confirmed";
    case "RELAYER_FUNDED":
      return "Relayer-funded";
    case "SPONSORSHIP_UNAVAILABLE":
      return "Sponsorship unavailable";
    case "FEE_ATTRIBUTION_INCONCLUSIVE":
      return "Fee attribution inconclusive";
  }
}

export function loadActivityRecords(): WalletActivityRecord[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(ACTIVITY_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed as WalletActivityRecord[];
  } catch {
    return [];
  }
}

export function upsertActivityRecord(record: WalletActivityRecord): WalletActivityRecord[] {
  const existing = loadActivityRecords();
  const idx = existing.findIndex(
    (item) =>
      item.id === record.id ||
      (record.txHash !== null && item.txHash !== null && item.txHash.toLowerCase() === record.txHash.toLowerCase())
  );
  const next =
    idx >= 0
      ? existing.map((item, i) => (i === idx ? record : item))
      : [record, ...existing].slice(0, 100);

  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(ACTIVITY_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // Ignore quota issues
    }
  }
  return next;
}

export function clearActivityRecords(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ACTIVITY_STORAGE_KEY);
  } catch {
    // Ignore
  }
}

export function activityTitle(kind: ActivityTxKind) {
  switch (kind) {
    case "DEPLOY_WALLET": return "Wallet activation";
    case "AGENT_TRANSFER": return "Agent transfer";
    case "AGENT_SWAP": return "Agent swap";
    case "GASKEY_CREATED": return "GasKey created";
    case "GASKEY_REVOKED": return "GasKey revoked";
    default: return "Token transfer";
  }
}

export function mergeActivity(wallet: Address, records: WalletActivityRecord[]) {
  const unique = new Map<string, WalletActivityRecord>();
  for (const item of records) {
    if (item.walletAddress?.toLowerCase() !== wallet.toLowerCase()) continue;
    unique.set(item.txHash?.toLowerCase() ?? item.id, item);
  }
  return [...unique.values()].sort((a, b) => {
    if (a.blockNumber && b.blockNumber && a.blockNumber !== b.blockNumber)
      return Number(b.blockNumber) - Number(a.blockNumber);
    return Date.parse(b.submittedAt) - Date.parse(a.submittedAt);
  });
}
