"use client";

import React, { useState } from "react";
import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Fingerprint, ShieldAlert, Wallet } from "lucide-react";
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
import { LIGHTHOUSE_WEB_CONFIG, hasCustomLighthouseDeployment } from "@/config/lighthouse";
import { useNetworkStatus } from "@/hooks/useNetworkStatus";
import { usePasskeyCapabilities } from "@/hooks/usePasskeyCapabilities";
import { useWatchedWallet } from "@/hooks/useWatchedWallet";
import { formatWeiToPhrs, validateAddressInput } from "@/lib/utils";

export function WalletView() {
  const { watchedAddress } = useWatchedWallet();
  const { data: network } = useNetworkStatus(watchedAddress);
  const caps = usePasskeyCapabilities();

  const [recipient, setRecipient] = useState("");
  const [amount, setAmount] = useState("");
  const [validationMsg, setValidationMsg] = useState<string | null>(null);

  const customDeployed = hasCustomLighthouseDeployment();

  function handleValidateTransfer(e: React.FormEvent) {
    e.preventDefault();
    const addr = validateAddressInput(recipient);
    if (!addr.valid) {
      setValidationMsg(addr.error ?? "Invalid recipient");
      return;
    }
    const amt = Number(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setValidationMsg("Amount must be greater than zero.");
      return;
    }
    setValidationMsg(
      `Validated draft transfer of ${amount} PHRS to ${addr.normalized}. Execution requires Part 08 passkey ceremony & relayer.`
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-6 lg:col-span-7">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between">
            <div>
              <CardTitle>Watched Smart Account</CardTitle>
              <CardDescription>Canonical balance and deployment status on Atlantic</CardDescription>
            </div>
            <StatusBadge
              status={
                !watchedAddress
                  ? "NOT RUN"
                  : network?.watchedWallet.deployed
                    ? "ATLANTIC CONFIRMED — read-only"
                    : "BLOCKED"
              }
            />
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-xl border border-border/80 bg-muted/40 p-4">
              <p className="text-xs text-muted-foreground">Active Wallet Address</p>
              <p className="mt-1 break-all font-mono text-sm text-foreground">
                {watchedAddress ?? "No wallet selected"}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3 text-xs">
                <span className="text-muted-foreground">Native Balance</span>
                <span className="font-mono text-sm font-semibold tabular-nums text-foreground">
                  {watchedAddress
                    ? `${formatWeiToPhrs(network?.watchedWallet.nativeBalanceWei)} PHRS`
                    : "Unavailable"}
                </span>
              </div>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2.5">
                <span className="text-muted-foreground">Factory CREATE2 Contract</span>
                <span className="font-mono text-foreground">
                  {LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory ?? "Not Deployed"}
                </span>
              </div>
              <div className="flex items-center justify-between rounded-xl border border-border/70 px-3.5 py-2.5">
                <span className="text-muted-foreground">WebAuthn Verifier (0x100)</span>
                <span className="font-mono text-foreground">
                  {LIGHTHOUSE_WEB_CONFIG.deployments.webAuthnVerifier ?? "Not Deployed"}
                </span>
              </div>
            </div>

            {!watchedAddress && (
              <Button asChild variant="outline" size="sm">
                <Link href="/settings">Set Watched Wallet Address</Link>
              </Button>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>ERC-20 & Demo Assets</CardTitle>
            <CardDescription>
              Real token balances appear only after contracts deploy cleanly to Atlantic
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-center justify-between rounded-xl border border-dashed border-border p-4 text-xs">
              <div className="flex items-center gap-3">
                <Wallet className="h-5 w-5 text-muted-foreground" />
                <div>
                  <p className="font-medium text-foreground">MockUSDC & DemoSwap Pool</p>
                  <p className="text-muted-foreground">
                    {customDeployed ? "No tokens held" : "Demo contracts not deployed yet"}
                  </p>
                </div>
              </div>
              <StatusBadge status={customDeployed ? "ATLANTIC CONFIRMED — read-only" : "BLOCKED"} />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Right Column: Operation Shell + Passkey Gate */}
      <div className="space-y-6 lg:col-span-5">
        <Card>
          <CardHeader>
            <CardTitle>Owner Transfer & Receive</CardTitle>
            <CardDescription>
              Input validation works offline; execution binds EIP-712 WebAuthn passkeys in Part 08
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleValidateTransfer} className="space-y-4">
              <div className="space-y-1.5">
                <label htmlFor="wallet-recipient" className="text-xs font-medium text-foreground">
                  Recipient Address
                </label>
                <Input
                  id="wallet-recipient"
                  value={recipient}
                  onChange={(e) => setRecipient(e.target.value)}
                  placeholder="0x..."
                  className="font-mono text-xs"
                />
              </div>

              <div className="space-y-1.5">
                <label htmlFor="wallet-amount" className="text-xs font-medium text-foreground">
                  Amount (PHRS)
                </label>
                <Input
                  id="wallet-amount"
                  type="number"
                  step="any"
                  min="0"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                  placeholder="0.00"
                  className="font-mono text-xs"
                />
              </div>

              {validationMsg && (
                <p className="rounded-xl border border-border bg-muted/50 p-3 text-xs text-foreground">
                  {validationMsg}
                </p>
              )}

              <div className="flex flex-wrap gap-2">
                <Button type="submit" variant="default" size="sm" className="flex-1">
                  <ArrowUpRight className="h-3.5 w-3.5" />
                  Validate Operation
                </Button>
                <Button type="button" variant="outline" size="sm" disabled>
                  <ArrowDownLeft className="h-3.5 w-3.5" />
                  Sign & Relay (Part 08)
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between">
              <CardTitle>Browser Passkey Readiness</CardTitle>
              <Fingerprint className="h-4 w-4 text-primary" />
            </div>
          </CardHeader>
          <CardContent className="space-y-2 text-xs text-muted-foreground">
            <div className="flex justify-between">
              <span>Secure Context</span>
              <span className="font-mono text-foreground">
                {caps.isSecureContext ? "Yes" : "No"}
              </span>
            </div>
            <div className="flex justify-between">
              <span>PublicKeyCredential</span>
              <span className="font-mono text-foreground">
                {caps.webAuthnSupported ? "Available" : "Missing"}
              </span>
            </div>
            <div className="mt-2 flex items-start gap-2 rounded-xl border border-border/70 bg-muted/40 p-3">
              <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
              <span>Full passkey credential enrollment and owner relaying belong to Part 08.</span>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
