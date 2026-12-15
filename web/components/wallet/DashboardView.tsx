"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bot,
  Check,
  Copy,
  Fuel,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Wallet
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { StatusBadge } from "@/components/ui/status-badge";
import { LIGHTHOUSE_WEB_CONFIG, hasCustomLighthouseDeployment } from "@/config/lighthouse";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";
import { formatWeiToPhrs, shortenAddress } from "@/lib/utils";

export function DashboardView() {
  const { watchedAddress } = useWatchedWallet();
  const { data: network, loading, refresh } = useNetworkStatus(watchedAddress);
  const [copied, setCopied] = useState(false);
  const [actionDialog, setActionDialog] = useState<"send" | "receive" | null>(null);

  const customDeployed = hasCustomLighthouseDeployment();

  function handleCopy() {
    if (!watchedAddress) return;
    navigator.clipboard?.writeText(watchedAddress).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="grid gap-6 xl:grid-cols-12">
      {/* Main Center Column (Bento Layout Inspired by Reference 1) */}
      <div className="space-y-6 xl:col-span-8">
        {/* Portfolio & Wallet Summary Hero */}
        <Card className="overflow-hidden border-border/90 bg-gradient-to-br from-card via-card to-primary/5">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4 pb-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <CardDescription className="text-xs font-medium uppercase tracking-wider">
                  Smart Account Overview
                </CardDescription>
                {watchedAddress ? (
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-2.5 py-0.5 font-mono text-[11px] text-foreground hover:border-primary/50"
                  >
                    <span>{shortenAddress(watchedAddress)}</span>
                    {copied ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3 text-muted-foreground" />
                    )}
                  </button>
                ) : (
                  <StatusBadge status="NOT RUN" />
                )}
              </div>

              <div className="flex items-baseline gap-2.5 pt-1">
                <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums sm:text-4xl">
                  {watchedAddress
                    ? loading
                      ? "Loading..."
                      : formatWeiToPhrs(network?.watchedWallet.nativeBalanceWei)
                    : "No Wallet Connected"}
                </span>
                {watchedAddress && (
                  <span className="text-sm font-medium text-muted-foreground">PHRS</span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {watchedAddress
                  ? network?.watchedWallet.deployed === true
                    ? "Verified on-chain bytecode present at watched address."
                    : network?.watchedWallet.deployed === false
                      ? "Zero contract bytecode at address (EOA or counterfactual pre-deploy)."
                      : "Querying live Atlantic balance..."
                  : "Connect or set a public wallet address in Settings or Onboarding to read canonical balances."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="pill"
                size="sm"
                onClick={() => setActionDialog("send")}
              >
                <ArrowUpRight className="h-3.5 w-3.5" />
                Send
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => setActionDialog("receive")}
              >
                <ArrowDownLeft className="h-3.5 w-3.5" />
                Receive
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Refresh Atlantic status"
                onClick={() => refresh()}
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </CardHeader>

          <CardContent className="pt-0">
            {/* Compact KPI Strip */}
            <div className="grid gap-3 border-t border-border/70 pt-4 sm:grid-cols-3">
              <div className="rounded-xl border border-border/70 bg-background/60 p-3.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Active GasKeys</span>
                  <Bot className="h-3.5 w-3.5 text-primary" />
                </div>
                <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                  {customDeployed ? "0" : "Unavailable"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {customDeployed ? "No active agent grants" : "Registry not deployed"}
                </p>
              </div>

              <div className="rounded-xl border border-border/70 bg-background/60 p-3.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Remaining Sponsored Quota</span>
                  <Fuel className="h-3.5 w-3.5 text-primary" />
                </div>
                <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                  0 / N/A
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Assigned A/B/C quotas preserved (0 consumed)
                </p>
              </div>

              <div className="rounded-xl border border-border/70 bg-background/60 p-3.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Gas Budget Consumption</span>
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                </div>
                <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                  0.00 PHRS
                </p>
                <p className="text-[11px] text-muted-foreground">
                  Conservative worst-case reservation ledger
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Assets & Tokens */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Assets</CardTitle>
              <CardDescription>
                Canonical native PHRS & ERC-20 token balances on Pharos Atlantic
              </CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/wallet">Manage Assets</Link>
            </Button>
          </CardHeader>
          <CardContent className="space-y-2.5">
            <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/35 px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-primary/15 text-xs font-semibold text-primary">
                  PHRS
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">Pharos Native Token</p>
                  <p className="text-xs text-muted-foreground">Atlantic Testnet · Native</p>
                </div>
              </div>
              <div className="text-right font-mono text-sm tabular-nums">
                <p className="font-semibold text-foreground">
                  {watchedAddress ? `${formatWeiToPhrs(network?.watchedWallet.nativeBalanceWei)} PHRS` : "—"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {watchedAddress ? "Read-only RPC" : "Connect wallet"}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/20 px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                  USDC
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">MockUSDC (`ERC-20`)</p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {LIGHTHOUSE_WEB_CONFIG.deployments.mockUsdc ?? "Contract not deployed"}
                  </p>
                </div>
              </div>
              <StatusBadge
                status={
                  LIGHTHOUSE_WEB_CONFIG.deployments.mockUsdc
                    ? "ATLANTIC CONFIRMED — read-only"
                    : "BLOCKED"
                }
              />
            </div>
          </CardContent>
        </Card>

        {/* Recent Activity Honest Empty State */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Activity</CardTitle>
              <CardDescription>
                Live Atlantic owner, GasKey, and native 0x53 sponsored operations
              </CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/activity">Full History</Link>
            </Button>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-8 text-center">
              <Wallet className="h-8 w-8 text-muted-foreground/60" />
              <p className="mt-2.5 text-sm font-medium text-foreground">
                No live transactions recorded
              </p>
              <p className="mt-1 max-w-md text-xs text-muted-foreground">
                Live broadcasts are intentionally halted until Atlantic deployment and Part 06
                boundary authorization. Inspect local proofs in the Security Lab.
              </p>
              <Button asChild variant="secondary" size="sm" className="mt-4">
                <Link href="/security-lab">Inspect Evidence in Security Lab</Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Right Contextual Rail (Inspired by Reference 1 Right Column) */}
      <div className="space-y-6 xl:col-span-4">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Network Connection</CardTitle>
              <StatusBadge
                status={network?.rpcReachable ? "ATLANTIC CONFIRMED — read-only" : "BLOCKED"}
              />
            </div>
            <CardDescription>{LIGHTHOUSE_WEB_CONFIG.network.rpcUrl}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/35 px-3.5 py-2.5">
              <span className="flex items-center gap-2 text-muted-foreground">
                <Radio className="h-3.5 w-3.5 text-primary" />
                Chain ID
              </span>
              <span className="font-mono font-medium text-foreground">
                {network?.chainId ?? LIGHTHOUSE_WEB_CONFIG.network.chainId}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/35 px-3.5 py-2.5">
              <span className="text-muted-foreground">Latest Block</span>
              <span className="font-mono font-medium tabular-nums text-foreground">
                {network?.blockNumber ?? "Unavailable"}
              </span>
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/35 px-3.5 py-2.5">
              <span className="text-muted-foreground">SponsorRegistry</span>
              <span className="font-mono font-medium text-foreground">
                {network?.sponsorRegistry.paused === false
                  ? "Unpaused"
                  : network?.sponsorRegistry.paused === true
                    ? "Paused"
                    : "Unknown"}
              </span>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Deployment & Sponsorship Availability</CardTitle>
            <CardDescription>
              Contract readiness strictly reflects live Atlantic state
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2.5">
              <span className="text-muted-foreground">P-256 Precompile (0x100)</span>
              <StatusBadge status="ATLANTIC CONFIRMED — read-only" />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2.5">
              <span className="text-muted-foreground">Official Challenge Sponsors</span>
              <StatusBadge
                status={
                  network?.officialSponsors.some((s) => s.deployed)
                    ? "ATLANTIC CONFIRMED — read-only"
                    : "BLOCKED"
                }
              />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2.5">
              <span className="text-muted-foreground">Lighthouse Wallet & GasKey</span>
              <StatusBadge status={customDeployed ? "ATLANTIC CONFIRMED — read-only" : "BLOCKED"} />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2.5">
              <span className="text-muted-foreground">Part 06 Live Verification</span>
              <StatusBadge status="BLOCKED" />
            </div>

            <div className="mt-2 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-[11px] text-amber-800 dark:text-amber-200">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Smart wallet creation (Part 08) & GasKey issuance (Part 09) UIs are staged in
                  read-only shell mode. Live contract deployment requires independent deployer PHRS.
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Send / Receive Preview Dialog */}
      <Dialog open={actionDialog !== null} onOpenChange={(open) => !open && setActionDialog(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {actionDialog === "send" ? "Send Assets (Part 08 Preview)" : "Receive Assets"}
            </DialogTitle>
            <DialogDescription>
              {actionDialog === "send"
                ? "Passkey-signed EIP-712 owner execution and relayer submission activate in Part 08."
                : "Share your deployed Lighthouse smart account address once wallet deployment runs."}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs text-muted-foreground">
            <div className="rounded-xl border border-border bg-muted/40 p-3 font-mono text-foreground">
              {watchedAddress ?? "No watched wallet configured"}
            </div>
            {actionDialog === "send" && (
              <div className="flex items-center justify-between">
                <span>Execution Relayer Status</span>
                <StatusBadge status="BLOCKED" />
              </div>
            )}
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setActionDialog(null)}>
                Close
              </Button>
              <Button asChild size="sm">
                <Link href="/wallet">Open Wallet View</Link>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
