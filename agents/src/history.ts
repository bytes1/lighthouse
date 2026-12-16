import { appendFileSync, closeSync, mkdirSync, openSync, readFileSync, unlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Denied, requireSafe, type Log } from "./trading-agent.js";
import type { Attempt } from "./atlantic.js";

export function pathFor(root: string, id: string) {
  requireSafe(/^[a-z0-9][a-z0-9_-]{0,47}$/.test(id), "INVALID_JOB_ID");
  return join(root, id + ".jsonl");
}

export function submitted(root: string, id: string): Attempt {
  for (const line of readFileSync(pathFor(root, id), "utf8").split("\n")) {
    if (!line) continue;
    const row = JSON.parse(line);
    if (row.event === "submission" && /^0x[0-9a-f]{64}$/.test(row.hash)) return row;
  }
  throw new Denied("NO_SUBMISSION");
}

export function logger(file: string): Log {
  return (event, fields) => {
    const line = JSON.stringify({ at: new Date().toISOString(), event, ...fields },
      (_, v) => typeof v === "bigint" ? String(v) : v);
    appendFileSync(file, line + "\n", { flush: true });
    console.log(line);
  };
}

// One local runtime. A crash deliberately leaves a lock for operator reconciliation.
export async function withJob(root: string, id: string, account: string, run: (log: Log) => Promise<void>) {
  const file = pathFor(root, id);
  mkdirSync(root, { recursive: true });
  const lock = join(root, account.toLowerCase() + ".lock");
  try { closeSync(openSync(lock, "wx")); }
  catch { throw new Denied("AGENT_LOCKED"); }
  try {
    try { closeSync(openSync(file, "wx")); }
    catch { throw new Denied("JOB_ALREADY_EXISTS_OR_UNWRITABLE"); }
    const record = logger(file);
    const log: Log = (event, fields) => {
      if (event === "submission") {
        const nonce = String(fields?.nonce);
        requireSafe(/^\d+$/.test(nonce), "INVALID_NONCE");
        const marker = join(root, account.toLowerCase() + "-" + nonce + ".submitted");
        try {
          writeFileSync(marker, JSON.stringify({ id, hash: fields?.hash }), { flag: "wx", flush: true });
        } catch { throw new Denied("NONCE_ALREADY_RESERVED_OR_UNWRITABLE"); }
      }
      record(event, fields);
    };
    try {
      await run(log);
    } catch (error) {
      log("STOPPED", { reason: error instanceof Denied ? error.message : "TIMEOUT_OR_RUNTIME_ERROR" });
      throw error;
    }
  } finally {
    unlinkSync(lock);
  }
}
