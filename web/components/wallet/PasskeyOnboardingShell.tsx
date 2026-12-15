"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  CheckCircle2,
  Fingerprint,
  KeyRound,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck
} from "lucide-react";
import { LighthouseLogo, PasskeyBeaconEmblem } from "@/components/brand/LighthouseLogo";
import { ThemeSwitcher } from "@/components/layout/ThemeSwitcher";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatusBadge } from "@/components/ui/status-badge";
import { LIGHTHOUSE_WEB_CONFIG, hasCustomLighthouseDeployment } from "@/config/lighthouse";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { usePasskeyCapabilities } from "@/hooks/usePasskeyCapabilities";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";

export function PasskeyOnboardingShell() {
  const router = useRouter();
  const caps = usePasskeyCapabilities();
  const { watchedAddress, saveWatchedAddress } = useWatchedWallet();
  const { data: network } = useNetworkStatus(watchedAddress);

  const [activePanel, setActivePanel] = useState<"none" | "create" | "signin" | "inspect">("none");
  const [addressInput, setAddressInput] = useState(watchedAddress ?? "");
  const [addressError, setAddressError] = useState<string | null>(null);

  const customDeployed = hasCustomLighthouseDeployment();

  function handleInspectSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = saveWatchedAddress(addressInput);
    if (!res.ok) {
      setAddressError(res.error ?? "Invalid wallet address");
      return;
    }
    setAddressError(null);
    router.push("/dashboard");
  }

  return (
    <div className="min-h-screen bg-background text-foreground lighthouse-beacon-surface">
      {/* Top Bar */}
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <LighthouseLogo showTagline />
        <div className="flex items-center gap-2 sm:gap-3">
          <Badge variant="outline" className="hidden sm:inline-flex">
            Pharos Atlantic · {LIGHTHOUSE_WEB_CONFIG.network.chainId}
          </Badge>
          <ThemeSwitcher />
          <Button asChild variant="outline" size="sm">
            <Link href="/dashboard">
              Open App
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </div>
      </header>

      {/* Main Onboarding Shell */}
      <main className="mx-auto grid max-w-6xl gap-6 px-4 pb-16 pt-4 sm:px-6 lg:grid-cols-12 lg:items-center lg:pt-10">
        {/* Centered / Left Midnight Passkey Card (Inspired by Reference 2) */}
        <div className="lg:col-span-7">
          <Card className="overflow-hidden border-border/90 bg-gradient-to-b from-slate-950 via-[#091834] to-[#061124] text-slate-100 shadow-beacon dark:from-[#0A1833] dark:via-[#071328] dark:to-[#040B18]">
            <CardContent className="flex flex-col items-center px-6 py-10 text-center sm:px-10 sm:py-12">
              <PasskeyBeaconEmblem className="mb-4" />

              <Badge className="mb-3 border-cyan-400/30 bg-cyan-400/10 text-cyan-200">
                P-256 Hardware Passkey + Unified GasKeys
              </Badge>

              <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                {LIGHTHOUSE_WEB_CONFIG.appName}
              </h1>
              <p className="mt-2 max-w-md text-sm text-slate-300">
                {LIGHTHOUSE_WEB_CONFIG.tagline} Non-custodial smart accounts verified natively by
                Pharos EIP-7951 (`0x100`) and atomic agent GasKey policies.
              </p>

              {/* Action Pills */}
              <div className="mt-8 flex w-full max-w-sm flex-col gap-3">
                <Button
                  type="button"
                  variant="pill"
                  size="pill"
                  onClick={() => setActivePanel(activePanel === "create" ? "none" : "create")}
                  className="w-full bg-white text-slate-950 hover:bg-slate-100"
                >
                  <Fingerprint className="h-4 w-4" />
                  Create Passkey Wallet
                </Button>

                <Button
                  type="button"
                  variant="pill"
                  size="pill"
                  onClick={() => setActivePanel(activePanel === "signin" ? "none" : "signin")}
                  className="w-full border border-cyan-400/35 bg-cyan-400/15 text-cyan-100 hover:bg-cyan-400/25"
                >
                  <KeyRound className="h-4 w-4" />
                  Sign in with Passkey
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="pill"
                  onClick={() => setActivePanel(activePanel === "inspect" ? "none" : "inspect")}
                  className="w-full rounded-full border border-white/15 text-slate-200 hover:bg-white/10 hover:text-white"
                >
                  <Search className="h-4 w-4" />
                  Inspect Existing Wallet
                </Button>
              </div>

              {/* Contextual Interactive Panel */}
              {activePanel === "create" && (
                <div className="mt-6 w-full max-w-md rounded-2xl border border-cyan-400/30 bg-slate-950/75 p-4 text-left text-xs text-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">Part 08 Onboarding Preview</span>
                    <StatusBadge status="BLOCKED" />
                  </div>
                  <p className="mt-2 text-slate-300">
                    WebAuthn `navigator.credentials.create()` ceremony, CREATE2 counterfactual address
                    derivation, and relayer wallet deployment activate in Part 08 once an
                    independently funded `LighthouseWalletFactory` deployment is configured.
                  </p>
                </div>
              )}

              {activePanel === "signin" && (
                <div className="mt-6 w-full max-w-md rounded-2xl border border-cyan-400/30 bg-slate-950/75 p-4 text-left text-xs text-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">Passkey Assertion Sign-In</span>
                    <StatusBadge status="NOT RUN" />
                  </div>
                  <p className="mt-2 text-slate-300">
                    Passkey challenge signing (`WebAuthnVerifier.sol` via EIP-7951 precompile `0x100`)
                    will bind directly to your browser credential in Part 08 without server-side
                    session databases.
                  </p>
                </div>
              )}

              {activePanel === "inspect" && (
                <form
                  onSubmit={handleInspectSubmit}
                  className="mt-6 w-full max-w-md space-y-3 rounded-2xl border border-cyan-400/30 bg-slate-950/75 p-4 text-left"
                >
                  <label
                    htmlFor="inspect-wallet-input"
                    className="block text-xs font-medium text-slate-200"
                  >
                    Public Wallet Address (Read-Only)
                  </label>
                  <Input
                    id="inspect-wallet-input"
                    value={addressInput}
                    onChange={(e) => setAddressInput(e.target.value)}
                    placeholder="0x..."
                    className="border-slate-700 bg-slate-900/90 font-mono text-xs text-white placeholder:text-slate-500"
                  />
                  {addressError && <p className="text-xs text-rose-400">{addressError}</p>}
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-400">
                      Stored locally in browser only; no private keys.
                    </span>
                    <Button type="submit" size="sm" variant="pill">
                      Inspect on Dashboard
                    </Button>
                  </div>
                </form>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Readiness & Environment Inspection Column */}
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardContent className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">
                  Passkey & Environment Readiness
                </h2>
                <StatusBadge
                  status={
                    caps.isSecureContext && caps.webAuthnSupported
                      ? "LOCAL PASS"
                      : "BLOCKED"
                  }
                />
              </div>

              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <Lock className="h-3.5 w-3.5 text-primary" />
                    Secure Context (`HTTPS` / `localhost`)
                  </span>
                  <span className="font-mono font-medium text-foreground">
                    {caps.checked ? (caps.isSecureContext ? "Verified" : "Insecure") : "Checking..."}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <Fingerprint className="h-3.5 w-3.5 text-primary" />
                    WebAuthn API (`PublicKeyCredential`)
                  </span>
                  <span className="font-mono font-medium text-foreground">
                    {caps.checked
                      ? caps.webAuthnSupported
                        ? "Supported"
                        : "Unsupported"
                      : "Checking..."}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <CheckCircle2 className="h-3.5 w-3.5 text-primary" />
                    Platform Authenticator
                  </span>
                  <span className="font-mono font-medium text-foreground">
                    {caps.platformAuthenticatorAvailable === null
                      ? "Unknown"
                      : caps.platformAuthenticatorAvailable
                        ? "Available"
                        : "Cross-Device"}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                    P-256 Precompile (`0x0100`)
                  </span>
                  <StatusBadge status="ATLANTIC CONFIRMED — read-only" />
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                    Wallet Factory Deployment
                  </span>
                  <StatusBadge status={customDeployed ? "ATLANTIC CONFIRMED — read-only" : "BLOCKED"} />
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5 text-xs text-muted-foreground">
                <p className="font-medium text-foreground">Stateless & Non-Custodial by Design</p>
                <p className="mt-1">
                  Zero server database. Reads canonical state from{" "}
                  <span className="font-mono text-foreground">
                    {network?.blockNumber ? `Block #${network.blockNumber}` : "Pharos Atlantic RPC"}
                  </span>{" "}
                  and surfaces committed local/Atlantic evidence transparently.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <Button asChild variant="default" size="sm">
                  <Link href="/dashboard">Wallet Dashboard</Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href="/security-lab">Security Lab</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
