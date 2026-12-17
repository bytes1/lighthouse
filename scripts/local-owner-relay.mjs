// Explicit test-only runtime. Keep the signer out of builds, command lines and web env files.
import { readFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import { PHAROS_ATLANTIC, createLocalSecp256k1Signer } from "../packages/sdk/dist/index.js";

const [flag, wallet, ...extra] = process.argv.slice(2);
if (flag !== "--use-test-deployer" || !/^0x[0-9a-fA-F]{40}$/.test(wallet) || extra.length) {
  throw new Error("Explicitly select --use-test-deployer and the predicted or deployed test wallet address.");
}
const root = new URL("../", import.meta.url);
const web = fileURLToPath(new URL("web/", root));
const key = parseEnv(readFileSync(new URL(".env", root), "utf8")).DEPLOYER_PRIVATE_KEY?.trim();
if (!/^(0x)?[\da-f]{64}$/i.test(key)) throw new Error("Test signer unavailable.");
const secret = key.startsWith("0x") ? key : "0x" + key;
const signer = createLocalSecp256k1Signer(secret);
if (signer.address !== "0xC176c1c6cDf68C852A8b4B80DDBcB9AacCf44E27") {
  throw new Error("This launcher only accepts the existing Atlantic test deployer.");
}
const env = {
  ...process.env,
  NODE_ENV: "production",
  RELAYER_ENABLED: "true",
  RELAYER_PRIVATE_KEY: secret,
  RELAYER_LOCAL_WALLET: wallet,
  RELAYER_MAX_GAS_LIMIT: "950000",
  RELAYER_MAX_REQUESTS_PER_MIN: "6",
  RELAYER_SPONSOR_ADDRESS: PHAROS_ATLANTIC.faucetSponsor
};
delete env.DEPLOYER_PRIVATE_KEY;
const server = spawn(process.execPath, [
  "node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", "3000"
], { cwd: web, env, stdio: "inherit", windowsHide: true });
server.on("exit", code => { process.exitCode = code ?? 1; });
