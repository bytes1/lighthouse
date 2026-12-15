import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  buildBoundaryExecutionPlan,
  createEmptyManifest,
  createHttpJsonRpcTransport,
  executeBoundarySuite,
  loadBoundaryConfigFromEnv,
  redactForReport,
  renderPart06SummaryMarkdown,
  serializeEvidenceReport
} from "../packages/sdk/dist/index.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = path.resolve(__dirname, "..");
const EVIDENCE_PART06_DIR = path.join(ROOT_DIR, "evidence", "part06");
const DRY_RUN_DIR = path.join(EVIDENCE_PART06_DIR, "dry-run");
const RECEIPTS_DIR = path.join(ROOT_DIR, "evidence", "receipts");
const MANIFEST_PATH = path.join(EVIDENCE_PART06_DIR, "manifest.json");

function loadReadOnlyDotEnv(baseEnv) {
  const merged = { ...baseEnv };
  const envPath = path.join(ROOT_DIR, ".env");
  if (!existsSync(envPath)) {
    return merged;
  }
  const content = readFileSync(envPath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eqIdx = line.indexOf("=");
    if (eqIdx <= 0) continue;
    const key = line.slice(0, eqIdx).trim();
    let val = line.slice(eqIdx + 1).trim();
    if (
      (val.startsWith("\"") && val.endsWith("\"")) ||
      (val.startsWith("'") && val.endsWith("'"))
    ) {
      val = val.slice(1, -1);
    }
    if (merged[key] === undefined) {
      merged[key] = val;
    }
  }
  return merged;
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token.startsWith("--")) {
      const eq = token.indexOf("=");
      if (eq !== -1) {
        args[token.slice(2, eq)] = token.slice(eq + 1);
      } else {
        const key = token.slice(2);
        const next = argv[i + 1];
        if (!next || next.startsWith("--")) {
          args[key] = true;
        } else {
          args[key] = next;
          i++;
        }
      }
    } else if (token === "-h") {
      args.help = true;
    } else {
      args._.push(token);
    }
  }
  return args;
}

function parseCaseSelection(rawCase) {
  if (!rawCase || rawCase === true || String(rawCase).toLowerCase() === "all") {
    return ["5A", "5B", "B", "5C"];
  }
  const valid = new Set(["5A", "5B", "B", "5C", "CUSTOM"]);
  const parts = String(rawCase)
    .split(",")
    .map((p) => p.trim().toUpperCase())
    .filter(Boolean);
  for (const p of parts) {
    if (!valid.has(p)) {
      throw new Error(`Unsupported case '${p}'. Valid: 5A, 5B, B, 5C, CUSTOM, all`);
    }
  }
  return parts;
}

function printHelp() {
  console.log(`Lighthouse Part 06 Mandatory Challenge Boundary Verification CLI

Usage:
  pnpm verify:boundaries [--check | --dry-run | --execute] [options]

Modes (defaults to --check, strictly read-only):
  --check                     Read-only Atlantic prerequisite check & quota inspection
  --dry-run                   Deterministic local/synthetic simulation (never touches Atlantic or assigned quotas)
  --execute                   Explicitly authorized Atlantic execution (requires --authorize-live --confirm-quota-plan)

Options:
  --case <5A|5B|B|5C|CUSTOM|all>   Select case(s) to plan/run (default for --check/--dry-run: 5A,5B,B,5C)
  --authorize-live                 Explicit authorization to broadcast live Atlantic tx(s)
  --confirm-quota-plan             Confirm expected A/B/C and concurrency pool consumption
  --resume                         Reconcile pending/ambiguous manifest txHashes before continuing
  --rpc <url>                      Override PHAROS_RPC_URL
  --json                           Machine-readable JSON stdout
  --help                           Show this help

Safety invariants:
  - Never prints, serializes, or writes private keys.
  - Never mixes synthetic --dry-run artifacts with live evidence/receipts/ or live case JSON files.
  - Never retries ambiguous broadcasts automatically.`);
}

function ensureDirectories() {
  mkdirSync(EVIDENCE_PART06_DIR, { recursive: true });
  mkdirSync(DRY_RUN_DIR, { recursive: true });
  mkdirSync(RECEIPTS_DIR, { recursive: true });
}

function writePlaceholderIfMissing(filePath, payload) {
  if (!existsSync(filePath)) {
    writeFileSync(filePath, `${serializeEvidenceReport(payload)}\n`, "utf8");
  }
}

function createFileManifestStore(config) {
  return {
    async load() {
      if (existsSync(MANIFEST_PATH)) {
        return JSON.parse(readFileSync(MANIFEST_PATH, "utf8"));
      }
      return createEmptyManifest(config);
    },
    async save(manifest) {
      ensureDirectories();
      writeFileSync(MANIFEST_PATH, `${serializeEvidenceReport(manifest)}\n`, "utf8");
    }
  };
}

async function fileReceiptSink(txHash, payload) {
  ensureDirectories();
  const relPath = `evidence/receipts/${txHash}.json`;
  const fullPath = path.join(ROOT_DIR, relPath);
  writeFileSync(fullPath, `${serializeEvidenceReport(payload)}\n`, "utf8");
  return relPath;
}

async function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    printHelp();
    process.exit(0);
  }

  const mode = args.execute ? "EXECUTE" : args["dry-run"] ? "DRY_RUN" : "CHECK";
  const cases = parseCaseSelection(
    args.case ?? (mode === "EXECUTE" ? "5A,5B,B" : "all")
  );

  const env = loadReadOnlyDotEnv(process.env);
  if (typeof args.rpc === "string") {
    env.PHAROS_RPC_URL = args.rpc;
  }

  const config = loadBoundaryConfigFromEnv(env);
  const transport = createHttpJsonRpcTransport(config.rpcUrl);
  const manifestStore = createFileManifestStore(config);

  if (mode === "DRY_RUN") {
    ensureDirectories();
    const res = await executeBoundarySuite({
      mode: "DRY_RUN",
      cases,
      transport,
      config
    });
    const outPath = path.join(DRY_RUN_DIR, "dry-run-report.json");
    writeFileSync(outPath, `${serializeEvidenceReport(res)}\n`, "utf8");
    writeFileSync(
      path.join(DRY_RUN_DIR, "summary.md"),
      res.summaryMarkdown,
      "utf8"
    );

    if (args.json) {
      console.log(serializeEvidenceReport({ dryRunReportPath: "evidence/part06/dry-run/dry-run-report.json", ...res }));
    } else {
      console.log(`DRY_RUN complete (SIMULATED — zero live broadcasts).`);
      console.log(`Report written cleanly to: evidence/part06/dry-run/dry-run-report.json`);
      console.log(`Plan A=${res.plan.totalExpectedAccountAQuotaCost}, B=${res.plan.totalExpectedAccountBQuotaCost}, 5C_slots=${res.plan.totalExpectedConcurrencyPoolSlotCost}`);
    }
    return;
  }

  if (mode === "CHECK") {
    ensureDirectories();
    const res = await executeBoundarySuite({
      mode: "CHECK",
      cases,
      transport,
      config
    });

    writeFileSync(
      path.join(EVIDENCE_PART06_DIR, "prerequisites.json"),
      `${serializeEvidenceReport({
        provenance: res.provenance,
        prerequisites: res.prerequisites,
        executionPlan: buildBoundaryExecutionPlan(config, cases)
      })}\n`,
      "utf8"
    );

    // Initialize honest NOT RUN / BLOCKED placeholders only if absent
    const baseBlockedMeta = {
      status: "NOT RUN",
      liveExecutionReady: res.prerequisites.readyForOfficialLiveExecution,
      missingPrerequisites: res.prerequisites.missingPrerequisites,
      note: "Live Atlantic verification not executed yet; synthetic dry-run artifacts are stored separately in evidence/part06/dry-run/."
    };
    writePlaceholderIfMissing(MANIFEST_PATH, createEmptyManifest(config));
    writePlaceholderIfMissing(path.join(EVIDENCE_PART06_DIR, "5a-identity-isolation.json"), {
      challenge: "5A_IDENTITY_AND_CALL_ISOLATION",
      ...baseBlockedMeta
    });
    writePlaceholderIfMissing(path.join(EVIDENCE_PART06_DIR, "5b-fee-reconciliation.json"), {
      challenge: "5B_FEE_ATTRIBUTION_AND_QUOTA_ACCOUNTING",
      ...baseBlockedMeta
    });
    writePlaceholderIfMissing(path.join(EVIDENCE_PART06_DIR, "account-b-control.json"), {
      challenge: "ACCOUNT_B_CONTROL",
      ...baseBlockedMeta
    });
    writePlaceholderIfMissing(path.join(EVIDENCE_PART06_DIR, "5c-concurrency.json"), {
      challenge: "5C_CONCURRENCY_QUOTA_RACE",
      optional: true,
      ...baseBlockedMeta
    });

    if (!existsSync(path.join(EVIDENCE_PART06_DIR, "summary.md"))) {
      writeFileSync(
        path.join(EVIDENCE_PART06_DIR, "summary.md"),
        res.summaryMarkdown,
        "utf8"
      );
    } else {
      // Refresh summary only if manifest shows all NOT RUN (do not overwrite confirmed live summary)
      const manifest = await manifestStore.load();
      const anyLiveCompleted = Object.values(manifest.cases).some(
        (c) => c.status === "COMPLETED" || c.status === "IN_PROGRESS"
      );
      if (!anyLiveCompleted) {
        writeFileSync(path.join(EVIDENCE_PART06_DIR, "summary.md"), res.summaryMarkdown, "utf8");
      }
    }

    if (args.json) {
      console.log(serializeEvidenceReport(res));
    } else {
      console.log(`CHECK complete (strictly read-only). Overall prerequisite status: ${res.prerequisites.overallStatus}`);
      for (const item of res.prerequisites.items) {
        console.log(`  [${item.status}] ${item.title}: ${item.detail}`);
      }
      if (res.prerequisites.missingPrerequisites.length > 0) {
        console.log("\nMissing prerequisites:");
        for (const m of res.prerequisites.missingPrerequisites) {
          console.log(`  - ${m}`);
        }
      }
      console.log("\nWritten: evidence/part06/prerequisites.json and evidence/part06/summary.md");
    }
    return;
  }

  // EXECUTE mode
  ensureDirectories();
  const authorizeLive = Boolean(args["authorize-live"]);
  const confirmQuotaPlan = Boolean(args["confirm-quota-plan"]);

  const res = await executeBoundarySuite({
    mode: "EXECUTE",
    cases,
    transport,
    config,
    manifestStore,
    receiptSink: fileReceiptSink,
    authorization: {
      authorizeLive,
      confirmQuotaPlan
    },
    resume: Boolean(args.resume)
  });

  writeFileSync(
    path.join(EVIDENCE_PART06_DIR, "prerequisites.json"),
    `${serializeEvidenceReport({
      provenance: res.provenance,
      prerequisites: res.prerequisites,
      executionPlan: res.plan
    })}\n`,
    "utf8"
  );

  if (res.case5A) {
    writeFileSync(
      path.join(EVIDENCE_PART06_DIR, "5a-identity-isolation.json"),
      `${serializeEvidenceReport(res.case5A)}\n`,
      "utf8"
    );
  }
  if (res.case5B) {
    writeFileSync(
      path.join(EVIDENCE_PART06_DIR, "5b-fee-reconciliation.json"),
      `${serializeEvidenceReport(res.case5B)}\n`,
      "utf8"
    );
  }
  if (res.caseBControl) {
    writeFileSync(
      path.join(EVIDENCE_PART06_DIR, "account-b-control.json"),
      `${serializeEvidenceReport(res.caseBControl)}\n`,
      "utf8"
    );
  }
  if (res.case5C) {
    writeFileSync(
      path.join(EVIDENCE_PART06_DIR, "5c-concurrency.json"),
      `${serializeEvidenceReport(res.case5C)}\n`,
      "utf8"
    );
  }

  // Re-render live summary when live cases ran cleanly, or preserve blocked reason
  writeFileSync(
    path.join(EVIDENCE_PART06_DIR, "summary.md"),
    res.summaryMarkdown || renderPart06SummaryMarkdown(res),
    "utf8"
  );

  if (args.json) {
    console.log(serializeEvidenceReport(res));
  } else {
    console.log(`EXECUTE finished with status: ${res.status}`);
    if (res.blockedReason) {
      console.error(`Blocked/Stopped: ${res.blockedReason}`);
    }
  }

  if (res.status === "BLOCKED" || res.status === "FAILED") {
    process.exit(1);
  }
}

main().catch((err) => {
  const msg = err instanceof Error ? err.message : String(err);
  console.error(JSON.stringify(redactForReport({ error: msg }), null, 2));
  process.exit(1);
});
