import assert from "node:assert/strict";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { parseEnv } from "node:util";
import { createPublicClient, http, parseAbi } from "viem";
import { PHAROS_ATLANTIC as network } from "../dist/network.js";
import { previewStep2, step2, step2Plan } from "../dist/step2.js";
import { createLocalSecp256k1Signer, signSponsoredTransaction } from "../dist/sponsoredTx.js";

const client = createPublicClient({ transport: http(network.rpcUrl, { retryCount: 0 }) });
const root = new URL("../../../", import.meta.url);
const file = name => new URL(`evidence/part06/step2-${name}.json`, root);
const read = name => JSON.parse(readFileSync(file(name), "utf8"));
const json = data => JSON.stringify(data, (_, v) => typeof v === "bigint" ? String(v) : v, 2);
const save = (name, data) => writeFileSync(file(name), json(data) + "\n", { flag: "wx" });
const sender = step2.sender;
const abi = parseAbi([
  "function lockedBalanceOf(address) view returns (uint256)",
  "function remainingBudgetWei(address) view returns (uint256)",
  "function allowanceOf(address) view returns (uint256,uint256)"
]);
async function snapshot(blockNumber, payer) {
  const at = { blockNumber, abi };
  const [balance, locked, quota, allowance] = await Promise.all([
    client.getBalance({ address: sender, blockNumber }),
    client.readContract({ ...at, address: network.sponsorRegistry, functionName: "lockedBalanceOf", args: [payer] }),
    client.readContract({ ...at, address: step2.challenge, functionName: "remainingBudgetWei", args: [sender] }),
    client.readContract({ ...at, address: step2.faucet, functionName: "allowanceOf", args: [sender] })
  ]);
  return { blockNumber, balance, locked, quota, allowance };
}

// Verified policy topics from pinned starter lib/forensics.mjs.
const topics = {
  faucet: "0x7aeb3a6fc5527c1e9210b99d13a68b8456610b8d2d24aa64cf8ae060a911f372",
  targeted: "0xb0cea34ae7776e233b4853d167b84e1b3c2cf280c406f3686b704fe85a9cf47b"
};
let stage = "arguments";
async function run() {
  const [, , mode, input] = process.argv;
  assert(process.argv.length === 4 && ["--send-once", "--inspect"].includes(mode));
  assert(["16","17","18"].includes(input));
  const index = Number(input) - 16;
  const { name, tx, maxCostWei } = step2Plan(16n)[index];
  const approved = read("preview-34843461");
  assert.equal(sender, approved.sender);
  assert.deepEqual(JSON.parse(json(tx)), approved.checks[index].tx);
  assert.equal(maxCostWei, 10n ** 15n);
  assert.equal(await client.getChainId(), 688689);
  if (mode === "--send-once") {
    stage = "preflight";
    if (index) assert.equal(read(`receipt-${Number(input)-1}`).verified, true);
    const report = await previewStep2(client, 16n);
    assert.deepEqual(report.blockers, []);
    assert.equal(report.nonce, tx.nonce);
    assert.equal(report.pendingNonce, tx.nonce);
    assert.equal(report.gasPriceWei, tx.maxFeePerGas);
    stage = "local signer";
    const env = parseEnv(readFileSync(new URL(".env", root), "utf8"));
    assert.equal(env.PART06_LIVE_EXECUTION_AUTHORIZED, "true");
    const signer = createLocalSecp256k1Signer("0x" + env.DEPLOYER_PRIVATE_KEY.replace(/^0x/, ""));
    assert.equal(signer.address.toLowerCase(), sender);
    const signed = await signSponsoredTransaction(tx, signer);
    stage = "exclusive hash record";
    save(`intent-${input}`, { hash: signed.txHash, sender, tx, previewBlock: report.blockNumber,
      willing: report.checks[index].willing, decision: report.decision, budgetWei: report.budgetWei });
    console.log(name, signed.txHash);
    stage = "single broadcast, inspect original hash before any further action";
    const hash = await client.request({ method: "eth_sendRawTransaction", params: [signed.rawTx] });
    assert.equal(hash, signed.txHash);
  }
  stage = "receipt lookup";
  const intent = read(`intent-${input}`);
  assert.deepEqual(intent.tx, approved.checks[index].tx);
  const { hash } = intent;
  const lookup = method => client.request({ method, params: [hash] });
  let receipt;
  for (let i = 0; i < 30 && !receipt; i++) {
    receipt = await lookup("eth_getTransactionReceipt");
    if (!receipt) await new Promise(resolve => setTimeout(resolve, 2000));
  }
  assert(receipt);
  stage = "receipt verification";
  const mined = await lookup("eth_getTransactionByHash");
  assert.equal(mined.hash, hash);
  assert.equal(receipt.transactionHash, hash);
  assert.equal(receipt.blockHash, mined.blockHash);
  assert.equal(mined.type, "0x53");
  assert.equal(receipt.type, "0x53");
  assert.equal(receipt.payer.toLowerCase(), tx.payer.toLowerCase());
  assert.equal(BigInt(mined.gas), tx.gasLimit);
  assert.equal(BigInt(mined.maxFeePerGas), tx.maxFeePerGas);
  assert.equal(mined.from.toLowerCase(), sender);
  assert.equal(mined.to.toLowerCase(), tx.to.toLowerCase());
  assert.equal(mined.input, tx.data);
  assert.equal(BigInt(mined.nonce), tx.nonce);
  assert.equal(BigInt(mined.value), 0n);
  if (mined.payer) assert.equal(mined.payer.toLowerCase(), tx.payer.toLowerCase());
  stage = "block snapshots";
  const block = BigInt(receipt.blockNumber);
  const before = await snapshot(block - 1n, tx.payer);
  const after = await snapshot(block, tx.payer);
  const feeWei = BigInt(receipt.gasUsed) * BigInt(receipt.effectiveGasPrice);
  const senderCostWei = before.balance - after.balance;
  const policyLogs = receipt.logs.filter(l => l.address.toLowerCase() === tx.payer.toLowerCase());
  const approvedEvent = policyLogs.some(l => l.topics[0] === topics[name] &&
    l.topics[1]?.endsWith(sender.slice(2)) &&
    (name !== "targeted" || l.topics[2]?.endsWith(tx.to.slice(2).toLowerCase())));
  const denied = name === "challenge";
  const verified = feeWei > 0n && feeWei <= maxCostWei && before.quota === 0n && after.quota === 0n &&
    (denied ? receipt.status === "0x0" && senderCostWei === feeWei && !policyLogs.length :
      receipt.status === "0x1" && senderCostWei === 0n && approvedEvent);
  const result = { name, hash, verified, feeWei, senderCostWei, approvedEvent,
    inferredPayer: verified ? (denied ? sender : tx.payer) : null, before, after, receipt };
  const record = `receipt-${input}`;
  if (existsSync(file(record))) assert.deepEqual(read(record), JSON.parse(json(result)));
  else save(record, result);
  console.log({ verified, block, status: receipt.status, approvedEvent, senderCostWei, feeWei });
  assert(verified);
}
run().catch(error => {
  // Never print RPC error bodies or signed payloads.
  console.error("Stopped at", stage, error.name, Number.isInteger(error.code) ? error.code : "");
  process.exitCode = 1;
});

