"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  Copy,
  Database,
  Download,
  KeyRound,
  Lock,
  ShieldCheck,
  Trash2,
  Unlock,
  Upload
} from "lucide-react";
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
import { usePasskeyWallet } from "@/hooks/usePasskeyWallet";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";
import {
  authenticateBrowserPasskey,
  formatWebAuthnError
} from "@/lib/lighthouse/webauthnClient";

export function SettingsView() {
  const { watchedAddress, saveWatchedAddress, clearWatchedAddress } = useWatchedWallet();
  const {
    metadata,
    unlocked,
    remainingUnlockSec,
    chainState,
    unlockSession,
    lockSession,
    forgetWallet,
    exportMetadata,
    importMetadata
  } = usePasskeyWallet();
  const caps = usePasskeyCapabilities();

  const [input, setInput] = useState("");
  const [feedback, setFeedback] = useState<{ ok: boolean; msg: string } | null>(null);
  const [exportedPreview, setExportedPreview] = useState<string | null>(null);
  const [importInput, setImportInput] = useState("");
  const [passkeyNotice, setPasskeyNotice] = useState<{ ok: boolean; msg: string } | null>(null);
  const [networkConfigOpen, setNetworkConfigOpen] = useState(false);

  useEffect(() => {
    if (watchedAddress) setInput(watchedAddress);
  }, [watchedAddress]);

  function handleSaveWatched(e: React.FormEvent) {
    e.preventDefault();
    const res = saveWatchedAddress(input);
    if (!res.ok) {
      setFeedback({ ok: false, msg: res.error ?? "Invalid EVM address" });
      return;
    }
    setFeedback({
      ok: true,
      msg: "Public watched wallet address saved to browser localStorage."
    });
  }

  async function handleUnlockWithPasskey() {
    if (!metadata) return;
    setPasskeyNotice(null);
    try {
      await authenticateBrowserPasskey({
        credentialIdHex: metadata.credentialIdHex,
        rpId: metadata.rpId
      });
      unlockSession();
      setPasskeyNotice({ ok: true, msg: "UI unlocked via WebAuthn assertion (local convenience only)." });
    } catch (err) {
      setPasskeyNotice({ ok: false, msg: formatWebAuthnError(err) });
    }
  }

  function handleExportMetadata() {
    const json = exportMetadata();
    if (!json) return;
    setExportedPreview(json);
    try {
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "lighthouse-wallet-metadata.json";
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      // Fallback to preview text copy if downloads are blocked
    }
  }

  function handleImportMetadata(e: React.FormEvent) {
    e.preventDefault();
    const res = importMetadata(importInput);
    if (!res.ok) {
      setPasskeyNotice({ ok: false, msg: res.error ?? "Failed importing metadata." });
      return;
    }
    setImportInput("");
    setPasskeyNotice({ ok: true, msg: "Wallet metadata imported into localStorage." });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Appearance, Passkey Session & Metadata Backup */}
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
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Passkey Session, Backup & Recovery</CardTitle>
              <CardDescription>
                Non-secret passkey metadata export/import & UI session lock
              </CardDescription>
            </div>
            {metadata && (
              <span className="inline-flex items-center gap-1 rounded-full border border-border px-2.5 py-0.5 text-[11px] font-medium">
                {unlocked ? (
                  <>
                    <Unlock className="h-3 w-3 text-emerald-500" />
                    Unlocked ({Math.ceil(remainingUnlockSec / 60)}m)
                  </>
                ) : (
                  <>
                    <Lock className="h-3 w-3 text-amber-500" />
                    Locked
                  </>
                )}
              </span>
            )}
          </CardHeader>
          <CardContent className="space-y-4 text-xs">
            {metadata ? (
              <>
                <div className="space-y-1.5 rounded-xl border border-border/70 bg-muted/35 p-3.5 font-mono text-[11px]">
                  <p className="font-sans text-xs font-semibold text-foreground">{metadata.label}</p>
                  <p className="break-all text-muted-foreground">
                    Wallet: {metadata.walletAddress ?? "WALLET NOT DEPLOYED"}
                  </p>
                  <details className="space-y-2 break-all text-muted-foreground">
                    <summary className="cursor-pointer py-1 font-sans text-xs font-medium text-primary">Passkey details</summary>
                    <p>Credential ID: {metadata.credentialIdHex}</p>
                    <p>Qx: {metadata.ownerPubKeyX}</p>
                    <p>Qy: {metadata.ownerPubKeyY}</p>
                    <p>RP ID: {metadata.rpId} · Origin: {metadata.allowedOrigin}</p>
                  </details>
                </div>

                <div className="flex flex-wrap gap-2">
                  {unlocked ? (
                    <Button type="button" variant="outline" size="sm" onClick={lockSession}>
                      <Lock className="h-3.5 w-3.5" />
                      Lock Wallet UI
                    </Button>
                  ) : (
                    <Button type="button" variant="default" size="sm" onClick={handleUnlockWithPasskey}>
                      <Unlock className="h-3.5 w-3.5" />
                      Unlock with Passkey
                    </Button>
                  )}
                  <Button type="button" variant="outline" size="sm" onClick={handleExportMetadata}>
                    <Download className="h-3.5 w-3.5" />
                    Export Metadata JSON
                  </Button>
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    onClick={() => {
                      if (!window.confirm("Remove this wallet from this browser? You’ll need your exported wallet file and your passkey to open it again.")) return;
                      forgetWallet();
                      setExportedPreview(null);
                      setPasskeyNotice({ ok: true, msg: "Cleared local passkey metadata." });
                    }}
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    Forget Local Wallet
                  </Button>
                </div>

                {exportedPreview && (
                  <div className="space-y-2 rounded-xl border border-border bg-muted/40 p-3">
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-foreground">Exported Non-Secret Metadata</span>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => navigator.clipboard?.writeText(exportedPreview)}
                      >
                        <Copy className="h-3.5 w-3.5" />
                        Copy
                      </Button>
                    </div>
                    <pre className="max-h-40 overflow-auto font-mono text-[10px] text-muted-foreground">
                      {exportedPreview}
                    </pre>
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-border p-4 text-center">
                <p className="text-foreground">No passkey wallet registered in this browser.</p>
                <Button asChild size="sm" variant="outline" className="mt-3">
                  <Link href="/">Register Passkey on Onboarding</Link>
                </Button>
              </div>
            )}

            <form onSubmit={handleImportMetadata} className="space-y-2 border-t border-border/70 pt-3">
              <label htmlFor="settings-import-meta" className="block font-medium text-foreground">
                Import Public Wallet Metadata JSON
              </label>
              <textarea
                id="settings-import-meta"
                rows={2}
                value={importInput}
                onChange={(e) => setImportInput(e.target.value)}
                placeholder='{"schema":"lighthouse.passkey-wallet-metadata.v1",...}'
                className="w-full rounded-xl border border-input bg-background/80 p-2 font-mono text-[11px]"
              />
              <Button type="submit" variant="secondary" size="sm">
                <Upload className="h-3.5 w-3.5" />
                Import Metadata
              </Button>
            </form>

            {passkeyNotice && (
              <p
                className={
                  passkeyNotice.ok
                    ? "text-emerald-600 dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }
              >
                {passkeyNotice.msg}
              </p>
            )}

            <div className="rounded-xl border border-amber-500/25 bg-amber-500/10 p-3 text-[11px] text-amber-800 dark:text-amber-200">
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                <span>
                  Exporting wallet metadata preserves public key coordinates and salt ONLY — it does
                  NOT back up your hardware/platform passkey private key. Full passkey recovery and
                  owner key rotation are not yet supported in this MVP.
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Watched Public Address (Read-Only Fallback)</CardTitle>
              <KeyRound className="h-4 w-4 text-primary" />
            </div>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSaveWatched} className="space-y-3 text-xs">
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
      </div>

      {/* Right: Centralized Config, Relayer & Capabilities */}
      <div className="space-y-6 lg:col-span-6">
        <Card>
          <CardHeader className="p-0">
            <button
              type="button"
              aria-expanded={networkConfigOpen}
              aria-controls="network-contracts-relayer-panel"
              onClick={() => setNetworkConfigOpen((open) => !open)}
              className="flex w-full items-center justify-between gap-3 rounded-xl p-6 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
            >
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
                  <CardTitle>Network, Contracts & Relayer Configuration</CardTitle>
                </div>
                <CardDescription className="mt-1">
                  {networkConfigOpen
                    ? "Open a contract address in the Atlantic explorer."
                    : `${LIGHTHOUSE_WEB_CONFIG.network.name} (${LIGHTHOUSE_WEB_CONFIG.network.chainId}) · Expand to inspect contracts & relayer`}
                </CardDescription>
              </div>
              <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-border/70 bg-muted/40 px-2.5 py-1 text-[11px] font-medium text-muted-foreground">
                {networkConfigOpen ? "Hide" : "Show"}
                <ChevronDown
                  className={`h-3.5 w-3.5 transition-transform duration-200 ${networkConfigOpen ? "rotate-180" : ""}`}
                />
              </span>
            </button>
          </CardHeader>
          {networkConfigOpen && (
            <CardContent
              id="network-contracts-relayer-panel"
              className="space-y-2 border-t border-border/60 pt-4 text-xs"
            >
              {[
                ["Network", `${LIGHTHOUSE_WEB_CONFIG.network.name} (${LIGHTHOUSE_WEB_CONFIG.network.chainId})`],
                ["P-256 Precompile", LIGHTHOUSE_WEB_CONFIG.protocol.p256Precompile],
                ["SponsorRegistry", LIGHTHOUSE_WEB_CONFIG.protocol.sponsorRegistry],
                ["WebAuthnVerifier", LIGHTHOUSE_WEB_CONFIG.deployments.webAuthnVerifier ?? "Not Deployed"],
                ["WalletFactory", LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory ?? "Not Deployed"],
                ["Wallet implementation", chainState?.factory.implementationAddress ?? "Unavailable"],
                ["GasKeyRegistry", LIGHTHOUSE_WEB_CONFIG.deployments.gasKeyRegistry ?? "Not Deployed"],
                ["LighthouseSponsor", LIGHTHOUSE_WEB_CONFIG.deployments.lighthouseSponsor ?? "Not Deployed"],
                [
                  "Relayer Enabled",
                  chainState?.relayer
                    ? `${String(chainState.relayer.enabled)} (${chainState.relayer.feePayerMode})`
                    : "false (disabled by default)"
                ]
              ].map(([label, value]) => (
                <div
                  key={label}
                  className="flex flex-col justify-between gap-1 rounded-xl border border-border/70 bg-muted/30 px-3.5 py-2 sm:flex-row sm:items-center"
                >
                  <span className="text-muted-foreground">{label}</span>
                  {/^0x[0-9a-f]{40}$/i.test(value) ? (
                    <a
                      className="break-all font-mono text-[11px] text-primary hover:underline"
                      href={`${LIGHTHOUSE_WEB_CONFIG.network.explorerUrl}/address/${value}`}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {value}
                    </a>
                  ) : <span className="break-all font-mono text-[11px]">{value}</span>}
                </div>
              ))}
            </CardContent>
          )}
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
              Every on-chain owner transfer requires a fresh operation-bound EIP-712 passkey
              signature verified by WebAuthnVerifier (`0x100`). UI lock/unlock never authorizes
              blockchain transactions.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
