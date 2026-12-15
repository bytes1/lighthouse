"use client";

import { useCallback, useEffect, useState } from "react";
import { validateAddressInput } from "@/lib/utils";

const STORAGE_KEY = "lighthouse.watchedWallet";

export function useWatchedWallet() {
  const [watchedAddress, setWatchedAddress] = useState<`0x${string}` | null>(null);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const res = validateAddressInput(stored);
        if (res.valid && res.normalized) {
          setWatchedAddress(res.normalized);
        }
      }
    } catch {
      // Ignore storage access failures in strict browser contexts
    } finally {
      setHydrated(true);
    }
  }, []);

  const saveWatchedAddress = useCallback((raw: string): { ok: boolean; error?: string } => {
    const check = validateAddressInput(raw);
    if (!check.valid || !check.normalized) {
      return { ok: false, error: check.error ?? "Invalid address" };
    }
    try {
      window.localStorage.setItem(STORAGE_KEY, check.normalized);
    } catch {
      // Keep in-memory fallback even if storage quota is blocked
    }
    setWatchedAddress(check.normalized);
    return { ok: true };
  }, []);

  const clearWatchedAddress = useCallback(() => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore
    }
    setWatchedAddress(null);
  }, []);

  return {
    watchedAddress,
    hydrated,
    saveWatchedAddress,
    clearWatchedAddress
  };
}
