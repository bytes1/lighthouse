// Read-only deployment verification. No signer or environment file is loaded.
import { createHttpJsonRpcTransport, getRpcChainId, getCode, PHAROS_ATLANTIC } from "@lighthouse/sdk";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";

const deployments = [
  {
    "name": "WebAuthnVerifier",
    "address": "0x4e6a49b021f01fbbA71408de556aA41aC491A426",
    "block": 34774398,
    "hash": "0x71908a598ab84eaeb0639e0422a570eccbf34814cdff4edcc3a8c1d2ea0709f5"
  },
  {
    "name": "LighthouseGasKeyRegistry",
    "address": "0xb3A7ab7be5116737b05B7682aCaC62e7D54B1477",
    "block": 34774407,
    "hash": "0x02f2b0d2ab4f8d89f3a003fa81c1d6170c4a2a3ade894b1df4dcdf2e046b6016"
  },
  {
    "name": "LighthouseWalletFactory",
    "address": "0x3118372cAc92B14d2C733bA625739f1A31084701",
    "block": 34774415,
    "hash": "0x8fa7e9dab9982e34ff3a99e1701476e3118c7beeda706801547881dc52b7fe69"
  },
  {
    "name": "LighthouseSponsor",
    "address": "0xc6b9400170389ba5938c6d271b76496cb6aba501",
    "block": 34774423,
    "hash": "0x89dd43bdf3cc0f5ecdf058e55c077a5379a4c62cf7765a918bc2f0e4210536a6"
  }
];
const root = new URL("../../../", import.meta.url);
const read = path => readFileSync(new URL(path, root), "utf8");
const config = read("web/config/lighthouse.ts");
const readme = read("README.md");
const ledger = read("Docs/DEPLOYMENTS.md");
for (const {name, address, hash, block} of deployments) {
  assert(config.includes(address), name + " missing from frontend defaults");
  for (const file of [readme, ledger]) {
    assert(file.split("\n").some(row => row.includes(name) && row.includes(address) &&
      row.includes(String(block)) && row.includes("https://atlantic.pharosscan.xyz/tx/" + hash)),
      name + " deployment record mismatch");
  }
}
console.log("LOCAL PASS — four deployment records match README, ledger and frontend addresses.");
if (process.argv.includes("--rpc")) {
  const rpc = createHttpJsonRpcTransport(PHAROS_ATLANTIC.rpcUrl, { timeoutMs: 12000 });
  assert.equal(await getRpcChainId(rpc), 688689n);
  const head = await rpc.request("eth_blockNumber", []);
  for (const {name, address, hash, block} of deployments) {
    const receipt = await rpc.request("eth_getTransactionReceipt", [hash]);
    assert(receipt && receipt.transactionHash === hash && receipt.status === "0x1" &&
      receipt.to === null && receipt.contractAddress?.toLowerCase() === address.toLowerCase() &&
      BigInt(receipt.blockNumber) === BigInt(block), name + " receipt missing or mismatched");
    assert.match(await getCode(rpc, address, head), /^0x[0-9a-f]+$/i);
    console.log(name, block, "https://atlantic.pharosscan.xyz/tx/" + hash);
  }
  console.log("ATLANTIC CONFIRMED — deployment receipts and runtime presence at", BigInt(head).toString());
}
const { cases } = JSON.parse(read("evidence/part06/manifest.json"));
for (const id of ["5A", "5B", "B", "5C"]) console.log(id, cases[id].status);
console.log("Deployment checks do not establish sponsorship or boundary acceptance.");
