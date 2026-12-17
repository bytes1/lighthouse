import { createPublicClient, http } from "viem";
import { PHAROS_ATLANTIC } from "../dist/network.js";
import { previewStep2 } from "../dist/step2.js";
import { writeFileSync } from "node:fs";

const args = process.argv.slice(2);
if (args.length && (args.length !== 1 || args[0] !== "--save")) {
  throw Error("Usage: pnpm verify:step2 [--save] (read-only)");
}
const client = createPublicClient({ transport: http(PHAROS_ATLANTIC.rpcUrl, { retryCount: 0 }) });
const report = await previewStep2(client);
const json = JSON.stringify(report, (_, v) => typeof v === "bigint" ? String(v) : v, 2);
console.log(json);
if (args.includes("--save")) {
  writeFileSync(new URL(`../../../evidence/part06/step2-preview-${report.blockNumber}.json`, import.meta.url),
    json + "\n", { flag: "wx" });
}
if (report.blockers.length) process.exitCode = 1;
