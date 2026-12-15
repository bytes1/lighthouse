"use client";

import { useCallback, useEffect, useState } from "react";
import type { NetworkStatusPayload } from "@/lib/lighthouse/types";

export function useNetworkStatus(walletAddress?: `0x${string}` | null) {
  const [data, setData] = useState<NetworkStatusPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const query = walletAddress ? `?wallet=${encodeURIComponent(walletAddress)}` : "";
      const res = await fetch(`/api/network/status${query}`, { cache: "no-store" });
      const json = (await res.json()) as NetworkStatusPayload;
      setData(json);
      if (!res.ok || !json.rpcReachable) {
        setError(json.error ?? "Unable to reach Atlantic RPC");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed loading network status");
    } finally {
      setLoading(false);
    }
  }, [walletAddress]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { data, loading, error, refresh };
}
