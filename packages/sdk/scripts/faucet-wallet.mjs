// Public Atlantic reads only. No signer, credentials or user authorization required.
import { createPublicClient, http, encodeFunctionData, parseAbi, zeroAddress, zeroHash,
  keccak256, stringToHex, formatEther, getAddress } from "viem";
import { PHAROS_ATLANTIC as net } from "../dist/network.js";
import { LIGHTHOUSE_WALLET_ABI as walletAbi, LIGHTHOUSE_WALLET_FACTORY_ABI as factoryAbi } from "../dist/passkeyWallet.js";
import { step2 } from "../dist/step2.js";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";

// Pace reads to stay within the shared endpoint's per-second limit.
let nextRead = 0;
const client = createPublicClient({ transport: http(net.rpcUrl, {
  retryCount: 1,
  async onFetchRequest() {
    const now = Date.now();
    nextRead = Math.max(now, nextRead) + 350;
    await new Promise(resolve => setTimeout(resolve, nextRead - now));
  }
}) });
assert.equal(await client.getChainId(), 688689);
const { number: blockNumber, timestamp } = await client.getBlock();
const wallet = "0x48e53cAa70C94Ab4AeC6C091589F90F207dAC887";
const token = "0x8118DaE718cd039231B18b9EbD086B50312af919";
const sender = step2.sender;
const faucet = net.faucetSponsor;
const abi = parseAbi([
  "function allowanceOf(address) view returns (uint256,uint256)",
  "function lockedBalanceOf(address) view returns (uint256)",
  "function maxGasPriceOf(address) view returns (uint256)",
  "function paused() view returns (bool)",
  "function balanceOf(address) view returns (uint256)",
  "function willPay((uint256,address,uint64,uint64,uint256,uint256,(address,uint256,bytes)[],bytes)) returns (bool)"
]);
const read = (address, functionName, args = [], contract = abi) =>
  client.readContract({ address, abi: contract, functionName, args, blockNumber });
const owner = name => read(wallet, name, [], walletAbi);
const allowance = () => read(faucet, "allowanceOf", [sender]);
const [[remaining, period], cap, locked, paused, fee, nonce, pending, balance] = await Promise.all([
  allowance(), read(net.sponsorRegistry, "maxGasPriceOf", [faucet]),
  read(net.sponsorRegistry, "lockedBalanceOf", [faucet]), read(net.sponsorRegistry, "paused"),
  client.getGasPrice(), client.getTransactionCount({ address: sender, blockNumber }),
  client.getTransactionCount({ address: sender, blockTag: "pending" }), read(token, "balanceOf", [wallet])
]);
assert.equal(nonce, pending);
const [factory, walletNonce, [x, y], rp, origin] = await Promise.all(
  ["factory", "nonce", "ownerPublicKey", "rpIdHash", "allowedOrigin"].map(owner));
assert.equal(factory, getAddress("0x3118372cAc92B14d2C733bA625739f1A31084701"));
const label = s => keccak256(stringToHex("Lighthouse read-only check " + s));
const deployArgs = [x, y, rp, origin, label("salt")];
const predicted = await read(factory, "predictWalletAddress", deployArgs, factoryAbi);
assert.equal(await read(factory, "isDeployed", [predicted], factoryAbi), false);
const deployData = encodeFunctionData({ abi: factoryAbi, functionName: "createWallet", args: deployArgs });
const deploymentGas = await client.estimateGas({ account: sender, to: factory, data: deployData, blockNumber });
const deadline = timestamp + 300n;
const agent = getAddress("0x" + label("agent").slice(-40));
const dummy = { authenticatorData: "0x" + "00".repeat(37),
  clientDataJSON: JSON.stringify({ type: "webauthn.get", challenge: "A".repeat(43), origin, crossOrigin: false }),
  r: zeroHash, s: zeroHash };
const grant = { agent, sponsor: zeroAddress, allowedOpsMask: 1, allowedToken: token,
  allowedOutputToken: zeroAddress, allowedAdapter: zeroAddress, allowedRecipient: sender,
  maxAssetSpend: 1_000_000n, maxSpendPerTx: 250_000n, requestedGasBudget: 0n,
  requestedMaxGasPerTx: 0n, requestedTxQuota: 0, validAfter: timestamp, validUntil: timestamp + 3600n };
const call = (functionName, ...args) => encodeFunctionData({ abi: walletAbi, functionName, args });
const cases = [
  ["createWallet", factory, 550000n, deployData],
  ["executeWithPasskey", wallet, 450000n, call("executeWithPasskey",
    { kind: 1, target: token, recipient: sender, value: 250000n, data: "0x", nonce: walletNonce,
      deadline, allowedRelayer: sender }, dummy)],
  ["authorizeGasKey", wallet, 950000n, call("authorizeGasKey", grant, walletNonce, deadline, sender, dummy)],
  ["revokeGasKey", wallet, 450000n, call("revokeGasKey", label("grant"), 1, walletNonce, deadline, sender, dummy)]
];
const priority = fee < 1000000000n ? fee : 1000000000n;
const alternativeFee = 4000000000n;
const checks = [];
let total = 0n;
let alternativeTotal = 0n;
for (const [action, to, gas, data] of cases) {
  const context = [688689n, sender, BigInt(nonce), gas, fee, priority, [[to, 0n, data]], "0x"];
  const request = { account: sender, address: faucet, abi, functionName: "willPay", args: [context], blockNumber };
  assert.equal(encodeFunctionData(request).slice(0,10), net.willPaySelector);
  const { result: willing } = await client.simulateContract(request);
  const alternative = [...context];
  alternative[4] = alternativeFee;
  const { result: alternativeWilling } = await client.simulateContract({ ...request, args: [alternative] });
  const reserve = gas * fee;
  total += reserve;
  alternativeTotal += gas * alternativeFee;
  checks.push({ action, to, selector: data.slice(0,10), gas, willing, reserve: formatEther(reserve),
    alternativeWilling, alternativeMax: formatEther(gas * alternativeFee),
    fitsRemaining: reserve <= remaining, registryCapOK: fee <= cap, cumulativeFits: total <= remaining });
}
assert.deepEqual(await allowance(), [remaining, period]);
const report = { mode: "READ_ONLY", scope: "Independent willPay previews at one nonce. Synthetic new salt, unsigned passkey examples and placeholder agent and grant. No wallet execution proof.",
  chainId: net.chainId, blockNumber, timestamp, sender, nonce, wallet, walletNonce, token, balance, faucet,
  registryPaused: paused, locked: formatEther(locked), cap, fee, priority, allowance: formatEther(remaining),
  period, deploymentGas, checks, totalAtRelayCaps: formatEther(total), fitsAll: total <= remaining,
  alternativeFee, alternativeTotal: formatEther(alternativeTotal), alternativeFits: alternativeTotal <= remaining,
  caveat: "Amounts are fee ceilings. Actual quota charges and node admission at the alternative cap are unverified." };
const json = JSON.stringify(report, (_, v) => typeof v === "bigint" ? String(v) : v, 2);
console.log(json);
if (process.argv[2] === "--save") writeFileSync(new URL(`../../../evidence/part06/faucet-wallet-${blockNumber}.json`, import.meta.url), json + "\n", { flag: "wx" });
