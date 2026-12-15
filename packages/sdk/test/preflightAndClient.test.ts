import { describe, expect, it } from "vitest";
import {
  type Address,
  type Hex,
  decodeFunctionData,
  encodeFunctionResult,
  getAddress,
  keccak256,
  stringToHex
} from "viem";
import {
  AgentActionKind,
  type JsonRpcTransport,
  LIGHTHOUSE_GASKEY_REGISTRY_ABI,
  LIGHTHOUSE_SPONSOR_ABI,
  LIGHTHOUSE_WALLET_ABI,
  LighthouseClient,
  OP_APPROVED_SWAP,
  OP_ERC20_TRANSFER,
  SPONSOR_REGISTRY_ABI,
  SponsorApprovalStatus,
  ZERO_ADDRESS,
  buildAgentErc20TransferOperation,
  createLocalSecp256k1Signer,
  encodeContractPayerData,
  signSponsoredTransaction
} from "../src/index.js";

const AGENT_PK = "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as const;
const AGENT_ADDR = createLocalSecp256k1Signer(AGENT_PK).address;
const SPOOFED_ACCOUNT_A = "0x1111111111111111111111111111111111111111" as const;
const WALLET_ADDR = "0x2222222222222222222222222222222222222222" as const;
const SPONSOR_ADDR = "0x3333333333333333333333333333333333333333" as const;
const SPONSOR_REGISTRY_ADDR = "0x4444444444444444444444444444444444444444" as const;
const GASKEY_REGISTRY_ADDR = "0x5555555555555555555555555555555555555555" as const;
const TOKEN_ADDR = "0x6666666666666666666666666666666666666666" as const;
const RECIPIENT_ADDR = "0x7777777777777777777777777777777777777777" as const;
const WALLET_FACTORY_ADDR = "0x8888888888888888888888888888888888888888" as const;
const GRANT_ID = `0x${"aa".repeat(32)}` as Hex;

interface MockChainState {
  chainId: bigint;
  nonce: bigint;
  senderBalanceWei: bigint;
  registryPaused: boolean;
  sponsorPaused: boolean;
  lockedBalanceWei: bigint;
  withdrawalPendingWei: bigint;
  grantExists: boolean;
  grantRevoked: boolean;
  validAfter: bigint;
  validUntil: bigint;
  sponsorStatus: number;
  authVersion: number;
  allowedOpsMask: number;
  allowedToken: Address;
  allowedOutputToken: Address;
  allowedAdapter: Address;
  allowedRecipient: Address;
  maxAssetSpend: bigint;
  maxSpendPerTx: bigint;
  assetSpent: bigint;
  policyActive: boolean;
  approvedAuthVersion: number;
  approvedMaxGasPerTx: bigint;
  txQuota: number;
  txUsed: number;
  gasBudgetWei: bigint;
  gasReservedWei: bigint;
  dryRunWilling: boolean;
  dryRunReason: string;
  broadcastedRawTxs: Hex[];
}

function createDefaultState(): MockChainState {
  const now = BigInt(Math.floor(Date.now() / 1000));
  return {
    chainId: 688689n,
    nonce: 2n,
    senderBalanceWei: 1_000_000_000_000_000_000n,
    registryPaused: false,
    sponsorPaused: false,
    lockedBalanceWei: 5_000_000_000_000_000_000n,
    withdrawalPendingWei: 0n,
    grantExists: true,
    grantRevoked: false,
    validAfter: now - 60n,
    validUntil: now + 3600n,
    sponsorStatus: SponsorApprovalStatus.APPROVED,
    authVersion: 1,
    allowedOpsMask: OP_ERC20_TRANSFER | OP_APPROVED_SWAP,
    allowedToken: TOKEN_ADDR,
    allowedOutputToken: ZERO_ADDRESS,
    allowedAdapter: ZERO_ADDRESS,
    allowedRecipient: RECIPIENT_ADDR,
    maxAssetSpend: 1_000_000n,
    maxSpendPerTx: 1_000_000n,
    assetSpent: 0n,
    policyActive: true,
    approvedAuthVersion: 1,
    approvedMaxGasPerTx: 500_000n,
    txQuota: 5,
    txUsed: 0,
    gasBudgetWei: 2_000_000_000_000_000n,
    gasReservedWei: 0n,
    dryRunWilling: true,
    dryRunReason: "OK",
    broadcastedRawTxs: []
  };
}

const COMBINED_ABI = [
  ...LIGHTHOUSE_WALLET_ABI,
  ...SPONSOR_REGISTRY_ABI,
  ...LIGHTHOUSE_SPONSOR_ABI,
  ...LIGHTHOUSE_GASKEY_REGISTRY_ABI
] as const;

function createMockRpc(state: MockChainState): JsonRpcTransport {
  return {
    endpoint: "http://mock-atlantic-rpc",
    async request<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
      if (method === "eth_chainId") {
        return `0x${state.chainId.toString(16)}` as T;
      }
      if (method === "eth_getCode") {
        return "0x6080604052" as T;
      }
      if (method === "eth_getTransactionCount") {
        return `0x${state.nonce.toString(16)}` as T;
      }
      if (method === "eth_getBalance") {
        return `0x${state.senderBalanceWei.toString(16)}` as T;
      }
      if (method === "eth_sendRawTransaction") {
        const raw = params[0] as Hex;
        state.broadcastedRawTxs.push(raw);
        return keccak256(raw) as T;
      }
      if (method === "eth_getTransactionReceipt") {
        return null as T;
      }
      if (method === "eth_getTransactionByHash") {
        return null as T;
      }
      if (method === "eth_call") {
        const callObj = params[0] as { to: Address; data: Hex };
        const to = getAddress(callObj.to);
        const decoded = decodeFunctionData({
          abi: COMBINED_ABI,
          data: callObj.data
        });

        const enc = (functionName: string, result: unknown) =>
          encodeFunctionResult({
            abi: COMBINED_ABI,
            functionName: functionName as never,
            result: result as never
          }) as T;

        if (to === WALLET_ADDR && decoded.functionName === "gasKeyRegistry") {
          return enc("gasKeyRegistry", GASKEY_REGISTRY_ADDR);
        }
        if (to === SPONSOR_REGISTRY_ADDR) {
          if (decoded.functionName === "paused") return enc("paused", state.registryPaused);
          if (decoded.functionName === "lockedBalanceOf")
            return enc("lockedBalanceOf", state.lockedBalanceWei);
          if (decoded.functionName === "withdrawalOf")
            return enc("withdrawalOf", [state.withdrawalPendingWei, 0n]);
          if (decoded.functionName === "cfg") return enc("cfg", SPONSOR_REGISTRY_ADDR);
        }
        if (to === SPONSOR_ADDR) {
          switch (decoded.functionName) {
            case "paused":
              return enc("paused", state.sponsorPaused);
            case "maxAllowedGasPrice":
              return enc("maxAllowedGasPrice", 100_000_000_000n);
            case "totalCommittedBudgetWei":
              return enc("totalCommittedBudgetWei", state.gasBudgetWei);
            case "totalReservedGasWei":
              return enc("totalReservedGasWei", state.gasReservedWei);
            case "uncommittedVaultBalance":
              return enc("uncommittedVaultBalance", state.lockedBalanceWei - state.gasBudgetWei);
            case "gasKeyRegistry":
              return enc("gasKeyRegistry", GASKEY_REGISTRY_ADDR);
            case "walletFactory":
              return enc("walletFactory", WALLET_FACTORY_ADDR);
            case "consumedGrantNonces":
              return enc("consumedGrantNonces", false);
            case "remainingGrantGasBudget":
              return enc(
                "remainingGrantGasBudget",
                state.gasBudgetWei > state.gasReservedWei
                  ? state.gasBudgetWei - state.gasReservedWei
                  : 0n
              );
            case "remainingGrantTxQuota":
              return enc("remainingGrantTxQuota", Math.max(0, state.txQuota - state.txUsed));
            case "getPolicy":
              return enc("getPolicy", {
                active: state.policyActive,
                approvedAuthVersion: state.approvedAuthVersion,
                approvedMaxGasPerTx: state.approvedMaxGasPerTx,
                txQuota: state.txQuota,
                txUsed: state.txUsed,
                gasBudgetWei: state.gasBudgetWei,
                gasReservedWei: state.gasReservedWei,
                poolId: `0x${"00".repeat(32)}`
              });
            case "preflightWillPay": {
              const reasonHex = stringToHex(state.dryRunReason, { size: 32 });
              return enc("preflightWillPay", [
                state.dryRunWilling,
                reasonHex,
                GRANT_ID,
                300_000n * 1_000_000_000n
              ]);
            }
          }
        }
        if (to === GASKEY_REGISTRY_ADDR) {
          switch (decoded.functionName) {
            case "activeGrantId":
              return enc(
                "activeGrantId",
                state.grantExists ? GRANT_ID : (`0x${"00".repeat(32)}` as Hex)
              );
            case "getGrant":
              return enc("getGrant", {
                grantId: GRANT_ID,
                wallet: state.grantExists ? WALLET_ADDR : ZERO_ADDRESS,
                agent: AGENT_ADDR,
                sponsor: SPONSOR_ADDR,
                createdAt: state.validAfter,
                allowedOpsMask: state.allowedOpsMask,
                allowedToken: state.allowedToken,
                allowedOutputToken: state.allowedOutputToken,
                allowedAdapter: state.allowedAdapter,
                allowedRecipient: state.allowedRecipient,
                maxAssetSpend: state.maxAssetSpend,
                maxSpendPerTx: state.maxSpendPerTx,
                requestedGasBudget: state.gasBudgetWei,
                requestedMaxGasPerTx: state.approvedMaxGasPerTx,
                requestedTxQuota: state.txQuota,
                sponsorStatus: state.sponsorStatus,
                approvedGasBudget: state.gasBudgetWei,
                approvedMaxGasPerTx: state.approvedMaxGasPerTx,
                approvedTxQuota: state.txQuota,
                validAfter: state.validAfter,
                validUntil: state.validUntil,
                authVersion: state.authVersion,
                revoked: state.grantRevoked,
                assetSpent: state.assetSpent,
                assetExecutions: 0,
                gasSpentWei: state.gasReservedWei,
                gasTxUsed: state.txUsed
              });
          }
        }
      }
      throw new Error(`Unhandled mock RPC method ${method}`);
    }
  };
}

function makeOp(amountIn = 500_000n) {
  const now = BigInt(Math.floor(Date.now() / 1000));
  return buildAgentErc20TransferOperation({
    grantId: GRANT_ID,
    tokenIn: TOKEN_ADDR,
    recipient: RECIPIENT_ADDR,
    amountIn,
    deadline: now + 600n
  });
}

describe("preflightAndClient (Part 05)", () => {
  it("passes advisory preflight for valid GasKey and policy state while disclosing SENDER_PAYMENT_RISK", async () => {
    const state = createDefaultState();
    const client = new LighthouseClient({
      transport: createMockRpc(state),
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: SPONSOR_REGISTRY_ADDR,
      gasKeyRegistryAddress: GASKEY_REGISTRY_ADDR
    });

    const { report } = await client.preflightAgentOperation({
      walletAddress: WALLET_ADDR,
      agentAddress: AGENT_ADDR,
      operation: makeOp(),
      gasLimit: 300_000n,
      maxFeePerGas: 1_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n
    });

    expect(report.advisory).toBe(true);
    expect(report.provesNativeSponsorship).toBe(false);
    expect(report.eligibleForSponsoredSubmission).toBe(true);
    expect(report.warnings.some((w) => w.code === "SENDER_PAYMENT_RISK")).toBe(true);
    expect(report.discoveredState.remainingAssetBudget).toBe(1_000_000n);
  });

  it("flags WRONG_CHAIN and NONCE_MISMATCH accurately", async () => {
    const state = createDefaultState();
    state.chainId = 1n;
    const client = new LighthouseClient({
      transport: createMockRpc(state),
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: SPONSOR_REGISTRY_ADDR,
      gasKeyRegistryAddress: GASKEY_REGISTRY_ADDR
    });

    const { report } = await client.preflightAgentOperation({
      walletAddress: WALLET_ADDR,
      agentAddress: AGENT_ADDR,
      operation: makeOp(),
      nonce: 99n,
      gasLimit: 300_000n,
      maxFeePerGas: 1_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n
    });

    expect(report.eligibleForSponsoredSubmission).toBe(false);
    const codes = report.errors.map((e) => e.code);
    expect(codes).toContain("WRONG_CHAIN");
    expect(codes).toContain("NONCE_MISMATCH");
  });

  it("flags revoked, expired, pending-approval, asset/gas/quota exhaustion, and unauthorized target/entrypoint", async () => {
    const state = createDefaultState();
    state.grantRevoked = true;
    state.validUntil = 1n;
    state.sponsorStatus = SponsorApprovalStatus.PENDING;
    state.assetSpent = 900_000n;
    state.txUsed = 5;
    state.gasReservedWei = state.gasBudgetWei;
    state.allowedToken = RECIPIENT_ADDR;
    state.allowedOpsMask = 0;

    const client = new LighthouseClient({
      transport: createMockRpc(state),
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: SPONSOR_REGISTRY_ADDR,
      gasKeyRegistryAddress: GASKEY_REGISTRY_ADDR
    });

    const { report } = await client.preflightAgentOperation({
      walletAddress: WALLET_ADDR,
      agentAddress: AGENT_ADDR,
      operation: makeOp(500_000n),
      gasLimit: 600_000n,
      maxFeePerGas: 1_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n
    });

    const codes = report.errors.map((e) => e.code);
    expect(codes).toContain("GASKEY_REVOKED");
    expect(codes).toContain("GASKEY_EXPIRED");
    expect(codes).toContain("SPONSOR_APPROVAL_PENDING");
    expect(codes).toContain("ASSET_LIMIT_EXCEEDED");
    expect(codes).toContain("TRANSACTION_QUOTA_EXCEEDED");
    expect(codes).toContain("GAS_BUDGET_EXCEEDED");
    expect(codes).toContain("GAS_LIMIT_EXCEEDED");
    expect(codes).toContain("UNAUTHORIZED_TARGET");
    expect(codes).toContain("UNAUTHORIZED_ENTRYPOINT");
  });

  it("flags IDENTITY_MISMATCH when payerData attempts to spoof Account A", async () => {
    const state = createDefaultState();
    const client = new LighthouseClient({
      transport: createMockRpc(state),
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: SPONSOR_REGISTRY_ADDR,
      gasKeyRegistryAddress: GASKEY_REGISTRY_ADDR
    });

    const spoofedPayerData = encodeContractPayerData({
      claimedSender: SPOOFED_ACCOUNT_A,
      grantId: GRANT_ID
    });

    const { report } = await client.preflightAgentOperation({
      walletAddress: WALLET_ADDR,
      agentAddress: AGENT_ADDR,
      operation: makeOp(),
      gasLimit: 300_000n,
      maxFeePerGas: 1_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n,
      payerData: spoofedPayerData
    });

    expect(report.eligibleForSponsoredSubmission).toBe(false);
    expect(report.errors.some((e) => e.code === "IDENTITY_MISMATCH")).toBe(true);
  });

  it("enforces safe submission modes (READ_ONLY, SPONSORED guards, BOUNDARY_TEST opt-in) without silent 0x02 fallback", async () => {
    const state = createDefaultState();
    const signer = createLocalSecp256k1Signer(AGENT_PK);
    const client = new LighthouseClient({
      transport: createMockRpc(state),
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: SPONSOR_REGISTRY_ADDR,
      gasKeyRegistryAddress: GASKEY_REGISTRY_ADDR
    });

    // READ_ONLY default never broadcasts
    const readOnlyRes = await client.submitSponsoredOperation({
      walletAddress: WALLET_ADDR,
      agentAddress: AGENT_ADDR,
      operation: makeOp(),
      gasLimit: 300_000n,
      maxFeePerGas: 1_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n,
      signer
    });
    expect(readOnlyRes.broadcasted).toBe(false);
    expect(state.broadcastedRawTxs).toHaveLength(0);

    // SPONSORED without acknowledgeSenderPaymentRisk blocks cleanly
    const missingRiskAck = await client.submitSponsoredOperation({
      mode: "SPONSORED",
      explicitBroadcastAuthorization: true,
      acknowledgeSenderPaymentRisk: false,
      walletAddress: WALLET_ADDR,
      agentAddress: AGENT_ADDR,
      operation: makeOp(),
      gasLimit: 300_000n,
      maxFeePerGas: 1_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n,
      signer
    });
    expect(missingRiskAck.broadcasted).toBe(false);
    expect(state.broadcastedRawTxs).toHaveLength(0);

    // SPONSORED with failing preflight refuses to broadcast or silently switch to 0x02
    state.assetSpent = state.maxAssetSpend;
    const blockedSponsored = await client.submitSponsoredOperation({
      mode: "SPONSORED",
      explicitBroadcastAuthorization: true,
      acknowledgeSenderPaymentRisk: true,
      walletAddress: WALLET_ADDR,
      agentAddress: AGENT_ADDR,
      operation: makeOp(),
      gasLimit: 300_000n,
      maxFeePerGas: 1_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n,
      signer
    });
    expect(blockedSponsored.broadcasted).toBe(false);
    expect(state.broadcastedRawTxs).toHaveLength(0);

    // BOUNDARY_TEST requires explicit opt-in
    const blockedBoundary = await client.submitSponsoredOperation({
      mode: "BOUNDARY_TEST",
      explicitBroadcastAuthorization: true,
      explicitBoundaryOptIn: false,
      walletAddress: WALLET_ADDR,
      agentAddress: AGENT_ADDR,
      operation: makeOp(),
      gasLimit: 300_000n,
      maxFeePerGas: 1_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n,
      signer
    });
    expect(blockedBoundary.broadcasted).toBe(false);

    // BOUNDARY_TEST with opt-in still emits a 0x53 transaction, never 0x02
    const allowedBoundary = await client.submitSponsoredOperation({
      mode: "BOUNDARY_TEST",
      explicitBroadcastAuthorization: true,
      explicitBoundaryOptIn: true,
      pollReceipt: false,
      walletAddress: WALLET_ADDR,
      agentAddress: AGENT_ADDR,
      operation: makeOp(),
      gasLimit: 300_000n,
      maxFeePerGas: 1_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n,
      signer
    });
    expect(allowedBoundary.broadcasted).toBe(true);
    expect(state.broadcastedRawTxs[0]?.startsWith("0x53")).toBe(true);
    expect(allowedBoundary.signedBundle?.tx).toBeDefined();
    expect(ActionOpKindCheck()).toBe(AgentActionKind.ERC20_TRANSFER);
  });

  it("reports SPONSORSHIP_UNCONFIRMED in OFFICIAL_CHALLENGE mode", async () => {
    const state = createDefaultState();
    const client = new LighthouseClient({
      transport: createMockRpc(state),
      sponsorMode: "OFFICIAL_CHALLENGE",
      sponsorAddress: SPONSOR_ADDR,
      sponsorRegistryAddress: SPONSOR_REGISTRY_ADDR,
      gasKeyRegistryAddress: GASKEY_REGISTRY_ADDR
    });

    const { report } = await client.preflightAgentOperation({
      walletAddress: WALLET_ADDR,
      agentAddress: AGENT_ADDR,
      operation: makeOp(),
      gasLimit: 300_000n,
      maxFeePerGas: 1_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n
    });
    expect(report.eligibleForSponsoredSubmission).toBe(false);
    expect(report.errors.some((e) => e.code === "SPONSORSHIP_UNCONFIRMED")).toBe(true);

    // Ensure direct signSponsoredTransaction still constructs valid 0x53 locally
    const signer = createLocalSecp256k1Signer(AGENT_PK);
    const req = client.buildSponsoredAgentTransaction({
      walletAddress: WALLET_ADDR,
      operation: makeOp(),
      nonce: 2n,
      gasLimit: 300_000n,
      maxFeePerGas: 1_000_000_000n,
      maxPriorityFeePerGas: 1_000_000_000n
    });
    const signed = await signSponsoredTransaction(req, signer);
    expect(signed.rawTx.startsWith("0x53")).toBe(true);
  });
});

function ActionOpKindCheck() {
  return AgentActionKind.ERC20_TRANSFER;
}
