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
  ShieldCheck,
  Upload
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
import { usePasskeyWallet } from "@/hooks/usePasskeyWallet";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";
import {
  authenticateBrowserPasskey,
  formatWebAuthnError,
  registerBrowserPasskey
} from "@/lib/lighthouse/webauthnClient";

export function PasskeyOnboardingShell() {
  const router = useRouter();
  const caps = usePasskeyCapabilities();
  const { watchedAddress, saveWatchedAddress } = useWatchedWallet();
  const { data: network } = useNetworkStatus(watchedAddress);
  const {
    metadata,
    chainState,
    setAndSaveMetadata,
    unlockSession,
    importMetadata
  } = usePasskeyWallet();

  const [activePanel, setActivePanel] = useState<"none" | "create" | "signin" | "inspect">("none");
  const [labelInput, setLabelInput] = useState("Lighthouse Owner");
  const [addressInput, setAddressInput] = useState(watchedAddress ?? "");
  const [importText, setImportText] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const customDeployed = hasCustomLighthouseDeployment();

  async function handleCreatePasskeyWallet(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setStatusMessage(null);
    setActivePanel("create");
    try {
      const reg = await registerBrowserPasskey({ label: labelInput });
      const newMeta = {
        version: 1 as const,
        label: labelInput.trim() || "Lighthouse Owner",
        credentialIdHex: reg.credentialIdHex,
        credentialIdBase64Url: reg.credentialIdBase64Url,
        ownerPubKeyX: reg.ownerPubKeyX,
        ownerPubKeyY: reg.ownerPubKeyY,
        walletAddress: null,
        factoryAddress: LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory,
        implementationAddress: null,
        chainId: LIGHTHOUSE_WEB_CONFIG.network.chainId,
        userSalt: reg.userSalt,
        rpId: reg.rpId,
        rpIdHash: reg.rpIdHash,
        allowedOrigin: reg.allowedOrigin,
        deployedOnChain: false,
        createdAt: new Date().toISOString()
      };
      const saved = setAndSaveMetadata(newMeta);
      if (!saved.ok) {
        setStatusMessage({ ok: false, text: saved.error ?? "Failed storing metadata." });
      } else {
        setStatusMessage({
          ok: true,
          text: customDeployed
            ? "Passkey registered and public coordinates stored locally. Deriving smart wallet address..."
            : "Passkey registered in browser and P-256 public key saved locally. WALLET NOT DEPLOYED: configure NEXT_PUBLIC_LIGHTHOUSE_WALLET_FACTORY when deployed to Atlantic."
        });
      }
    } catch (err) {
      setStatusMessage({ ok: false, text: formatWebAuthnError(err) });
    } finally {
      setBusy(false);
    }
  }

  async function handleSignInWithPasskey() {
    setBusy(true);
    setStatusMessage(null);
    setActivePanel("signin");
    try {
      if (!metadata) {
        await authenticateBrowserPasskey();
        setStatusMessage({
          ok: false,
          text: "Browser credential verified, but no Lighthouse wallet metadata is stored locally. Import wallet metadata or register a new passkey."
        });
        return;
      }
      await authenticateBrowserPasskey({
        credentialIdHex: metadata.credentialIdHex,
        rpId: metadata.rpId
      });
      unlockSession();
      setStatusMessage({
        ok: true,
        text: "Passkey assertion verified locally (UI unlocked). Redirecting to dashboard..."
      });
      router.push("/dashboard");
    } catch (err) {
      setStatusMessage({ ok: false, text: formatWebAuthnError(err) });
    } finally {
      setBusy(false);
    }
  }

  function handleInspectSubmit(e: React.FormEvent) {
    e.preventDefault();
    const res = saveWatchedAddress(addressInput);
    if (!res.ok) {
      setStatusMessage({ ok: false, text: res.error ?? "Invalid wallet address" });
      return;
    }
    setStatusMessage(null);
    router.push("/dashboard");
  }

  function handleImportMetadata(e: React.FormEvent) {
    e.preventDefault();
    const res = importMetadata(importText);
    if (!res.ok) {
      setStatusMessage({ ok: false, text: res.error ?? "Failed importing metadata JSON." });
      return;
    }
    setStatusMessage({
      ok: true,
      text: "Imported non-secret wallet metadata. Click Sign in with Passkey to verify your device credential."
    });
    setImportText("");
  }

  return (
    <div className="min-h-screen bg-background text-foreground lighthouse-beacon-surface">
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

      <main className="mx-auto grid max-w-6xl gap-6 px-4 pb-16 pt-4 sm:px-6 lg:grid-cols-12 lg:items-center lg:pt-8">
        {/* Left/Center Hero Passkey Card */}
        <div className="lg:col-span-7">
          <Card className="overflow-hidden border-border/90 bg-gradient-to-b from-slate-950 via-[#091834] to-[#061124] text-slate-100 shadow-beacon dark:from-[#0A1833] dark:via-[#071328] dark:to-[#040B18]">
            <CardContent className="flex flex-col items-center px-6 py-9 text-center sm:px-10 sm:py-11">
              <PasskeyBeaconEmblem className="mb-3" />

              <Badge className="mb-3 border-cyan-400/30 bg-cyan-400/10 text-cyan-200">
                Real Browser WebAuthn ES256 (P-256)
              </Badge>

              <h1 className="text-2xl font-semibold tracking-tight text-white sm:text-3xl">
                {LIGHTHOUSE_WEB_CONFIG.appName}
              </h1>
              <p className="mt-2 max-w-md text-sm text-slate-300">
                {LIGHTHOUSE_WEB_CONFIG.tagline} Non-custodial smart accounts verified natively by
                Pharos EIP-7951 (`0x100`) and unified agent GasKeys.
              </p>

              {/* Action Pills */}
              <div className="mt-7 flex w-full max-w-sm flex-col gap-3">
                <Button
                  type="button"
                  variant="pill"
                  size="pill"
                  disabled={busy}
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
                  disabled={busy}
                  onClick={handleSignInWithPasskey}
                  className="w-full border border-cyan-400/35 bg-cyan-400/15 text-cyan-100 hover:bg-cyan-400/25"
                >
                  <KeyRound className="h-4 w-4" />
                  {busy && activePanel === "signin" ? "Waiting for Passkey..." : "Sign in with Passkey"}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="pill"
                  onClick={() => setActivePanel(activePanel === "inspect" ? "none" : "inspect")}
                  className="w-full rounded-full border border-white/15 text-slate-200 hover:bg-white/10 hover:text-white"
                >
                  <Search className="h-4 w-4" />
                  Watch Address or Import Metadata
                </Button>
              </div>

              {statusMessage && (
                <div
                  role="status"
                  className={`mt-5 w-full max-w-md rounded-2xl border p-3.5 text-left text-xs ${
                    statusMessage.ok
                      ? "border-emerald-400/40 bg-emerald-950/60 text-emerald-100"
                      : "border-rose-400/40 bg-rose-950/60 text-rose-100"
                  }`}
                >
                  {statusMessage.text}
                </div>
              )}

              {/* Create Passkey Panel */}
              {activePanel === "create" && (
                <form
                  onSubmit={handleCreatePasskeyWallet}
                  className="mt-5 w-full max-w-md space-y-3 rounded-2xl border border-cyan-400/30 bg-slate-950/80 p-4 text-left text-xs text-slate-200"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">Register Hardware / Browser Passkey</span>
                    <StatusBadge
                      status={caps.isSecureContext && caps.webAuthnSupported ? "LOCAL PASS" : "BLOCKED"}
                    />
                  </div>
                  <label htmlFor="passkey-label-input" className="block text-slate-300">
                    Wallet Label (Public Metadata Only)
                  </label>
                  <Input
                    id="passkey-label-input"
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    placeholder="Lighthouse Owner"
                    className="border-slate-700 bg-slate-900 text-white placeholder:text-slate-500"
                  />
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-slate-400">
                      RP ID: <span className="font-mono">{typeof window !== "undefined" ? window.location.hostname : "localhost"}</span>
                    </span>
                    <Button type="submit" size="sm" variant="pill" disabled={busy}>
                      {busy ? "Creating..." : "Register P-256 Passkey"}
                    </Button>
                  </div>
                </form>
              )}

              {/* Registered Metadata Summary */}
              {metadata && (
                <div className="mt-5 w-full max-w-md space-y-2 rounded-2xl border border-cyan-400/30 bg-slate-950/80 p-4 text-left text-xs text-slate-200">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-white">{metadata.label}</span>
                    <StatusBadge
                      status={
                        chainState?.wallet.deployed
                          ? "ATLANTIC CONFIRMED — read-only"
                          : "BLOCKED"
                      }
                    />
                  </div>
                  <div className="space-y-1 font-mono text-[11px] text-slate-300">
                    <p>
                      Status:{" "}
                      <span className="text-cyan-300">
                        {chainState?.wallet.deployed
                          ? "DEPLOYED ON ATLANTIC"
                          : "WALLET NOT DEPLOYED"}
                      </span>
                    </p>
                    <p className="truncate">Wallet: {metadata.walletAddress ?? "Requires deployed factory"}</p>
                    <p className="truncate">Qx: {metadata.ownerPubKeyX}</p>
                    <p className="truncate">Qy: {metadata.ownerPubKeyY}</p>
                  </div>
                  <div className="flex justify-end gap-2 pt-1">
                    <Button asChild size="sm" variant="pill">
                      <Link href="/wallet">Open Passkey Wallet</Link>
                    </Button>
                  </div>
                </div>
              )}

              {/* Watch / Import Metadata Panel */}
              {activePanel === "inspect" && (
                <div className="mt-5 w-full max-w-md space-y-4 rounded-2xl border border-cyan-400/30 bg-slate-950/80 p-4 text-left text-xs">
                  <form onSubmit={handleInspectSubmit} className="space-y-2.5">
                    <label htmlFor="inspect-wallet-input" className="block font-medium text-slate-200">
                      Watch Public Address (Read-Only)
                    </label>
                    <Input
                      id="inspect-wallet-input"
                      value={addressInput}
                      onChange={(e) => setAddressInput(e.target.value)}
                      placeholder="0x..."
                      className="border-slate-700 bg-slate-900/90 font-mono text-xs text-white placeholder:text-slate-500"
                    />
                    <div className="flex justify-end">
                      <Button type="submit" size="sm" variant="pill">
                        Inspect on Dashboard
                      </Button>
                    </div>
                  </form>

                  <form onSubmit={handleImportMetadata} className="space-y-2 border-t border-white/10 pt-3">
                    <label htmlFor="import-meta-input" className="block font-medium text-slate-200">
                      Import Exported Public Wallet JSON
                    </label>
                    <textarea
                      id="import-meta-input"
                      rows={3}
                      value={importText}
                      onChange={(e) => setImportText(e.target.value)}
                      placeholder='{"schema":"lighthouse.passkey-wallet-metadata.v1",...}'
                      className="w-full rounded-xl border border-slate-700 bg-slate-900/90 p-2 font-mono text-[11px] text-white placeholder:text-slate-500"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-slate-400">
                        Importing metadata does not import the passkey key.
                      </span>
                      <Button type="submit" size="sm" variant="outline" className="border-white/20 text-white hover:bg-white/10">
                        <Upload className="h-3.5 w-3.5" />
                        Import
                      </Button>
                    </div>
                  </form>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Right Readiness Column */}
        <div className="space-y-4 lg:col-span-5">
          <Card>
            <CardContent className="space-y-4 p-5">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-foreground">
                  Passkey & Relayer Readiness
                </h2>
                <StatusBadge
                  status={caps.isSecureContext && caps.webAuthnSupported ? "LOCAL PASS" : "BLOCKED"}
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
                    WebAuthn API (`ES256`)
                  </span>
                  <span className="font-mono font-medium text-foreground">
                    {caps.checked ? (caps.webAuthnSupported ? "Supported" : "Unsupported") : "Checking..."}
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
                    Factory & Relayer
                  </span>
                  <StatusBadge
                    status={
                      customDeployed && chainState?.relayer.enabled
                        ? "ATLANTIC CONFIRMED — read-only"
                        : "BLOCKED"
                    }
                  />
                </div>
              </div>

              <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5 text-xs text-muted-foreground">
                <p className="font-medium text-foreground">Stateless Metadata & No-Recovery Disclosure</p>
                <p className="mt-1">
                  Public passkey metadata stays in browser storage only (Block{" "}
                  <span className="font-mono text-foreground">
                    {network?.blockNumber ? `#${network.blockNumber}` : "read-only"}
                  </span>
                  ). Passkey private keys stay on your device; social/guardian recovery is not yet
                  supported.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1">
                <Button asChild variant="default" size="sm">
                  <Link href="/dashboard">Wallet Dashboard</Link>
                </Button>
                <Button asChild variant="outline" size="sm">
                  <Link href="/wallet">Passkey Wallet</Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </main>
    </div>
  );
}
