import React from "react";
import { Badge } from "@/components/ui/badge";
import type { TruthfulStatusLabel } from "@/lib/lighthouse/types";

const VARIANT_MAP: Record<
  TruthfulStatusLabel,
  "default" | "success" | "warning" | "danger" | "secondary" | "simulated"
> = {
  "LOCAL PASS": "success",
  "ATLANTIC CONFIRMED": "success",
  FAILED: "danger",
  READY: "success",
  "ATLANTIC CONFIRMED — read-only": "default",
  SIMULATED: "simulated",
  BLOCKED: "danger",
  "NOT RUN": "secondary",
  UNKNOWN: "warning"
};

export function StatusBadge({ status }: { status: TruthfulStatusLabel }) {
  return <Badge variant={VARIANT_MAP[status]}>{status}</Badge>;
}

export function ContractCodeBadge({ found }: { found?: boolean | null }) {
  return <StatusBadge status={found == null ? "UNKNOWN" : found ? "ATLANTIC CONFIRMED — read-only" : "BLOCKED"} />;
}
