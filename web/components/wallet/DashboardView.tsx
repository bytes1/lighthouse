"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowDownLeft,
  ArrowUpRight,
  Check, Copy, CircleDollarSign, History, RefreshCw, Waves, ShieldCheck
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
import { BeaconScene } from "@/components/brand/BeaconScene";
import { useShellNetwork } from "@/hooks/useNetworkStatus";
import { usePasskeyWallet } from "@/hooks/usePasskeyWallet";
import { activityTitle } from "@/lib/lighthouse/activityStore";
import { useWalletActivity } from "@/hooks/useWalletActivity";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";
import { formatTokenAmountFromBigInt } from "@/lib/lighthouse/amounts";
import { shortenAddress } from "@/lib/utils";

export function DashboardView() {
  const { watchedAddress } = useWatchedWallet();
  const { metadata, hydrated, activity, chainState, loadingChainState, refreshChainState } =
    usePasskeyWallet();

  const activeAddress = metadata ? metadata.walletAddress : watchedAddress;
  const { data: network, loading: netLoading, refresh: refreshNet, error: networkError } = useShellNetwork();
  const [copied, setCopied] = useState(false);
  const [receiveOpen, setReceiveOpen] = useState(false);

  const loading = netLoading || loadingChainState;
  const nativeBalance = metadata ? chainState?.wallet.nativeBalanceWei : network?.watchedWallet?.nativeBalanceWei;

  async function handleCopy() {
    if (!activeAddress) return;
    try { await navigator.clipboard.writeText(activeAddress); } catch { setReceiveOpen(true); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  const token = chainState?.wallet.erc20;
  const needsSetup = metadata && (!activeAddress || (chainState?.rpcReachable && !chainState.wallet.deployed));
  const history = useWalletActivity(activeAddress, activity);
  const recent = history.activity.slice(0, 3);
  const showToken = token?.configured && token.balanceRaw && BigInt(token.balanceRaw) > 0n && nativeBalance === "0";
  const amount = (raw: string | null | undefined, decimals: number) =>
    raw == null ? (loading ? "…" : "—") : formatTokenAmountFromBigInt(raw, decimals, decimals);

  return (
    <div className="space-y-5">
      <section className="relative isolate flex min-h-64 items-center overflow-hidden rounded-3xl bg-gradient-to-r from-[#091b36] via-[#103457] to-[#12637d] p-5 text-white shadow-lg sm:p-9">
        <BeaconScene compact />
        <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#091b36] via-[#091b36]/40 to-transparent" />
        <div className="relative max-w-full space-y-5">
          <div className="flex items-center gap-2 text-sm font-medium text-cyan-100">
            <span className="h-2 w-2 rounded-full bg-cyan-300" /> Atlantic testnet
          </div>
          {!hydrated || (metadata && !chainState && loadingChainState) ? (
            <p role="status" className="text-xl font-medium">Checking your wallet…</p>
          ) : !activeAddress || needsSetup ? (
            <>
              <h2 className="max-w-[65%] text-3xl font-semibold tracking-tight">{needsSetup ? "Finish setting up your wallet" : "Welcome to Lighthouse"}</h2>
              <Button asChild size="lg" className="bg-white bg-none text-slate-950">
                <Link href={metadata ? "/wallet" : "/"}>{needsSetup ? "Continue setup" : "Get started"} <ArrowUpRight size={17} /></Link>
              </Button>
            </>
          ) : (
            <>
              <div>
                <p className="text-sm text-slate-200">{metadata ? "Available balance" : "Watched balance"}</p>
                <div className="my-1 flex flex-wrap items-baseline gap-2 font-semibold">
                  <span className="break-all text-4xl tracking-tight tabular-nums sm:text-5xl">{showToken ? amount(token.balanceRaw, token.decimals) : amount(nativeBalance, 18)}</span>
                  <span className="text-base text-cyan-100">{showToken ? token.symbol : "PHRS"}</span>
                </div>
                <button onClick={handleCopy} className="flex items-center gap-2 py-2 text-sm text-slate-200 hover:text-white" aria-label="Copy wallet address">
                  {copied ? <>Address copied <Check size={14} /></> : <>{shortenAddress(activeAddress)} <Copy size={14} /></>}
                </button>
              </div>
              <div className="flex gap-2">
                <Button asChild size="lg" className="bg-white bg-none px-4 text-slate-950 sm:px-6">
                  <Link href={metadata ? "/wallet#send" : "/"}><ArrowUpRight size={17} />{metadata ? "Send" : "Sign in"}</Link>
                </Button>
                <Button size="lg" className="border border-white/30 bg-slate-900/60 bg-none px-4 text-white sm:px-6" onClick={() => setReceiveOpen(true)}>
                  <ArrowDownLeft size={17} />Receive
                </Button>
              </div>
            </>
          )}
        </div>
      </section>
      {activeAddress && !needsSetup && (
        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle>Assets</CardTitle>
              <Button variant="ghost" size="icon" aria-label="Refresh balances" disabled={loading} onClick={() => { void refreshNet(); void refreshChainState(); void history.sync(); }}>
                <RefreshCw size={16} className={loading ? "animate-spin" : ""} />
              </Button>
            </CardHeader>
            <CardContent className="divide-y divide-border text-sm">
              <div className="flex items-center gap-3 py-4">
                <Waves className="size-10 shrink-0 rounded-full bg-cyan-500/15 p-2.5 text-cyan-600 dark:text-cyan-300" />
                <div className="flex-1 font-medium">PHRS<p className="text-xs font-normal text-muted-foreground">Pharos</p></div>
                <strong className="break-all tabular-nums">{amount(nativeBalance, 18)}</strong>
              </div>
              {token?.configured && <div className="flex items-center gap-3 py-4">
                <CircleDollarSign className="size-10 shrink-0 rounded-full bg-blue-500/15 p-2.5 text-blue-600 dark:text-blue-300" />
                <div className="flex-1 font-medium">{token.symbol}<p className="text-xs font-normal text-muted-foreground">Test USDC</p></div>
                <strong className="break-all tabular-nums">{amount(token.balanceRaw, token.decimals)}</strong>
              </div>}
              {(networkError || chainState?.rpcReachable === false) && <p role="status" className="pt-3">Connection interrupted. Refresh to check balances.</p>}
            </CardContent>
          </Card>
          <Card>
            <CardHeader className="flex-row items-center justify-between space-y-0">
              <CardTitle>Recent activity</CardTitle>
              <Link href="/activity" className="py-2 text-sm text-primary hover:underline">View all</Link>
            </CardHeader>
            <CardContent>
              {!recent.length && <div className="space-y-2 py-5 text-center">
                <History className="mx-auto text-muted-foreground" />
                <p className="text-sm font-medium">{history.loading ? "Checking Atlantic…" : history.error ? "Sync unavailable" : "No activity yet"}</p>
                <CardDescription>{history.error || "Wallet transfers and GasKey activity will appear here."}</CardDescription>
              </div>}
              {recent.map(item => <Link href="/activity" key={item.id} className="flex items-center justify-between gap-2 border-b border-border py-3 text-sm last:border-0 hover:text-primary">
                <span>{activityTitle(item.kind)}
                  {item.tokenSymbol && item.kind !== "DEPLOY_WALLET" && (
                    <span className="block text-xs text-muted-foreground">
                      {formatTokenAmountFromBigInt(item.amountRaw, item.decimals, item.decimals)} {item.tokenSymbol}
                    </span>
                  )}
                </span>
                <span className="text-xs capitalize text-muted-foreground">{item.status.toLowerCase()}</span>
              </Link>)}
            </CardContent>
          </Card>
        </div>
      )}
      {metadata && <Link href="/settings" className="flex items-center gap-3 rounded-2xl border border-border bg-card/70 p-5 text-sm hover:border-primary/50">
        <ShieldCheck className="shrink-0 text-primary" />
        <div className="flex-1 font-medium">Protect your wallet<p className="mt-1 font-normal text-muted-foreground">Keep your passkey synced. A wallet backup alone can’t restore access.</p></div>
        <ArrowUpRight size={18} />
      </Link>}

      {/* Receive QR Dialog */}
      <Dialog open={receiveOpen} onOpenChange={setReceiveOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Receive tokens</DialogTitle>
            <DialogDescription>
              Share this address or QR code. Only send test tokens on Pharos Atlantic.
            </DialogDescription>
          </DialogHeader>
          <div className="flex flex-col items-center space-y-4 py-2">
            <ReceiveQrCode address={activeAddress} />
            <div className="w-full rounded-xl border border-border bg-muted/40 p-3 text-center font-mono text-xs break-all text-foreground">
              {activeAddress ?? "WALLET NOT DEPLOYED"}
            </div>
            {activeAddress && (
              <Button type="button" size="lg" variant="outline" onClick={handleCopy}>
                {copied ? "Address copied" : "Copy address"}
              </Button>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
