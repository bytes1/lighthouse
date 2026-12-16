"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Bot,
  CheckCircle2,
  ChevronDown,
  Fingerprint,
  Fuel,
  KeyRound,
  Lock,
  Search,
  ShieldAlert,
  ShieldCheck,
  Upload
} from "lucide-react";
import { LighthouseLogo } from "@/components/brand/LighthouseLogo";
import { ThemeSwitcher } from "@/components/layout/ThemeSwitcher";
import { BeaconScene } from "@/components/brand/BeaconScene";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ContractCodeBadge, StatusBadge } from "@/components/ui/status-badge";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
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

  const factoryConfigured = Boolean(LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory);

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
          text: factoryConfigured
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
    <div className="min-h-screen overflow-x-clip bg-background text-foreground lighthouse-beacon-surface">
      <header className="border-b border-border/50 bg-background/60 backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-2 px-4 py-4 sm:px-8 lg:px-14">
          <LighthouseLogo showTagline className="[&_span:first-child]:text-lg [&_svg]:h-10 [&_svg]:w-10" />
          <div className="flex items-center gap-2.5 sm:gap-4">
            <div className="hidden items-center gap-2 rounded-full border border-border/80 bg-card/75 px-3 py-1.5 font-mono text-[11px] text-muted-foreground backdrop-blur-sm md:inline-flex">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  network?.rpcReachable ? "beacon-dot bg-emerald-500" : "bg-amber-500"
                }`}
              />
              <span>Atlantic {LIGHTHOUSE_WEB_CONFIG.network.chainId}</span>
            </div>
            <ThemeSwitcher className="max-sm:[&_button]:px-1.5" />
            <Button asChild variant="outline" className="rounded-full max-sm:px-2.5">
              <Link href="/dashboard" aria-label="Open App">
                <span className="hidden sm:inline">Open App</span>
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          </div>
        </div>
      </header>

      <main>
        <section className="relative mx-auto flex min-h-[min(74svh,760px)] max-w-[1480px] flex-col justify-center overflow-x-clip">
          <div className="mx-auto w-full max-w-7xl px-5 pt-8 sm:px-8 min-[900px]:py-16 lg:px-14">
            <div className="beacon-intro relative z-10 mx-auto max-w-lg min-[900px]:mx-0">
              <p className="inline-flex items-center gap-2 rounded-full border border-primary/25 bg-primary/10 px-3.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-[0.14em] text-primary backdrop-blur-sm">
                <span className="beacon-dot h-1.5 w-1.5 rounded-full bg-primary" />
                Pharos Atlantic Testnet
              </p>
              <h1 className="mt-6 text-[clamp(2.6rem,6.1vw,5.25rem)] font-semibold leading-[1.03] tracking-[-.065em]">
                Your wallet.<br />
                <span className="bg-gradient-to-r from-cyan-700 via-sky-600 to-blue-600 bg-clip-text text-transparent dark:from-cyan-200 dark:via-sky-300 dark:to-blue-400">Your passkey.</span>
              </h1>
              <p className="mt-6 max-w-[27rem] text-base leading-relaxed text-muted-foreground sm:text-lg">
                Manage your Pharos wallet with your fingerprint, face or device PIN. No seed phrase required.
              </p>
              <div className="mt-8 flex max-w-md flex-wrap gap-3 max-sm:flex-col">
                <Button
                  type="button"
                  variant="pill"
                  size="pill"
                  disabled={busy}
                  onClick={() => setActivePanel(activePanel === "create" ? "none" : "create")}
                  className="h-12 px-5 shadow-[0_6px_30px_rgba(34,211,238,.25)]"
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
                  className="h-12 border border-border/80 bg-card/85 bg-none px-5 text-foreground shadow-sm backdrop-blur-md hover:border-primary/45 hover:bg-accent/80 hover:shadow-none"
                >
                  <KeyRound className="h-4 w-4 text-primary" />
                  {busy && activePanel === "signin" ? "Waiting for Passkey..." : "Sign in with Passkey"}
                </Button>

                <Button
                  type="button"
                  variant="ghost"
                  size="pill"
                  onClick={() => setActivePanel(activePanel === "inspect" ? "none" : "inspect")}
                  className="px-1.5 text-muted-foreground hover:bg-transparent hover:text-primary"
                >
                  <Search className="h-4 w-4" />
                  Watch Address or Import Metadata
                </Button>
              </div>

              <p className="mt-3 text-xs leading-5 text-muted-foreground">
                {(!factoryConfigured || !chainState?.relayer.enabled || !chainState.relayer.configured) && "Wallet deployment unavailable. "}
                Social and guardian recovery unavailable.
              </p>

              {statusMessage && (
                <div
                  role="status"
                  className={`mt-5 w-full max-w-md rounded-2xl border p-3.5 text-left text-xs backdrop-blur-md ${
                    statusMessage.ok
                      ? "border-emerald-500/35 bg-emerald-500/12 text-emerald-900 dark:bg-emerald-950/70 dark:text-emerald-100"
                      : "border-rose-500/35 bg-rose-500/12 text-rose-900 dark:bg-rose-950/70 dark:text-rose-100"
                  }`}
                >
                  {statusMessage.text}
                </div>
              )}

              {/* Create Passkey Panel */}
              {activePanel === "create" && (
                <form
                  onSubmit={handleCreatePasskeyWallet}
                  className="lighthouse-glass-panel mt-5 w-full max-w-md space-y-3 border-primary/30 p-4 text-left text-xs"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">Register Hardware / Browser Passkey</span>
                    <StatusBadge
                      status={caps.isSecureContext && caps.webAuthnSupported ? "LOCAL PASS" : "BLOCKED"}
                    />
                  </div>
                  <label htmlFor="passkey-label-input" className="block text-muted-foreground">
                    Wallet Label (Public Metadata Only)
                  </label>
                  <Input
                    id="passkey-label-input"
                    value={labelInput}
                    onChange={(e) => setLabelInput(e.target.value)}
                    placeholder="Lighthouse Owner"
                  />
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-[11px] text-muted-foreground">
                      RP ID: <span className="font-mono text-foreground">{typeof window !== "undefined" ? window.location.hostname : "localhost"}</span>
                    </span>
                    <Button type="submit" size="sm" variant="pill" disabled={busy}>
                      {busy ? "Creating..." : "Register P-256 Passkey"}
                    </Button>
                  </div>
                </form>
              )}

              {/* Registered Metadata Summary */}
              {metadata && (
                <div className="lighthouse-glass-panel mt-5 w-full max-w-md space-y-2.5 border-primary/30 p-4 text-left text-xs">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold text-foreground">{metadata.label}</span>
                    <StatusBadge
                      status={
                        chainState?.wallet.deployed
                          ? "ATLANTIC CONFIRMED — read-only"
                          : "BLOCKED"
                      }
                    />
                  </div>
                  <div className="space-y-1 font-mono text-[11px] text-muted-foreground">
                    <p>
                      Status:{" "}
                      <span className="font-semibold text-primary">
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
                <div className="lighthouse-glass-panel mt-5 w-full max-w-md space-y-4 border-primary/30 p-4 text-left text-xs">
                  <form onSubmit={handleInspectSubmit} className="space-y-2.5">
                    <label htmlFor="inspect-wallet-input" className="block font-medium text-foreground">
                      Watch Public Address (Read-Only)
                    </label>
                    <Input
                      id="inspect-wallet-input"
                      value={addressInput}
                      onChange={(e) => setAddressInput(e.target.value)}
                      placeholder="0x..."
                      className="font-mono text-xs"
                    />
                    <div className="flex justify-end">
                      <Button type="submit" size="sm" variant="pill">
                        Inspect on Dashboard
                      </Button>
                    </div>
                  </form>

                  <form onSubmit={handleImportMetadata} className="space-y-2 border-t border-border/70 pt-3">
                    <label htmlFor="import-meta-input" className="block font-medium text-foreground">
                      Import Exported Public Wallet JSON
                    </label>
                    <textarea
                      id="import-meta-input"
                      rows={3}
                      value={importText}
                      onChange={(e) => setImportText(e.target.value)}
                      placeholder='{"schema":"lighthouse.passkey-wallet-metadata.v1",...}'
                      className="w-full rounded-xl border border-input bg-background/85 p-2.5 font-mono text-[11px] text-foreground placeholder:text-muted-foreground transition-[border-color,box-shadow] focus-visible:border-primary/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/25"
                    />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-muted-foreground">
                        Importing metadata does not import the passkey key.
                      </span>
                      <Button type="submit" size="sm" variant="outline">
                        <Upload className="h-3.5 w-3.5" />
                        Import
                      </Button>
                    </div>
                  </form>
                </div>
              )}
            </div>
          </div>
          <BeaconScene />
        </section>

        {/* Three-Pillar Architecture Strip */}
        <section
          aria-label="Lighthouse core pillars"
          className="relative z-10 mx-auto max-w-7xl px-5 pb-8 sm:px-8 lg:px-14"
        >
          <div className="grid gap-4 sm:grid-cols-3">
            <Card className="lighthouse-interactive-row">
              <CardContent className="flex items-start gap-3.5 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-primary/25 bg-primary/10 text-primary">
                  <Fingerprint className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-foreground">Passkey Custody (EIP-7951)</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Hardware P-256 biometrics verified natively at Pharos precompile <span className="font-mono text-foreground">0x100</span> without seed phrases.
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card className="lighthouse-interactive-row">
              <CardContent className="flex items-start gap-3.5 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-500/25 bg-sky-500/10 text-sky-600 dark:text-sky-400">
                  <Bot className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-foreground">Scoped Agent GasKeys</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    One secp256k1 key per agent with on-chain token, recipient, swap, per-tx, and lifetime caps.
                  </p>
                </div>
              </CardContent>
            </Card>

            <Card className="lighthouse-interactive-row">
              <CardContent className="flex items-start gap-3.5 p-5">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                  <Fuel className="h-5 w-5" />
                </div>
                <div className="space-y-1">
                  <h2 className="text-sm font-semibold text-foreground">Native 0x53 Sponsorship</h2>
                  <p className="text-xs leading-relaxed text-muted-foreground">
                    Independent sponsor opt-in via <span className="font-mono text-foreground">willPay</span> with zero access to owner funds and instant revocation.
                  </p>
                </div>
              </CardContent>
            </Card>
          </div>
        </section>

        <details className="group relative mx-auto max-w-7xl px-5 pb-12 sm:px-8 lg:px-14">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-2xl border border-border/80 bg-card/75 px-5 py-4 text-sm font-medium text-foreground backdrop-blur-md transition-colors hover:border-primary/40 hover:bg-card [&::-webkit-details-marker]:hidden">
            <span className="flex items-center gap-2.5">
              <ShieldCheck className="h-4 w-4 text-primary" />
              <span>Passkey &amp; relayer readiness</span>
            </span>
            <span className="flex items-center gap-3">
              <span className="hidden font-mono text-xs text-muted-foreground sm:inline">
                Chain ID {LIGHTHOUSE_WEB_CONFIG.network.chainId}
              </span>
              <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
            </span>
          </summary>
          <Card className="mt-3">
            <CardContent className="space-y-4 p-5 pt-5">
              <div className="space-y-2.5 text-xs [&>div]:flex-wrap [&>div]:gap-2">
                <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <Lock className="h-3.5 w-3.5 text-primary" />
                    Secure Context (HTTPS / localhost)
                  </span>
                  <span className="font-mono font-medium text-foreground">
                    {caps.checked ? (caps.isSecureContext ? "Verified" : "Insecure") : "Checking..."}
                  </span>
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <Fingerprint className="h-3.5 w-3.5 text-primary" />
                    WebAuthn API (ES256)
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
                    P-256 Precompile (0x0100)
                  </span>
                  <StatusBadge status="ATLANTIC CONFIRMED — read-only" />
                </div>

                <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2.5">
                  <span className="flex items-center gap-2 text-muted-foreground">
                    <ShieldAlert className="h-3.5 w-3.5 text-amber-500" />
                    Wallet factory
                  </span>
                  <ContractCodeBadge found={network?.contractCode?.walletFactory} />
                </div>
                <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/40 px-3.5 py-2.5">
                  <span className="text-muted-foreground">Owner relayer</span>
                  <StatusBadge status={chainState?.relayer.enabled && chainState.relayer.configured ? "READY" : "BLOCKED"} />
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
        </details>
      </main>
    </div>
  );
}
