"use client";

import React from "react";
import { Fuel, Info, Lock, RefreshCw, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { ContractCodeBadge, StatusBadge } from "@/components/ui/status-badge";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { formatWeiToPhrs } from "@/lib/utils";

export function SponsorshipView() {
  const { data: network, loading, refresh } = useNetworkStatus();

  return (
    <div className="space-y-6">
      {/* Top Registry & Vault Metrics */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle>SponsorRegistry Status</CardTitle>
            <StatusBadge
              status={
                network?.sponsorRegistry.deployed
                  ? "ATLANTIC CONFIRMED — read-only"
                  : loading
                    ? "UNKNOWN"
                    : "BLOCKED"
              }
            />
          </CardHeader>
          <CardContent className="space-y-1.5 text-xs">
            <p className="break-all font-mono text-foreground">
              {LIGHTHOUSE_WEB_CONFIG.protocol.sponsorRegistry}
            </p>
            <p className="text-muted-foreground">
              Paused:{" "}
              <span className="font-mono text-foreground">
                {network?.sponsorRegistry.paused === null
                  ? "Unavailable"
                  : String(network?.sponsorRegistry.paused)}
              </span>
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between pb-2">
            <CardTitle>Official Pool Balances</CardTitle>
            <Fuel className="h-4 w-4 text-primary" />
          </CardHeader>
          <CardContent className="space-y-1 text-xs">
            {network?.officialSponsors.length ? (
              network.officialSponsors.map((s) => (
                <div key={s.address} className="flex items-center justify-between">
                  <span className="text-muted-foreground">{s.label.replace("Official ", "")}</span>
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {formatWeiToPhrs(s.lockedBalanceWei)} PHRS
                  </span>
                </div>
              ))
            ) : (
              <p className="text-muted-foreground">
                {loading ? "Querying Atlantic..." : "RPC unavailable"}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-2">
            <CardTitle>Custom LighthouseSponsor</CardTitle>
            <ContractCodeBadge found={network?.contractCode?.lighthouseSponsor} />
          </CardHeader>
          <CardContent className="flex items-center justify-between gap-2 text-xs">
            <p className="min-w-0 break-all text-muted-foreground">
              {LIGHTHOUSE_WEB_CONFIG.deployments.lighthouseSponsor ??
                "Sponsor address unavailable"}
              <span className="mt-2 block break-normal">Contract code check only. Funding and activation are unverified.</span>
            </p>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Refresh sponsorship status"
              onClick={() => refresh()}
            >
              <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </CardContent>
        </Card>
      </div>

      {/* Two-Column Breakdown */}
      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader>
            <CardTitle>Sponsor Pool Details (Live Atlantic Read-Only)</CardTitle>
            <CardDescription>
              Direct read-only observations from Pharos SponsorRegistry
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {network?.officialSponsors.map((sponsor) => (
              <div
                key={sponsor.address}
                className="rounded-xl border border-border/80 bg-muted/30 p-4 text-xs"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{sponsor.label}</p>
                    <p className="font-mono text-[11px] text-muted-foreground">{sponsor.address}</p>
                  </div>
                  <StatusBadge status={sponsor.status} />
                </div>
                <div className="mt-3 grid gap-2 border-t border-border/70 pt-3 sm:grid-cols-3">
                  <div>
                    <span className="text-muted-foreground">Locked Vault</span>
                    <p className="font-mono font-semibold tabular-nums text-foreground">
                      {formatWeiToPhrs(sponsor.lockedBalanceWei)} PHRS
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Pending Withdraw</span>
                    <p className="font-mono font-semibold tabular-nums text-foreground">
                      {formatWeiToPhrs(sponsor.pendingWithdrawalWei)} PHRS
                    </p>
                  </div>
                  <div>
                    <span className="text-muted-foreground">Registry State</span>
                    <p className="font-mono font-semibold text-foreground">
                      {sponsor.registryPaused ? "Paused" : "Active"}
                    </p>
                  </div>
                </div>
              </div>
            ))}

            {(!network || network.officialSponsors.length === 0) && (
              <div className="rounded-xl border border-dashed border-border p-6 text-center text-xs text-muted-foreground">
                {loading
                  ? "Loading live Atlantic SponsorRegistry state..."
                  : "Unable to query Atlantic RPC for sponsor vaults."}
              </div>
            )}
          </CardContent>
        </Card>

        <div className="space-y-6 lg:col-span-5">
          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <Lock className="h-4 w-4 text-primary" />
                <CardTitle>Gas Reservations vs Settled Fees</CardTitle>
              </div>
            </CardHeader>
            <CardContent className="space-y-3 text-xs text-muted-foreground">
              <div className="rounded-xl border border-border/70 bg-muted/35 p-3.5">
                <p className="font-medium text-foreground">Worst-Case Conservative Reservation</p>
                <p className="mt-1">
                  Pinned Pharos EIP `64682a43` provides no `postOp` or post-execution refund
                  callback. `LighthouseSponsor.willPay()` reserves full `gasLimit * maxFeePerGas`,
                  and unused fee margin is not auto-restored on-chain.
                </p>
              </div>
              <div className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/20 p-3">
                <Info className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
                <span>
                  Direct non-`0x53` EOA calls to `willPay` (`DIRECT_SELF_PAID_WILLPAY`) update
                  policy counters without debiting `SponsorRegistry` locked funds.
                </span>
              </div>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary" />
                <CardTitle>Independent Agent Quotas</CardTitle>
              </div>
              <CardDescription>Assigned A/B/C verification budgets (untouched)</CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2.5">
                <span className="text-muted-foreground">Account A Quota State</span>
                <StatusBadge status="NOT RUN" />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2.5">
                <span className="text-muted-foreground">Account B Control Preservation</span>
                <StatusBadge status="NOT RUN" />
              </div>
              <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2.5">
                <span className="text-muted-foreground">Account C Unauthorized Baseline</span>
                <StatusBadge status="NOT RUN" />
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
