import { type Address, type Hex, getAddress, hexToBigInt, isHex } from "viem";

export interface JsonRpcTransport {
  readonly endpoint: string;
  request<T = unknown>(method: string, params?: unknown[]): Promise<T>;
}

export class JsonRpcError extends Error {
  readonly code: number;
  readonly data?: unknown;

  constructor(code: number, message: string, data?: unknown) {
    super(`JSON-RPC error (${code}): ${message}`);
    this.name = "JsonRpcError";
    this.code = code;
    this.data = data;
  }
}

export interface HttpTransportOptions {
  timeoutMs?: number;
  headers?: Record<string, string>;
  fetchFn?: typeof fetch;
}

export function createHttpJsonRpcTransport(
  endpoint: string,
  options: HttpTransportOptions = {}
): JsonRpcTransport {
  const timeoutMs = options.timeoutMs ?? 15_000;
  const fetchFn = options.fetchFn ?? globalThis.fetch;
  if (!fetchFn) {
    throw new Error("Global fetch is unavailable; pass fetchFn explicitly");
  }
  let nextId = 1;

  return {
    endpoint,
    async request<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);
      const id = nextId++;

      try {
        const response = await fetchFn(endpoint, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            ...(options.headers ?? {})
          },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id,
            method,
            params
          }),
          signal: controller.signal
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status} ${response.statusText} from RPC endpoint`);
        }

        const payload = (await response.json()) as {
          jsonrpc?: string;
          id?: number;
          result?: T;
          error?: { code?: number; message?: string; data?: unknown };
        };

        if (payload.error) {
          throw new JsonRpcError(
            payload.error.code ?? -32000,
            payload.error.message ?? "Unknown JSON-RPC error",
            payload.error.data
          );
        }

        return payload.result as T;
      } finally {
        clearTimeout(timer);
      }
    }
  };
}

export type SubmissionOutcome =
  | {
      status: "BROADCASTED";
      txHash: Hex;
    }
  | {
      status: "RPC_REJECTED";
      code: number;
      message: string;
      data?: unknown;
      retrySafe: true;
    }
  | {
      status: "AMBIGUOUS_SUBMISSION";
      message: string;
      expectedTxHash?: Hex;
      retrySafe: false;
    };

/**
 * Broadcasts a raw signed transaction exactly once via eth_sendRawTransaction.
 * Never retries automatically when submission state is ambiguous (timeout/network failure).
 */
export async function submitRawSponsoredTransaction(
  transport: JsonRpcTransport,
  rawTx: Hex,
  expectedTxHash?: Hex
): Promise<SubmissionOutcome> {
  try {
    const result = await transport.request<Hex>("eth_sendRawTransaction", [rawTx]);
    if (!isHex(result)) {
      return {
        status: "AMBIGUOUS_SUBMISSION",
        message: "RPC returned a non-hex eth_sendRawTransaction result; do not blind-retry",
        expectedTxHash,
        retrySafe: false
      };
    }
    if (expectedTxHash && result.toLowerCase() !== expectedTxHash.toLowerCase()) {
      return {
        status: "AMBIGUOUS_SUBMISSION",
        message: `Returned tx hash ${result} did not match locally derived hash ${expectedTxHash}`,
        expectedTxHash,
        retrySafe: false
      };
    }
    return {
      status: "BROADCASTED",
      txHash: result
    };
  } catch (error) {
    if (error instanceof JsonRpcError) {
      return {
        status: "RPC_REJECTED",
        code: error.code,
        message: error.message,
        data: error.data,
        retrySafe: true
      };
    }

    const message = error instanceof Error ? error.message : String(error);
    return {
      status: "AMBIGUOUS_SUBMISSION",
      message: `Submission status uncertain (${message}). Inspect nonce and eth_getTransactionByHash before any manual follow-up.`,
      expectedTxHash,
      retrySafe: false
    };
  }
}

export interface RpcLogEntry {
  address: Address;
  topics: Hex[];
  data: Hex;
  blockNumber?: bigint;
  transactionHash?: Hex;
  transactionIndex?: number;
  logIndex?: number;
}

export interface NormalizedTransactionReceipt {
  txHash: Hex;
  blockNumber: bigint;
  transactionIndex: number;
  status: "0x1" | "0x0";
  succeeded: boolean;
  gasUsed: bigint;
  effectiveGasPrice: bigint;
  cumulativeGasUsed: bigint;
  from: Address;
  to: Address | null;
  type?: string;
  logs: RpcLogEntry[];
}

export interface NormalizedRpcTransaction {
  hash: Hex;
  type: string;
  chainId?: bigint;
  nonce: bigint;
  from: Address;
  to: Address | null;
  value: bigint;
  input: Hex;
  gas: bigint;
  maxFeePerGas?: bigint;
  maxPriorityFeePerGas?: bigint;
  gasPrice?: bigint;
  payer?: Address;
  payerData?: Hex;
  blockNumber?: bigint;
  transactionIndex?: number;
}

export interface RawRpcReceipt {
  transactionHash: Hex;
  blockNumber: Hex;
  transactionIndex: Hex;
  status: Hex;
  gasUsed: Hex;
  effectiveGasPrice?: Hex;
  cumulativeGasUsed?: Hex;
  from: Address;
  to: Address | null;
  type?: Hex;
  logs?: Array<{
    address: Address;
    topics: Hex[];
    data: Hex;
    blockNumber?: Hex;
    transactionHash?: Hex;
    transactionIndex?: Hex;
    logIndex?: Hex;
  }>;
}

export interface RawRpcTransaction {
  hash: Hex;
  type?: Hex;
  chainId?: Hex;
  nonce: Hex;
  from: Address;
  to: Address | null;
  value: Hex;
  input: Hex;
  gas: Hex;
  maxFeePerGas?: Hex;
  maxPriorityFeePerGas?: Hex;
  gasPrice?: Hex;
  payer?: Address;
  payerData?: Hex;
  blockNumber?: Hex | null;
  transactionIndex?: Hex | null;
}

export function normalizeRpcReceipt(raw: RawRpcReceipt): NormalizedTransactionReceipt {
  const statusHex = raw.status === "0x1" ? "0x1" : "0x0";
  return {
    txHash: raw.transactionHash,
    blockNumber: hexToBigInt(raw.blockNumber),
    transactionIndex: Number(hexToBigInt(raw.transactionIndex)),
    status: statusHex,
    succeeded: statusHex === "0x1",
    gasUsed: hexToBigInt(raw.gasUsed),
    effectiveGasPrice: raw.effectiveGasPrice ? hexToBigInt(raw.effectiveGasPrice) : 0n,
    cumulativeGasUsed: raw.cumulativeGasUsed ? hexToBigInt(raw.cumulativeGasUsed) : 0n,
    from: getAddress(raw.from),
    to: raw.to ? getAddress(raw.to) : null,
    type: raw.type,
    logs: (raw.logs ?? []).map((log) => ({
      address: getAddress(log.address),
      topics: log.topics,
      data: log.data,
      blockNumber: log.blockNumber ? hexToBigInt(log.blockNumber) : undefined,
      transactionHash: log.transactionHash,
      transactionIndex: log.transactionIndex ? Number(hexToBigInt(log.transactionIndex)) : undefined,
      logIndex: log.logIndex ? Number(hexToBigInt(log.logIndex)) : undefined
    }))
  };
}

export function normalizeRpcTransaction(raw: RawRpcTransaction): NormalizedRpcTransaction {
  return {
    hash: raw.hash,
    type: raw.type ?? "0x0",
    chainId: raw.chainId ? hexToBigInt(raw.chainId) : undefined,
    nonce: hexToBigInt(raw.nonce),
    from: getAddress(raw.from),
    to: raw.to ? getAddress(raw.to) : null,
    value: hexToBigInt(raw.value),
    input: raw.input,
    gas: hexToBigInt(raw.gas),
    maxFeePerGas: raw.maxFeePerGas ? hexToBigInt(raw.maxFeePerGas) : undefined,
    maxPriorityFeePerGas: raw.maxPriorityFeePerGas ? hexToBigInt(raw.maxPriorityFeePerGas) : undefined,
    gasPrice: raw.gasPrice ? hexToBigInt(raw.gasPrice) : undefined,
    payer: raw.payer ? getAddress(raw.payer) : undefined,
    payerData: raw.payerData,
    blockNumber: raw.blockNumber ? hexToBigInt(raw.blockNumber) : undefined,
    transactionIndex: raw.transactionIndex ? Number(hexToBigInt(raw.transactionIndex)) : undefined
  };
}

export async function getRpcChainId(transport: JsonRpcTransport): Promise<bigint> {
  const hex = await transport.request<Hex>("eth_chainId");
  return hexToBigInt(hex);
}

export async function getBalance(
  transport: JsonRpcTransport,
  address: Address,
  blockTag: Hex | "latest" | "pending" = "latest"
): Promise<bigint> {
  const hex = await transport.request<Hex>("eth_getBalance", [address, blockTag]);
  return hexToBigInt(hex);
}

export async function getCode(
  transport: JsonRpcTransport,
  address: Address,
  blockTag: Hex | "latest" = "latest"
): Promise<Hex> {
  return transport.request<Hex>("eth_getCode", [address, blockTag]);
}

export async function getTransactionCount(
  transport: JsonRpcTransport,
  address: Address,
  blockTag: Hex | "latest" | "pending" = "latest"
): Promise<bigint> {
  const hex = await transport.request<Hex>("eth_getTransactionCount", [address, blockTag]);
  return hexToBigInt(hex);
}

export async function getTransactionByHash(
  transport: JsonRpcTransport,
  txHash: Hex
): Promise<NormalizedRpcTransaction | null> {
  const raw = await transport.request<RawRpcTransaction | null>("eth_getTransactionByHash", [txHash]);
  return raw ? normalizeRpcTransaction(raw) : null;
}

export async function getTransactionReceipt(
  transport: JsonRpcTransport,
  txHash: Hex
): Promise<NormalizedTransactionReceipt | null> {
  const raw = await transport.request<RawRpcReceipt | null>("eth_getTransactionReceipt", [txHash]);
  return raw ? normalizeRpcReceipt(raw) : null;
}

export async function callReadOnly(
  transport: JsonRpcTransport,
  to: Address,
  data: Hex,
  from?: Address,
  blockTag: Hex | "latest" = "latest"
): Promise<Hex> {
  const callObj: Record<string, string> = { to, data };
  if (from) {
    callObj.from = from;
  }
  return transport.request<Hex>("eth_call", [callObj, blockTag]);
}

export interface PollReceiptOptions {
  timeoutMs?: number;
  pollIntervalMs?: number;
  maxPolls?: number;
  sender?: Address;
  submittedNonce?: bigint;
  sleepFn?: (ms: number) => Promise<void>;
}

export type ReceiptPollOutcome =
  | {
      status: "CONFIRMED_SUCCESS" | "CONFIRMED_REVERT";
      receipt: NormalizedTransactionReceipt;
      pollsCompleted: number;
    }
  | {
      status: "REPLACED_OR_DROPPED";
      reason: string;
      latestNonce: bigint;
      pollsCompleted: number;
    }
  | {
      status: "PENDING_TIMEOUT";
      inMempool: boolean;
      pollsCompleted: number;
    };

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export async function pollTransactionReceipt(
  transport: JsonRpcTransport,
  txHash: Hex,
  options: PollReceiptOptions = {}
): Promise<ReceiptPollOutcome> {
  const timeoutMs = options.timeoutMs ?? 20_000;
  const pollIntervalMs = options.pollIntervalMs ?? 500;
  const maxPolls = options.maxPolls ?? Math.max(1, Math.ceil(timeoutMs / Math.max(1, pollIntervalMs)));
  const sleep = options.sleepFn ?? defaultSleep;
  const startedAt = Date.now();
  let pollsCompleted = 0;

  while (pollsCompleted < maxPolls) {
    pollsCompleted++;
    const receipt = await getTransactionReceipt(transport, txHash);
    if (receipt) {
      return {
        status: receipt.succeeded ? "CONFIRMED_SUCCESS" : "CONFIRMED_REVERT",
        receipt,
        pollsCompleted
      };
    }

    if (pollsCompleted >= maxPolls || Date.now() - startedAt >= timeoutMs) {
      break;
    }
    await sleep(pollIntervalMs);
  }

  const txObj = await getTransactionByHash(transport, txHash);
  if (!txObj && options.sender !== undefined && options.submittedNonce !== undefined) {
    const latestNonce = await getTransactionCount(transport, options.sender, "latest");
    if (latestNonce > options.submittedNonce) {
      return {
        status: "REPLACED_OR_DROPPED",
        reason: `Sender latest nonce (${latestNonce.toString()}) exceeded submitted nonce (${options.submittedNonce.toString()}) while tx ${txHash} is missing`,
        latestNonce,
        pollsCompleted
      };
    }
  }

  return {
    status: "PENDING_TIMEOUT",
    inMempool: txObj !== null,
    pollsCompleted
  };
}
