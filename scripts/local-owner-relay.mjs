// Explicit test-only runtime. Keep the signer out of builds, command lines and web env files.
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PHAROS_ATLANTIC, createLocalSecp256k1Signer } from "../packages/sdk/dist/index.js";

const [flag, ...extra] = process.argv.slice(2);
const dev = flag === "--dev" || flag === "--read-only";
if (extra.length || (!dev && flag !== "--use-test-deployer")) {
  throw new Error("Use --dev, --read-only or --use-test-deployer.");
}
const root = new URL("../", import.meta.url);
const web = fileURLToPath(new URL("web/", root));
const file = new URL(".env", root);
const config = flag !== "--read-only" && existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
const enabled = !dev || (flag === "--dev" &&
  (process.env.RELAYER_ENABLED ?? config.RELAYER_ENABLED)?.trim().toLowerCase() === "true");
const env = { ...process.env, NODE_ENV: dev ? "development" : "production", RELAYER_ENABLED: "false" };
delete env.RELAYER_LOCAL_WALLET;
delete env.RELAYER_SHARED_LOCAL;
delete env.DEPLOYER_PRIVATE_KEY;
delete env.RELAYER_PRIVATE_KEY;

if (enabled) {
  const key = (dev ? config.RELAYER_PRIVATE_KEY : config.DEPLOYER_PRIVATE_KEY)?.trim();
  if (!/^(0x)?[\da-f]{64}$/i.test(key)) throw new Error("Test signer unavailable.");
  const secret = key.startsWith("0x") ? key : "0x" + key;
  const signer = createLocalSecp256k1Signer(secret);
  if (signer.address !== "0xC176c1c6cDf68C852A8b4B80DDBcB9AacCf44E27") {
    throw new Error("This launcher only accepts the existing Atlantic test deployer.");
  }
  Object.assign(env, {
    RELAYER_ENABLED: "true",
    RELAYER_PRIVATE_KEY: secret,
    RELAYER_SHARED_LOCAL: "true",
    RELAYER_MAX_GAS_LIMIT: "950000",
    RELAYER_MAX_REQUESTS_PER_MIN: "6",
    RELAYER_SPONSOR_ADDRESS: PHAROS_ATLANTIC.faucetSponsor
  });
}
const args = enabled ? ["scripts/serve-local-relay.mjs"] : ["node_modules/next/dist/bin/next", "dev", "--port", "3000"];
console.log(enabled ? "Local FaucetSponsor relay for Lighthouse passkey wallets" : "Read-only preview. Relay disabled.");
const server = spawn(process.execPath, args,
  { cwd: web, env, stdio: "inherit", windowsHide: true });
server.on("exit", code => { process.exitCode = code ?? 1; });
