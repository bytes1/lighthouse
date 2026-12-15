/**
 * Pure bigint token amount parsing and formatting helpers.
 * Never uses JavaScript floating-point arithmetic for blockchain amounts.
 */

export function parseTokenAmountToBigInt(
  input: string,
  decimals: number
): { ok: boolean; value?: bigint; error?: string } {
  const trimmed = input.trim();
  if (!trimmed) {
    return { ok: false, error: "Enter an amount." };
  }
  if (!Number.isInteger(decimals) || decimals < 0 || decimals > 36) {
    return { ok: false, error: "Invalid token decimals." };
  }
  if (trimmed.startsWith("-")) {
    return { ok: false, error: "Amount must be non-negative." };
  }
  if (!/^\d+(\.\d+)?$/.test(trimmed)) {
    return { ok: false, error: "Enter a plain decimal number (no spaces, commas, or scientific notation)." };
  }

  const [wholePart, fracPart = ""] = trimmed.split(".");
  if (fracPart.length > decimals) {
    return {
      ok: false,
      error: `Too many decimal places (maximum ${decimals} allowed for this token).`
    };
  }

  const paddedFrac = fracPart.padEnd(decimals, "0");
  const combined = `${wholePart}${paddedFrac}`.replace(/^0+/, "") || "0";
  const value = BigInt(combined);
  if (value <= 0n) {
    return { ok: false, error: "Amount must be greater than zero." };
  }
  return { ok: true, value };
}

export function formatTokenAmountFromBigInt(
  value: bigint | string | null | undefined,
  decimals: number,
  maxFractionDigits = 6
): string {
  if (value === null || value === undefined) {
    return "Unavailable";
  }
  try {
    const raw = typeof value === "bigint" ? value : BigInt(value);
    if (raw < 0n) return "0";
    if (decimals === 0) return raw.toString();

    const divisor = 10n ** BigInt(decimals);
    const whole = raw / divisor;
    const remainder = raw % divisor;

    if (remainder === 0n) {
      return `${whole.toString()}.00`;
    }

    const padded = remainder.toString().padStart(decimals, "0");
    const sliced = padded.slice(0, Math.max(2, Math.min(decimals, maxFractionDigits)));
    const trimmed = sliced.replace(/0+$/, "");
    const finalFrac = trimmed.length < 2 ? sliced.slice(0, 2) : trimmed;
    return `${whole.toString()}.${finalFrac}`;
  } catch {
    return "Unavailable";
  }
}
