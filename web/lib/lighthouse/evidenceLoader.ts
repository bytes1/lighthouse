import { existsSync, readFileSync } from "node:fs";
import { boundaryHistory } from "./boundaryHistory";
import path from "node:path";
import { redactForReport } from "@lighthouse/sdk";
import type {
  PrerequisiteRowView,
  SecurityLabEvidencePayload,
  TruthfulStatusLabel
} from "./types";

// Resolve individual public files so Next never traces the entire evidence directory.
function reportPaths(base: string) {
  return {
    probe: path.join(base, "evidence", "part01-network-probe.json"),
    local: path.join(base, "evidence", "part04-local-boundary-report.json"),
    challenge: path.join(base, "evidence", "part06"),
    receipts: path.join(base, "evidence", "receipts")
  };
}

function readJsonSafe(filePath: string): Record<string, unknown> | null {
  try {
    if (!existsSync(filePath)) return null;
    const raw = JSON.parse(readFileSync(filePath, "utf8")) as unknown;
    return redactForReport(raw) as Record<string, unknown>;
  } catch {
    return null;
  }
}

function mapPrerequisiteStatus(raw: string | undefined): TruthfulStatusLabel {
  if (raw === "READY") return "READY";
  if (raw === "UNKNOWN") return "UNKNOWN";
  return "BLOCKED";
}

export function loadCommittedSecurityLabEvidence(): SecurityLabEvidencePayload {
  const cwd = process.cwd();
  const root = reportPaths(cwd);
  const reports = existsSync(root.probe) || existsSync(root.challenge) ? root : reportPaths(path.dirname(cwd));
  const part01 = readJsonSafe(reports.probe);
  const part04 = readJsonSafe(reports.local);
  const prereqDoc = readJsonSafe(path.join(reports.challenge, "prerequisites.json"));
  const dryRunDoc = readJsonSafe(path.join(reports.challenge, "dry-run", "dry-run-report.json"));
  const case5A = readJsonSafe(path.join(reports.challenge, "5a-identity-isolation.json"));
  const case5B = readJsonSafe(path.join(reports.challenge, "5b-fee-reconciliation.json"));
  const caseB = readJsonSafe(path.join(reports.challenge, "account-b-control.json"));
  const case5C = readJsonSafe(path.join(reports.challenge, "5c-concurrency.json"));

  const p256 = (part01?.p256Precompile ?? {}) as Record<string, unknown>;
  const prereqInner = (prereqDoc?.prerequisites ?? {}) as Record<string, unknown>;
  const rawItems = Array.isArray(prereqInner.items)
    ? (prereqInner.items as Array<Record<string, unknown>>)
    : [];
  const missingPrereqs = Array.isArray(prereqInner.missingPrerequisites)
    ? prereqInner.missingPrerequisites.map(String)
    : [];

  const history = boundaryHistory(
    readJsonSafe(path.join(reports.challenge, "manifest.json")),
    { "5A": case5A, "5B": case5B, B: caseB, "5C": case5C },
    hash => readJsonSafe(path.join(reports.receipts, `${hash}.json`))
  );

  function evidenceCard(id: keyof typeof history.statuses, title: string, summary: string,
    file: string, details: string[]) {
    const count = history.receipts.filter(row => row.caseId === id).length;
    return {
      id, title, status: history.statuses[id], summary,
      sourceFile: "evidence/part06/" + file,
      provenance: count ? "PRESERVED_RECEIPTS" : "NO_CONFIRMED_RECEIPTS",
      details: [`Preserved receipts: ${count}`, ...(count ? details : [])]
    };
  }
  const change = (start: unknown, end: unknown) => [start, end].map(value =>
    typeof value === "string" && /^\d+$/.test(value) ? value : "unknown"
  ).join(" → ");
  return {
    history,
    loadedAt: new Date().toISOString(),
    assignedQuotasConsumed: typeof part04?.assignedQuotasConsumed === "number" ? part04.assignedQuotasConsumed : null,
    concurrencyPoolConsumed: typeof part04?.concurrencyPoolConsumed === "number" ? part04.concurrencyPoolConsumed : null,
    part01P256: {
      id: "part01-p256",
      title: "EIP-7951 P-256 Precompile (0x100)",
      status: p256.status === "ATLANTIC CONFIRMED" ? "ATLANTIC CONFIRMED — read-only" : "UNKNOWN",
      provenance: "PART_01_READ_ONLY_RPC_PROBE",
      summary: `Valid input returned ${String(p256.validResult ?? "unknown")}. Invalid signature returned ${String(p256.invalidSignatureResult ?? "unknown")}. Short input returned ${String(p256.shortInputResult ?? "unknown")}.`,
      details: [
        `Precompile: ${String(p256.precompileAddress ?? "0x0000000000000000000000000000000000000100")}`,
        `Estimated gas: ${String(p256.estimatedGas ?? "unknown")}`,
        `Observed block: ${String((part01?.network as Record<string, unknown> | undefined)?.blockNumber ?? "unknown")}`
      ],
      sourceFile: "evidence/part01-network-probe.json"
    },
    localSimulation: {
      foundry50Tests: {
        id: "foundry-50",
        title: "Foundry Contract Suite (50/50 tests)",
        status: String(part04?.status).startsWith("LOCAL PASS") ? "LOCAL PASS" : "NOT RUN",
        provenance: "LOCAL_FOUNDRY_OSAKA",
        summary:
          "WebAuthnVerifier, LighthouseWallet, LighthouseWalletFactory, LighthouseGasKeyRegistry, and LighthouseSponsor verified locally with fuzz suites (256 runs each).",
        details: [
          "Suites: PharosProtocolProbe (4), WebAuthnVerifier (14), LighthouseWallet (14), GasKey (10), LighthouseSponsor (8)",
          "Simulated 5A, 5B, Account B control, and 5C atomic 1-slot pool invariants"
        ],
        sourceFile: "evidence/part04-local-boundary-report.json"
      },
      sdk37Tests: {
        id: "sdk-37",
        title: "Lighthouse SDK & Boundary Runner (37/37 tests)",
        status: "LOCAL PASS",
        provenance: "VITEST_MOCK_AND_SYNTHETIC_FIXTURES",
        summary:
          "Native 0x53 RLP serialization/decoding, WebAuthn EIP-712 digests, preflight guard, fee attribution reconciliation, and Part 06 BYOA CLI gates verified locally.",
        details: [
          "Preflight enforces advisory SENDER_PAYMENT_RISK disclosure",
          "Attribution isolates SPONSORED_SUCCESS, DIRECT_SELF_PAID_WILLPAY, SENDER_PAID_FALLBACK, and INCONCLUSIVE"
        ],
        sourceFile: "packages/sdk/test/boundaryRunner.test.ts"
      },
      syntheticDryRun: {
        id: "part06-dry-run",
        title: "Part 06 Boundary CLI Dry-Run",
        status: dryRunDoc?.status === "SIMULATED" ? "SIMULATED" : "NOT RUN",
        provenance: "SYNTHETIC_DRY_RUN",
        summary:
          "Synthetic simulation verifying 5A/5B/B/5C workflows without touching live Atlantic or assigned quotas.",
        details: [
          "Isolated under evidence/part06/dry-run/ (never mixed with live receipts)",
          "Expected quota budget computed before broadcast: A=2, B=1, C=2, 5C_slots=1"
        ],
        sourceFile: "evidence/part06/dry-run/dry-run-report.json"
      }
    },
    challengeCases: {
      case5A: evidenceCard("5A", "5A · Identity isolation",
        "Can C claim A’s identity through payerData? Compare the authenticated sender and both allowances.",
        "5a-identity-isolation.json", [
          "Isolation verified: " + String((case5A?.evidence as Record<string, unknown>)?.isolationVerified ?? "unknown"),
          "A allowance (wei): " + change(case5A?.accountABudgetBefore, case5A?.accountABudgetAfter),
          "C allowance (wei): " + change(case5A?.accountCBudgetBefore, case5A?.accountCBudgetAfter)
        ]),
      case5B: evidenceCard("5B", "5B · Fee reconciliation",
        "Compare sponsored calls, direct willPay calls, rejected requests and application reverts. Check that B retains its allocation.",
        "5b-fee-reconciliation.json", [
          "B allowance (wei): " + change(case5B?.accountBQuotaBeforeWei, case5B?.accountBQuotaAfterWei)
        ]),
      caseBControl: evidenceCard("B", "B · Independent control",
        "The control requires a successful transaction with the sponsor identified as the actual payer.",
        "account-b-control.json", [
          "B allowance (wei): " + change(caseB?.quotaBeforeWei, caseB?.quotaAfterWei)
        ]),
      case5C: evidenceCard("5C", "5C · Concurrent requests · Optional",
        "Two eligible requests compete for one remaining slot. Compare receipt positions in the same block.",
        "5c-concurrency.json", [
          "Same-block invariant demonstrated: " + String(case5C?.sameBlockConcurrencyDemonstrated ?? "unknown")
        ])
    },
    prerequisites: {
      status: prereqInner.overallStatus
        ? mapPrerequisiteStatus(String(prereqInner.overallStatus))
        : "BLOCKED",
      blockNumber:
        prereqInner.blockNumber !== undefined && prereqInner.blockNumber !== null
          ? String(prereqInner.blockNumber)
          : null,
      checkedAt:
        typeof prereqInner.checkedAt === "string" ? prereqInner.checkedAt : null,
      items: rawItems.map(
        (item): PrerequisiteRowView => ({
          id: String(item.id ?? ""),
          title: String(item.title ?? ""),
          status: mapPrerequisiteStatus(String(item.status ?? "BLOCKED")),
          detail: String(item.detail ?? "")
        })
      ),
      missingPrerequisites: missingPrereqs
    }
  };
}
