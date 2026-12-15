"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Activity, ExternalLink, RefreshCw, ShieldCheck, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { usePasskeyWallet } from "@/hooks/usePasskeyWallet";
import {
  clearActivityRecords,
  feePayerStatusLabel,
  type FeePayerStatus,
  type WalletActivityRecord
} from "@/lib/lighthouse/activityStore";
import { formatTokenAmountFromBigInt } from "@/lib/lighthouse/amounts";
import { shortenAddress } from "@/lib/utils";

const CATEGORIES = [
  { id: "all", label: "All Activity" },
  { id: "owner", label: "Owner Passkey" },
  { id: "deploy", label: "Wallet Deploy" },
  { id: "pending", label: "Pending" },
  { id: "rejected", label: "Reverted / Failed" }
] as const;

export function ActivityView() {
  const { activity, recordActivity, refreshChainState } = usePasskeyWallet();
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
      return activity.filter((a) => a.kind === "NATIVE_TRANSFER" || a.kind === "ERC20_TRANSFER");
    }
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
          <CardTitle>Transaction & Sponsorship Activity</CardTitle>
          <CardDescription>
            Tracks Lighthouse-submitted hashes via browser storage + live RPC receipts (not a
            full-chain historical indexer)
          </CardDescription>
        </div>
        <div className="flex items-center gap-2">
          {activity.length > 0 && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                clearActivityRecords();
                refreshChainState();
                window.location.reload();
              }}
            >
              <Trash2 className="h-3.5 w-3.5" />
              Clear Local Log
            </Button>
          )}
          <StatusBadge
            status={activity.length > 0 ? "ATLANTIC CONFIRMED — read-only" : "NOT RUN"}
          />
        </div>
      </CardHeader>
      <CardContent>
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
                      No {c.id === "all" ? "" : `${c.label.toLowerCase()} `}transactions submitted
                      from this wallet
                    </p>
                    <p className="mt-1 max-w-md text-xs text-muted-foreground">
                      Submitted passkey deployments and owner transfers appear here with receipt
                      status, actual fee, fee payer attribution, and Atlantic explorer links.
                    </p>
                    <Button asChild variant="outline" size="sm" className="mt-4">
                      <Link href="/security-lab">
                        <ShieldCheck className="h-3.5 w-3.5" />
                        View Local & Read-Only Proofs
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
                            <span className="font-semibold text-foreground">{item.kind}</span>
                            <span className="rounded-full border border-border px-2 py-0.5 font-mono text-[10px]">
                              {item.status}
                            </span>
                            <span className="rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-medium text-primary">
                              {feePayerStatusLabel(item.feePayerStatus)}
                            </span>
                          </div>
                          <p className="font-mono text-muted-foreground">
                            Amount: {formatTokenAmountFromBigInt(item.amountRaw, item.decimals)}{" "}
                            {item.tokenSymbol}
                            {item.recipient ? ` -> ${shortenAddress(item.recipient)}` : ""}
                          </p>
                          <p className="font-mono text-[11px] text-muted-foreground">
                            Hash: {item.txHash ? shortenAddress(item.txHash, 8) : "None"}
                            {item.actualFeeWei
                              ? ` · Fee: ${formatTokenAmountFromBigInt(item.actualFeeWei, 18, 6)} PHRS`
                              : ""}
                          </p>
                        </div>

                        <div className="flex items-center gap-2">
                          {item.txHash && (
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
      </CardContent>
    </Card>
  );
}
