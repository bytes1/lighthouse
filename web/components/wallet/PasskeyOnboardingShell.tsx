"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight, CircleHelp, Eye, Fingerprint, FolderOpen, LoaderCircle, ShieldCheck, Wallet
} from "lucide-react";
import { LighthouseLogo } from "@/components/brand/LighthouseLogo";
import { ThemeSwitcher } from "@/components/layout/ThemeSwitcher";
import { BeaconScene } from "@/components/brand/BeaconScene";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import { usePasskeyCapabilities } from "@/hooks/usePasskeyCapabilities";
import { usePasskeyWallet } from "@/hooks/usePasskeyWallet";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";
import { shortenAddress } from "@/lib/utils";
import { importWalletMetadataJson, loadPasskeyWalletMetadata, type PasskeyWalletMetadata } from "@/lib/lighthouse/walletStore";
import { authenticateBrowserPasskey, registerBrowserPasskey } from "@/lib/lighthouse/webauthnClient";

type Panel = "import" | "watch" | "help";

export function PasskeyOnboardingShell() {
  const router = useRouter();
  const caps = usePasskeyCapabilities();
  const { watchedAddress, saveWatchedAddress } = useWatchedWallet();
  const { metadata, hydrated, unlocked, setAndSaveMetadata, unlockSession } = usePasskeyWallet({ localOnly: true });
  const [panel, setPanel] = useState<Panel | null>(null);
  const [address, setAddress] = useState("");
  const [backup, setBackup] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ready = metadata && unlocked;
  const unsupported = !ready && caps.checked && (!caps.isSecureContext || !caps.webAuthnSupported);
  const blocked = !hydrated || busy || unsupported;

  function show(next: Panel | null) {
    if (busy) return;
    setError("");
    setBackup("");
    setAddress(watchedAddress ?? "");
    setPanel(next);
  }

  function saveNewWallet(wallet: PasskeyWalletMetadata) {
    if (loadPasskeyWalletMetadata()) {
      setError("A wallet is already saved in this browser. Refresh to use it.");
      return false;
    }
    if (!setAndSaveMetadata(wallet).ok) {
      setError("Allow this site to save data in your browser, then try again.");
      return false;
    }
    return true;
  }

  async function enterWallet(imported?: PasskeyWalletMetadata) {
    if (blocked) return;
    if (ready) return router.push("/dashboard");
    setBusy(true);
    setError("");
    try {
      const existing = metadata ?? imported;
      if (existing) {
        if (existing.allowedOrigin !== location.origin || existing.rpId !== location.hostname ||
            existing.chainId !== LIGHTHOUSE_WEB_CONFIG.network.chainId) {
          setError("Open the site where you created this wallet to use its passkey.");
          return;
        }
        const result = await authenticateBrowserPasskey({
          credentialIdHex: existing.credentialIdHex, rpId: existing.rpId
        });
        if (result.credentialIdHex !== existing.credentialIdHex) {
          setError("Choose the passkey that belongs to this wallet.");
          return;
        }
        if (metadata) unlockSession();
        else if (!saveNewWallet(existing)) return;
      } else {
        const reg = await registerBrowserPasskey({ label: "My Lighthouse wallet" });
        const newMeta = {
          version: 1 as const,
          label: "My Lighthouse wallet",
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
        if (!saveNewWallet(newMeta)) return;
      }
      router.replace("/dashboard");
    } catch (err) {
      setError(err instanceof Error && ["AbortError", "NotAllowedError"].includes(err.name)
        ? "The passkey prompt closed. Try again when you’re ready."
        : "We couldn’t use your passkey. Try again or open Help for other options.");
    } finally {
      setBusy(false);
    }
  }

  function restore() {
    const result = importWalletMetadataJson(backup);
    if (!result.ok || !result.metadata) {
      setError("Choose the wallet file exported from Lighthouse Settings.");
      return;
    }
    void enterWallet(result.metadata);
  }

  return (
    <div className="lighthouse-beacon-surface flex min-h-svh flex-col overflow-x-clip bg-background text-foreground">
      <header className="relative z-10 mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-4 py-4 sm:px-8 sm:py-6 lg:px-14">
        <LighthouseLogo className="gap-2 [&_span]:text-lg" />
        <ThemeSwitcher className="[&_button]:min-h-9 max-sm:[&_button]:px-2.5" />
      </header>

      <main className="relative mx-auto flex w-full max-w-[1480px] flex-1 flex-col justify-center min-[900px]:min-h-[560px]">
        <BeaconScene />
        <div className="relative z-10 mx-auto w-full max-w-7xl px-5 pb-6 sm:px-8 min-[900px]:py-14 lg:px-14">
          <section className="beacon-intro mx-auto max-w-lg text-center min-[900px]:mx-0 min-[900px]:text-left">
            <p className="inline-flex items-center gap-2 text-xs font-medium text-muted-foreground">
              <span className="beacon-dot size-2 rounded-full bg-primary" />
              Pharos Atlantic Testnet
            </p>
            <h1 className="mt-3 text-[clamp(2.6rem,11vw,4rem)] font-semibold leading-[1.04] tracking-[-.06em] min-[900px]:mt-6 min-[900px]:text-[clamp(3.6rem,6.2vw,5.3rem)]">
              {metadata ? <>Welcome <br className="hidden min-[900px]:block" /></> : <>Your wallet.<br /></>}
              <span className="bg-gradient-to-r from-cyan-700 via-sky-600 to-blue-600 bg-clip-text text-transparent dark:from-cyan-200 dark:via-sky-300 dark:to-blue-400">
                {metadata ? "back." : "Your passkey."}
              </span>
            </h1>
            <p className="mx-auto mt-4 max-w-[25rem] text-[15px] leading-relaxed text-muted-foreground sm:text-lg min-[900px]:mx-0 min-[900px]:mt-6">
              {ready ? "Your wallet is unlocked on this device."
                : metadata ? "Use your fingerprint, face or device PIN to unlock your wallet."
                : "Create a wallet with your fingerprint, face or device PIN. No seed phrase to remember."}
            </p>
            <div className="mx-auto mt-6 max-w-sm space-y-3 min-[900px]:mx-0 min-[900px]:mt-8">
              {metadata && (
                <div className="flex items-center gap-3 rounded-2xl border border-border/80 bg-card/65 p-3 text-left backdrop-blur">
                  <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/10 text-primary"><Wallet size={19} /></span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold">{metadata.label}</p>
                    {metadata.walletAddress && <p className="font-mono text-xs text-muted-foreground">{shortenAddress(metadata.walletAddress)}</p>}
                  </div>
                </div>
              )}
              <Button type="button" variant="pill" size="pill" disabled={blocked}
                onClick={() => enterWallet()} className="h-[54px] w-full text-base shadow-[0_8px_32px_rgba(34,211,238,.2)]">
                {busy || !hydrated ? <LoaderCircle className="size-5 motion-safe:animate-spin" />
                  : ready ? <ArrowRight size={20} /> : <Fingerprint size={21} />}
                {!hydrated ? "Checking this device…" : busy ? "Confirm on your device…"
                  : ready ? "Open wallet" : metadata ? "Unlock with passkey" : "Create passkey wallet"}
              </Button>
              {unsupported && <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">
                {caps.isSecureContext ? "Open Lighthouse in a browser that supports passkeys." : "Open Lighthouse over HTTPS to use passkeys."}
              </p>}
              {error && !panel && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
              {!metadata && hydrated && (
                <button type="button" onClick={() => show("import")} disabled={busy}
                  className="min-h-11 w-full text-sm text-muted-foreground hover:text-foreground">
                  Already have a wallet? <span className="font-semibold text-sky-700 dark:text-primary">Import wallet</span>
                </button>
              )}
              {metadata && <p className="flex items-center justify-center gap-1.5 pt-1 text-xs text-muted-foreground">
                <ShieldCheck size={15} /> Your passkey protects every approval.
              </p>}
            </div>
          </section>
        </div>
      </main>

      <footer className="mx-auto flex w-full max-w-7xl items-center justify-between gap-2 px-5 pb-4 text-sm text-muted-foreground sm:px-8 sm:pb-6 lg:px-14">
        <button type="button" onClick={() => show("help")} className="flex min-h-11 items-center gap-2 hover:text-foreground">
          <CircleHelp size={16} /> Help
        </button>
        {!metadata && hydrated && <button type="button" onClick={() => show("watch")} className="flex min-h-11 items-center gap-2 hover:text-foreground">
          <Eye size={16} /> Watch an address
        </button>}
      </footer>

      <Dialog open={panel !== null} onOpenChange={open => { if (!open) show(null); }}>
        <DialogContent className="max-h-[88dvh] max-w-md overflow-y-auto rounded-3xl p-5 sm:p-7">
          {panel === "import" && <>
            <FolderOpen className="size-7 text-primary" />
            <DialogTitle className="text-xl">Bring your wallet here</DialogTitle>
            <DialogDescription className="text-sm leading-relaxed">
              Choose the file from Settings → Export Metadata JSON on your original device. You’ll also need your passkey.
            </DialogDescription>
            <input aria-label="Wallet file" type="file" accept=".json,application/json" disabled={busy}
              className="w-full min-w-0 rounded-xl border p-2 text-sm file:mr-3 file:rounded-lg file:border-0 file:bg-secondary file:px-3 file:py-2 file:text-foreground"
              onChange={async e => {
                const file = e.target.files?.[0];
                setBackup("");
                setError("");
                if (!file) return;
                try {
                  if (file.size > 65536) throw new Error();
                  setBackup(await file.text());
                } catch { setError("Choose a Lighthouse wallet file smaller than 64 KB."); }
              }} />
            <details className="min-w-0 text-sm text-muted-foreground">
              <summary className="cursor-pointer py-2">Paste wallet details instead</summary>
              <textarea aria-label="Wallet details" className="mt-2 w-full rounded-xl border bg-background p-3 text-base" rows={3}
                disabled={busy} value={backup} onChange={e => { setBackup(e.target.value); setError(""); }} />
            </details>
            <Button variant="pill" size="pill" disabled={blocked || !backup.trim()} onClick={restore}>
              {busy ? "Confirm on your device…" : "Continue with passkey"}
            </Button>
          </>}
          {panel === "watch" && <>
            <Eye className="size-7 text-primary" />
            <DialogTitle className="text-xl">Watch an address</DialogTitle>
            <DialogDescription className="text-sm">View a public balance without signing in. You won’t be able to send funds.</DialogDescription>
            <form className="min-w-0 space-y-4" onSubmit={event => {
              event.preventDefault();
              if (!saveWatchedAddress(address.trim()).ok) return setError("Enter a valid address starting with 0x.");
              router.push("/dashboard");
            }}>
              <Input aria-label="Public address" value={address} autoComplete="off" placeholder="0x…"
                className="h-12 text-base" onChange={e => { setAddress(e.target.value); setError(""); }} />
              <Button variant="pill" size="pill" className="w-full" disabled={!address.trim()}>View balance</Button>
            </form>
          </>}
          {panel === "help" && <>
            <ShieldCheck className="size-7 text-primary" />
            <DialogTitle className="text-xl">Using your passkey</DialogTitle>
            <DialogDescription className="text-sm leading-relaxed">
              Your device keeps your passkey. Lighthouse can’t recover a lost passkey. Keep access to it before changing devices.
            </DialogDescription>
            <p className="text-sm leading-relaxed">To use another device, export your wallet file in Settings. You’ll need the file and the original passkey on the same site.</p>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {metadata ? "This browser saves one wallet. To create another, use a separate browser profile so this one stays safe."
                : "Creating a passkey saves your wallet on this device. Deploying it on the testnet is a separate step in Wallet."}
            </p>
          </>}
          {error && <p role="alert" className="text-sm text-rose-700 dark:text-rose-300">{error}</p>}
        </DialogContent>
      </Dialog>
    </div>
  );
}
