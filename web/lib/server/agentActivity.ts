import {
  getRpcChainId, getTransactionByHash, getTransactionReceipt,
  type JsonRpcTransport, type NormalizedTransactionReceipt
} from "@lighthouse/sdk";
import {
  decodeEventLog, getAddress, numberToHex, padHex, parseAbi, toEventSelector,
  type Address, type Hex
} from "viem";
import { LIGHTHOUSE_WEB_CONFIG as config } from "@/config/lighthouse";
import type { WalletActivityRecord } from "@/lib/lighthouse/activityStore";
import { faucetPayment } from "./faucet";

const registered = toEventSelector("GasKeyRegistered(bytes32,address,address,address,uint8,address,uint256,uint256,uint64,uint64)");
const revoked = toEventSelector("GasKeyRevoked(bytes32,address,address,uint32)");
const used = toEventSelector("GasKeyAssetUsed(bytes32,address,uint256,uint256,uint32)");
const executed = parseAbi([
  "event GasKeyExecuted(bytes32 indexed grantId,address indexed agent,uint8 indexed kind,address tokenIn,address tokenOut,address recipient,uint256 amountIn,uint256 amountOut)"
]);

type EventRef = {
  transactionHash: Hex;
  blockNumber: Hex;
  blockTimestamp?: Hex;
  removed?: boolean;
};

export function decodeAgentActivity(wallet: Address, registry: Address, receipt: NormalizedTransactionReceipt) {
  if (!receipt.succeeded || receipt.to !== wallet) return null;
  const event = receipt.logs.find(log => log.address === registry &&
    log.topics[2]?.toLowerCase() === padHex(wallet).toLowerCase() &&
    [registered, revoked, used].includes(log.topics[0]));
  if (!event) return null;
  const [topic, grantId, , agentTopic] = event.topics;
  if (topic !== used) {
    return {
      kind: topic === registered ? "GASKEY_CREATED" as const : "GASKEY_REVOKED" as const,
      grantId, agent: getAddress("0x" + agentTopic.slice(-40)),
      amountRaw: "0", tokenSymbol: "", decimals: 0, tokenAddress: null, recipient: null
    };
  }

  // The registry tracks aggregate usage. Only the wallet event names the token and recipient.
  const execution = receipt.logs.find(log => log.address === wallet &&
    log.topics[1] === grantId && log.topics[0] === toEventSelector(executed[0]));
  if (!execution) return null;
  const { args } = decodeEventLog({
    abi: executed, data: execution.data, topics: execution.topics as [Hex, ...Hex[]]
  });
  if (args.agent !== receipt.from || args.kind > 1) return null;
  const usdc = args.tokenIn === config.deployments.mockUsdc;
  const credit = args.tokenIn === config.deployments.mockCredit;
  return {
    kind: args.kind === 0 ? "AGENT_TRANSFER" as const : "AGENT_SWAP" as const,
    grantId, agent: args.agent, recipient: args.kind === 0 ? args.recipient : null,
    tokenAddress: args.tokenIn, amountRaw: args.amountIn.toString(),
    tokenSymbol: usdc ? "mUSDC" : credit ? "mCREDIT" : "base units",
    decimals: usdc ? 6 : credit ? 18 : 0
  };
}

export async function readAgentActivity(rpc: JsonRpcTransport, wallet: Address, before?: number) {
  const registry = config.deployments.gasKeyRegistry;
  if (!registry || Number(await getRpcChainId(rpc)) !== config.network.chainId) throw new Error("Network unavailable");
  const head = Number(await rpc.request<Hex>("eth_blockNumber", []));
  const end = Math.min(head, before === undefined ? head : before - 1);
  const start = Math.max(0, end - 2999);
  const events: EventRef[] = [];
  // Atlantic limits eth_getLogs to 1,000 blocks per request.
  for (let high = end; high >= start; high -= 1000) {
    const logs = await rpc.request<EventRef[]>("eth_getLogs", [{
      address: registry, fromBlock: numberToHex(Math.max(start, high - 999)), toBlock: numberToHex(high),
      topics: [[registered, revoked, used], null, padHex(wallet)]
    }]);
    events.push(...logs.filter(log => !log.removed).reverse());
    if (events.length >= 20) break;
  }
  const items: WalletActivityRecord[] = [];
  let partial = false;
  for (const ref of events.slice(0, 20)) {
    try {
      const receipt = await getTransactionReceipt(rpc, ref.transactionHash);
      if (!receipt || receipt.blockNumber !== BigInt(ref.blockNumber)) throw new Error("Missing receipt");
      const details = decodeAgentActivity(wallet, registry, receipt);
      if (!details) continue;
      const timestamp = ref.blockTimestamp ?? (await rpc.request<{ timestamp: Hex }>(
        "eth_getBlockByNumber", [ref.blockNumber, false])).timestamp;
      const txHash = receipt.txHash;
      let feePayerStatus: WalletActivityRecord["feePayerStatus"] = "FEE_ATTRIBUTION_INCONCLUSIVE";
      if (receipt.type === "0x53") {
        try {
          feePayerStatus = await faucetPayment(rpc, await getTransactionByHash(rpc, txHash), receipt);
        } catch { partial = true; }
      } else if (receipt.from === details.agent && ["0x0", "0x1", "0x2"].includes(receipt.type ?? "")) {
        feePayerStatus = "AGENT_PAID";
      }
      items.push({
        ...details, id: txHash, txHash, walletAddress: wallet, status: "CONFIRMED",
        feePayerStatus, actualFeeWei: String(receipt.gasUsed * receipt.effectiveGasPrice),
        blockNumber: String(receipt.blockNumber), submittedAt: new Date(Number(timestamp) * 1000).toISOString(),
        explorerUrl: config.network.explorerUrl + "/tx/" + txHash
      });
    } catch { partial = true; }
  }
  const next = events.length >= 20 ? Number(events[19].blockNumber) : start;
  return { items, before: next, partial };
}
