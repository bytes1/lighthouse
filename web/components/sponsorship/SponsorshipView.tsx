"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Lock, RefreshCw, Search } from "lucide-react";
import { formatEther, formatGwei } from "viem";
import { LIGHTHOUSE_WEB_CONFIG as config } from "@/config/lighthouse";
import type { SponsorSnapshot } from "@/lib/server/sponsorship";
import type { BoundaryHistory } from "@/lib/lighthouse/boundaryHistory";
import { ReceiptHistory } from "@/components/security/ReceiptHistory";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ContractCodeBadge } from "@/components/ui/status-badge";

const phrs = (value?: string | null) => value == null ? "Unavailable" : formatEther(BigInt(value)) + " PHRS";
const gwei = (value?: string | null) => value == null ? "Unavailable" : formatGwei(BigInt(value)) + " gwei";

function Explorer({ address }: { address: string | null }) {
  return address ? (
    <a className="inline-flex items-center gap-1 break-all font-mono text-xs text-primary hover:underline"
      target="_blank" rel="noreferrer" title={address} href={`${config.network.explorerUrl}/address/${address}`}>
      {address.slice(0, 8)}…{address.slice(-6)} <ExternalLink size={12} />
    </a>
  ) : <span className="text-xs text-muted-foreground">Unconfigured</span>;
}

function Metric({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0 rounded-xl border bg-muted/30 p-3">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1 break-all font-mono text-sm font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function Pool({ name, purpose, address, vault }: {
  name: string; purpose: string; address: string; vault?: SponsorSnapshot["targeted"];
}) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle>{name}</CardTitle><Explorer address={address} />
        </div>
        <CardDescription>{purpose}</CardDescription>
      </CardHeader>
      <CardContent>
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <ContractCodeBadge found={vault?.deployed} />
          <span className="text-xs text-muted-foreground">
            Registry {vault?.frozen == null ? "unknown" : vault.frozen ? "paused" : "unpaused"}
          </span>
        </div>
        <dl className="grid gap-2 sm:grid-cols-2">
          <Metric label="Locked in registry" value={phrs(vault?.locked)} />
          <Metric label="Pending withdrawal" value={phrs(vault?.pending)} />
        </dl>
      </CardContent>
    </Card>
  );
}

export function SponsorshipView({ history }: { history: BoundaryHistory }) {
  const [data, setData] = useState<SponsorSnapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [gas, setGas] = useState("");
  const form = useRef<HTMLFormElement>(null);
  const controller = useRef<AbortController | null>(null);

  const refresh = useCallback(async () => {
    controller.current?.abort();
    const current = new AbortController();
    controller.current = current;
    const query = new URLSearchParams();
    if (form.current) {
      new FormData(form.current).forEach((value, name) => {
        if (String(value).trim()) query.set(name, String(value).trim());
      });
    }
    setLoading(true);
    setError("");
    try {
      const response = await fetch("/api/sponsorship?" + query, { cache: "no-store", signal: current.signal });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (!current.signal.aborted) setData(result);
    } catch (err) {
      if (!current.signal.aborted) {
        setData(null);
        setError(err instanceof Error ? err.message : "Snapshot unavailable.");
      }
    } finally {
      if (!current.signal.aborted) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
    return () => controller.current?.abort();
  }, [refresh]);

  const custom = data?.custom;
  const policy = data?.grant;
  const estimate = /^[1-9]\d{0,18}$/.test(gas) && data?.price != null
    ? phrs(String(BigInt(gas) * BigInt(data.price))) : "Unavailable";

  return (
    <div className="space-y-5">
      <Card className="p-5">
        <CardTitle>Who pays the network fee?</CardTitle>
        <CardDescription className="mt-2">When you send tokens, Lighthouse checks whether a sponsor can cover the fee. The balances below are shared pools. Your wallet shows whether you can request coverage for a specific action.</CardDescription>
      </Card>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <Badge variant="secondary">Read only</Badge>
          <span>{data ? `Atlantic block #${data.block}` : loading ? "Reading Atlantic…" : "No snapshot"}</span>
          <Explorer address={config.protocol.sponsorRegistry} />
        </div>
        <Button size="sm" variant="outline" disabled={loading} onClick={refresh}>
          <RefreshCw className={`size-4 ${loading ? "motion-safe:animate-spin" : ""}`} />Refresh
        </Button>
      </div>
      <div className="grid gap-4 lg:grid-cols-2">
        <Pool name="TargetedSponsor" purpose="Challenge pool · account allowances are independent."
          address={config.protocol.targetedSponsor} vault={data?.targeted} />
        <Pool name="FaucetSponsor" purpose="Warmup pool · registry balances are shared."
          address={config.protocol.faucetSponsor} vault={data?.faucet} />
      </div>

      <details className="space-y-3">
        <summary className="cursor-pointer rounded-xl border bg-card p-4 text-sm font-medium">Compare sponsorship limits by address</summary>
        <Card>
        <CardHeader>
          <CardDescription>Enter public addresses to read TargetedSponsor allowances. A Lighthouse grant ID checks a separate policy. All fields are optional.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form ref={form} className="grid items-end gap-3 lg:grid-cols-[1fr_1fr_1fr_auto]"
            onSubmit={e => { e.preventDefault(); void refresh(); }}>
            {([["a", "Account A"], ["b", "Account B"], ["grant", "Lighthouse grant ID"]] as const).map(([name, label]) => (
              <label className="min-w-0 space-y-2 text-xs font-medium" key={name}>
                <span>{label}</span>
                <Input className="font-mono text-xs" autoComplete="off" name={name}
                  pattern={name === "grant" ? "0x[a-fA-F0-9]{64}" : "0x[a-fA-F0-9]{40}"}
                  placeholder={name === "grant" ? "0x… (32 bytes)" : "0x… (address)"} />
              </label>
            ))}
            <Button disabled={loading}><Search className="size-4" />Check limits</Button>
          </form>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <div className="grid gap-3 md:grid-cols-2">
            {(["a", "b"] as const).map(key => (
              <div key={key} className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-muted/30 p-4">
                <div className="space-y-1">
                  <p className="text-xs text-muted-foreground">Account {key.toUpperCase()} · remaining allowance</p>
                  <p className="break-all font-mono text-sm">{data?.query[key] ? phrs(data[key]) : "No address checked"}</p>
                </div>
                {data?.query[key] && <Explorer address={data.query[key]} />}
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">Unavailable means the sponsor did not return a readable allowance. Only a successful B control can demonstrate isolation after A’s boundary tests.</p>
          {data?.query.grant && !policy && <p role="status" className="text-sm">No matching Lighthouse policy could be verified for this grant.</p>}
          {policy && (
            <div className="space-y-3 border-t pt-4">
              <div className="flex flex-wrap items-center gap-3 text-xs">
                <strong>Sponsor consent · {policy.status}</strong>
                <Badge variant={policy.approved ? "success" : "secondary"}>
                  {policy.approved ? "Current approval" : "No current approval"}
                </Badge>
                Agent <Explorer address={policy.agent} />
              </div>
              <p className="break-all font-mono text-xs text-muted-foreground">{policy.id}</p>
              <dl className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                <Metric label="Requested" value={phrs(policy.requested)} />
                <Metric label="Policy allocation" value={phrs(policy.allocated)} />
                <Metric label="Declared reservations" value={phrs(policy.reserved)} />
                <Metric label="Policy balance" value={phrs(policy.remaining)} />
                <Metric label="Calls remaining / approved" value={`${policy.callsLeft} / ${policy.quota}`} />
                <Metric label="Maximum gas per call" value={policy.gasCap} />
              </dl>
              <p className="text-xs text-muted-foreground">Policy balances can outlast approval. Execution also depends on activation, pool availability and transaction checks.</p>
            </div>
          )}
        </CardContent>
        </Card>
      </details>

      <div className="grid items-start gap-4 xl:grid-cols-[1.5fr_1fr]">
        <Card className="min-w-0">
          <CardHeader>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CardTitle>LighthouseSponsor</CardTitle>
              <Explorer address={config.deployments.lighthouseSponsor} />
            </div>
            <CardDescription>Custom policy · native activation unverified</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid gap-2 sm:grid-cols-2">
              <Metric label="Locked" value={phrs(custom?.locked)} />
              <Metric label="Pending withdrawal" value={phrs(custom?.pending)} />
              <Metric label="Committed to grants" value={phrs(custom?.committed)} />
              <Metric label="Uncommitted vault balance" value={phrs(custom?.uncommitted)} />
              <Metric label="Cumulative fee reservations" value={phrs(custom?.reserved)} />
              <Metric label="Gas price ceiling" value={gwei(custom?.priceCap)} />
            </dl>
            <p className="text-xs text-muted-foreground">
              Policy {custom?.paused == null ? "status unavailable" : custom.paused ? "paused" : "unpaused"}.
              Each accepted request reserves the gas limit multiplied by the maximum fee per gas. Actual fees appear only with receipts.
            </p>
          </CardContent>
        </Card>
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle>Estimate a fee</CardTitle>
            <CardDescription>Current price quote · {gwei(data?.price)}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <label className="block space-y-2 text-xs">
              <span>Expected gas units</span>
              <Input inputMode="numeric" value={gas} placeholder="Enter gas units" onChange={e => setGas(e.target.value)} />
            </label>
            <output className="block break-all font-mono text-lg text-primary">{estimate}</output>
            <p className="text-xs text-muted-foreground">Gas units × RPC gas price. This estimate does not reserve funds or predict sponsor approval.</p>
            <div className="flex gap-2 rounded-xl border p-3 text-xs text-muted-foreground">
              <Lock className="size-4 shrink-0" />
              <p>Only sponsor administrators manage funds. Deposits, allocations, releases and withdrawals are disabled here. Committed funds must stay locked.</p>
            </div>
          </CardContent>
        </Card>
      </div>
      <ReceiptHistory history={history} />
    </div>
  );
}
