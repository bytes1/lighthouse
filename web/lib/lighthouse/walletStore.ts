import { type Address, type Hex, getAddress, isAddress, isHex, size } from "viem";
import { computeRpIdHash, isValidP256PublicKey } from "@lighthouse/sdk";

export const PASSKEY_WALLET_STORAGE_KEY = "lighthouse.passkeyWallet.v1";
export const PASSKEY_UNLOCK_SESSION_KEY = "lighthouse.passkeyUnlockUntil.v1";
export const DEFAULT_UI_UNLOCK_TTL_MS = 15 * 60 * 1000;

export interface PasskeyWalletMetadata {
  version: 1;
  label: string;
  credentialIdHex: Hex;
  credentialIdBase64Url: string;
  ownerPubKeyX: Hex;
  ownerPubKeyY: Hex;
  walletAddress: Address | null;
  factoryAddress: Address | null;
  implementationAddress: Address | null;
  chainId: number;
  userSalt: Hex;
  rpId: string;
  rpIdHash: Hex;
  allowedOrigin: string;
  deployedOnChain: boolean;
  createdAt: string;
}

export interface ExportedWalletMetadataFile {
  schema: "lighthouse.passkey-wallet-metadata.v1";
  exportedAt: string;
  backupWarning: string;
  metadata: PasskeyWalletMetadata;
}

export function loadPasskeyWalletMetadata(): PasskeyWalletMetadata | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PASSKEY_WALLET_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    const check = validatePasskeyWalletMetadata(parsed);
    return check.ok ? check.metadata! : null;
  } catch {
    return null;
  }
}

export function savePasskeyWalletMetadata(metadata: PasskeyWalletMetadata): {
  ok: boolean;
  error?: string;
} {
  const check = validatePasskeyWalletMetadata(metadata);
  if (!check.ok || !check.metadata) {
    return { ok: false, error: check.error ?? "Invalid passkey wallet metadata" };
  }
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(PASSKEY_WALLET_STORAGE_KEY, JSON.stringify(check.metadata));
    } catch {
      return { ok: false, error: "Unable to persist wallet metadata in browser storage." };
    }
  }
  return { ok: true };
}

export function clearPasskeyWalletMetadata(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PASSKEY_WALLET_STORAGE_KEY);
    window.sessionStorage.removeItem(PASSKEY_UNLOCK_SESSION_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function isWalletSessionUnlocked(nowMs = Date.now()): boolean {
  if (typeof window === "undefined") return false;
  try {
    const raw = window.sessionStorage.getItem(PASSKEY_UNLOCK_SESSION_KEY);
    if (!raw) return false;
    const until = Number(raw);
    if (!Number.isFinite(until) || nowMs >= until) {
      window.sessionStorage.removeItem(PASSKEY_UNLOCK_SESSION_KEY);
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function markWalletSessionUnlocked(ttlMs = DEFAULT_UI_UNLOCK_TTL_MS): number {
  const expiresAt = Date.now() + ttlMs;
  if (typeof window !== "undefined") {
    try {
      window.sessionStorage.setItem(PASSKEY_UNLOCK_SESSION_KEY, String(expiresAt));
    } catch {
      // Ignore
    }
  }
  return expiresAt;
}

export function lockWalletSession(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(PASSKEY_UNLOCK_SESSION_KEY);
  } catch {
    // Ignore
  }
}

export function getWalletSessionRemainingSeconds(nowMs = Date.now()): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.sessionStorage.getItem(PASSKEY_UNLOCK_SESSION_KEY);
    if (!raw) return 0;
    const until = Number(raw);
    if (!Number.isFinite(until) || until <= nowMs) return 0;
    return Math.ceil((until - nowMs) / 1000);
  } catch {
    return 0;
  }
}

export function exportWalletMetadataJson(metadata: PasskeyWalletMetadata): string {
  const payload: ExportedWalletMetadataFile = {
    schema: "lighthouse.passkey-wallet-metadata.v1",
    exportedAt: new Date().toISOString(),
    backupWarning:
      "NON-SECRET METADATA ONLY: Exporting this file preserves your public P-256 coordinates, credential ID, and wallet derivation salt. It does NOT back up or transfer your hardware/platform passkey private key.",
    metadata
  };
  return JSON.stringify(payload, null, 2);
}

export function validatePasskeyWalletMetadata(raw: unknown): {
  ok: boolean;
  metadata?: PasskeyWalletMetadata;
  error?: string;
} {
  if (!raw || typeof raw !== "object") {
    return { ok: false, error: "Metadata must be an object." };
  }
  const obj = raw as Record<string, unknown>;
  const inner =
    obj.schema === "lighthouse.passkey-wallet-metadata.v1" &&
    obj.metadata &&
    typeof obj.metadata === "object"
      ? (obj.metadata as Record<string, unknown>)
      : obj;

  if (inner.version !== 1) {
    return { ok: false, error: "Unsupported metadata version." };
  }

  const credHex = inner.credentialIdHex;
  const credB64 = inner.credentialIdBase64Url;
  const qx = inner.ownerPubKeyX;
  const qy = inner.ownerPubKeyY;
  const salt = inner.userSalt;
  const rpId = inner.rpId;
  const rpIdHash = inner.rpIdHash;
  const allowedOrigin = inner.allowedOrigin;

  if (typeof credHex !== "string" || !isHex(credHex) || size(credHex) < 16) {
    return { ok: false, error: "Invalid credentialIdHex." };
  }
  if (typeof credB64 !== "string" || credB64.length < 8) {
    return { ok: false, error: "Invalid credentialIdBase64Url." };
  }
  if (typeof qx !== "string" || typeof qy !== "string" || !isHex(qx) || !isHex(qy)) {
    return { ok: false, error: "Invalid P-256 public key coordinates." };
  }
  if (!isValidP256PublicKey(qx, qy)) {
    return { ok: false, error: "Public key coordinates are not a valid secp256r1 curve point." };
  }
  if (typeof salt !== "string" || !isHex(salt) || size(salt) !== 32) {
    return { ok: false, error: "Invalid 32-byte userSalt." };
  }
  if (typeof rpId !== "string" || rpId.trim().length === 0) {
    return { ok: false, error: "Missing rpId." };
  }
  if (
    typeof rpIdHash !== "string" ||
    rpIdHash.toLowerCase() !== computeRpIdHash(rpId).toLowerCase()
  ) {
    return { ok: false, error: "rpIdHash does not match SHA-256(rpId)." };
  }
  if (typeof allowedOrigin !== "string" || allowedOrigin.trim().length === 0) {
    return { ok: false, error: "Missing allowedOrigin." };
  }

  const normalizeOptionalAddr = (val: unknown, name: string): { ok: boolean; addr: Address | null } => {
    if (val === null || val === undefined || val === "") return { ok: true, addr: null };
    if (typeof val !== "string" || !isAddress(val, { strict: false })) {
      return { ok: false, addr: null };
    }
    return { ok: true, addr: getAddress(val) };
  };

  const walletCheck = normalizeOptionalAddr(inner.walletAddress, "walletAddress");
  const factoryCheck = normalizeOptionalAddr(inner.factoryAddress, "factoryAddress");
  const implCheck = normalizeOptionalAddr(inner.implementationAddress, "implementationAddress");
  if (!walletCheck.ok || !factoryCheck.ok || !implCheck.ok) {
    return { ok: false, error: "Invalid wallet, factory, or implementation address." };
  }

  const chainId = Number(inner.chainId);
  if (!Number.isInteger(chainId) || chainId <= 0) {
    return { ok: false, error: "Invalid chainId." };
  }

  return {
    ok: true,
    metadata: {
      version: 1,
      label: typeof inner.label === "string" && inner.label.trim() ? inner.label.trim() : "Lighthouse Owner Passkey",
      credentialIdHex: credHex.toLowerCase() as Hex,
      credentialIdBase64Url: credB64,
      ownerPubKeyX: qx.toLowerCase() as Hex,
      ownerPubKeyY: qy.toLowerCase() as Hex,
      walletAddress: walletCheck.addr,
      factoryAddress: factoryCheck.addr,
      implementationAddress: implCheck.addr,
      chainId,
      userSalt: salt.toLowerCase() as Hex,
      rpId: rpId.trim(),
      rpIdHash: rpIdHash.toLowerCase() as Hex,
      allowedOrigin: allowedOrigin.trim(),
      deployedOnChain: Boolean(inner.deployedOnChain),
      createdAt: typeof inner.createdAt === "string" ? inner.createdAt : new Date().toISOString()
    }
  };
}

export function importWalletMetadataJson(jsonText: string): {
  ok: boolean;
  metadata?: PasskeyWalletMetadata;
  error?: string;
} {
  try {
    const parsed = JSON.parse(jsonText) as unknown;
    return validatePasskeyWalletMetadata(parsed);
  } catch {
    return { ok: false, error: "Malformed JSON in wallet metadata import." };
  }
}
