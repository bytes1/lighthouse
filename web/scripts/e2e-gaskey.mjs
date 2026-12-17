// Virtual authenticator and simulated RPC responses only. All browser API traffic is intercepted.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import next from "next";
import { chromium } from "playwright-core";
import { decodeFunctionData, encodeFunctionResult } from "viem";
import { LIGHTHOUSE_GASKEY_REGISTRY_ABI, LIGHTHOUSE_WALLET_ABI } from "@lighthouse/sdk";

const app = next({ dev: false, hostname: "127.0.0.1" });
await app.prepare();
const server = createServer(app.getRequestHandler());
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
const base = "http://localhost:" + server.address().port;
const address = digit => "0x" + digit.repeat(40);
const wallet = address("1");
const grantId = "0x" + "a".repeat(64);
let browser;
try {
  browser = await chromium.launch({ channel: "chrome", headless: true });
  const page = await browser.newPage();
  page.setDefaultTimeout(10000);
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("WebAuthn.enable");
  await cdp.send("WebAuthn.addVirtualAuthenticator", {
    options: { protocol: "ctap2", transport: "internal", hasResidentKey: true,
      hasUserVerification: true, isUserVerified: true, automaticPresenceSimulation: true }
  });
  let count = 0;
  let pending = true;
  let policy;
  await page.route("**/*", async route => {
    const url = new URL(route.request().url());
    if (url.origin !== base) return route.abort();
    if (!url.pathname.startsWith("/api/")) {
      const result = await fetch(base.replace("localhost", "127.0.0.1") + url.pathname + url.search);
      return route.fulfill({ body: Buffer.from(await result.arrayBuffer()),
        contentType: result.headers.get("content-type") || "text/plain" });
    }
    const reply = json => route.fulfill({ json });
    switch (url.pathname) {
      case "/api/network/status": return reply({ rpcReachable: false, sponsorRegistry: {} });
      case "/api/wallet/state": return reply({
        rpcReachable: true, factory: { configured: true, address: address("5"), implementationAddress: address("6") },
        wallet: { address: wallet, deployed: true, ownerVerifiedOnChain: true,
          predictedMatchesFactory: true, nonce: String(count) },
        relayer: { faucetEnabled: true, enabled: true, configured: true, relayerAddress: address("7") }
      });
      case "/api/relay/execute": {
        const { gasKeyCalldata, preferSponsored } = route.request().postDataJSON();
        assert.equal(preferSponsored, true);
        const { functionName, args } = decodeFunctionData({ abi: LIGHTHOUSE_WALLET_ABI, data: gasKeyCalldata });
        assert.equal(functionName, count === 0 ? "authorizeGasKey" : "revokeGasKey");
        if (count === 0) policy = args[0];
        else assert.equal(args[0], grantId);
        assert.equal(args.at(-4), BigInt(count));
        count++;
        return reply({ feePayerStatus: "SPONSORSHIP_REQUESTED", txHash: "0x" + String(count).repeat(64), grantId });
      }
      case "/api/relay/status": return reply({ feePayerStatus: "NATIVE_SPONSORSHIP_CONFIRMED", status: pending ? "PENDING" : "CONFIRMED" });
      case "/api/gaskey": return reply({
        block: "10", timestamp: String(policy.validAfter),
        data: encodeFunctionResult({ abi: LIGHTHOUSE_GASKEY_REGISTRY_ABI, functionName: "getGrant",
          result: { ...policy, wallet, grantId, createdAt: policy.validAfter,
            sponsorStatus: count === 1 ? 1 : 3, approvedGasBudget: 0n, approvedMaxGasPerTx: 0n,
            approvedTxQuota: 0, authVersion: count, revoked: count === 2, assetSpent: 0n,
            assetExecutions: 0, gasSpentWei: 0n, gasTxUsed: 0 } })
      });
      default: return route.abort();
    }
  });

  const click = name => page.getByRole("button", { name, exact: true }).click();
  await page.goto(base);
  await click("Create passkey wallet");
  await page.waitForURL("**/dashboard");
  await page.waitForFunction(() => !!localStorage.getItem("lighthouse.passkeyWallet.v1"));
  await page.goto(base + "/agents");
  for (const [field, value] of [
    ["Agent address", address("2")], ["Input token contract", address("3")],
    ["Only permitted recipient", address("4")], ["Total token limit", "1000000"],
    ["Limit per call", "25"], ["Expires at (local time)", "2099-01-02T10:00"]
  ]) await page.getByLabel(field, { exact: true }).fill(value);
  await page.getByText("Request sponsorship for future agent transactions").click();
  await page.getByLabel("Requested budget (PHRS)").fill("0.1");
  await page.getByLabel("Gas units per call").fill("300000");
  await page.getByLabel("Transaction quota").fill("3");
  await click("Review permissions");
  await click("Authorize with passkey");
  await page.getByText("Authorization · PENDING").waitFor();
  assert(await page.getByRole("button", { name: "Review permissions" }).isDisabled());
  pending = false;
  await page.reload();
  await page.getByText("Active", { exact: true }).waitFor();
  await page.getByText("PENDING", { exact: true }).waitFor();
  await click("Review revocation");
  await click("Revoke with passkey");
  await page.getByText("Revoked", { exact: true }).waitFor();
  await page.getByText("Native sponsorship confirmed", { exact: true }).waitFor();
  assert.equal(count, 2);
  console.log("LOCAL PASS: virtual WebAuthn authorization and revocation, SIMULATED relay and registry");
} finally {
  await browser?.close();
  server.close();
  await app.close();
}
