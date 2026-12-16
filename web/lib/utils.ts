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
