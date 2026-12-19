"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Address } from "viem";
import { mergeActivity, type WalletActivityRecord } from "@/lib/lighthouse/activityStore";
import { LIGHTHOUSE_WEB_CONFIG as config } from "@/config/lighthouse";

type Page = { items: WalletActivityRecord[]; before: number; partial: boolean };

export function useWalletActivity(wallet: Address | null | undefined, local: WalletActivityRecord[]) {
  const [records, setRecords] = useState<WalletActivityRecord[]>([]);
  const [before, setBefore] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const current = useRef<AbortController | null>(null);
  const cacheKey = "lighthouse.agentActivity." + config.network.chainId + "." + wallet?.toLowerCase();

  const sync = useCallback(async (cursor?: number) => {
    if (!wallet) return;
    current.current?.abort();
    const controller = new AbortController();
    current.current = controller;
    setLoading(true);
    setError("");
    try {
      const params = new URLSearchParams({ wallet });
      if (cursor) params.set("before", String(cursor));
      const response = await fetch("/api/wallet/activity?" + params, {
        signal: controller.signal, cache: "no-store"
      });
      if (!response.ok) throw new Error();
      const page: Page = await response.json();
      if (controller.signal.aborted) return;
      if (!Array.isArray(page.items)) throw new Error();
      setRecords(previous => mergeActivity(wallet, [...previous, ...page.items]));
      setBefore(page.before);
      if (page.partial) setError("Some activity details are unavailable. Refresh to retry.");
    } catch {
      if (!controller.signal.aborted) setError("Couldn’t sync agent activity. Showing saved transactions.");
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  }, [wallet]);

  useEffect(() => {
    setRecords([]);
    setBefore(0);
    if (!wallet) return;
    try {
      const saved = JSON.parse(localStorage.getItem(cacheKey) ?? "[]");
      if (Array.isArray(saved)) setRecords(mergeActivity(wallet, saved));
    } catch { /* A fresh read can restore recent history. */ }
    void sync();
    return () => current.current?.abort();
  }, [cacheKey, wallet, sync]);

  useEffect(() => {
    if (!wallet || !records.length || records[0].walletAddress?.toLowerCase() !== wallet.toLowerCase()) return;
    try { localStorage.setItem(cacheKey, JSON.stringify(records.slice(0, 100))); } catch { /* Storage optional. */ }
  }, [cacheKey, wallet, records]);

  return {
    activity: wallet ? mergeActivity(wallet, [...local, ...records]) : [],
    loading, error, before, sync, cacheKey
  };
}
