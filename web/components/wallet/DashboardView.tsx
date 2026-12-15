"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Bot,
  Check,
  Copy,
  ExternalLink,
  Fuel,
  Lock,
  Radio,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Unlock,
  Wallet
} from "lucide-react";
import { ReceiveQrCode } from "@/components/wallet/ReceiveQrCode";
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
import { usePasskeyWallet } from "@/hooks/usePasskeyWallet";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";
import { feePayerStatusLabel } from "@/lib/lighthouse/activityStore";
import { formatTokenAmountFromBigInt } from "@/lib/lighthouse/amounts";
import { shortenAddress } from "@/lib/utils";

export function DashboardView() {
  const { watchedAddress } = useWatchedWallet();
  const { metadata, unlocked, activity, chainState, loadingChainState, refreshChainState } =
    usePasskeyWallet();

  const activeAddress = metadata?.walletAddress ?? watchedAddress;
  const { data: network, loading: netLoading, refresh: refreshNet } = useNetworkStatus(activeAddress);
  const [copied, setCopied] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);

  const customDeployed = hasCustomLighthouseDeployment();
  const loading = netLoading || loadingChainState;
  const nativeBalance = chainState?.wallet.nativeBalanceWei ?? network?.watchedWallet.nativeBalanceWei;

  function handleCopy() {
    if (!activeAddress) return;
    navigator.clipboard?.writeText(activeAddress).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  return (
    <div className="grid gap-6 xl:grid-cols-12">
      <div className="space-y-6 xl:col-span-8">
        {/* Portfolio & Passkey Smart Account Hero */}
        <Card className="overflow-hidden border-border/90 bg-gradient-to-br from-card via-card to-primary/5">
          <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-4 pb-4">
            <div className="space-y-1.5">
              <div className="flex flex-wrap items-center gap-2">
                <CardDescription className="text-xs font-medium uppercase tracking-wider">
                  {metadata ? metadata.label : "Smart Account Overview"}
                </CardDescription>
                {metadata && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/60 px-2.5 py-0.5 text-[11px] font-medium text-foreground">
                    {unlocked ? (
                      <>
                        <Unlock className="h-3 w-3 text-emerald-500" />
                        UI Unlocked
                      </>
                    ) : (
                      <>
                        <Lock className="h-3 w-3 text-amber-500" />
                        UI Locked
                      </>
                    )}
                  </span>
                )}
                {activeAddress ? (
                  <button
                    type="button"
                    onClick={handleCopy}
                    className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background/70 px-2.5 py-0.5 font-mono text-[11px] text-foreground hover:border-primary/50"
                  >
                    <span>{shortenAddress(activeAddress)}</span>
                    {copied ? (
                      <Check className="h-3 w-3 text-emerald-500" />
                    ) : (
                      <Copy className="h-3 w-3 text-muted-foreground" />
                    )}
                  </button>
                ) : metadata ? (
                  <StatusBadge status="BLOCKED" />
                ) : (
                  <StatusBadge status="NOT RUN" />
                )}
              </div>

              <div className="flex items-baseline gap-2.5 pt-1">
                <span className="text-3xl font-semibold tracking-tight text-foreground tabular-nums sm:text-4xl">
                  {activeAddress
                    ? loading
                      ? "Loading..."
                      : formatTokenAmountFromBigInt(nativeBalance, 18, 4)
                    : metadata
                      ? "WALLET NOT DEPLOYED"
                      : "No Wallet Connected"}
                </span>
                {activeAddress && (
                  <span className="text-sm font-medium text-muted-foreground">PHRS</span>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                {activeAddress
                  ? chainState?.wallet.deployed || network?.watchedWallet.deployed
                    ? "Smart contract deployed on Pharos Atlantic."
                    : "Derived / watched public address (contract not yet deployed on-chain)."
                  : metadata
                    ? "Passkey registered locally; configure deployed factory to derive smart account address."
                    : "Create a browser passkey or watch a public address to inspect balances."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <Button asChild variant="pill" size="sm">
                <Link href="/wallet">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Send
                </Link>
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="rounded-full"
                onClick={() => setReceiveOpen(true)}
              >
                <ArrowDownLeft className="h-3.5 w-3.5" />
                Receive
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Refresh Atlantic status"
                onClick={() => {
                  refreshNet();
                  refreshChainState();
                }}
              >
                <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </CardHeader>

          <CardContent className="pt-0">
            <div className="grid gap-3 border-t border-border/70 pt-4 sm:grid-cols-3">
              <div className="rounded-xl border border-border/70 bg-background/60 p-3.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Passkey Credential</span>
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                </div>
                <p className="mt-1.5 text-lg font-semibold text-foreground">
                  {metadata ? "ES256 Ready" : "Not Registered"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {metadata ? metadata.rpId : "Register on onboarding screen"}
                </p>
              </div>

              <div className="rounded-xl border border-border/70 bg-background/60 p-3.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Active GasKeys</span>
                  <Bot className="h-3.5 w-3.5 text-primary" />
                </div>
                <p className="mt-1.5 text-lg font-semibold tabular-nums text-foreground">
                  {customDeployed ? "0" : "Unavailable"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {customDeployed ? "Manage keys in Part 09" : "Registry not deployed"}
                </p>
              </div>

              <div className="rounded-xl border border-border/70 bg-background/60 p-3.5">
                <div className="flex items-center justify-between text-xs text-muted-foreground">
                  <span>Relayer & Gas Fee Payer</span>
                  <Fuel className="h-3.5 w-3.5 text-primary" />
                </div>
                <p className="mt-1.5 text-sm font-semibold text-foreground">
                  {chainState?.relayer
                    ? feePayerStatusLabel(chainState.relayer.feePayerMode)
                    : "Sponsorship unavailable"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {chainState?.relayer.enabled ? "Relayer active" : "Public relayer disabled by default"}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Assets */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Assets</CardTitle>
              <CardDescription>
                Exact bigint balances on Pharos Atlantic (no fabricated USD valuations)
              </CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/wallet">Wallet Operations</Link>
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
                  <p className="text-xs text-muted-foreground">18 decimals · Canonical RPC</p>
                </div>
              </div>
              <div className="text-right font-mono text-sm tabular-nums">
                <p className="font-semibold text-foreground">
                  {activeAddress ? `${formatTokenAmountFromBigInt(nativeBalance, 18, 4)} PHRS` : "—"}
                </p>
                <p className="text-[11px] text-muted-foreground">
                  {activeAddress ? "Read-only RPC" : "No wallet address"}
                </p>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/20 px-4 py-3">
              <div className="flex items-center gap-3">
                <div className="flex h-9 w-9 items-center justify-center rounded-full bg-muted text-xs font-semibold text-muted-foreground">
                  USDC
                </div>
                <div>
                  <p className="text-sm font-medium text-foreground">
                    {chainState?.wallet.erc20.symbol ?? "MockUSDC"} (`ERC-20`)
                  </p>
                  <p className="font-mono text-[11px] text-muted-foreground">
                    {LIGHTHOUSE_WEB_CONFIG.deployments.mockUsdc ?? "Contract not deployed"}
                  </p>
                </div>
              </div>
              {chainState?.wallet.erc20.configured ? (
                <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                  {formatTokenAmountFromBigInt(
                    chainState.wallet.erc20.balanceRaw,
                    chainState.wallet.erc20.decimals,
                    2
                  )}{" "}
                  {chainState.wallet.erc20.symbol}
                </span>
              ) : (
                <StatusBadge status="BLOCKED" />
              )}
            </div>
          </CardContent>
        </Card>

        {/* Recent Lighthouse Activity */}
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Recent Lighthouse Activity</CardTitle>
              <CardDescription>
                Transactions submitted from this wallet session (local log + RPC status)
              </CardDescription>
            </div>
            <Button asChild variant="outline" size="sm">
              <Link href="/activity">Full Activity</Link>
            </Button>
          </CardHeader>
          <CardContent>
            {activity.length === 0 ? (
              <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-border py-8 text-center">
                <Wallet className="h-8 w-8 text-muted-foreground/60" />
                <p className="mt-2.5 text-sm font-medium text-foreground">
                  No Lighthouse transactions submitted yet
                </p>
                <p className="mt-1 max-w-md text-xs text-muted-foreground">
                  Assigned A/B/C quotas remain untouched. Local contract/SDK proofs can be audited
                  in the Security Lab.
                </p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {activity.slice(0, 4).map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border/70 bg-muted/25 px-3.5 py-2.5 text-xs"
                  >
                    <div>
                      <p className="font-medium text-foreground">
                        {item.kind} · {formatTokenAmountFromBigInt(item.amountRaw, item.decimals)}{" "}
                        {item.tokenSymbol}
                      </p>
                      <p className="font-mono text-[11px] text-muted-foreground">
                        {feePayerStatusLabel(item.feePayerStatus)}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px]">{item.status}</span>
                      {item.explorerUrl && (
                        <a
                          href={item.explorerUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary hover:underline"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Right Rail */}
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
            <CardTitle>Deployment & Relayer Status</CardTitle>
            <CardDescription>Live capability checks before owner transfers</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2.5">
              <span className="text-muted-foreground">P-256 Precompile (0x100)</span>
              <StatusBadge status="ATLANTIC CONFIRMED — read-only" />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2.5">
              <span className="text-muted-foreground">Wallet Factory</span>
              <StatusBadge status={customDeployed ? "ATLANTIC CONFIRMED — read-only" : "BLOCKED"} />
            </div>
            <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2.5">
              <span className="text-muted-foreground">Relayer Endpoint</span>
              <StatusBadge status={chainState?.relayer.enabled ? "READY" : "BLOCKED"} />
            </div>

            <div className="mt-2 rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-[11px] text-amber-800 dark:text-amber-200">
              <div className="flex items-start gap-2">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Testnet MVP only: passkey recovery and owner key rotation are not yet supported.
                  Back up your device passkey via platform sync.
                </span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Receive QR Dialog */}
      <Dialog open={receiveOpen} onOpenChange={setReceiveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Receive Assets on Pharos Atlantic</DialogTitle>
            <DialogDescription>
              Send PHRS or supported ERC-20 tokens only on Pharos Atlantic Testnet (`688689`).
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center space-y-4 py-2">
            <ReceiveQrCode address={activeAddress} />
            <div className="w-full rounded-xl border border-border bg-muted/40 p-3 text-center font-mono text-xs break-all text-foreground">
              {activeAddress ?? "WALLET NOT DEPLOYED"}
            </div>
            {activeAddress && (
              <Button type="button" size="sm" variant="outline" onClick={handleCopy}>
                {copied ? "Copied Address" : "Copy Wallet Address"}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
