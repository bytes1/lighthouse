import {
  buildEip1167InitCode, callReadOnly, createHttpJsonRpcTransport, createLocalSecp256k1Signer,
  DEMO_SWAP_ABI, encodeExecuteWithGasKeyCalldata, getBalance, getCode, getRpcChainId,
  getTransactionCount, LIGHTHOUSE_WALLET_ABI, LighthouseClient, OP_APPROVED_SWAP,
  PHAROS_ATLANTIC, type AgentOperation, type JsonRpcTransport
} from "@lighthouse/sdk";
import { decodeFunctionResult, encodeFunctionData, getAddress, keccak256, toHex, zeroHash, type Hex } from "viem";
import { requireSafe, type Adapter, type Job, type Log } from "./trading-agent.js";

// Confirmed Part 04 stack. Neither the model nor the job can supply a payer.
const sponsor = getAddress("0xc6b9400170389ba5938c6d271b76496cb6aba501");
const registry = "0xb3A7ab7be5116737b05B7682aCaC62e7D54B1477";
const implementation = "0x5Edbdd9b39F503E400A728cdBE98463f87A92813";

// solc 0.8.27 Foundry deployedBytecode, masking only immutable constructor slots.
export function matchesDemoCode(code: Hex, name: "MockUSDC" | "DemoSwap") {
  const bytes = Buffer.from(code.slice(2), "hex");
  const offsets = name === "MockUSDC" ? [205, 345, 1002] : [192, 387];
  if (bytes.length < Math.max(...offsets) + 32) return false;
  for (const start of offsets) bytes.fill(0, start, start + 32);
  return keccak256(bytes) === (name === "MockUSDC"
    ? "0xbaf45b5c9b9fd7800c34c22872b40143a9da549e10173090b630eb02d4552c16"
    : "0xda7ff255e6ee2bb812bdbfd38ac267ebf6c89060439b3b86d68ff2f5e93cbc6e");
}

export type Attempt = {
  hash: Hex; nonce: string; grantId: Hex; agent: Hex; wallet: Hex;
  senderBefore: string; lockedBefore: string;
};

export function connect(signal: AbortSignal) {
  const endpoint = process.env.PHAROS_RPC_URL || PHAROS_ATLANTIC.rpcUrl;
  requireSafe(new URL(endpoint).protocol === "https:", "HTTPS_REQUIRED");
  return createHttpJsonRpcTransport(endpoint, {
    timeoutMs: 8000,
    fetchFn: (url, init) => fetch(url, {
      ...init, redirect: "error",
      signal: init?.signal ? AbortSignal.any([signal, init.signal]) : signal
    })
  });
}

export async function inspect(rpc: JsonRpcTransport, tx: Attempt) {
  requireSafe(await getRpcChainId(rpc) === 688689n, "WRONG_CHAIN");
  const client = new LighthouseClient({ transport: rpc, sponsorAddress: sponsor });
  const result = await client.inspectTransaction(tx.hash, {
    grantId: tx.grantId, senderBalanceBeforeWei: BigInt(tx.senderBefore),
    sponsorLockedBeforeWei: BigInt(tx.lockedBefore)
  });
  const { receipt, attribution: fee } = result;
  const latestNonce = await getTransactionCount(rpc, tx.agent);
  if (!receipt) return { status: "UNCONFIRMED", hash: tx.hash, latestNonce, payer: "UNKNOWN" };
  requireSafe(receipt.txHash === tx.hash && receipt.from === tx.agent &&
    receipt.to === tx.wallet && receipt.type === "0x53", "RECEIPT_MISMATCH");
  const policy = await client.getSponsorPolicyAndQuota(tx.grantId).catch(() => null);
  const grant = await client.getGasKeyGrantById(tx.grantId, registry).catch(() => null);
  return {
    status: receipt.succeeded ? "INCLUDED_SUCCESS" : "INCLUDED_REVERT",
    hash: tx.hash, block: receipt.blockNumber, index: receipt.transactionIndex,
    explorer: PHAROS_ATLANTIC.explorerUrl + "/tx/" + tx.hash,
    requestedSponsor: sponsor, payer: fee.actualPayer, outcome: fee.category,
    actualFeeWei: receipt.gasUsed * receipt.effectiveGasPrice,
    senderDeltaWei: fee.senderNetBalanceDeltaWei, lockedDeltaWei: fee.sponsorLockedDeltaWei,
    reservationWei: fee.quotaAccounting.maxGasReservationWei,
    settlementVerified: !!fee.verifiedSettlementRecord,
    assetSpent: grant?.assetSpent, remainingAsset: grant?.remainingAssetSpend,
    remainingGasWei: policy?.policy?.remainingGasBudgetWei, remainingCalls: policy?.policy?.remainingTxQuota
  };
}

export function atlantic(job: Job, rpc: JsonRpcTransport, log: Log, signal: AbortSignal,
  loadSignerKey?: () => Hex): Adapter {
  let before: Omit<Attempt, "hash"> | undefined;
  let attempt: Attempt | undefined;
  let armed = false;
  const transport: JsonRpcTransport = {
    endpoint: rpc.endpoint,
    async request<T>(method: string, params: unknown[] = []) {
      signal.throwIfAborted();
      if (method === "eth_sendRawTransaction") {
        requireSafe(armed && before && !attempt && typeof params[0] === "string" &&
          params[0].startsWith("0x53"), "BROADCAST_BLOCKED");
        armed = false;
        const [balance, pending] = await Promise.all([getBalance(rpc, job.agent), getTransactionCount(rpc, job.agent, "pending")]);
        requireSafe(balance === 0n && String(pending) === before.nonce, "STALE_JOB");
        signal.throwIfAborted();
        attempt = { ...before, hash: keccak256(params[0] as Hex) };
        // Durable public intent before I/O. Never write the raw transaction or signature.
        log("submission", attempt);
      }
      return rpc.request<T>(method, params);
    }
  };
  const client = new LighthouseClient({ transport, sponsorAddress: sponsor, gasKeyRegistryAddress: registry });
  const args = (operation: AgentOperation, nonce: bigint) => ({
    operation, nonce, walletAddress: job.wallet, agentAddress: job.agent, gasLimit: job.gasLimit,
    maxFeePerGas: job.maxFeePerGas, maxPriorityFeePerGas: 0n
  });
  return {
    async read() {
      requireSafe(await getRpcChainId(rpc) === 688689n, "WRONG_CHAIN");
      const [adapter, input, output, wallet] = await Promise.all(
        [job.adapter, job.tokenIn, job.tokenOut, job.wallet].map(address => getCode(rpc, address))
      );
      requireSafe(matchesDemoCode(adapter, "DemoSwap") && matchesDemoCode(input, "MockUSDC")
        && matchesDemoCode(output, "MockUSDC"), "UNTRUSTED_MOCK_PAIR");
      requireSafe(wallet.toLowerCase() === "0x" + buildEip1167InitCode(implementation).slice(22), "UNTRUSTED_WALLET");
      const active = await client.getActiveGasKey(job.wallet, job.agent);
      requireSafe(active && active.grantId === job.grantId, "INACTIVE_GRANT");
      const grant = active.grant;
      requireSafe(grant.wallet === job.wallet && grant.agent === job.agent && grant.sponsor === sponsor &&
        (grant.allowedOpsMask & OP_APPROVED_SWAP) !== 0 && grant.allowedToken === job.tokenIn &&
        grant.allowedOutputToken === job.tokenOut && grant.allowedAdapter === job.adapter, "SCOPE_MISMATCH");
      const [balances, account, nonce, pending, sender, block, price] = await Promise.all([
        client.getWalletBalances(job.wallet, [job.tokenIn, job.tokenOut]),
        client.getSponsorPolicyAndQuota(job.grantId), getTransactionCount(rpc, job.agent),
        getTransactionCount(rpc, job.agent, "pending"), getBalance(rpc, job.agent),
        rpc.request<{ timestamp: Hex }>("eth_getBlockByNumber", ["latest", false]),
        rpc.request<Hex>("eth_gasPrice")
      ]);
      const { policy, vault } = account;
      requireSafe(sender === 0n && nonce === pending, "SENDER_BALANCE_OR_PENDING_NONCE");
      requireSafe(policy && policy.poolId === zeroHash && vault.lockedBalanceWei !== undefined &&
        vault.lockedBalanceWei >= job.maxFeePerGas * job.gasLimit && vault.paused === false &&
        vault.registryPaused === false && vault.pendingWithdrawalWei === 0n, "SPONSOR_UNAVAILABLE");
      requireSafe(BigInt(price) <= job.maxFeePerGas, "GAS_PRICE_TOO_HIGH");
      before = { nonce: String(nonce), grantId: job.grantId, wallet: job.wallet, agent: job.agent,
        senderBefore: String(sender), lockedBefore: String(vault.lockedBalanceWei) };
      return {
        input: balances.erc20Balances[0].balance, output: balances.erc20Balances[1].balance,
        active: grant.isAssetWindowActive && !grant.revoked && BigInt(block.timestamp) >= grant.validAfter,
        approved: grant.isSponsorApproved && policy.active && policy.approvedAuthVersion === grant.authVersion,
        time: BigInt(block.timestamp), expires: grant.validUntil, nonce,
        assetLeft: grant.remainingAssetSpend, perCall: grant.maxSpendPerTx,
        gasLeft: policy.remainingGasBudgetWei, callsLeft: policy.remainingTxQuota, gasCap: policy.approvedMaxGasPerTx
      };
    },
    async quote() {
      const abi = DEMO_SWAP_ABI;
      const functionName = "quoteExactIn";
      const data = await callReadOnly(rpc, job.adapter, encodeFunctionData({
        abi, functionName, args: [job.tokenIn, job.tokenOut, job.amountIn]
      }));
      return decodeFunctionResult({ abi, functionName, data });
    },
    async simulate(operation, nonce) {
      const { report } = await client.preflightAgentOperation(args(operation, nonce));
      requireSafe(report.eligibleForSponsoredSubmission, "PREFLIGHT_DENIED:" + report.errors.map(e => e.code).join(","));
      const data = await rpc.request<Hex>("eth_call", [{
        from: job.agent, to: job.wallet, gas: toHex(job.gasLimit), data: encodeExecuteWithGasKeyCalldata(operation)
      }, "latest"]);
      return decodeFunctionResult({ abi: LIGHTHOUSE_WALLET_ABI, functionName: "executeWithGasKey", data });
    },
    async execute(operation, nonce) {
      requireSafe(loadSignerKey && !attempt && before, "LIVE_AUTHORIZATION_REQUIRED");
      signal.throwIfAborted();
      const signer = createLocalSecp256k1Signer(loadSignerKey());
      requireSafe(signer.address === job.agent, "SIGNER_MISMATCH");
      armed = true;
      const result = await client.submitSponsoredOperation({
        ...args(operation, nonce), signer, mode: "SPONSORED", explicitBroadcastAuthorization: true,
        acknowledgeSenderPaymentRisk: true, pollOptions: { maxPolls: 5, timeoutMs: 20000, pollIntervalMs: 2500 }
      });
      armed = false;
      log("broadcast", { result: result.submission?.status ?? "BLOCKED" });
      requireSafe(result.submission && result.submission.status !== "RPC_REJECTED", "SUBMISSION_DENIED");
    },
    async status() {
      requireSafe(attempt, "NO_TRANSACTION");
      return inspect(rpc, attempt);
    }
  };
}
