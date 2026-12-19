"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  Copy,
  Fingerprint,
  Fuel,
  Rocket,
  ShieldAlert,
  ShieldCheck
} from "lucide-react";
import { type Address, type Hex, isAddress, getAddress } from "viem";
import {
  buildErc20TransferOperation,
  buildNativeTransferOperation,
  computeOwnerOperationDigest,
  type OwnerOperation,
} from "@lighthouse/sdk";
import { activationChallenge } from "@/lib/lighthouse/activation";
import { ReceiveQrCode } from "@/components/wallet/ReceiveQrCode";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import { usePasskeyWallet } from "@/hooks/usePasskeyWallet";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";
import { feePayerStatusLabel, type FeePayerStatus } from "@/lib/lighthouse/activityStore";
import { formatTokenAmountFromBigInt, parseTokenAmountToBigInt } from "@/lib/lighthouse/amounts";
import {
  authenticateBrowserPasskey,
  formatWebAuthnError
} from "@/lib/lighthouse/webauthnClient";

interface PreparedTxReview {
  assetSymbol: "PHRS" | "MockUSDC";
  recipient: Address;
  amountRaw: bigint;
  decimals: number;
  op: OwnerOperation;
  operationDigest: Hex;
}

export function WalletView() {
  const { watchedAddress } = useWatchedWallet();
  const {
    metadata,
    chainState,
    loadingChainState,
    refreshChainState,
    recordActivity
  } = usePasskeyWallet();

  const activeAddress = metadata?.walletAddress ?? watchedAddress;
  const deployed = Boolean(chainState?.wallet.deployed);
  const relayerEnabled = Boolean(chainState?.relayer.enabled && chainState?.relayer.configured &&
    (!chainState.relayer.localWallet || chainState.relayer.localWallet === chainState.wallet.address));
  const factoryConfigured = Boolean(chainState?.factory.configured);

  const [selectedAsset, setAssetKind] = useState<"PHRS" | "MockUSDC" | null>(null);
  const [recipientInput, setRecipientInput] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [copied, setCopied] = useState(false);

  const [review, setReview] = useState<PreparedTxReview | null>(null);
  const [txNotice, setTxNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const nativeBalanceRaw = chainState?.wallet.nativeBalanceWei ?? null;
  const erc20Info = chainState?.wallet.erc20;

  const assetKind = selectedAsset ?? (nativeBalanceRaw === "0" && erc20Info?.configured &&
    erc20Info.balanceRaw && BigInt(erc20Info.balanceRaw) > 0n ? "MockUSDC" : "PHRS");
  const assetName = assetKind === "PHRS" ? "PHRS" : erc20Info?.symbol || "MockUSDC";

  const transferBlocker = loadingChainState ? "Checking your wallet…"
    : !metadata ? "Sign in with your wallet passkey to send tokens."
    : !chainState?.rpcReachable ? "Unable to verify the wallet on Atlantic."
    : !deployed ? "Deploy your wallet before sending tokens."
    : !activeAddress || chainState.wallet.address !== activeAddress || !chainState.wallet.ownerVerifiedOnChain ||
      !chainState.wallet.predictedMatchesFactory || chainState.wallet.nonce == null
      ? "Unable to verify your passkey and wallet. Refresh the wallet status."
    : chainState.relayer.localWallet && chainState.relayer.localWallet !== activeAddress
      ? "The relay is restricted to another wallet."
    : !relayerEnabled || !chainState.relayer.relayerAddress
      ? "Sending is unavailable in this read-only session. You can still receive tokens."
    : chainState.relayer.faucetEnabled && !chainState.relayer.sponsorshipEligible
      ? "FaucetSponsor is unavailable. Check the shared allowance and refresh before sending."
    : null;

  async function handleCopy() {
    if (!activeAddress) return;
    try { await navigator.clipboard.writeText(activeAddress); } catch { setTxNotice({ ok: false, text: "Select the address to copy it manually." }); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  }

  async function pollUntilSettled(txHash: Hex) {
    for (let i = 0; i < 12; i++) {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      const res = await fetch(`/api/relay/status?txHash=${encodeURIComponent(txHash)}`, {
        cache: "no-store"
      }).catch(() => null);
      if (!res || !res.ok) continue;
      const statusJson = (await res.json()) as {
        status?: "PENDING" | "CONFIRMED" | "REVERTED";
        actualFeeWei?: string | null;
        blockNumber?: string | null;
        feePayerStatus?: FeePayerStatus;
        explorerUrl?: string;
      };
      if (statusJson.status === "CONFIRMED" || statusJson.status === "REVERTED") {
        return statusJson;
      }
    }
    return null;
  }

  async function handleDeployWallet() {
    if (!metadata || !factoryConfigured || !relayerEnabled) return;
    setBusy(true);
    setTxNotice(null);
    try {
      const factory = LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory;
      const relayer = chainState?.relayer.relayerAddress;
      if (!factory || !relayer) throw new Error("Refresh wallet status before activation.");
      const activationDeadline = Math.floor(Date.now() / 1000) + 300;
      const auth = chainState.relayer.faucetEnabled ? await authenticateBrowserPasskey({
        credentialIdHex: metadata.credentialIdHex,
        rpId: metadata.rpId,
        challengeBytes32: activationChallenge(LIGHTHOUSE_WEB_CONFIG.network.chainId, factory, relayer, metadata, activationDeadline)
      }) : undefined;
      const res = await fetch("/api/relay/deploy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chainId: LIGHTHOUSE_WEB_CONFIG.network.chainId,
          factoryAddress: factory,
          activationDeadline,
          assertion: auth?.assertion,
          ownerPubKeyX: metadata.ownerPubKeyX,
          ownerPubKeyY: metadata.ownerPubKeyY,
          rpIdHash: metadata.rpIdHash,
          allowedOrigin: metadata.allowedOrigin,
          userSalt: metadata.userSalt,
          preferSponsored: Boolean(chainState?.relayer.faucetEnabled || chainState?.relayer.sponsorshipEligible)
        })
      });
      const json = (await res.json()) as {
        txHash?: Hex;
        walletAddress?: Address;
        feePayerStatus?: FeePayerStatus;
        explorerUrl?: string;
        error?: string;
      };
      if (!res.ok || !json.txHash) {
        setTxNotice({ ok: false, text: json.error ?? "Deployment relay rejected." });
        return;
      }

      const pendingRecord = {
        id: json.txHash,
        txHash: json.txHash,
        kind: "DEPLOY_WALLET" as const,
        walletAddress: json.walletAddress ?? activeAddress ?? null,
        tokenSymbol: "PHRS",
        tokenAddress: null,
        amountRaw: "0",
        decimals: 18,
        recipient: json.walletAddress ?? activeAddress ?? null,
        status: "PENDING" as const,
        feePayerStatus: json.feePayerStatus ?? ("FEE_ATTRIBUTION_INCONCLUSIVE" as const),
        actualFeeWei: null,
        blockNumber: null,
        explorerUrl: json.explorerUrl ?? null,
        submittedAt: new Date().toISOString()
      };
      recordActivity(pendingRecord);

      setTxNotice({
        ok: true,
        text: `Activating your wallet (${json.txHash}). Waiting for Pharos Atlantic confirmation...`
      });

      const settled = await pollUntilSettled(json.txHash);
      if (settled) {
        recordActivity({
          ...pendingRecord,
          status: settled.status === "CONFIRMED" ? "CONFIRMED" : "REVERTED",
          actualFeeWei: settled.actualFeeWei ?? null,
          blockNumber: settled.blockNumber ?? null,
          feePayerStatus: settled.feePayerStatus ?? pendingRecord.feePayerStatus,
          explorerUrl: settled.explorerUrl ?? pendingRecord.explorerUrl
        });
        await refreshChainState();
        setTxNotice({
          ok: settled.status === "CONFIRMED",
          text:
            settled.status === "CONFIRMED"
              ? `Wallet activated · ${feePayerStatusLabel(settled.feePayerStatus ?? "FEE_ATTRIBUTION_INCONCLUSIVE")} (${json.txHash})`
              : `Wallet activation failed (${json.txHash}).`
        });
      } else {
        await refreshChainState();
      }
    } catch (err) {
      setTxNotice({
        ok: false,
        text: err instanceof Error ? err.message : "Failed deploying wallet"
      });
    } finally {
      setBusy(false);
    }
  }

  function handleReviewTransaction(e: React.FormEvent) {
    e.preventDefault();
    setTxNotice(null);
    if (transferBlocker || !activeAddress || !chainState?.relayer.relayerAddress || chainState.wallet.nonce == null) return;

    if (!isAddress(recipientInput.trim(), { strict: false })) {
      setReview(null);
      setTxNotice({ ok: false, text: "Enter a valid recipient address starting with 0x." });
      return;
    }
    const normalizedRecipient = getAddress(recipientInput.trim());

    const decimals = assetKind === "PHRS" ? 18 : (erc20Info?.decimals ?? 6);
    const parsedAmount = parseTokenAmountToBigInt(amountInput, decimals);
    if (!parsedAmount.ok || !parsedAmount.value) {
      setReview(null);
      setTxNotice({ ok: false, text: parsedAmount.error ?? "Invalid transfer amount." });
      return;
    }

    const availableRaw =
      assetKind === "PHRS" ? nativeBalanceRaw : (erc20Info?.balanceRaw ?? null);
    if (availableRaw !== null && parsedAmount.value > BigInt(availableRaw)) {
      setReview(null);
      setTxNotice({
        ok: false,
        text: `You don’t have enough ${assetName} for this transfer.`
      });
      return;
    }

    if (assetKind === "MockUSDC" && !erc20Info?.address) {
      setReview(null);
      setTxNotice({ ok: false, text: "MockUSDC token address is not deployed/configured." });
      return;
    }

    const nonce = BigInt(chainState.wallet.nonce);
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
    const allowedRelayer = chainState.relayer.relayerAddress;

    const op =
      assetKind === "PHRS"
        ? buildNativeTransferOperation({
            to: normalizedRecipient,
            value: parsedAmount.value,
            nonce,
            deadline,
            allowedRelayer
          })
        : buildErc20TransferOperation({
            token: erc20Info!.address!,
            recipient: normalizedRecipient,
            amount: parsedAmount.value,
            nonce,
            deadline,
            allowedRelayer
          });

    const operationDigest = computeOwnerOperationDigest(
      BigInt(LIGHTHOUSE_WEB_CONFIG.network.chainId),
      activeAddress,
      op
    );

    setReview({
      assetSymbol: assetKind,
      recipient: normalizedRecipient,
      amountRaw: parsedAmount.value,
      decimals,
      op,
      operationDigest
    });
  }

  async function handleApproveAndRelay() {
    if (!review || !metadata || !activeAddress || transferBlocker || busy) return;
    if (review.op.allowedRelayer !== chainState?.relayer.relayerAddress ||
        review.op.nonce.toString() !== chainState.wallet.nonce ||
        review.op.deadline <= BigInt(Math.floor(Date.now() / 1000))) {
      setReview(null);
      setTxNotice({ ok: false, text: "Wallet details changed or the review expired. Review the transfer again." });
      return;
    }
    setBusy(true);
    setTxNotice(null);
    try {
      const auth = await authenticateBrowserPasskey({
        credentialIdHex: metadata.credentialIdHex,
        rpId: metadata.rpId,
        challengeBytes32: review.operationDigest
      });
      setReview(null);
      const res = await fetch("/api/relay/execute", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chainId: LIGHTHOUSE_WEB_CONFIG.network.chainId,
          walletAddress: activeAddress,
          operation: {
            kind: review.op.kind,
            target: review.op.target,
            recipient: review.op.recipient,
            value: review.op.value.toString(),
            data: review.op.data,
            nonce: review.op.nonce.toString(),
            deadline: review.op.deadline.toString(),
            allowedRelayer: review.op.allowedRelayer
          },
          assertion: auth.assertion,
          preferSponsored: Boolean(chainState?.relayer.faucetEnabled || chainState?.relayer.sponsorshipEligible)
        })
      });

      const json = (await res.json()) as {
        txHash?: Hex;
        feePayerStatus?: FeePayerStatus;
        explorerUrl?: string;
        error?: string;
      };

      if (!res.ok || !json.txHash) {
        setTxNotice({ ok: false, text: json.error ?? "Relayer rejected owner operation." });
        return;
      }

      const transferRecord = {
        id: json.txHash,
        txHash: json.txHash,
        kind: review.assetSymbol === "PHRS" ? "NATIVE_TRANSFER" : "ERC20_TRANSFER",
        walletAddress: activeAddress,
        tokenSymbol: review.assetSymbol,
        tokenAddress: review.assetSymbol === "MockUSDC" ? erc20Info?.address ?? null : null,
        amountRaw: review.amountRaw.toString(),
        decimals: review.decimals,
        recipient: review.recipient,
        status: "PENDING",
        feePayerStatus: json.feePayerStatus ?? "FEE_ATTRIBUTION_INCONCLUSIVE",
        actualFeeWei: null,
        blockNumber: null,
        explorerUrl: json.explorerUrl ?? null,
        submittedAt: new Date().toISOString()
      } as const;
      recordActivity(transferRecord);

      setTxNotice({
        ok: true,
        text: `Tracking transfer (${json.txHash}). Inspect live confirmation on Activity.`
      });
      const settled = await pollUntilSettled(json.txHash);
      if (settled) {
        const status = settled.status === "CONFIRMED" ? "CONFIRMED" : "REVERTED";
        const feePayerStatus = settled.feePayerStatus ?? "FEE_ATTRIBUTION_INCONCLUSIVE";
        recordActivity({ ...transferRecord, status, feePayerStatus, actualFeeWei: settled.actualFeeWei ?? null,
          blockNumber: settled.blockNumber ?? null });
        setTxNotice({ ok: status === "CONFIRMED",
          text: `Transfer ${status.toLowerCase()} · ${feePayerStatusLabel(feePayerStatus)}` });
      }
      await refreshChainState();
    } catch (err) {
      setTxNotice({ ok: false, text: formatWebAuthnError(err) });
    } finally {
      setBusy(false);
    }
  }

  const balance = assetKind === "PHRS" ? nativeBalanceRaw : erc20Info?.balanceRaw;
  const decimals = assetKind === "PHRS" ? 18 : erc20Info?.decimals ?? 6;
  const available = balance == null ? null : formatTokenAmountFromBigInt(balance, decimals, decimals);
  const canActivate = metadata && factoryConfigured && relayerEnabled &&
    (!chainState?.relayer.localWallet || chainState.relayer.faucetEnabled) && chainState?.rpcReachable;

  if (!metadata || !deployed) {
    return (
      <Card className="mx-auto max-w-lg">
        <CardHeader className="space-y-3">
          <Rocket className="size-11 rounded-2xl bg-primary/10 p-2.5 text-primary" />
          <CardTitle>{!metadata ? "Connect your wallet" : "Activate your wallet"}</CardTitle>
          <CardDescription>
            {!metadata ? "Create a wallet or sign in with your passkey to send tokens."
              : loadingChainState ? "Checking your wallet…"
              : !chainState?.rpcReachable ? "We couldn’t reach Atlantic. Check your connection and try again."
              : canActivate ? "Your passkey is ready. Activate your wallet once to send and receive test tokens on Pharos Atlantic."
              : chainState.relayer.localWallet && chainState.relayer.localWallet !== activeAddress
                ? "This test session only supports another wallet. Sign in with its passkey to continue."
                : "Activation is unavailable in this session. Try again when the wallet service is online."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {activeAddress && <p className="break-all font-mono text-xs">{activeAddress}</p>}
          {!metadata ? <Button asChild><Link href="/">Get started</Link></Button>
            : canActivate ? <>
              {chainState?.relayer.faucetEnabled && <p className="text-sm text-muted-foreground">We’ll request gas coverage before activation. A late rejection may cost the relayer up to 0.0055 PROS.</p>}
              <Button size="lg" className="w-full" disabled={busy || loadingChainState} onClick={handleDeployWallet}>
                {busy ? "Activating…" : chainState?.relayer.faucetEnabled ? "Activate with passkey" : "Activate with relayer"}
              </Button>
            </> : <Button variant="outline" disabled={loadingChainState || busy} onClick={() => void refreshChainState()}>Refresh status</Button>}
            {txNotice && (
              <div
                role="status"
                className={`break-all rounded-xl border p-3 text-xs ${
                  txNotice.ok
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                }`}
              >
                {txNotice.text}
              </div>
            )}


        </CardContent>
      </Card>
    );
  }

  return (
    <div className="mx-auto grid max-w-5xl items-start gap-5 lg:grid-cols-[3fr_2fr]">
      <div id="send" className="min-w-0 scroll-mt-24">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Send tokens</CardTitle>
              <Fuel className="h-4 w-4 text-primary" />
            </div>
            <CardDescription>
              Network fee ·{" "}
              <span className="font-medium text-foreground">
                {chainState?.relayer
                  ? chainState.relayer.faucetEnabled && chainState.relayer.sponsorshipEligible ? "We’ll request coverage" : feePayerStatusLabel(chainState.relayer.feePayerMode)
                  : "Sponsorship unavailable"}
              </span>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {chainState?.relayer.faucetEnabled && (
              <details className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-sm leading-relaxed">
                <summary className="cursor-pointer">How gas coverage works</summary>
                <strong>FaucetSponsor · remaining for all wallets on this relay · {chainState.relayer.faucetAllowanceWei == null
                  ? "Unavailable" : formatTokenAmountFromBigInt(BigInt(chainState.relayer.faucetAllowanceWei), 18, 7) + " PROS"}</strong>
                <p>We check each request before sending. If the faucet declines the preview, the transaction stops.</p>
              </details>
            )}
            {transferBlocker && (
              <div role="status" className="rounded-xl border border-border bg-muted/40 p-3 text-xs leading-relaxed">
                <p>{transferBlocker}</p>
                {!loadingChainState && (metadata ? (
                  <Button type="button" variant="outline" size="sm" className="mt-2" onClick={() => void refreshChainState()}>
                    Refresh status
                  </Button>
                ) : <Link className="text-primary underline" href="/">Sign in</Link>)}
              </div>
            )}
            <form onChange={() => { setReview(null); setTxNotice(null); }} onSubmit={handleReviewTransaction} className="space-y-4 text-sm">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="send-asset" className="font-medium text-foreground">
                    Asset
                  </label>
                  <select
                    id="send-asset"
                    value={assetKind}
                    onChange={(e) => { setAssetKind(e.target.value as "PHRS" | "MockUSDC"); setAmountInput(""); }}
                    className="flex h-10 w-full rounded-xl border border-input bg-background/80 px-3 text-xs text-foreground"
                  >
                    <option value="PHRS">PHRS</option>
                    <option value="MockUSDC" disabled={!erc20Info?.configured}>
                      {erc20Info?.symbol || "MockUSDC"} {erc20Info?.configured ? "" : "(Unavailable)"}
                    </option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="send-amount" className="font-medium text-foreground">
                    Amount ({assetName})
                  </label>
                  <Input
                    id="send-amount"
                    value={amountInput}
                    onChange={(e) => { setAssetKind(assetKind); setAmountInput(e.target.value); }}
                    inputMode="decimal"
                    placeholder="0.00"
                    className="font-mono"
                  />
                </div>
              </div>

              {available !== null && (
                <div className="flex items-center justify-between gap-2 text-sm text-muted-foreground">
                  <span className="break-all">Available {available} {assetName}</span>
                  <Button type="button" variant="secondary" size="sm" disabled={busy || BigInt(balance ?? "0") === 0n}
                    onClick={() => { setReview(null); setTxNotice(null); setAssetKind(assetKind); setAmountInput(available); }}>Max</Button>
                </div>
              )}
              <div className="space-y-1">
                <label htmlFor="send-recipient" className="font-medium text-foreground">
                  Recipient address
                </label>
                <Input
                  id="send-recipient"
                  value={recipientInput}
                  onChange={(e) => setRecipientInput(e.target.value)}
                  placeholder="Paste a 0x address"
                  className="font-mono"
                />
              </div>

              <Button type="submit" disabled={!!transferBlocker || busy} variant="default" size="lg" className="w-full">
                <ArrowUpRight className="h-3.5 w-3.5" />
                Review transfer
              </Button>
            </form>

            {review && !transferBlocker && (
              <div className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">Confirm transfer</span>
                  <ShieldCheck className="h-4 w-4 text-primary" />
                </div>
                <div className="space-y-2">
                  <p className="text-lg font-semibold">{formatTokenAmountFromBigInt(review.amountRaw, review.decimals, review.decimals)} {review.assetSymbol}</p>
                  <p className="break-all font-mono">To {review.recipient}</p>
                  {chainState?.relayer.faucetEnabled ? (
                    <p>We’ll request FaucetSponsor coverage. A late rejection may cost the relayer up to 0.0045 PROS.</p>
                  ) : <p>{feePayerStatusLabel(chainState?.relayer.feePayerMode ?? "SPONSORSHIP_UNAVAILABLE")}</p>}
                  <details className="break-all text-muted-foreground">
                    <summary className="cursor-pointer">Technical details</summary>
                    <p>Target: {review.op.target}</p>
                    <p>Nonce: {review.op.nonce.toString()} · Deadline: {review.op.deadline.toString()}</p>
                    <p>EIP-712 digest: {review.operationDigest}</p>
                  </details>
                </div>
                <Button type="button" variant="pill" size="lg" disabled={busy}
                  onClick={handleApproveAndRelay} className="w-full">
                  <Fingerprint className="h-4 w-4" />
                  {busy ? "Waiting for passkey…" : "Send with passkey"}
                </Button>
              </div>
            )}

            {txNotice && (
              <div
                role="status"
                className={`break-all rounded-xl border p-3 text-xs ${
                  txNotice.ok
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                }`}
              >
                {txNotice.text}
              </div>
            )}

            <div className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/35 p-3 text-xs text-muted-foreground">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span>
                You’ll review the amount and recipient before approving with your passkey.
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
      <Card className="min-w-0">
        <CardHeader>
          <CardTitle>Receive tokens</CardTitle>
          <CardDescription>Share this address for Pharos Atlantic test tokens only.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex justify-center"><ReceiveQrCode address={activeAddress} /></div>
          <p className="select-all break-all text-center font-mono text-sm">{activeAddress}</p>
          <Button className="w-full" size="lg" variant="outline" onClick={handleCopy}>
            {copied ? <Check size={16} /> : <Copy size={16} />}{copied ? "Address copied" : "Copy address"}
          </Button>
          <details className="text-sm text-muted-foreground">
            <summary className="cursor-pointer">Wallet details</summary>
            <p>Passkey verified on Atlantic · {chainState?.wallet.ownerVerifiedOnChain ? "Yes" : "Unverified"}</p>
            <p>Nonce · {chainState?.wallet.nonce ?? "Unknown"}</p>
          </details>
        </CardContent>
      </Card>
    </div>
  );
}
