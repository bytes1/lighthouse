import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
import { getAddress, isAddress } from "viem";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

export function shortenAddress(address: string, chars = 4): string {
  if (!address || address.length < chars * 2 + 4) return address;
  return `${address.slice(0, chars + 2)}...${address.slice(-chars)}`;
}

export function formatWeiToPhrs(wei: string | bigint | null | undefined, decimals = 4): string {
  if (wei === null || wei === undefined) return "Unavailable";
  try {
    const value = typeof wei === "bigint" ? wei : BigInt(wei);
    const whole = value / 10n ** 18n;
    const frac = value % 10n ** 18n;
    if (frac === 0n) return `${whole.toString()}.00`;
    const fracStr = frac.toString().padStart(18, "0").slice(0, decimals);
    return `${whole.toString()}.${fracStr}`;
  } catch {
    return "Unavailable";
  }
}

export function validateAddressInput(raw: string): {
  valid: boolean;
  normalized?: `0x${string}`;
  error?: string;
} {
  const trimmed = raw.trim();
  if (!trimmed) {
    return { valid: false, error: "Enter a 20-byte EVM address (0x...)." };
  }
  if (!isAddress(trimmed, { strict: false })) {
    return { valid: false, error: "Invalid EVM address format." };
  }
  return { valid: true, normalized: getAddress(trimmed) };
}

export interface GasKeyDraftInput {
  agentName: string;
  agentAddress: string;
  actionKind: "ERC20_TRANSFER" | "APPROVED_SWAP";
  allowedToken: string;
  allowedRecipient: string;
  maxAssetSpend: string;
  maxSpendPerTx: string;
  requestedGasBudgetPhrs: string;
  requestedTxQuota: string;
  expiryHours: string;
}

export function validateGasKeyDraft(draft: GasKeyDraftInput): {
  valid: boolean;
  errors: Record<string, string>;
} {
  const errors: Record<string, string> = {};
  if (!draft.agentName.trim()) {
    errors.agentName = "Agent label is required.";
  }
  const agentCheck = validateAddressInput(draft.agentAddress);
  if (!agentCheck.valid) {
    errors.agentAddress = agentCheck.error ?? "Invalid agent address.";
  }
  if (draft.allowedToken.trim()) {
    const tokenCheck = validateAddressInput(draft.allowedToken);
    if (!tokenCheck.valid) errors.allowedToken = "Invalid token address.";
  } else {
    errors.allowedToken = "Permitted token address is required.";
  }
  if (draft.allowedRecipient.trim()) {
    const recCheck = validateAddressInput(draft.allowedRecipient);
    if (!recCheck.valid) errors.allowedRecipient = "Invalid recipient address.";
  }
  const maxTotal = Number(draft.maxAssetSpend);
  const maxPerTx = Number(draft.maxSpendPerTx);
  if (!Number.isFinite(maxTotal) || maxTotal <= 0) {
    errors.maxAssetSpend = "Total spending budget must be positive.";
  }
  if (!Number.isFinite(maxPerTx) || maxPerTx <= 0 || (Number.isFinite(maxTotal) && maxPerTx > maxTotal)) {
    errors.maxSpendPerTx = "Per-tx limit must be > 0 and <= total budget.";
  }
  const quota = Number(draft.requestedTxQuota);
  if (!Number.isInteger(quota) || quota <= 0 || quota > 1000) {
    errors.requestedTxQuota = "Tx quota must be an integer between 1 and 1000.";
  }
  const gasBudget = Number(draft.requestedGasBudgetPhrs);
  if (!Number.isFinite(gasBudget) || gasBudget <= 0) {
    errors.requestedGasBudgetPhrs = "Requested gas budget (PHRS) must be positive.";
  }
  const hours = Number(draft.expiryHours);
  if (!Number.isFinite(hours) || hours <= 0) {
    errors.expiryHours = "Expiration window must be > 0 hours.";
  }

  return { valid: Object.keys(errors).length === 0, errors };
}
