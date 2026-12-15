import {
  type Address,
  type Hex,
  type PublicClient,
  decodeAbiParameters,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  size
} from "viem";
import {
  AgentActionKind,
  type AgentOperation,
  OP_APPROVED_SWAP,
  OP_ERC20_TRANSFER,
  SponsorApprovalStatus,
  encodeExecuteWithGasKeyCalldata,
  readActiveGasKeyForAgent
} from "./gasKey.js";
import { LIGHTHOUSE_WALLET_ABI } from "./passkeyWallet.js";
import {
  type JsonRpcTransport,
  callReadOnly,
  getCode,
  getRpcChainId,
  getTransactionCount
} from "./rpcTransport.js";
import {
  type SponsorMode,
  dryRunLighthousePreflightWillPay,
  isNonceConsumedOnSponsor,
  readLighthousePolicyAndPool,
  readSponsorVaultStatus
} from "./sponsor.js";
import { type SignedSponsoredTx, ZERO_ADDRESS, recoverSponsoredSender } from "./sponsoredTx.js";

export type PreflightErrorCode =
  | "RPC_UNREACHABLE"
  | "WRONG_CHAIN"
  | "CONTRACT_NOT_DEPLOYED"
  | "GASKEY_NOT_FOUND"
  | "GASKEY_REVOKED"
  | "GASKEY_EXPIRED"
  | "SPONSOR_APPROVAL_PENDING"
  | "SPONSOR_NOT_ACTIVE"
  | "ASSET_LIMIT_EXCEEDED"
  | "GAS_BUDGET_EXCEEDED"
  | "TRANSACTION_QUOTA_EXCEEDED"
  | "GAS_LIMIT_EXCEEDED"
  | "UNAUTHORIZED_TARGET"
  | "UNAUTHORIZED_ENTRYPOINT"
  | "IDENTITY_MISMATCH"
  | "SPONSORSHIP_UNCONFIRMED"
  | "SENDER_PAYMENT_RISK"
  | "NONCE_MISMATCH"
  | "INVALID_SIGNATURE";

export interface PreflightIssue {
  code: PreflightErrorCode;
  severity: "FAIL" | "WARN";
  message: string;
  detail?: Record<string, unknown>;
}

export interface PreflightCheckItem {
  name: string;
  status: "PASS" | "FAIL" | "WARN" | "SKIPPED";
  code?: PreflightErrorCode;
  detail: string;
}

export interface PreflightInput {
  expectedChainId: bigint;
  sponsorMode: SponsorMode;
  sponsorAddress: Address;
  registryAddress: Address;
  gasKeyRegistryAddress?: Address;
  walletAddress: Address;
  agentAddress: Address;
  operation: AgentOperation;
  txParams: {
    nonce: bigint;
    gasLimit: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
    payerData?: Hex;
  };
  signedTx?: SignedSponsoredTx;
  blockTimestampOverride?: bigint;
  allowOfficialSponsorUnconfirmed?: boolean;
}

export interface PreflightReport {
  advisory: true;
  provesNativeSponsorship: false;
  eligibleForSponsoredSubmission: boolean;
  rpcChainId?: bigint;
  worstCaseReservationWei: bigint;
  checks: PreflightCheckItem[];
  errors: PreflightIssue[];
  warnings: PreflightIssue[];
  discoveredState: {
    grantId?: Hex;
    authVersion?: number;
    remainingAssetBudget?: bigint;
    remainingSponsorGasBudgetWei?: bigint;
    remainingSponsorTxQuota?: number;
    sponsorLockedBalanceWei?: bigint;
    senderNonceOnChain?: bigint;
  };
}

function tryExtractClaimedAddressFromPayerData(payerData?: Hex): Address | undefined {
  if (!payerData || payerData === "0x" || size(payerData) < 32) {
    return undefined;
  }
  try {
    const [claimed] = decodeAbiParameters([{ type: "address" }], payerData);
    const addr = getAddress(claimed);
    return addr === ZERO_ADDRESS ? undefined : addr;
  } catch {
    return undefined;
  }
}

export async function runPreflightGuard(
  transport: JsonRpcTransport,
  input: PreflightInput
): Promise<PreflightReport> {
  const checks: PreflightCheckItem[] = [];
  const errors: PreflightIssue[] = [];
  const warnings: PreflightIssue[] = [];
  const discoveredState: PreflightReport["discoveredState"] = {};

  const wallet = getAddress(input.walletAddress);
  const agent = getAddress(input.agentAddress);
  const sponsor = getAddress(input.sponsorAddress);
  const registry = getAddress(input.registryAddress);
  const worstCaseReservationWei = input.txParams.gasLimit * input.txParams.maxFeePerGas;

  const fail = (
    name: string,
    code: PreflightErrorCode,
    message: string,
    detail?: Record<string, unknown>
  ) => {
    checks.push({ name, status: "FAIL", code, detail: message });
    errors.push({ code, severity: "FAIL", message, detail });
  };
  const warn = (
    name: string,
    code: PreflightErrorCode,
    message: string,
    detail?: Record<string, unknown>
  ) => {
    checks.push({ name, status: "WARN", code, detail: message });
    warnings.push({ code, severity: "WARN", message, detail });
  };
  const pass = (name: string, detail: string) => {
    checks.push({ name, status: "PASS", detail });
  };

  warn(
    "native_sender_payment_risk_disclosure",
    "SENDER_PAYMENT_RISK",
    "Preflight is advisory only. On-chain state can change before inclusion, and rejected or fallback 0x53 edge cases could still charge the sender depending on protocol validation."
  );

  // 1. Chain & RPC connectivity
  let rpcChainId: bigint;
  try {
    rpcChainId = await getRpcChainId(transport);
    if (rpcChainId !== input.expectedChainId) {
      fail(
        "rpc_chain_id",
        "WRONG_CHAIN",
        `Connected RPC chainId ${rpcChainId.toString()} does not match expected ${input.expectedChainId.toString()}`
      );
    } else {
      pass("rpc_chain_id", `Connected to chainId ${rpcChainId.toString()}`);
    }
  } catch (err) {
    fail(
      "rpc_connectivity",
      "RPC_UNREACHABLE",
      `Failed to query RPC eth_chainId: ${err instanceof Error ? err.message : String(err)}`
    );
    return {
      advisory: true,
      provesNativeSponsorship: false,
      eligibleForSponsoredSubmission: false,
      worstCaseReservationWei,
      checks,
      errors,
      warnings,
      discoveredState
    };
  }

  // 2. Contract code availability
  const [walletCode, sponsorCode, registryCode] = await Promise.all([
    getCode(transport, wallet),
    getCode(transport, sponsor),
    getCode(transport, registry)
  ]);

  if (walletCode === "0x" || walletCode.length <= 2) {
    fail("wallet_deployed", "CONTRACT_NOT_DEPLOYED", `No bytecode deployed at wallet ${wallet}`);
  } else {
    pass("wallet_deployed", `Wallet contract present at ${wallet}`);
  }

  if (sponsorCode === "0x" || sponsorCode.length <= 2) {
    fail("sponsor_deployed", "CONTRACT_NOT_DEPLOYED", `No bytecode deployed at sponsor ${sponsor}`);
  } else {
    pass("sponsor_deployed", `Sponsor contract present at ${sponsor}`);
  }

  if (registryCode === "0x" || registryCode.length <= 2) {
    fail(
      "sponsor_registry_deployed",
      "CONTRACT_NOT_DEPLOYED",
      `No bytecode deployed at SponsorRegistry ${registry}`
    );
  } else {
    pass("sponsor_registry_deployed", `SponsorRegistry present at ${registry}`);
  }

  // 3. Sender nonce & optional signature verification
  try {
    const onChainNonce = await getTransactionCount(transport, agent, "latest");
    discoveredState.senderNonceOnChain = onChainNonce;
    if (input.txParams.nonce !== onChainNonce) {
      fail(
        "sender_nonce",
        "NONCE_MISMATCH",
        `Transaction nonce ${input.txParams.nonce.toString()} != on-chain latest nonce ${onChainNonce.toString()}`
      );
    } else {
      pass("sender_nonce", `Nonce matches on-chain latest (${onChainNonce.toString()})`);
    }
  } catch (err) {
    fail(
      "sender_nonce",
      "RPC_UNREACHABLE",
      `Could not read agent nonce: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  if (input.signedTx) {
    try {
      if (input.signedTx.chainId !== input.expectedChainId) {
        fail(
          "signed_tx_chain",
          "WRONG_CHAIN",
          `Signed tx chainId ${input.signedTx.chainId.toString()} != expected ${input.expectedChainId.toString()}`
        );
      }
      if (input.signedTx.nonce !== input.txParams.nonce) {
        fail(
          "signed_tx_nonce",
          "NONCE_MISMATCH",
          `Signed tx nonce ${input.signedTx.nonce.toString()} != expected ${input.txParams.nonce.toString()}`
        );
      }
      const recovered = await recoverSponsoredSender(input.signedTx);
      if (recovered.toLowerCase() !== agent.toLowerCase()) {
        fail(
          "signed_tx_sender_signature",
          "IDENTITY_MISMATCH",
          `Recovered tx sender ${recovered} != declared agent ${agent}`
        );
      } else {
        pass("signed_tx_sender_signature", `Sender signature verified for ${recovered}`);
      }
    } catch (err) {
      fail(
        "signed_tx_sender_signature",
        "INVALID_SIGNATURE",
        `Invalid signed sponsored transaction: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  // 4. Identity & payerData mismatch diagnostic
  const claimedInPayerData = tryExtractClaimedAddressFromPayerData(input.txParams.payerData);
  if (claimedInPayerData && claimedInPayerData.toLowerCase() !== agent.toLowerCase()) {
    fail(
      "payer_data_identity",
      "IDENTITY_MISMATCH",
      `Unauthenticated payerData claims address ${claimedInPayerData}, which differs from authenticated agent sender ${agent}`
    );
  } else {
    pass("payer_data_identity", "No identity mismatch detected in payerData");
  }

  // 5. Wallet GasKeyRegistry & Sponsor status
  let gasKeyRegistry = input.gasKeyRegistryAddress
    ? getAddress(input.gasKeyRegistryAddress)
    : undefined;
  if (!gasKeyRegistry && walletCode !== "0x" && walletCode.length > 2) {
    try {
      const data = encodeFunctionData({
        abi: LIGHTHOUSE_WALLET_ABI,
        functionName: "gasKeyRegistry"
      });
      const raw = await callReadOnly(transport, wallet, data);
      if (size(raw) >= 32) {
        gasKeyRegistry = getAddress(`0x${raw.slice(-40)}`);
      }
    } catch {
      // checked below
    }
  }

  if (sponsorCode !== "0x" && sponsorCode.length > 2 && registryCode !== "0x" && registryCode.length > 2) {
    try {
      const sponsorStatus = await readSponsorVaultStatus(transport, {
        sponsorAddress: sponsor,
        registryAddress: registry,
        mode: input.sponsorMode,
        agentAddress: agent,
        targetAddress: wallet
      });
      discoveredState.sponsorLockedBalanceWei = sponsorStatus.lockedBalanceWei;

      if (sponsorStatus.registryPaused) {
        fail("sponsor_registry_paused", "SPONSOR_NOT_ACTIVE", "SponsorRegistry is paused");
      } else {
        pass("sponsor_registry_paused", "SponsorRegistry is active (not paused)");
      }

      if (input.sponsorMode === "LIGHTHOUSE" && sponsorStatus.paused) {
        fail("sponsor_paused", "SPONSOR_NOT_ACTIVE", "LighthouseSponsor policy is paused");
      }

      if (
        sponsorStatus.pendingWithdrawalWei !== undefined &&
        sponsorStatus.pendingWithdrawalWei > 0n
      ) {
        fail(
          "sponsor_pending_withdrawal",
          "SPONSOR_NOT_ACTIVE",
          `Sponsor has pending registry withdrawal (${sponsorStatus.pendingWithdrawalWei.toString()} wei)`
        );
      }

      if (
        sponsorStatus.lockedBalanceWei !== undefined &&
        sponsorStatus.lockedBalanceWei < worstCaseReservationWei
      ) {
        fail(
          "sponsor_locked_vault_balance",
          "GAS_BUDGET_EXCEEDED",
          `Sponsor locked vault balance (${sponsorStatus.lockedBalanceWei.toString()} wei) < worst-case reservation (${worstCaseReservationWei.toString()} wei)`
        );
      } else if (sponsorStatus.lockedBalanceWei !== undefined) {
        pass(
          "sponsor_locked_vault_balance",
          `Locked vault balance ${sponsorStatus.lockedBalanceWei.toString()} wei covers ${worstCaseReservationWei.toString()} wei`
        );
      }
    } catch (err) {
      fail(
        "sponsor_status",
        "SPONSORSHIP_UNCONFIRMED",
        `Unable to read sponsor status: ${err instanceof Error ? err.message : String(err)}`
      );
    }
  }

  // 6. GasKey grant, asset restrictions, and authorization state
  if (!gasKeyRegistry) {
    fail(
      "gas_key_registry_discovery",
      "CONTRACT_NOT_DEPLOYED",
      "GasKeyRegistry address unavailable or wallet does not expose gasKeyRegistry()"
    );
  } else {
    const regCode = await getCode(transport, gasKeyRegistry);
    if (regCode === "0x" || regCode.length <= 2) {
      fail(
        "gas_key_registry_deployed",
        "CONTRACT_NOT_DEPLOYED",
        `No bytecode deployed at GasKeyRegistry ${gasKeyRegistry}`
      );
    } else {
      const publicClientAdapter = {
        readContract: async ({
          address,
          abi,
          functionName,
          args
        }: {
          address: Address;
          abi: readonly unknown[];
          functionName: string;
          args?: readonly unknown[];
        }) => {
          const data = encodeFunctionData({ abi, functionName, args });
          const raw = await callReadOnly(transport, address, data);
          return decodeFunctionResult({ abi, functionName, data: raw });
        }
      } as unknown as PublicClient;

      const nowSec = input.blockTimestampOverride ?? BigInt(Math.floor(Date.now() / 1000));
      const grantView = await readActiveGasKeyForAgent(
        publicClientAdapter,
        gasKeyRegistry,
        wallet,
        agent,
        nowSec
      );

      if (!grantView) {
        fail(
          "gaskey_exists",
          "GASKEY_NOT_FOUND",
          `No active GasKey grant found for wallet ${wallet} and agent ${agent}`
        );
      } else {
        discoveredState.grantId = grantView.grantId;
        discoveredState.authVersion = grantView.authVersion;
        discoveredState.remainingAssetBudget = grantView.remainingAssetSpend;

        if (grantView.grantId.toLowerCase() !== input.operation.grantId.toLowerCase()) {
          fail(
            "operation_grant_id",
            "IDENTITY_MISMATCH",
            `Operation grantId ${input.operation.grantId} does not match active grantId ${grantView.grantId}`
          );
        } else {
          pass("operation_grant_id", `Grant ID ${grantView.grantId} verified`);
        }

        if (grantView.revoked) {
          fail("gaskey_not_revoked", "GASKEY_REVOKED", "GasKey grant has been revoked");
        } else {
          pass("gaskey_not_revoked", "GasKey grant is not revoked");
        }

        if (nowSec < grantView.validAfter || nowSec > grantView.validUntil) {
          fail(
            "gaskey_validity_window",
            "GASKEY_EXPIRED",
            `Timestamp ${nowSec.toString()} outside [${grantView.validAfter.toString()}, ${grantView.validUntil.toString()}]`
          );
        } else {
          pass("gaskey_validity_window", "GasKey is within validity window");
        }

        if (input.operation.deadline <= nowSec) {
          fail(
            "operation_deadline",
            "GASKEY_EXPIRED",
            `Operation deadline ${input.operation.deadline.toString()} is expired relative to ${nowSec.toString()}`
          );
        } else {
          pass("operation_deadline", "Operation deadline is in the future");
        }

        if (grantView.sponsor.toLowerCase() !== sponsor.toLowerCase()) {
          fail(
            "gaskey_sponsor_match",
            "UNAUTHORIZED_TARGET",
            `Grant sponsor ${grantView.sponsor} != tx payer ${sponsor}`
          );
        } else {
          pass("gaskey_sponsor_match", `Grant bound to sponsor ${sponsor}`);
        }

        if (grantView.sponsorStatus !== SponsorApprovalStatus.APPROVED) {
          fail(
            "gaskey_sponsor_approval",
            "SPONSOR_APPROVAL_PENDING",
            `Grant sponsorStatus is ${grantView.sponsorStatusLabel} (must be APPROVED)`
          );
        } else {
          pass("gaskey_sponsor_approval", "Registry sponsorStatus is APPROVED");
        }

        // Verify entrypoint calldata structure matches LighthouseWallet.executeWithGasKey
        const expectedCalldata = encodeExecuteWithGasKeyCalldata(input.operation);
        if (input.signedTx) {
          if (input.signedTx.to === null || input.signedTx.to.toLowerCase() !== wallet.toLowerCase()) {
            fail(
              "wallet_target",
              "UNAUTHORIZED_TARGET",
              `Transaction 'to' (${input.signedTx.to ?? "null"}) != wallet ${wallet}`
            );
          } else {
            pass("wallet_target", `Transaction targets wallet ${wallet}`);
          }
          if (input.signedTx.value !== 0n) {
            fail(
              "tx_value_zero",
              "UNAUTHORIZED_ENTRYPOINT",
              `Sponsored GasKey execution requires value == 0 (got ${input.signedTx.value.toString()})`
            );
          }
          if (input.signedTx.data.toLowerCase() !== expectedCalldata.toLowerCase()) {
            fail(
              "wallet_entrypoint_calldata",
              "UNAUTHORIZED_ENTRYPOINT",
              "Transaction calldata does not match encoded executeWithGasKey(AgentOperation)"
            );
          } else {
            pass("wallet_entrypoint_calldata", "Calldata matches executeWithGasKey(AgentOperation)");
          }
        }

        // Asset restrictions & remaining asset budget directly from grant policy scope
        const requiredMask =
          input.operation.kind === AgentActionKind.APPROVED_SWAP
            ? OP_APPROVED_SWAP
            : OP_ERC20_TRANSFER;
        const opOk = (grantView.allowedOpsMask & requiredMask) !== 0;
        const tokenInOk =
          getAddress(input.operation.tokenIn) === getAddress(grantView.allowedToken);
        const tokenOutOk =
          input.operation.kind === AgentActionKind.APPROVED_SWAP
            ? getAddress(input.operation.tokenOut) === getAddress(grantView.allowedOutputToken)
            : getAddress(input.operation.tokenOut) === ZERO_ADDRESS;
        const adapterOk =
          input.operation.kind === AgentActionKind.APPROVED_SWAP
            ? getAddress(input.operation.adapter) === getAddress(grantView.allowedAdapter)
            : getAddress(input.operation.adapter) === ZERO_ADDRESS;
        const recipientOk =
          getAddress(grantView.allowedRecipient) === ZERO_ADDRESS ||
          getAddress(input.operation.recipient) === getAddress(grantView.allowedRecipient);

        if (!opOk) {
          fail(
            "operation_kind_permitted",
            "UNAUTHORIZED_ENTRYPOINT",
            `Operation kind ${input.operation.kind} not permitted by allowedOpsMask (${grantView.allowedOpsMask})`
          );
        }
        if (!tokenInOk || !tokenOutOk) {
          fail(
            "token_permitted",
            "UNAUTHORIZED_TARGET",
            `Operation tokenIn=${input.operation.tokenIn}/tokenOut=${input.operation.tokenOut} does not match permitted ${grantView.allowedToken}/${grantView.allowedOutputToken}`
          );
        }
        if (!adapterOk) {
          fail(
            "adapter_permitted",
            "UNAUTHORIZED_TARGET",
            `Adapter ${input.operation.adapter} does not match permitted ${grantView.allowedAdapter}`
          );
        }
        if (!recipientOk) {
          fail(
            "recipient_permitted",
            "UNAUTHORIZED_TARGET",
            `Recipient ${input.operation.recipient} does not match permitted ${grantView.allowedRecipient}`
          );
        }
        if (opOk && tokenInOk && tokenOutOk && adapterOk && recipientOk) {
          pass("asset_restrictions", "Operation kind, tokens, adapter, and recipient permitted");
        }

        const remainingBeforeExpiry =
          grantView.maxAssetSpend > grantView.assetSpent
            ? grantView.maxAssetSpend - grantView.assetSpent
            : 0n;
        if (
          input.operation.amountIn === 0n ||
          input.operation.amountIn > grantView.maxSpendPerTx ||
          input.operation.amountIn > remainingBeforeExpiry
        ) {
          fail(
            "asset_budget",
            "ASSET_LIMIT_EXCEEDED",
            `amountIn ${input.operation.amountIn.toString()} violates per-tx limit (${grantView.maxSpendPerTx.toString()}) or remaining asset budget (${remainingBeforeExpiry.toString()})`
          );
        } else {
          pass(
            "asset_budget",
            `amountIn ${input.operation.amountIn.toString()} within per-tx (${grantView.maxSpendPerTx.toString()}) and remaining asset budget (${remainingBeforeExpiry.toString()})`
          );
        }

        // 7. Sponsor policy quota & dry-run check
        if (input.sponsorMode === "LIGHTHOUSE" && sponsorCode !== "0x" && sponsorCode.length > 2) {
          const policy = await readLighthousePolicyAndPool(transport, sponsor, grantView.grantId);
          discoveredState.remainingSponsorGasBudgetWei = policy.remainingGasBudgetWei;
          discoveredState.remainingSponsorTxQuota = policy.remainingTxQuota;

          if (!policy.active) {
            fail("sponsor_policy_active", "SPONSOR_NOT_ACTIVE", "LighthouseSponsor policy is inactive");
          } else if (policy.approvedAuthVersion !== grantView.authVersion) {
            fail(
              "sponsor_auth_version",
              "SPONSOR_APPROVAL_PENDING",
              `Policy approvedAuthVersion (${policy.approvedAuthVersion}) != grant authVersion (${grantView.authVersion})`
            );
          } else {
            pass("sponsor_policy_active", `Policy active at authVersion ${policy.approvedAuthVersion}`);
          }

          if (
            input.txParams.gasLimit === 0n ||
            input.txParams.gasLimit > policy.approvedMaxGasPerTx
          ) {
            fail(
              "tx_gas_limit_bound",
              "GAS_LIMIT_EXCEEDED",
              `gasLimit ${input.txParams.gasLimit.toString()} exceeds approvedMaxGasPerTx ${policy.approvedMaxGasPerTx.toString()}`
            );
          } else {
            pass(
              "tx_gas_limit_bound",
              `gasLimit ${input.txParams.gasLimit.toString()} <= ${policy.approvedMaxGasPerTx.toString()}`
            );
          }

          if (policy.remainingTxQuota < 1) {
            fail(
              "tx_quota",
              "TRANSACTION_QUOTA_EXCEEDED",
              `Sponsor remaining tx quota is ${policy.remainingTxQuota}`
            );
          } else {
            pass("tx_quota", `Remaining sponsored tx quota: ${policy.remainingTxQuota}`);
          }

          if (worstCaseReservationWei > policy.remainingGasBudgetWei) {
            fail(
              "gas_budget",
              "GAS_BUDGET_EXCEEDED",
              `Worst-case gas reservation ${worstCaseReservationWei.toString()} wei > remaining policy gas budget ${policy.remainingGasBudgetWei.toString()} wei`
            );
          } else {
            pass(
              "gas_budget",
              `Worst-case reservation ${worstCaseReservationWei.toString()} wei <= remaining budget ${policy.remainingGasBudgetWei.toString()} wei`
            );
          }

          const nonceAlreadyConsumed = await isNonceConsumedOnSponsor(
            transport,
            sponsor,
            grantView.grantId,
            input.txParams.nonce
          );
          if (nonceAlreadyConsumed) {
            fail(
              "sponsor_nonce_replay",
              "NONCE_MISMATCH",
              `Grant nonce ${input.txParams.nonce.toString()} already consumed on sponsor`
            );
          }

          if (policy.pool && (!policy.pool.active || policy.pool.remainingSlots < 1)) {
            fail(
              "concurrency_pool_slots",
              "TRANSACTION_QUOTA_EXCEEDED",
              `Concurrency pool ${policy.poolId} has no remaining slots (${policy.pool.usedSlots}/${policy.pool.maxSlots})`
            );
          }

          const dryRun = await dryRunLighthousePreflightWillPay(transport, sponsor, {
            chainId: input.expectedChainId,
            sender: agent,
            nonce: input.txParams.nonce,
            gasLimit: input.txParams.gasLimit,
            maxFeePerGas: input.txParams.maxFeePerGas,
            maxPriorityFeePerGas: input.txParams.maxPriorityFeePerGas,
            calls: [{ to: wallet, value: 0n, data: expectedCalldata }],
            payerData: input.txParams.payerData ?? "0x"
          });

          if (!dryRun.willing) {
            fail(
              "sponsor_dry_run",
              "GAS_BUDGET_EXCEEDED",
              `LighthouseSponsor.preflightWillPay rejected: ${dryRun.reasonCode}`,
              { reasonCode: dryRun.reasonCode, grantId: dryRun.grantId }
            );
          } else {
            pass(
              "sponsor_dry_run",
              `LighthouseSponsor.preflightWillPay returned willing=true (advisory policy dry-run only; does NOT prove native 0x53 protocol settlement)`
            );
          }
        } else if (input.sponsorMode === "OFFICIAL_CHALLENGE") {
          if (!input.allowOfficialSponsorUnconfirmed) {
            fail(
              "official_sponsor_unconfirmed",
              "SPONSORSHIP_UNCONFIRMED",
              "Official challenge sponsors do not expose LighthouseGasKeyRegistry/willPay dry-run compatibility; Atlantic protocol validation remains unconfirmed until Part 06 live verification."
            );
          } else {
            warn(
              "official_sponsor_unconfirmed",
              "SPONSORSHIP_UNCONFIRMED",
              "Proceeding with official challenge sponsor where GasKey policy enforcement is external and unconfirmed."
            );
          }
        }
      }
    }
  }

  return {
    advisory: true,
    provesNativeSponsorship: false,
    eligibleForSponsoredSubmission: errors.length === 0,
    rpcChainId,
    worstCaseReservationWei,
    checks,
    errors,
    warnings,
    discoveredState
  };
}
