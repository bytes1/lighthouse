"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Fingerprint, KeyRound, Search } from "lucide-react";
import { isAddress, type Address, type Hex } from "viem";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { LIGHTHOUSE_WEB_CONFIG as config } from "@/config/lighthouse";
import { feePayerStatusLabel, type FeePayerStatus } from "@/lib/lighthouse/activityStore";
import { usePasskeyWallet } from "@/hooks/usePasskeyWallet";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";
import { authenticateBrowserPasskey } from "@/lib/lighthouse/webauthnClient";
import {
  calldataFor, decodeGrant, digestFor, grantParams, isGrantId, transactionStatus,
  type Approval, type GasKeyAction, type GrantForm
} from "@/lib/lighthouse/gasKeys";
import { Detail, GrantDetails, Policy, type Snapshot } from "./GrantDetails";
import { GrantEditor } from "./GrantEditor";

type Submission = {
  feePayerStatus?: FeePayerStatus;
  hash: Hex; grantId: Hex; kind: GasKeyAction["kind"]; status: ReturnType<typeof transactionStatus>;
};
type Review = { action: GasKeyAction; approval: Approval | null; digest: Hex | null };
const now = () => BigInt(Math.floor(Date.now() / 1000));
const message = (error: unknown) => error instanceof Error ? error.message : "Request failed.";

async function lookup(wallet: Address, key: string): Promise<Snapshot> {
  if (!isAddress(key) && !isGrantId(key)) throw new Error("Enter an agent address or a 32-byte grant ID.");
  const result = await fetch(`/api/gaskey?wallet=${wallet}&key=${key}`, { cache: "no-store" });
  const json = await result.json();
  if (!result.ok) throw new Error(json.error);
  const timestamp = BigInt(json.timestamp);
  return { grant: decodeGrant(json.data, timestamp), timestamp, block: json.block };
}

export function AgentsShell() {
  const owner = usePasskeyWallet();
  const { watchedAddress } = useWatchedWallet();
  const wallet = owner.metadata?.walletAddress ?? watchedAddress;
  return <Management key={wallet ?? "preview"} wallet={wallet} owner={owner} />;
}

function Management({ wallet, owner }: { wallet: Address | null; owner: ReturnType<typeof usePasskeyWallet> }) {
  const { chainState: state, metadata, unlocked, refreshChainState } = owner;
  const storage = `lighthouse.gaskey.${config.network.chainId}.${config.deployments.gasKeyRegistry}.${wallet}`;
  const [query, setQuery] = useState("");
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [submission, setSubmission] = useState<Submission | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const pending = submission?.status === "PENDING";
  const blocker = !metadata || !unlocked ? "Sign in with your wallet passkey to approve changes."
    : !state?.rpcReachable ? "Waiting for an Atlantic wallet read."
    : !wallet || !state.wallet.deployed ? "Deploy your passkey wallet before approval."
    : !state.wallet.ownerVerifiedOnChain || !state.wallet.predictedMatchesFactory || state.wallet.nonce == null
      ? "Verify your wallet owner and factory prediction before approval."
    : state.relayer.localWallet && state.relayer.localWallet !== wallet
      ? "This relayer is restricted to a different wallet."
    : !state.relayer.enabled || !state.relayer.configured || !state.relayer.relayerAddress
      ? "The owner relayer is disabled or unconfigured." : null;

  const inspect = useCallback(async (key: string) => {
    if (!wallet) return;
    setBusy(true);
    setError("");
    setSnapshot(null);
    try {
      setSnapshot(await lookup(wallet, key));
    } catch (err) {
      setError(message(err));
    } finally {
      setBusy(false);
    }
  }, [wallet]);

  useEffect(() => {
    if (!wallet) return;
    try {
      const saved = JSON.parse(localStorage.getItem(storage) ?? "null");
      if (saved && isGrantId(saved.hash) && isGrantId(saved.grantId) &&
          ["authorize", "revoke"].includes(saved.kind)) {
        setSubmission({ ...saved, status: transactionStatus(saved.status) });
        setQuery(saved.grantId);
        if (saved.status === "CONFIRMED") void inspect(saved.grantId);
      }
    } catch { /* Storage is optional for read-only inspection. */ }
  }, [storage, wallet, inspect]);

  useEffect(() => {
    if (!submission || !wallet) return;
    try { localStorage.setItem(storage, JSON.stringify(submission)); }
    catch { setError("Copy the transaction hash before leaving. Browser storage is unavailable."); }
    if (submission.status !== "PENDING") return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    async function checkReceipt(tx: Submission) {
      try {
        const response = await fetch(`/api/relay/status?txHash=${tx.hash}`, { cache: "no-store" });
        const json = await response.json();
        if (cancelled) return;
        const status = transactionStatus(json.status);
        if (status !== "PENDING") {
          setSubmission({ ...tx, status, feePayerStatus: json.feePayerStatus });
          void refreshChainState();
          if (status === "CONFIRMED") void inspect(tx.grantId);
          else setError("Transaction reverted. Refresh the grant and review the limits before trying again.");
          return;
        }
      } catch {
        if (!cancelled) setError("Receipt unavailable. Checking the original transaction again.");
      }
      if (!cancelled) timer = setTimeout(() => checkReceipt(tx), 10000);
    }
    void checkReceipt(submission);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [submission, wallet, storage, inspect, refreshChainState]);

  function prepare(action: GasKeyAction) {
    setError("");
    const approval: Approval | null = !blocker && wallet && state?.relayer.relayerAddress && state.wallet.nonce != null
      ? { ...action, walletAddress: wallet, opNonce: BigInt(state.wallet.nonce),
          deadline: now() + 300n, allowedRelayer: state.relayer.relayerAddress }
      : null;
    setReview({ action, approval, digest: approval && digestFor(approval) });
  }

  function preview(form: GrantForm) {
    try { prepare({ kind: "authorize", createParams: grantParams(form, wallet, now()) }); }
    catch (err) { setError(message(err)); }
  }

  async function approve() {
    if (!review?.approval || !review.digest || !metadata || blocker || busy || pending) return;
    const { approval, digest } = review;
    setBusy(true);
    setError("");
    try {
      if (approval.deadline <= now() || approval.opNonce.toString() !== state?.wallet.nonce ||
          approval.allowedRelayer !== state.relayer.relayerAddress ||
          (approval.kind === "authorize" && approval.createParams.validUntil <= now())) {
        throw new Error("Approval expired or wallet changed. Review again.");
      }
      const { assertion } = await authenticateBrowserPasskey({
        credentialIdHex: metadata.credentialIdHex, rpId: metadata.rpId, challengeBytes32: digest
      });
      const response = await fetch("/api/relay/execute", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chainId: config.network.chainId, walletAddress: wallet,
          preferSponsored: state.relayer.faucetEnabled, gasKeyCalldata: calldataFor(approval, assertion) })
      });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error);
      if (!isGrantId(result.txHash) || !isGrantId(result.grantId)) throw new Error("Check the wallet nonce before retrying.");
      setQuery(result.grantId);
      setSubmission({ feePayerStatus: result.feePayerStatus, hash: result.txHash, grantId: result.grantId, kind: approval.kind, status: "PENDING" });
      if (result.uncertain) setError("Broadcast uncertain. Tracking the original hash without resubmitting.");
    } catch (err) {
      setError(message(err));
      void refreshChainState();
    } finally {
      setBusy(false);
      setReview(null);
    }
  }

  return (
    <div className="space-y-5">
      {blocker && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary/25 bg-primary/5 p-4 text-sm">
          <span>{blocker} You can still preview permissions.</span>
          <Link className="font-medium text-primary hover:underline" href={!metadata || !unlocked ? "/" : "/wallet"}>
            {!metadata || !unlocked ? "Sign in" : "View wallet"}
          </Link>
        </div>
      )}
      {submission && (
        <div role="status" className="rounded-xl border bg-card p-4 text-sm">
          {submission.kind === "authorize" ? "Authorization" : "Revocation"} · {submission.status}
          {submission.feePayerStatus && <p>{feePayerStatusLabel(submission.feePayerStatus)}</p>}
          <a className="mt-1 block break-all font-mono text-xs text-primary hover:underline" target="_blank" rel="noreferrer"
            href={`${config.network.explorerUrl}/tx/${submission.hash}`}>{submission.hash}</a>
        </div>
      )}
      {error && <p role="alert" className="rounded-xl border border-destructive/40 bg-destructive/10 p-4 text-sm">{error}</p>}
      <div className="grid items-start gap-5 xl:grid-cols-2">
        <GrantEditor key={state?.wallet.erc20?.decimals ?? "raw"} tokenDecimals={state?.wallet.erc20?.decimals} review={preview} disabled={busy || pending} />
        <Card className="min-w-0">
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><KeyRound className="size-5 text-primary" />Check or revoke access</CardTitle>
            <p className="text-xs text-muted-foreground">Look up an active agent or paste a grant ID to check its history. Expired grants must be revoked before creating a replacement.</p>
          </CardHeader>
          <CardContent className="space-y-4">
            <details>
              <summary className="cursor-pointer text-sm text-muted-foreground">Wallet and registry addresses</summary>
              <Detail label="Wallet" value={wallet ?? "Sign in or watch a wallet"} />
              <Detail label="Registry" value={config.deployments.gasKeyRegistry ?? "Unavailable"} />
            </details>
            <form className="flex gap-2" onSubmit={e => { e.preventDefault(); void inspect(query.trim()); }}>
              <Input disabled={busy || pending} className="min-w-0 text-xs" aria-label="Agent address or grant ID" placeholder="Agent address or grant ID"
                value={query} onChange={e => { setQuery(e.target.value); setSnapshot(null); }} />
              <Button disabled={!wallet || busy || pending} aria-label="Read grant" size="icon" className="shrink-0"><Search className="size-4" /></Button>
            </form>
            {snapshot && (
              <>
                <GrantDetails snapshot={snapshot} />
                {!snapshot.grant.revoked && (
                  <Button variant="destructive" disabled={busy || pending || Boolean(blocker)} className="w-full"
                    onClick={() => prepare({ kind: "revoke", grantId: snapshot.grant.grantId, expectedAuthVersion: snapshot.grant.authVersion })}>
                    Review revocation
                  </Button>
                )}
              </>
            )}
          </CardContent>
        </Card>
      </div>
      <Dialog open={!!review} onOpenChange={open => { if (!open && !busy) setReview(null); }}>
        {review && (
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>{review.action.kind === "authorize" ? "Review agent permissions" : "Permanently revoke GasKey?"}</DialogTitle>
              <DialogDescription>
                {review.action.kind === "authorize"
                  ? "The agent may spend within these limits without another passkey prompt. Sponsor consent is separate."
                  : "This stops future use of this grant. Completed transactions cannot be undone."}
              </DialogDescription>
            </DialogHeader>
            <div className="min-w-0">
              <Detail label="Atlantic · 688689" value={wallet ?? "Preview only"} />
              {review.action.kind === "authorize" ? <Policy policy={review.action.createParams} tokenDecimals={state?.wallet.erc20?.decimals} /> : (
                <>
                  <Detail label="Grant ID" value={review.action.grantId} />
                  <Detail label="Agent" value={snapshot?.grant.agent ?? ""} />
                  <Detail label="Version" value={String(review.action.expectedAuthVersion)} />
                </>
              )}
              {review.approval && review.digest && (
                <>
                  <Detail label="Owner relayer" value={review.approval.allowedRelayer} />
                  {state?.relayer.faucetEnabled && (
                    <Detail label="Gas for this action" value="FaucetSponsor requested. A late rejection may charge the relayer." />
                  )}
                  {(state?.relayer.localWallet || state?.relayer.faucetEnabled) && (
                    <Detail label="Maximum relayer fee" value={review.action.kind === "revoke" ? "0.0045 test PHRS" : "0.0095 test PHRS"} />
                  )}
                  <Detail label="Sign before" value={new Date(Number(review.approval.deadline) * 1000).toISOString()} />
                  <details className="text-sm">
                    <summary className="cursor-pointer">Technical details</summary>
                    <Detail label="Wallet nonce" value={String(review.approval.opNonce)} />
                    <Detail label="EIP-712 digest" value={review.digest} />
                  </details>
                </>
              )}
            </div>
            {blocker && <p className="text-xs text-muted-foreground">{blocker}</p>}
            <Button disabled={busy || !!blocker || !review.approval} onClick={approve}
              variant={review.action.kind === "revoke" ? "destructive" : "default"}>
              <Fingerprint className="size-4" /> {busy ? "Waiting for approval…" : review.action.kind === "revoke" ? "Revoke with passkey" : "Authorize with passkey"}
            </Button>
          </DialogContent>
        )}
      </Dialog>
    </div>
  );
}
