import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import * as tls from "node:tls";
import { generatePrivateKey, privateKeyToAddress } from "viem/accounts";
import type { Hex } from "viem";
import { atlantic, connect, inspect } from "./atlantic.js";
import { demo, demoJob } from "./demo.js";
import { logger, pathFor, submitted, withJob } from "./history.js";
import { Denied, gatewayDecision, jobSchema, requireSafe, run } from "./trading-agent.js";

const local = (path: string) => fileURLToPath(new URL("../" + path, import.meta.url));
const root = local("../evidence/private/agent");
const envFile = local(".env");

async function main() {
  const { positionals, values } = parseArgs({
    allowPositionals: true,
    options: { ai: { type: "boolean" }, "authorize-live": { type: "boolean" },
      "accept-sender-risk": { type: "boolean" } }
  });
  const [mode = "demo", id] = positionals;
  requireSafe(positionals.length <= 2 && ["init", "demo", "check", "execute", "status"].includes(mode), "INVALID_COMMAND");
  if (mode === "init") {
    requireSafe(!existsSync(envFile), "LOCAL_ENV_EXISTS");
    const key = generatePrivateKey();
    writeFileSync(envFile, "AGENT_PRIVATE_KEY=" + key + "\n", { flag: "wx", mode: 0o600 });
    console.log("Public testnet agent address:", privateKeyToAddress(key));
    return;
  }

  const signal = AbortSignal.timeout(120000);
  if (mode === "demo") {
    requireSafe(!values.ai && !values["authorize-live"], "DEMO_ONLY");
    await withJob(root, id ?? "demo-" + Date.now(), "demo", async log => {
      log("start", { mode: "SIMULATED", controller: "deterministic non-AI" });
      await run(demoJob, demo(), log, signal, true);
    });
    return;
  }

  requireSafe(id, "JOB_ID_REQUIRED");
  if (existsSync(envFile)) process.loadEnvFile(envFile);
  if (process.platform === "win32" && typeof tls.setDefaultCACertificates === "function") {
    tls.setDefaultCACertificates([...new Set([...tls.getCACertificates(), ...tls.getCACertificates("system")])]);
  }
  if (mode === "status") {
    const attempt = submitted(root, id);
    logger(pathFor(root, id))("status", await inspect(connect(signal), attempt));
    return;
  }
  const live = mode === "execute";
  requireSafe(!live || (values["authorize-live"] && values["accept-sender-risk"]), "LIVE_APPROVAL_REQUIRED");
  requireSafe(!values.ai || live, "AI_REQUIRES_EXECUTE_MODE");
  const config = local("job.json");
  requireSafe(existsSync(config), "MISSING_AGENT_JOB_JSON");
  const parsed = jobSchema.safeParse(JSON.parse(readFileSync(config, "utf8")));
  requireSafe(parsed.success, "INVALID_AGENT_JOB");
  const job = parsed.data;
  const model = process.env.AGENT_MODEL;
  const apiKey = process.env.AI_GATEWAY_API_KEY;
  requireSafe(!values.ai || (model && apiKey), "MODEL_UNAVAILABLE");
  const signerKey = () => {
    const key = process.env.AGENT_PRIVATE_KEY;
    requireSafe(key && /^0x[0-9a-f]{64}$/i.test(key), "MISSING_LOCAL_SIGNER");
    return key as Hex;
  };
  await withJob(root, id, job.agent, async log => {
    log("start", { mode: live ? "ATLANTIC_REQUEST" : "READ_ONLY", controller: values.ai ? "AI" : "deterministic non-AI",
      agent: job.agent, grantId: job.grantId, wallet: job.wallet });
    const api = atlantic(job, connect(signal), log, signal, live ? signerKey : undefined);
    await run(job, api, log, signal, live, values.ai ? gatewayDecision(model!, apiKey!) : undefined);
  });
}

main().catch(error => {
  // Never print raw provider errors, process arguments, signed payloads or RPC URLs.
  console.error(error instanceof Denied ? error.message : "Agent stopped. Inspect the local job history before continuing.");
  process.exitCode = 1;
});
