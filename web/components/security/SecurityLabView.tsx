"use client";

import { ReceiptHistory } from "./ReceiptHistory";
import React from "react";
import { AlertTriangle, CheckCircle2, FileJson, ShieldCheck } from "lucide-react";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { EvidenceSectionCard, SecurityLabEvidencePayload } from "@/lib/lighthouse/types";

function EvidenceCardBlock({ item }: { item: EvidenceSectionCard }) {
  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3 pb-3">
        <div className="min-w-0 space-y-1">
          <CardTitle>{item.title}</CardTitle>
          <CardDescription className="break-all font-mono text-[11px]">{item.sourceFile}</CardDescription>
        </div>
        <StatusBadge status={item.status} />
      </CardHeader>
      <CardContent className="space-y-2.5 text-xs">
        <p className="text-foreground">{item.summary}</p>
        <ul className="space-y-1 text-muted-foreground">
          {item.details.map((d) => (
            <li key={d} className="flex items-start gap-2">
              <FileJson className="mt-0.5 h-3.5 w-3.5 shrink-0 text-primary" />
              <span className="break-all font-mono text-[11px]">{d}</span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

export function SecurityLabView({ initial }: { initial: SecurityLabEvidencePayload }) {
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-3 rounded-2xl border bg-card p-4 text-sm">
        <AlertTriangle className="mt-0.5 size-4 shrink-0 text-primary" />
        <p>Read-only evidence from Part 06. This page never submits transactions or replays assigned accounts.
          Local tests and simulations appear in a separate tab.</p>
      </div>

      {/* Tabs: Live Challenge Cases vs Local & Read-Only Proofs vs Prerequisites */}
      <Tabs defaultValue="challenge">
        <TabsList className="flex h-auto flex-wrap justify-start gap-1">
          <TabsTrigger value="challenge">Challenge cases</TabsTrigger>
          <TabsTrigger value="local">Local tests & probes</TabsTrigger>
          <TabsTrigger value="prereq">Prerequisites</TabsTrigger>
        </TabsList>

        <TabsContent value="challenge" className="grid gap-4 md:grid-cols-2">
          <div className="min-w-0 md:col-span-2"><ReceiptHistory history={initial.history} /></div>
          <EvidenceCardBlock item={initial.challengeCases.case5A} />
          <EvidenceCardBlock item={initial.challengeCases.case5B} />
          <EvidenceCardBlock item={initial.challengeCases.caseBControl} />
          <EvidenceCardBlock item={initial.challengeCases.case5C} />
        </TabsContent>

        <TabsContent value="local" className="grid gap-4 md:grid-cols-2">
          <p className="text-xs text-muted-foreground md:col-span-2">
            Part 04 local run only · Assigned quota consumed {initial.assignedQuotasConsumed ?? "unknown"} ·
            Concurrency slots consumed {initial.concurrencyPoolConsumed ?? "unknown"}
          </p>
          <EvidenceCardBlock item={initial.part01P256} />
          <EvidenceCardBlock item={initial.localSimulation.foundry50Tests} />
          <EvidenceCardBlock item={initial.localSimulation.sdk37Tests} />
          <EvidenceCardBlock item={initial.localSimulation.syntheticDryRun} />
        </TabsContent>

        <TabsContent value="prereq">
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle>Part 06 Prerequisite Matrix</CardTitle>
                <CardDescription>
                  Loaded from `evidence/part06/prerequisites.json`{" "}
                  {initial.prerequisites.blockNumber
                    ? `· Atlantic Block #${initial.prerequisites.blockNumber}`
                    : ""}
                </CardDescription>
              </div>
              <StatusBadge status={initial.prerequisites.status} />
            </CardHeader>
            <CardContent className="space-y-4">
              {initial.prerequisites.items.length > 0 ? (
                <div className="space-y-2 text-xs">
                  {initial.prerequisites.items.map((row) => (
                    <div
                      key={row.id}
                      className="flex flex-col justify-between gap-2 rounded-xl border border-border/70 bg-muted/30 px-3.5 py-2.5 sm:flex-row sm:items-center"
                    >
                      <div className="space-y-0.5">
                        <p className="font-medium text-foreground">{row.title}</p>
                        <p className="break-words text-muted-foreground">{row.detail}</p>
                      </div>
                      <StatusBadge status={row.status} />
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">
                  Run `pnpm verify:boundaries --check` to populate `evidence/part06/prerequisites.json`.
                </p>
              )}

              {initial.prerequisites.missingPrerequisites.length > 0 && (
                <div className="rounded-xl border border-border/80 bg-muted/40 p-3.5 text-xs">
                  <div className="flex items-center gap-2 font-semibold text-foreground">
                    <ShieldCheck className="h-4 w-4 text-primary" />
                    Missing at the time of the check
                  </div>
                  <ul className="mt-2 list-inside list-disc space-y-1 text-muted-foreground">
                    {initial.prerequisites.missingPrerequisites.map((m) => (
                      <li key={m}>{m}</li>
                    ))}
                  </ul>
                </div>
              )}

              <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-500" />
                <span>
                  Historical prerequisite snapshot. Current settings may differ.
                </span>
              </div>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
