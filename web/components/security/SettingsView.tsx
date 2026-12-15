"use client";

import React, { useEffect, useState } from "react";
import { CheckCircle2, Database, KeyRound, ShieldCheck } from "lucide-react";
import { ThemeSwitcher } from "@/components/layout/ThemeSwitcher";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import { usePasskeyCapabilities } from "@/hooks/usePasskeyCapabilities";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";

export function SettingsView() {
  const { watchedAddress, saveWatchedAddress, clearWatchedAddress } = useWatchedWallet();
  const caps = usePasskeyCapabilities();

  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  useEffect(() => {
    if (watchedAddress) setInput(watchedAddress);
  }, [watchedAddress]);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const res = saveWatchedAddress(input);
    if (!res.ok) {
      setFeedback({ ok: false, msg: res.error ?? "Invalid EVM address" });
      return;
    }
    setFeedback({
      ok: true,
      msg: "Public wallet address saved to browser localStorage (`lighthouse.watchedWallet`)."
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Appearance & Watched Wallet */}
      <div className="space-y-6 lg:col-span-6">
        <Card>
          <CardHeader>
            <CardTitle>Appearance & Theme Preference</CardTitle>
            <CardDescription>
              Persistent across reloads via browser storage (`lighthouse-theme`)
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <span className="text-xs text-muted-foreground">Active Color Theme</span>
            <ThemeSwitcher />
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Watched Public Smart Account</CardTitle>
              <KeyRound className="h-4 w-4 text-primary" />
            </div>
            <CardDescription>
              Read-only public address lookup; private keys are never accepted or stored in browser
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSave} className="space-y-3 text-xs">
              <Input
                aria-label="Watched public wallet address"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="0x..."
                className="font-mono"
              />
              {feedback && (
                <p
                  className={
                    feedback.ok
                      ? "text-emerald-600 dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }
                >
                  {feedback.msg}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                <Button type="submit" size="sm">
                  Save Watched Address
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    clearWatchedAddress();
                    setInput("");
                    setFeedback({ ok: true, msg: "Cleared watched wallet address." });
                  }}
                >
                  Clear
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <Database className="h-4 w-4 text-primary" />
              <CardTitle>Database-Free MVP Architecture</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <p className="flex items-center gap-2 text-foreground">
              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
              Zero NeonDB / Prisma / Drizzle dependencies
            </p>
            <p>
              All canonical balances, sponsorship vaults, and contract deployments are read directly
              from Pharos Atlantic (`{LIGHTHOUSE_WEB_CONFIG.network.rpcUrl}`), while public proofs
              come from committed `evidence/` reports.
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Right: Centralized Blockchain Config & Capabilities */}
      <div className="space-y-6 lg:col-span-6">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <CardTitle>Centralized Network & Deployment Registry</CardTitle>
            </div>
            <CardDescription>Source: `web/config/lighthouse.ts` (public addresses only)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            {[
              ["Network", `${LIGHTHOUSE_WEB_CONFIG.network.name} (${LIGHTHOUSE_WEB_CONFIG.network.chainId})`],
              ["P-256 Precompile", LIGHTHOUSE_WEB_CONFIG.protocol.p256Precompile],
              ["SponsorRegistry", LIGHTHOUSE_WEB_CONFIG.protocol.sponsorRegistry],
              ["TargetedSponsor", LIGHTHOUSE_WEB_CONFIG.protocol.targetedSponsor],
              ["WebAuthnVerifier", LIGHTHOUSE_WEB_CONFIG.deployments.webAuthnVerifier ?? "Not Deployed"],
              ["WalletFactory", LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory ?? "Not Deployed"],
              ["GasKeyRegistry", LIGHTHOUSE_WEB_CONFIG.deployments.gasKeyRegistry ?? "Not Deployed"],
              ["LighthouseSponsor", LIGHTHOUSE_WEB_CONFIG.deployments.lighthouseSponsor ?? "Not Deployed"]
            ].map(([label, value]) => (
              <div
                key={label}
                className="flex flex-col justify-between gap-1 rounded-xl border border-border/70 bg-muted/30 px-3.5 py-2 sm:flex-row sm:items-center"
              >
                <span className="text-muted-foreground">{label}</span>
                <span className="break-all font-mono text-[11px] text-foreground">{value}</span>
              </div>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>WebAuthn Capabilities</CardTitle>
              <StatusBadge
                status={caps.isSecureContext && caps.webAuthnSupported ? "LOCAL PASS" : "BLOCKED"}
              />
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-xs">
            <div className="flex justify-between">
              <span className="text-muted-foreground">window.isSecureContext</span>
              <span className="font-mono text-foreground">{String(caps.isSecureContext)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">window.PublicKeyCredential</span>
              <span className="font-mono text-foreground">{String(caps.webAuthnSupported)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">Platform Authenticator</span>
              <span className="font-mono text-foreground">
                {caps.platformAuthenticatorAvailable === null
                  ? "Unknown"
                  : String(caps.platformAuthenticatorAvailable)}
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
