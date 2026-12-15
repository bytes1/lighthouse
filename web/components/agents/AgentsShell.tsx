"use client";

import React, { useState } from "react";
import { Bot, Clock, KeyRound, ShieldAlert, ShieldCheck } from "lucide-react";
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
import type { GasKeyViewModel } from "@/lib/lighthouse/types";
import { type GasKeyDraftInput, validateGasKeyDraft } from "@/lib/utils";

const INITIAL_DRAFT: GasKeyDraftInput = {
  agentName: "",
  agentAddress: "",
  actionKind: "ERC20_TRANSFER",
  allowedToken: "",
  allowedRecipient: "",
  maxAssetSpend: "100",
  maxSpendPerTx: "25",
  requestedGasBudgetPhrs: "0.05",
  requestedTxQuota: "5",
  expiryHours: "24"
};

export function AgentsShell() {
  const [draft, setDraft] = useState<GasKeyDraftInput>(INITIAL_DRAFT);
  const [validationResult, setValidationResult] = useState<{
    valid: boolean;
    errors: Record<string, string>;
  } | null>(null);

  const customDeployed = hasCustomLighthouseDeployment();
  const grants: GasKeyViewModel[] = [];

  function handleValidateDraft(e: React.FormEvent) {
    e.preventDefault();
    setValidationResult(validateGasKeyDraft(draft));
  }

  return (
    <div className="grid gap-6 xl:grid-cols-12">
      {/* Left: GasKey Directory Schema */}
      <div className="space-y-6 xl:col-span-7">
        <Card>
          <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle>Unified secp256k1 GasKey Directory</CardTitle>
              <CardDescription>
                One agent key binds both ERC-20 asset permissions and native sponsor gas policies
              </CardDescription>
            </div>
            <StatusBadge
              status={customDeployed ? "ATLANTIC CONFIRMED — read-only" : "BLOCKED"}
            />
          </CardHeader>
          <CardContent className="space-y-4">
            {/* Schema Headers / Empty State */}
            <div className="overflow-x-auto rounded-xl border border-border/80">
              <table className="w-full min-w-[640px] text-left text-xs">
                <thead className="border-b border-border bg-muted/50 text-[11px] uppercase tracking-wider text-muted-foreground">
                  <tr>
                    <th className="px-3.5 py-2.5">Agent / Address</th>
                    <th className="px-3.5 py-2.5">Asset Scope</th>
                    <th className="px-3.5 py-2.5">Asset Budget</th>
                    <th className="px-3.5 py-2.5">Gas / Quota</th>
                    <th className="px-3.5 py-2.5">Expiry</th>
                    <th className="px-3.5 py-2.5">Sponsor / Status</th>
                  </tr>
                </thead>
                <tbody>
                  {grants.length === 0 && (
                    <tr>
                      <td colSpan={6} className="px-4 py-10 text-center">
                        <div className="mx-auto flex max-w-md flex-col items-center">
                          <Bot className="h-8 w-8 text-muted-foreground/60" />
                          <p className="mt-2.5 text-sm font-medium text-foreground">
                            {customDeployed
                              ? "No GasKey grants registered for watched wallet"
                              : "LighthouseGasKeyRegistry Not Deployed"}
                          </p>
                          <p className="mt-1 text-xs text-muted-foreground">
                            {LIGHTHOUSE_WEB_CONFIG.deployments.gasKeyRegistry
                              ? `Registry: ${LIGHTHOUSE_WEB_CONFIG.deployments.gasKeyRegistry}`
                              : "GasKey reads and passkey grant authorization activate once LighthouseGasKeyRegistry is deployed and Part 09 is completed."}
                          </p>
                        </div>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Lifecycle Status Legend */}
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5 text-xs">
                <div className="flex items-center gap-2 font-medium text-foreground">
                  <ShieldCheck className="h-3.5 w-3.5 text-primary" />
                  Lifecycle States
                </div>
                <p className="mt-1 text-muted-foreground">
                  Tracks <span className="font-mono text-foreground">ACTIVE</span>,{" "}
                  <span className="font-mono text-foreground">PENDING</span> sponsor consent,{" "}
                  <span className="font-mono text-foreground">EXPIRED</span>, and{" "}
                  <span className="font-mono text-foreground">REVOKED</span> keys per wallet.
                </p>
              </div>
              <div className="rounded-xl border border-border/70 bg-muted/30 p-3.5 text-xs">
                <div className="flex items-center gap-2 font-medium text-foreground">
                  <Clock className="h-3.5 w-3.5 text-primary" />
                  Independent Sponsor Consent
                </div>
                <p className="mt-1 text-muted-foreground">
                  Requested gas budgets stay provisional (`PENDING`) until the sponsor contract admin
                  approves them independently.
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Right: Create GasKey Form Shell */}
      <div className="xl:col-span-5">
        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-2">
              <CardTitle>Create GasKey Configuration</CardTitle>
              <KeyRound className="h-4 w-4 text-primary" />
            </div>
            <CardDescription>
              Draft and validate scoped agent permissions (Passkey signing activates in Part 09)
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleValidateDraft} className="space-y-3.5 text-xs">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="gk-agent-name" className="font-medium text-foreground">
                    Agent Name
                  </label>
                  <Input
                    id="gk-agent-name"
                    value={draft.agentName}
                    onChange={(e) => setDraft({ ...draft, agentName: e.target.value })}
                    placeholder="Treasury Rebalancer"
                  />
                  {validationResult?.errors.agentName && (
                    <p className="text-[11px] text-rose-500">{validationResult.errors.agentName}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <label htmlFor="gk-action" className="font-medium text-foreground">
                    Permitted Action
                  </label>
                  <select
                    id="gk-action"
                    value={draft.actionKind}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        actionKind: e.target.value as GasKeyDraftInput["actionKind"]
                      })
                    }
                    className="flex h-10 w-full rounded-xl border border-input bg-background/80 px-3 text-xs text-foreground"
                  >
                    <option value="ERC20_TRANSFER">ERC-20 Transfer</option>
                    <option value="APPROVED_SWAP">Approved DemoSwap</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="gk-agent-addr" className="font-medium text-foreground">
                  Agent Public Address (`secp256k1`)
                </label>
                <Input
                  id="gk-agent-addr"
                  value={draft.agentAddress}
                  onChange={(e) => setDraft({ ...draft, agentAddress: e.target.value })}
                  placeholder="0x..."
                  className="font-mono"
                />
                {validationResult?.errors.agentAddress && (
                  <p className="text-[11px] text-rose-500">{validationResult.errors.agentAddress}</p>
                )}
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="gk-token" className="font-medium text-foreground">
                    Allowed Token Address
                  </label>
                  <Input
                    id="gk-token"
                    value={draft.allowedToken}
                    onChange={(e) => setDraft({ ...draft, allowedToken: e.target.value })}
                    placeholder="0x..."
                    className="font-mono"
                  />
                  {validationResult?.errors.allowedToken && (
                    <p className="text-[11px] text-rose-500">{validationResult.errors.allowedToken}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <label htmlFor="gk-recipient" className="font-medium text-foreground">
                    Allowed Recipient
                  </label>
                  <Input
                    id="gk-recipient"
                    value={draft.allowedRecipient}
                    onChange={(e) => setDraft({ ...draft, allowedRecipient: e.target.value })}
                    placeholder="0x..."
                    className="font-mono"
                  />
                  {validationResult?.errors.allowedRecipient && (
                    <p className="text-[11px] text-rose-500">
                      {validationResult.errors.allowedRecipient}
                    </p>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <label htmlFor="gk-max-asset" className="font-medium text-foreground">
                    Cumulative Spend Cap
                  </label>
                  <Input
                    id="gk-max-asset"
                    type="number"
                    step="any"
                    value={draft.maxAssetSpend}
                    onChange={(e) => setDraft({ ...draft, maxAssetSpend: e.target.value })}
                    className="font-mono"
                  />
                  {validationResult?.errors.maxAssetSpend && (
                    <p className="text-[11px] text-rose-500">{validationResult.errors.maxAssetSpend}</p>
                  )}
                </div>

                <div className="space-y-1">
                  <label htmlFor="gk-per-tx" className="font-medium text-foreground">
                    Max Spend Per Tx
                  </label>
                  <Input
                    id="gk-per-tx"
                    type="number"
                    step="any"
                    value={draft.maxSpendPerTx}
                    onChange={(e) => setDraft({ ...draft, maxSpendPerTx: e.target.value })}
                    className="font-mono"
                  />
                  {validationResult?.errors.maxSpendPerTx && (
                    <p className="text-[11px] text-rose-500">{validationResult.errors.maxSpendPerTx}</p>
                  )}
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <label htmlFor="gk-gas" className="font-medium text-foreground">
                    Gas Budget (PHRS)
                  </label>
                  <Input
                    id="gk-gas"
                    type="number"
                    step="any"
                    value={draft.requestedGasBudgetPhrs}
                    onChange={(e) => setDraft({ ...draft, requestedGasBudgetPhrs: e.target.value })}
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="gk-quota" className="font-medium text-foreground">
                    Tx Quota
                  </label>
                  <Input
                    id="gk-quota"
                    type="number"
                    value={draft.requestedTxQuota}
                    onChange={(e) => setDraft({ ...draft, requestedTxQuota: e.target.value })}
                    className="font-mono"
                  />
                </div>
                <div className="space-y-1">
                  <label htmlFor="gk-expiry" className="font-medium text-foreground">
                    Expiry (hrs)
                  </label>
                  <Input
                    id="gk-expiry"
                    type="number"
                    value={draft.expiryHours}
                    onChange={(e) => setDraft({ ...draft, expiryHours: e.target.value })}
                    className="font-mono"
                  />
                </div>
              </div>

              {validationResult?.valid && (
                <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-3 text-emerald-700 dark:text-emerald-300">
                  Draft scope validated locally. Passkey EIP-712 GasKey signing and submission
                  activate in Part 09.
                </div>
              )}

              <div className="flex items-start gap-2 rounded-xl border border-border/70 bg-muted/40 p-3 text-[11px] text-muted-foreground">
                <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-500" />
                <span>
                  On-chain authorization is disabled in Part 07 so no GasKey transactions can be
                  triggered prematurely.
                </span>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <Button type="submit" variant="secondary" size="sm" className="flex-1">
                  Validate Scope
                </Button>
                <Button type="button" variant="default" size="sm" disabled className="flex-1">
                  Authorize GasKey (Part 09)
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
