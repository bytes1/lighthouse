import { createHttpJsonRpcTransport, type JsonRpcTransport } from "@lighthouse/sdk";

const reads = new Set([
  "eth_chainId", "eth_blockNumber", "eth_getBalance", "eth_getCode", "eth_call",
  "eth_estimateGas", "eth_gasPrice", "eth_getTransactionCount",
  "eth_getTransactionByHash", "eth_getTransactionReceipt"
]);

// A wallet refresh performs several concurrent reads on the public endpoint.
// Retry transient transport failures once, never a submission or contract revert.
export function walletRpc(endpoint: string, options: { timeoutMs: number }): JsonRpcTransport {
  const rpc = createHttpJsonRpcTransport(endpoint, options);
  return {
    endpoint,
    async request<T>(method: string, params?: unknown[]) {
      try {
        return await rpc.request<T>(method, params);
      } catch (error) {
        if (!reads.has(method) || !(error instanceof Error) ||
            !(error.name === "AbortError" || /^(HTTP (408|429|50[0234])\b|fetch failed$)/.test(error.message))) {
          throw error;
        }
        await new Promise(resolve => setTimeout(resolve, 1100 + Math.random() * 400));
        return rpc.request<T>(method, params);
      }
    }
  };
}
