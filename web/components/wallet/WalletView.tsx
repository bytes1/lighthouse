"use client";

import React, { useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Check,
  CheckCircle2,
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
  type WebAuthnAssertion,
  ZERO_ADDRESS
} from "@lighthouse/sdk";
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
import { StatusBadge } from "@/components/ui/status-badge";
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

  const [assetKind, setAssetKind] = useState<"PHRS" | "MockUSDC">("PHRS");
  const [recipientInput, setRecipientInput] = useState("");
  const [amountInput, setAmountInput] = useState("");
  const [copied, setCopied] = useState(false);

  const [review, setReview] = useState<PreparedTxReview | null>(null);
  const [signedAssertion, setSignedAssertion] = useState<WebAuthnAssertion | null>(null);
  const [txNotice, setTxNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  const nativeBalanceRaw = chainState?.wallet.nativeBalanceWei ?? null;
  const erc20Info = chainState?.wallet.erc20;

  function handleCopy() {
    if (!activeAddress) return;
    navigator.clipboard?.writeText(activeAddress).catch(() => {});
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
      const res = await fetch("/api/relay/deploy", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          chainId: LIGHTHOUSE_WEB_CONFIG.network.chainId,
          factoryAddress: LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory,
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
        text: `Tracking wallet deployment (${json.txHash}). Waiting for Pharos Atlantic confirmation...`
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
              ? `Wallet deployed · ${feePayerStatusLabel(settled.feePayerStatus ?? "FEE_ATTRIBUTION_INCONCLUSIVE")} (${json.txHash})`
              : `Deployment transaction reverted (${json.txHash}).`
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
    setSignedAssertion(null);

    if (!isAddress(recipientInput.trim(), { strict: false })) {
      setReview(null);
      setTxNotice({ ok: false, text: "Enter a valid EVM recipient address." });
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
        text: `Insufficient ${assetKind} balance for requested transfer.`
      });
      return;
    }

    if (assetKind === "MockUSDC" && !erc20Info?.address) {
      setReview(null);
      setTxNotice({ ok: false, text: "MockUSDC token address is not deployed/configured." });
      return;
    }

    const nonce = chainState?.wallet.nonce ? BigInt(chainState.wallet.nonce) : 0n;
    const deadline = BigInt(Math.floor(Date.now() / 1000) + 600);
    const allowedRelayer = chainState?.relayer.relayerAddress ?? ZERO_ADDRESS;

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

    // Compute exact EIP-712 digest using derived wallet address or a deterministic fallback note
    const verifyingWallet = activeAddress ?? LIGHTHOUSE_WEB_CONFIG.protocol.sponsorRegistry;
    const operationDigest = computeOwnerOperationDigest(
      BigInt(LIGHTHOUSE_WEB_CONFIG.network.chainId),
      verifyingWallet,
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
    if (!review || !metadata) return;
    setBusy(true);
    setTxNotice(null);
    try {
      const auth = await authenticateBrowserPasskey({
        credentialIdHex: metadata.credentialIdHex,
        rpId: metadata.rpId,
        challengeBytes32: review.operationDigest
      });
      setSignedAssertion(auth.assertion);

      if (!deployed || !activeAddress || !relayerEnabled) {
        setTxNotice({
          ok: true,
          text: "Operation-bound WebAuthn P-256 signature captured locally! Live Atlantic submission remains disabled until wallet deployment and relayer funding are active."
        });
        return;
      }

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

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Left: Wallet Identity, Receive QR & Balances */}
      <div className="space-y-6 lg:col-span-6">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Deterministic Passkey Smart Wallet</CardTitle>
              <CardDescription>
                EIP-1167 CREATE2 wallet bound to your P-256 hardware passkey
              </CardDescription>
            </div>
            <StatusBadge
              status={deployed ? "ATLANTIC CONFIRMED — read-only" : "BLOCKED"}
            />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-col items-center gap-4 rounded-2xl border border-border/80 bg-muted/30 p-4 sm:flex-row">
              <ReceiveQrCode address={activeAddress} />
              <div className="min-w-0 flex-1 space-y-2.5 text-xs">
                <div>
                  <p className="text-muted-foreground">Smart Account Address</p>
                  <p className="mt-1 break-all font-mono text-foreground">
                    {activeAddress ?? "WALLET NOT DEPLOYED"}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {activeAddress && (
                    <Button type="button" variant="outline" size="sm" onClick={handleCopy}>
                      {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                      {copied ? "Copied" : "Copy Address"}
                    </Button>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    disabled={!metadata || !factoryConfigured || !relayerEnabled || (!!chainState?.relayer.localWallet && !chainState.relayer.faucetEnabled) || deployed || busy}
                    onClick={handleDeployWallet}
                  >
                    <Rocket className="h-3.5 w-3.5" />
                    {deployed ? "Deployed" : busy ? "Deploying..." : chainState?.relayer.faucetEnabled ? "Request sponsored deployment" : "Deploy via Relayer"}
                  </Button>
                </div>
                {!deployed && relayerEnabled && chainState?.relayer.faucetEnabled && (
                  <p className="text-xs text-muted-foreground">
                    FaucetSponsor checks deployment before submission. A late rejection may charge the relayer up to 0.0055 PROS.
                  </p>
                )}
                {!deployed && (!metadata || !factoryConfigured || !relayerEnabled) && (
                  <p className="text-[11px] text-amber-600 dark:text-amber-300">
                    {!metadata
                      ? "Register a passkey on / first to enable deployment."
                      : !factoryConfigured
                        ? "WalletFactory address missing (NEXT_PUBLIC_LIGHTHOUSE_WALLET_FACTORY)."
                        : chainState?.relayer.localWallet ? "This relay is restricted to a different wallet." : "Server relayer is disabled on this runtime."}
                  </p>
                )}
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2">
                <span className="text-muted-foreground">Factory Prediction Match</span>
                <span className="font-mono text-foreground">
                  {chainState?.wallet.predictedMatchesFactory == null
                    ? metadata ? "Awaiting factory verification" : "Register a passkey first"
                    : chainState?.wallet.predictedMatchesFactory
                      ? "Verified"
                      : "Mismatch"}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2">
                <span className="text-muted-foreground">On-Chain Owner Key Verification</span>
                <span className="font-mono text-foreground">
                  {deployed
                    ? chainState?.wallet.ownerVerifiedOnChain
                      ? "Matched (Qx/Qy)"
                      : "Pending Check"
                    : "WALLET NOT DEPLOYED"}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2">
                <span className="text-muted-foreground">Owner Operation Nonce</span>
                <span className="font-mono text-foreground">
                  {chainState?.wallet.nonce ?? "0 (pre-deploy)"}
                </span>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Balances & Token Decimals</CardTitle>
            <CardDescription>Pure bigint accounting (no floating-point conversion)</CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/35 px-4 py-3">
              <div>
                <p className="font-medium text-foreground">PHRS (Native · 18 decimals)</p>
                <p className="text-muted-foreground">Pharos Atlantic Testnet</p>
              </div>
              <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                {activeAddress
                  ? loadingChainState
                    ? "Loading..."
                    : `${formatTokenAmountFromBigInt(nativeBalanceRaw, 18, 6)} PHRS`
                  : "Unavailable"}
              </span>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-border/70 bg-muted/20 px-4 py-3">
              <div>
                <p className="font-medium text-foreground">
                  {erc20Info?.symbol ?? "MockUSDC"} ({erc20Info?.decimals ?? 6} decimals)
                </p>
                <p className="font-mono text-[11px] text-muted-foreground">
                  {erc20Info?.address ?? "Token contract not deployed"}
                </p>
              </div>
              {erc20Info?.configured ? (
                <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                  {formatTokenAmountFromBigInt(erc20Info.balanceRaw, erc20Info.decimals, 2)}{" "}
                  {erc20Info.symbol}
                </span>
              ) : (
                <StatusBadge status="BLOCKED" />
              )}
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Right: Send & Passkey EIP-712 Approval */}
      <div className="space-y-6 lg:col-span-6">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Send Tokens (Owner Passkey EIP-712)</CardTitle>
              <Fuel className="h-4 w-4 text-primary" />
            </div>
            <CardDescription>
              Gas payment ·{" "}
              <span className="font-medium text-foreground">
                {chainState?.relayer
                  ? feePayerStatusLabel(chainState.relayer.feePayerMode)
                  : "Sponsorship unavailable"}
              </span>
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {chainState?.relayer.faucetEnabled && (
              <div className="rounded-xl border border-primary/20 bg-primary/5 p-3 text-xs leading-relaxed">
                <strong>FaucetSponsor · shared allowance · {chainState.relayer.faucetAllowanceWei == null
                  ? "Unavailable" : formatTokenAmountFromBigInt(BigInt(chainState.relayer.faucetAllowanceWei), 18, 7) + " PROS"}</strong>
                <p>We check each request before sending. If the faucet declines the preview, the transaction stops.</p>
              </div>
            )}
            <form onSubmit={handleReviewTransaction} className="space-y-3.5 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="send-asset" className="font-medium text-foreground">
                    Asset
                  </label>
                  <select
                    id="send-asset"
                    value={assetKind}
                    onChange={(e) => setAssetKind(e.target.value as "PHRS" | "MockUSDC")}
                    className="flex h-10 w-full rounded-xl border border-input bg-background/80 px-3 text-xs text-foreground"
                  >
                    <option value="PHRS">PHRS (Native)</option>
                    <option value="MockUSDC" disabled={!erc20Info?.configured}>
                      MockUSDC {erc20Info?.configured ? "" : "(Undeployed)"}
                    </option>
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="send-amount" className="font-medium text-foreground">
                    Amount ({assetKind})
                  </label>
                  <Input
                    id="send-amount"
                    value={amountInput}
                    onChange={(e) => setAmountInput(e.target.value)}
                    placeholder="0.01"
                    className="font-mono"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="send-recipient" className="font-medium text-foreground">
                  Recipient EVM Address
                </label>
                <Input
                  id="send-recipient"
                  value={recipientInput}
                  onChange={(e) => setRecipientInput(e.target.value)}
                  placeholder="0x..."
                  className="font-mono"
                />
              </div>

              <Button type="submit" variant="default" size="sm" className="w-full">
                <ArrowUpRight className="h-3.5 w-3.5" />
                Review Transaction & Compute EIP-712 Digest
              </Button>
            </form>

            {review && (
              <div className="space-y-3 rounded-2xl border border-primary/30 bg-primary/5 p-4 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-foreground">EIP-712 Authorization Review</span>
                  <ShieldCheck className="h-4 w-4 text-primary" />
                </div>
                <div className="space-y-1 font-mono text-[11px] text-muted-foreground">
                  <p>Kind: {review.op.kind === 0 ? "NATIVE_TRANSFER (0)" : "ERC20_TRANSFER (1)"}</p>
                  <p className="break-all">Target: {review.op.target}</p>
                  <p className="break-all">Recipient: {review.op.recipient}</p>
                  {chainState?.relayer.faucetEnabled ? (
                    <p>FaucetSponsor will be requested. A late rejection can charge the relayer up to 0.0045 PROS.</p>
                  ) : chainState?.relayer.localWallet && relayerEnabled && (
                    <p>The local relayer pays up to 0.0045 test PHRS on approval.</p>
                  )}
                  <p className="break-all">
                    Amount Raw: {review.amountRaw.toString()} ({formatTokenAmountFromBigInt(review.amountRaw, review.decimals)} {review.assetSymbol})
                  </p>
                  <p>Nonce: {review.op.nonce.toString()} | Deadline: {review.op.deadline.toString()}</p>
                  <p className="break-all text-foreground">Digest: {review.operationDigest}</p>
                </div>

                {!metadata ? (
                  <div className="flex items-center justify-between gap-2 pt-1">
                    <span className="text-rose-500">Register a passkey on `/` before signing.</span>
                    <Button asChild size="sm" variant="outline">
                      <Link href="/">Create Passkey</Link>
                    </Button>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="pill"
                    size="sm"
                    disabled={busy}
                    onClick={handleApproveAndRelay}
                    className="w-full"
                  >
                    <Fingerprint className="h-4 w-4" />
                    {busy
                      ? "Waiting for Passkey Approval..."
                      : deployed && relayerEnabled
                        ? "Approve with Passkey & Relay"
                        : "Approve with Passkey (Local Signature Check)"}
                  </Button>
                )}

                {signedAssertion && (
                  <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 font-mono text-[11px] text-emerald-700 dark:text-emerald-300">
                    <div className="mb-1 flex items-center gap-1.5 font-sans font-semibold">
                      <CheckCircle2 className="h-3.5 w-3.5" />
                      Operation-Bound WebAuthn P-256 Signature Captured
                    </div>
                    <p className="break-all">r: {signedAssertion.r}</p>
                    <p className="break-all">s: {signedAssertion.s}</p>
                  </div>
                )}
              </div>
            )}

            {txNotice && (
              <div
                role="status"
                className={`rounded-xl border p-3 text-xs ${
                  txNotice.ok
                    ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300"
                    : "border-rose-500/30 bg-rose-500/10 text-rose-700 dark:text-rose-300"
                }`}
              >
                {txNotice.text}
              </div>
            )}

            <div className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/35 p-3 text-[11px] text-muted-foreground">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span>
                Relayer cannot become wallet owner or tamper with signed EIP-712 fields. Every
                transfer demands a fresh operation-bound passkey challenge.
              </span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
