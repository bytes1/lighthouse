import {
  callReadOnly, getBalance, getTransactionCount, PHAROS_ATLANTIC as net,
  readSponsorRegistryAccount, type JsonRpcTransport, type NormalizedRpcTransaction,
  type NormalizedTransactionReceipt, type SponsoredTxRequest
} from "@lighthouse/sdk";
import {
  decodeFunctionResult, encodeFunctionData, getAddress, numberToHex, padHex, parseAbi,
  type Address, type Hex
} from "viem";
import type { FeePayerStatus } from "@/lib/lighthouse/activityStore";

export const faucet = getAddress(net.faucetSponsor);
const abi = parseAbi([
  "function allowanceOf(address) view returns (uint256,uint256)",
  "function maxGasPriceOf(address) view returns (uint256)",
  "function willPay((uint256,address,uint64,uint64,uint256,uint256,(address,uint256,bytes)[],bytes)) returns (bool)"
]);

export async function faucetAllowance(rpc: JsonRpcTransport, sender: Address) {
  const functionName = "allowanceOf";
  const data = await callReadOnly(rpc, faucet, encodeFunctionData({ abi, functionName, args: [sender] }));
  return decodeFunctionResult({ abi, functionName, data })[0];
}

export class SponsorshipDenied extends Error {}

// Only called after the wallet/factory simulation succeeds. The caller's gas
// limit is a hard ceiling, including the starter kit's 20% estimate buffer.
export async function previewFaucet(rpc: JsonRpcTransport, sender: Address, tx: SponsoredTxRequest) {
  if (tx.chainId !== BigInt(net.chainId) || !tx.to || tx.value !== 0n ||
      getAddress(tx.payer) !== faucet || tx.payerData !== "0x" || tx.accessList.length)
    throw new SponsorshipDenied("Unsupported faucet request.");
  const registry = await readSponsorRegistryAccount(rpc, net.sponsorRegistry, faucet);
  const capData = await callReadOnly(rpc, net.sponsorRegistry,
    encodeFunctionData({ abi, functionName: "maxGasPriceOf", args: [faucet] }));
  const cap = decodeFunctionResult({ abi, functionName: "maxGasPriceOf", data: capData });
  if (registry.registryPaused || registry.pendingWithdrawalWei || tx.maxFeePerGas > cap)
    throw new SponsorshipDenied("FaucetSponsor is unavailable at the current gas price.");
  const estimate = BigInt(await rpc.request<Hex>("eth_estimateGas", [{
    from: sender, to: tx.to, data: tx.data, value: "0x0", gas: numberToHex(tx.gasLimit),
    maxFeePerGas: numberToHex(tx.maxFeePerGas), maxPriorityFeePerGas: numberToHex(tx.maxPriorityFeePerGas),
    payer: faucet, payerData: tx.payerData
  }]));
  const gasLimit = (estimate * 120n + 99n) / 100n;
  if (estimate < 21000n || gasLimit > tx.gasLimit)
    throw new SponsorshipDenied("Gas estimate is outside the relay limit.");
  const required = gasLimit * tx.maxFeePerGas;
  if (registry.lockedBalanceWei < required || await faucetAllowance(rpc, sender) < required)
    throw new SponsorshipDenied("Insufficient faucet allowance or funding. No transaction sent.");
  const data = encodeFunctionData({ abi, functionName: "willPay", args: [[
    tx.chainId, sender, tx.nonce, gasLimit, tx.maxFeePerGas, tx.maxPriorityFeePerGas,
    [[tx.to, tx.value, tx.data]], tx.payerData
  ]] });
  const decision = await callReadOnly(rpc, faucet, data, sender);
  if (!decodeFunctionResult({ abi, functionName: "willPay", data: decision }))
    throw new SponsorshipDenied("FaucetSponsor declined this request. No transaction sent.");
  if (await getTransactionCount(rpc, sender, "pending") !== tx.nonce)
    throw new SponsorshipDenied("The relay nonce changed. Refresh before reviewing again.");
  return { ...tx, gasLimit };
}

// Faucet policy topic from starter v0.20.0 lib/forensics.mjs. The envelope
// payer alone is insufficient on Atlantic, including on a failed transaction.
const approval = "0x7aeb3a6fc5527c1e9210b99d13a68b8456610b8d2d24aa64cf8ae060a911f372";
export async function faucetPayment(rpc: JsonRpcTransport, tx: NormalizedRpcTransaction | null,
  receipt: NormalizedTransactionReceipt): Promise<FeePayerStatus> {
  const unknown = "FEE_ATTRIBUTION_INCONCLUSIVE";
  if (!tx || tx.type !== "0x53" || tx.payer !== faucet || tx.value !== 0n ||
      tx.from !== receipt.from || tx.hash !== receipt.txHash || tx.blockNumber !== receipt.blockNumber ||
      !receipt.blockNumber || receipt.gasUsed * receipt.effectiveGasPrice <= 0n) return unknown;
  const event = receipt.logs.some(log => log.address === faucet && log.topics[0] === approval &&
    log.topics[1]?.toLowerCase() === padHex(tx.from).toLowerCase() &&
    log.data.length >= 66 && BigInt(log.data.slice(0, 66)) === tx.nonce);
  const before = await getBalance(rpc, tx.from, numberToHex(receipt.blockNumber - 1n));
  const after = await getBalance(rpc, tx.from, numberToHex(receipt.blockNumber));
  if (event && before === after) return "NATIVE_SPONSORSHIP_CONFIRMED";
  if (!event && !receipt.succeeded && before - after === receipt.gasUsed * receipt.effectiveGasPrice)
    return "SENDER_PAID";
  return unknown;
}
