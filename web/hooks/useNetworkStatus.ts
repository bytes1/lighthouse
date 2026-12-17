"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import type { NetworkStatusPayload } from "@/lib/lighthouse/types";

type Connection = Pick<NetworkStatusPayload, "rpcReachable" | "chainId" | "blockNumber" | "error"> & {
  watchedWallet?: Pick<NetworkStatusPayload["watchedWallet"], "nativeBalanceWei" | "deployed">;
  sponsorRegistry?: { paused: boolean | null };
  contractCode?: { walletFactory: boolean | null };
};

export function useNetworkStatus(ready: boolean, dashboard: boolean, wallet?: string | null) {
  const [snapshot, setSnapshot] = useState<{ url: string; data: Connection | null; error: string | null }>();
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);
  const refresh = useCallback(() => setRevision(n => n + 1), []);
  const url = "/api/network/status?view=" + (dashboard ? "dashboard" : "connection") +
    (dashboard && wallet ? "&wallet=" + encodeURIComponent(wallet) : "");

  useEffect(() => {
    if (!ready) return;
    let closed = false;
    let failures = 0;
    let timer: ReturnType<typeof setTimeout>;
    let controller: AbortController | undefined;

    async function check() {
      if (closed || controller) return;
      clearTimeout(timer);
      controller = new AbortController();
      const timeout = setTimeout(() => controller?.abort(), 12000);
      setLoading(true);
      try {
        const res = await fetch(url, { cache: "no-store", signal: controller.signal });
        const data: Connection = await res.json();
        if (!res.ok || !data.rpcReachable) throw new Error(data.error || "Atlantic RPC unavailable");
        if (!closed) setSnapshot({ url, data, error: null });
        failures = 0;
      } catch (err) {
        failures++;
        if (!closed) setSnapshot({ url, data: null, error: err instanceof Error ? err.message : "RPC unavailable" });
      } finally {
        clearTimeout(timeout);
        controller = undefined;
        if (!closed) {
          setLoading(false);
          const delay = failures ? Math.min(30000, 5000 * failures) : 60000;
          timer = setTimeout(() => { if (!document.hidden) void check(); }, delay);
        }
      }
    }

    const resume = () => { if (!document.hidden) void check(); };
    void check();
    window.addEventListener("online", resume);
    document.addEventListener("visibilitychange", resume);
    return () => {
      closed = true;
      controller?.abort();
      clearTimeout(timer);
      window.removeEventListener("online", resume);
      document.removeEventListener("visibilitychange", resume);
    };
  }, [ready, url, revision]);

  const current = snapshot?.url === url ? snapshot : null;
  return { data: current?.data, loading: !current || loading, error: current?.error, refresh };
}

export const NetworkContext = createContext<ReturnType<typeof useNetworkStatus> | null>(null);
export function useShellNetwork() {
  const status = useContext(NetworkContext);
  if (!status) throw new Error("Network status requires AppShell");
  return status;
}
