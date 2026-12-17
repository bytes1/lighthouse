import { encodeFunctionData, hexToString, parseAbi, type PublicClient } from "viem";
import { PHAROS_ATLANTIC as network } from "./network.js";
import { LIGHTHOUSE_SPONSOR_ABI } from "./sponsor.js";
import { buildSponsoredTransactionRequest } from "./sponsoredTx.js";

// Organizer's independent route. No assigned accounts or live-mode flags.
export const step2 = {
  revision: "9e5d8d65ab04525ca082cc3f1d99bc3fba689e9d",
  sender: "0xc176c1c6cdf68c852a8b4b80ddbcb9aaccf44e27",
  target: "0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983",
  custom: "0xc6b9400170389ba5938c6d271b76496cb6aba501",
  faucet: network.faucetSponsor,
  targeted: network.targetedSponsor,
  challenge: "0xfa219F1493D5ee63cEbC266327E40F0A299D431B"
} as const;

// Starter v0.20.0 lib/forensics.mjs and contracts/ChallengeSponsor.sol
const context = "(uint256 chainId,address sender,uint64 nonce,uint64 gasLimit,uint256 maxFeePerGas,uint256 maxPriorityFeePerGas,(address to,uint256 value,bytes data)[] calls,bytes payerData)";
const abi = parseAbi([
  `function willPay(${context} ctx) view returns (bool)`,
  `function checkPayment(${context} ctx) view returns (uint8 decision,uint256 reserveWei,uint256 remainingWei)`,
  "function granted(address account) view returns (bool)",
  "function remainingBudgetWei(address account) view returns (uint256)",
  "function allowanceOf(address account) view returns (uint256,uint256)",
  "function lockedBalanceOf(address sponsor) view returns (uint256)",
  "function maxGasPriceOf(address sponsor) view returns (uint256)",
  "function run(uint256 input) pure returns (uint256)"
]);

export function step2Plan(nonce: bigint) {
  const data = encodeFunctionData({ abi, functionName: "run", args: [1n] });
  return (["faucet", "targeted", "challenge"] as const).map((name, i) => {
    const tx = buildSponsoredTransactionRequest({
      chainId: BigInt(network.chainId), nonce: nonce + BigInt(i),
      maxPriorityFeePerGas: 0n, maxFeePerGas: 10_000_000_000n, gasLimit: 100_000n,
      to: step2.target, data, payer: step2[name]
    });
    const ctx = {
      chainId: tx.chainId, sender: step2.sender, nonce: tx.nonce, gasLimit: tx.gasLimit,
      maxFeePerGas: tx.maxFeePerGas, maxPriorityFeePerGas: tx.maxPriorityFeePerGas,
      calls: [{ to: step2.target, value: tx.value, data }], payerData: tx.payerData
    };
    return { name, tx, ctx, maxCostWei: tx.gasLimit * tx.maxFeePerGas };
  });
}

export async function previewStep2(client: PublicClient, firstNonce?: bigint) {
  if (await client.getChainId() !== network.chainId) throw Error("Expected Pharos Atlantic");
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  const at = { blockNumber, account: step2.sender, abi };
  const challenge = { ...at, address: step2.challenge };
  const registry = { ...at, address: network.sponsorRegistry };
  for (const address of [step2.target, step2.custom, step2.faucet, step2.targeted, step2.challenge, registry.address]) {
    const code = await client.getCode({ address, blockNumber });
    if (!code || code === "0x") throw Error(`No code at ${address}`);
  }
  const address = step2.sender;
  const nonce = BigInt(await client.getTransactionCount({ address, blockNumber }));
  const pendingNonce = BigInt(await client.getTransactionCount({ address, blockTag: "pending" }));
  const balanceWei = await client.getBalance({ address, blockNumber });
  const gasPriceWei = await client.getGasPrice();
  const granted = await client.readContract({ ...challenge, functionName: "granted", args: [address] });
  const budgetWei = await client.readContract({ ...challenge, functionName: "remainingBudgetWei", args: [address] });
  if (granted || budgetWei !== 0n) throw Error("Independent sender must be ungranted with zero budget");
  const [allowanceWei, period] = await client.readContract({
    ...at, address: step2.faucet, functionName: "allowanceOf", args: [address]
  });
  const runResult = await client.readContract({ ...at, address: step2.target, functionName: "run", args: [1n] });
  const plan = step2Plan(firstNonce ?? nonce);
  const checks = [];
  const blockers: string[] = [];
  if (pendingNonce !== nonce) blockers.push("Sender nonce changed or pending");
  if (runResult !== 1n) blockers.push("Unexpected ReferenceApp result");
  const maxSenderCostWei = plan.reduce((sum, p) => sum + p.maxCostWei, 0n);
  if (balanceWei < maxSenderCostWei) blockers.push("Insufficient sender fallback balance");
  if (gasPriceWei > plan[0].tx.maxFeePerGas) blockers.push("Gas price above plan cap");
  if (allowanceWei < plan[0].maxCostWei) blockers.push("Insufficient faucet allowance");
  for (const { name, tx, ctx, maxCostWei } of plan) {
    const lockedWei = await client.readContract({ ...registry, functionName: "lockedBalanceOf", args: [tx.payer] });
    const capWei = await client.readContract({ ...registry, functionName: "maxGasPriceOf", args: [tx.payer] });
    // willPay can mutate policy state. Only simulate it via eth_call.
    const willing = await client.readContract({ ...at, address: tx.payer, functionName: "willPay", args: [ctx] });
    if (lockedWei < maxCostWei || capWei < tx.maxFeePerGas) blockers.push(`${name} registry funding or cap`);
    if (willing !== (name !== "challenge")) blockers.push(`${name} unexpected willPay result`);
    checks.push({ name, type: "0x53", tx, maxCostWei, lockedWei, capWei, willing });
  }
  const [decision, reserveWei, remainingWei] = await client.readContract({
    ...challenge, functionName: "checkPayment", args: [plan[2].ctx]
  });
  if (decision !== 9 || remainingWei !== 0n || reserveWei !== plan[2].maxCostWei)
    blockers.push("ChallengeSponsor did not confirm InsufficientBudget");

  const boundaries = [];
  // Factory.isDeployed checks code length. ReferenceApp passes that check,
  // then run(1) fails the wallet calldata length check.
  const callsToApp = plan[0].ctx.calls;
  for (const [expected, calls] of [
    ["INVALID_CALLDATA_LEN", callsToApp],
    ["INVALID_TARGET", [{ ...callsToApp[0], to: address }]],
    ["INVALID_CALL_COUNT", []]
  ] as const) {
    const ctx = { ...plan[0].ctx, calls };
    const [willing, code] = await client.readContract({
      ...at, address: step2.custom, abi: LIGHTHOUSE_SPONSOR_ABI, functionName: "preflightWillPay", args: [ctx]
    });
    const reason = hexToString(code, { size: 32 });
    if (willing || reason !== expected) blockers.push(`Unexpected LighthouseSponsor decision for ${expected}`);
    boundaries.push({ ctx, expected, willing, reason });
  }
  return {
    mode: "READ_ONLY", receipts: "NOT_RUN", blockNumber, ...step2, nonce, pendingNonce, balanceWei, gasPriceWei,
    maxSenderCostWei, runResult, allowanceWei, period, granted, budgetWei, decision, reserveWei,
    remainingWei, checks, boundaries, blockers
  };
}
