"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Activity, ExternalLink, RefreshCw, Wallet, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";
import { useWalletActivity } from "@/hooks/useWalletActivity";
import { usePasskeyWallet } from "@/hooks/usePasskeyWallet";
import {
  activityTitle,
  clearActivityRecords,
  feePayerStatusLabel,
  type FeePayerStatus,
  type WalletActivityRecord
} from "@/lib/lighthouse/activityStore";
import { formatTokenAmountFromBigInt } from "@/lib/lighthouse/amounts";
import { shortenAddress } from "@/lib/utils";

const CATEGORIES = [
  { id: "all", label: "All" },
  { id: "owner", label: "Transfers" },
  { id: "agents", label: "Agents" },
  { id: "deploy", label: "Activation" },
  { id: "pending", label: "Pending" },
  { id: "rejected", label: "Failed" }
] as const;

export function ActivityView() {
  const { metadata, activity: local, recordActivity } = usePasskeyWallet({ localOnly: true });
  const { watchedAddress } = useWatchedWallet();
  const { activity, loading, error, before, sync, cacheKey } = useWalletActivity(
    metadata?.walletAddress ?? watchedAddress, local
  );
  const [tab, setTab] = useState<string>("all");
  const [refreshingId, setRefreshingId] = useState<string | null>(null);

  async function refreshTxStatus(item: WalletActivityRecord) {
    if (!item.txHash) return;
    setRefreshingId(item.id);
    try {
      const res = await fetch(`/api/relay/status?txHash=${encodeURIComponent(item.txHash)}`, {
        cache: "no-store"
      });
      if (!res.ok) return;
      const json = (await res.json()) as {
        status?: WalletActivityRecord["status"];
        actualFeeWei?: string | null;
        blockNumber?: string | null;
        feePayerStatus?: FeePayerStatus;
        explorerUrl?: string;
      };
      recordActivity({
        ...item,
        status: json.status ?? item.status,
        actualFeeWei: json.actualFeeWei ?? item.actualFeeWei,
        blockNumber: json.blockNumber ?? item.blockNumber,
        feePayerStatus: json.feePayerStatus ?? item.feePayerStatus,
        explorerUrl: json.explorerUrl ?? item.explorerUrl
      });
    } finally {
      setRefreshingId(null);
    }
  }

  function filterItems(catId: string): WalletActivityRecord[] {
    if (catId === "all") return activity;
    if (catId === "owner") {
      return activity.filter((a) => a.kind === "NATIVE_TRANSFER" || a.kind === "ERC20_TRANSFER" || a.kind === "AGENT_TRANSFER");
    }
    if (catId === "agents") return activity.filter(a => a.grantId);
    if (catId === "deploy") {
      return activity.filter((a) => a.kind === "DEPLOY_WALLET");
    }
    if (catId === "pending") {
      return activity.filter((a) => a.status === "PENDING");
    }
    return activity.filter((a) => a.status === "REVERTED" || a.status === "FAILED");
  }

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
        <div>
          <CardTitle>Transaction history</CardTitle>
          <CardDescription>
            Saved wallet transactions and recent GasKey activity on Atlantic.
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          <Button size="sm" variant="outline" disabled={loading} onClick={() => void sync()}>
            <RefreshCw className={loading ? "size-4 animate-spin" : "size-4"} />
            {loading ? "Syncing…" : "Refresh"}
          </Button>
          {(local.length > 0 || activity.length > 0) && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                if (!window.confirm("Clear saved wallet transactions for all wallets and this wallet’s cached agent activity? Recent on-chain events will sync again.")) return;
                clearActivityRecords();
                window.localStorage.removeItem(cacheKey);
                window.location.reload();
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear saved
            </Button>
          )}

        </div>
      </CardHeader>
      <CardContent>
        {error && <p role="status" className="mb-3 text-sm text-muted-foreground">{error}</p>}
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex h-auto flex-wrap justify-start gap-1">
            {CATEGORIES.map((c) => (
              <TabsTrigger key={c.id} value={c.id}>
                {c.label}
              </TabsTrigger>
            ))}
          </TabsList>

          {CATEGORIES.map((c) => {
            const list = filterItems(c.id);
            return (
              <TabsContent key={c.id} value={c.id}>
                {list.length === 0 ? (
                  <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border py-12 text-center">
                    <Activity className="h-9 w-9 text-muted-foreground/60" />
                    <p className="mt-3 text-sm font-medium text-foreground">
                      {loading ? "Checking Atlantic…" : c.id === "all" ? "No transactions yet" : "No matching transactions"}
                    </p>
                    <p className="mt-1 max-w-md text-xs text-muted-foreground">
                      Check transfers, permissions and fees for this wallet.
                    </p>
                    <Button asChild variant="outline" size="sm" className="mt-4">
                      <Link href="/wallet">
                        <Wallet className="h-3.5 w-3.5" />
                        Open wallet
                      </Link>
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {list.map((item) => (
                      <div
                        key={item.id}
                        className="flex flex-col justify-between gap-3 rounded-xl border border-border/80 bg-muted/25 p-4 text-xs sm:flex-row sm:items-center"
                      >
                        <div className="space-y-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-foreground">{activityTitle(item.kind)}</span>
                            <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[10px]">
                              {item.status}
                            </span>
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                              {feePayerStatusLabel(item.feePayerStatus)}
                            </span>
                          </div>
                          {item.tokenSymbol && item.kind !== "DEPLOY_WALLET" && (
                            <p className="text-sm font-medium">
                              {formatTokenAmountFromBigInt(item.amountRaw, item.decimals, item.decimals)} {item.tokenSymbol}
                              {item.recipient && <span title={item.recipient}> → {shortenAddress(item.recipient)}</span>}
                            </p>
                          )}
                          {item.agent && <p title={item.agent}>Agent {shortenAddress(item.agent)}</p>}
                          <p className="text-muted-foreground">{new Date(item.submittedAt).toLocaleString()}</p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            Hash: {item.txHash ? shortenAddress(item.txHash, 8) : "None"}
                            {item.actualFeeWei
                              ? ` · Fee: ${formatTokenAmountFromBigInt(item.actualFeeWei, 18, 18)} PHRS`
                              : ""}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {item.txHash && !item.grantId && (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={refreshingId === item.id}
                              onClick={() => refreshTxStatus(item)}
                            >
                              <RefreshCw
                                className={`h-3.5 w-3.5 ${refreshingId === item.id ? "animate-spin" : ""}`}
                              />
                              Sync
                            </Button>
                          )}
                          {item.explorerUrl && (
                            <Button asChild variant="outline" size="sm">
                              <a href={item.explorerUrl} target="_blank" rel="noreferrer">
                                <ExternalLink className="h-3.5 w-3.5" />
                                Explorer
                              </a>
                            </Button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </TabsContent>
            );
          })}
        </Tabs>
        {before > 0 && (
          <Button variant="ghost" className="mt-3 w-full" disabled={loading} onClick={() => void sync(before)}>
            Load older agent activity
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
