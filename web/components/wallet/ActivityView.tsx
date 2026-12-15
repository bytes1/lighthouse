"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Activity, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card";
import { StatusBadge } from "@/components/ui/status-badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const CATEGORIES = [
  { id: "all", label: "All Activity" },
  { id: "owner", label: "Owner Passkey" },
  { id: "gaskey", label: "GasKey Execution" },
  { id: "sponsored", label: "0x53 Sponsored" },
  { id: "rejected", label: "Rejected / Reverted" }
] as const;

export function ActivityView() {
  const [tab, setTab] = useState<string>("all");

  return (
    <Card>
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-4">
        <div>
          <CardTitle>Transaction & Sponsorship Activity</CardTitle>
          <CardDescription>
            Reconciled owner, GasKey, and 0x53 settlement records without fabricated placeholders
          </CardDescription>
        </div>
        <StatusBadge status="NOT RUN" />
      </CardHeader>
      <CardContent>
        <Tabs value={tab} onValueChange={setTab}>
          <TabsList className="flex h-auto flex-wrap justify-start gap-1">
            {CATEGORIES.map((c) => (
              <TabsTrigger key={c.id} value={c.id}>
                {c.label}
              </TabsTrigger>
            ))}
          </TabsList>

          {CATEGORIES.map((c) => (
            <TabsContent key={c.id} value={c.id}>
              <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border py-12 text-center">
                <Activity className="h-9 w-9 text-muted-foreground/60" />
                <p className="mt-3 text-sm font-medium text-foreground">
                  No live {c.id === "all" ? "" : `${c.label.toLowerCase()} `}transactions on Atlantic
                </p>
                <p className="mt-1 max-w-md text-xs text-muted-foreground">
                  Part 07 intentionally keeps transaction submission disabled. Local contract tests
                  and simulated boundary runs are audited separately inside the Security Lab.
                </p>
                <Button asChild variant="outline" size="sm" className="mt-4">
                  <Link href="/security-lab">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    View Local & Read-Only Proofs
                  </Link>
                </Button>
              </div>
            </TabsContent>
          ))}
        </Tabs>
      </CardContent>
    </Card>
  );
}
