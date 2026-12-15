import {
  type Address,
  type Hex,
  type PublicClient,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  parseAbi
} from "viem";
import {
  type AgentOperation,
  type GasKeyGrantView,
  buildAgentApprovedSwapOperation,
  buildAgentErc20TransferOperation,
  encodeExecuteWithGasKeyCalldata,
  readActiveGasKeyForAgent,
  readGasKeyGrant
} from "./gasKey.js";
import {
  type FeeAttributionReport,
  collectAndAnalyzeTransaction,
  analyzeTransactionFeeAttribution
} from "./feeAttribution.js";
import { PHAROS_ATLANTIC } from "./network.js";
import { type PreflightReport, runPreflightGuard } from "./preflight.js";
import {
  type JsonRpcTransport,
  type PollReceiptOptions,
  type ReceiptPollOutcome,
  type SubmissionOutcome,
  callReadOnly,
  createHttpJsonRpcTransport,
  getBalance,
  getTransactionByHash,
  getTransactionCount,
  getTransactionReceipt,
  pollTransactionReceipt,
  submitRawSponsoredTransaction
} from "./rpcTransport.js";
import {
  type LighthouseSponsorPolicyView,
  type SponsorMode,
  type SponsorVaultStatusReport,
  readLighthousePolicyAndPool,
  readSponsorRegistryAccount,
  readSponsorVaultStatus
} from "./sponsor.js";
import {
  type LocalSecp256k1Signer,
  type SignedSponsoredTxBundle,
  type SponsoredTxRequest,
  buildSponsoredTransactionRequest,
  signSponsoredTransaction
} from "./sponsoredTx.js";

export type ExecutionMode = "READ_ONLY" | "SPONSORED" | "BOUNDARY_TEST";

export interface LighthouseClientConfig {
  rpcUrl?: string;
  transport?: JsonRpcTransport;
  chainId?: bigint;
  sponsorMode?: SponsorMode;
  sponsorAddress?: Address;
  sponsorRegistryAddress?: Address;
  gasKeyRegistryAddress?: Address;
  walletFactoryAddress?: Address;
}

export interface WalletBalancesReport {
  walletAddress: Address;
  nativeBalanceWei: bigint;
  erc20Balances: Array<{
    token: Address;
    balance: bigint;
  }>;
}

export interface SubmitOperationParams {
  mode?: ExecutionMode;
  walletAddress: Address;
  agentAddress: Address;
  operation: AgentOperation;
  nonce?: bigint;
  gasLimit: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  payer?: Address;
  payerData?: Hex;
  signer?: LocalSecp256k1Signer;
  explicitBroadcastAuthorization?: boolean;
  acknowledgeSenderPaymentRisk?: boolean;
  explicitBoundaryOptIn?: boolean;
  allowOfficialSponsorUnconfirmed?: boolean;
  blockTimestampOverride?: bigint;
  pollReceipt?: boolean;
  pollOptions?: PollReceiptOptions;
}

export interface SubmitOperationResult {
  mode: ExecutionMode;
  broadcasted: boolean;
  blockedReason?: string;
  preflight: PreflightReport;
  unsignedRequest: SponsoredTxRequest;
  signedBundle?: SignedSponsoredTxBundle;
  submission?: SubmissionOutcome;
  pollOutcome?: ReceiptPollOutcome;
  attribution?: FeeAttributionReport;
}

const ERC20_BALANCE_ABI = parseAbi([
  "function balanceOf(address owner) view returns (uint256)"
]);

export class LighthouseClient {
  readonly transport: JsonRpcTransport;
  readonly chainId: bigint;
  readonly sponsorMode: SponsorMode;
  readonly sponsorAddress?: Address;
  readonly sponsorRegistryAddress: Address;
  readonly gasKeyRegistryAddress?: Address;
  readonly walletFactoryAddress?: Address;

  constructor(config: LighthouseClientConfig = {}) {
    this.transport =
      config.transport ??
      createHttpJsonRpcTransport(config.rpcUrl ?? PHAROS_ATLANTIC.rpcUrl);
    this.chainId = config.chainId ?? BigInt(PHAROS_ATLANTIC.chainId);
    this.sponsorMode = config.sponsorMode ?? "LIGHTHOUSE";
    this.sponsorAddress = config.sponsorAddress
      ? getAddress(config.sponsorAddress)
      : this.sponsorMode === "OFFICIAL_CHALLENGE"
        ? getAddress(PHAROS_ATLANTIC.faucetSponsor)
        : undefined;
    this.sponsorRegistryAddress = getAddress(
      config.sponsorRegistryAddress ?? PHAROS_ATLANTIC.sponsorRegistry
    );
    this.gasKeyRegistryAddress = config.gasKeyRegistryAddress
      ? getAddress(config.gasKeyRegistryAddress)
      : undefined;
    this.walletFactoryAddress = config.walletFactoryAddress
      ? getAddress(config.walletFactoryAddress)
      : undefined;
  }

  private getReadOnlyPublicClientAdapter(): PublicClient {
    const transport = this.transport;
    return {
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
  }

  private requireSponsorAddress(override?: Address): Address {
    const resolved = override ?? this.sponsorAddress;
    if (!resolved) {
      throw new Error("sponsorAddress is required");
    }
    return getAddress(resolved);
  }

  private requireGasKeyRegistryAddress(override?: Address): Address {
    const resolved = override ?? this.gasKeyRegistryAddress;
    if (!resolved) {
      throw new Error("gasKeyRegistryAddress is required");
    }
    return getAddress(resolved);
  }

  async getWalletBalances(
    walletAddress: Address,
    tokens: Address[] = []
  ): Promise<WalletBalancesReport> {
    const wallet = getAddress(walletAddress);
    const nativeBalanceWei = await getBalance(this.transport, wallet, "latest");
    const erc20Balances = await Promise.all(
      tokens.map(async (token) => {
        const addr = getAddress(token);
        const data = encodeFunctionData({
          abi: ERC20_BALANCE_ABI,
          functionName: "balanceOf",
          args: [wallet]
        });
        const raw = await callReadOnly(this.transport, addr, data);
        const balance = decodeFunctionResult({
          abi: ERC20_BALANCE_ABI,
          functionName: "balanceOf",
          data: raw
        }) as bigint;
        return { token: addr, balance };
      })
    );
    return {
      walletAddress: wallet,
      nativeBalanceWei,
      erc20Balances
    };
  }

  async getActiveGasKey(
    walletAddress: Address,
    agentAddress: Address,
    gasKeyRegistryAddress?: Address
  ): Promise<{ grantId: Hex; grant: GasKeyGrantView } | null> {
    const registry = this.requireGasKeyRegistryAddress(gasKeyRegistryAddress);
    const active = await readActiveGasKeyForAgent(
      this.getReadOnlyPublicClientAdapter(),
      registry,
      walletAddress,
      agentAddress
    );
    if (!active) {
      return null;
    }
    return {
      grantId: active.grantId,
      grant: active
    };
  }

  async getGasKeyGrantById(
    grantId: Hex,
    gasKeyRegistryAddress?: Address
  ): Promise<GasKeyGrantView> {
    const registry = this.requireGasKeyRegistryAddress(gasKeyRegistryAddress);
    return readGasKeyGrant(
      this.getReadOnlyPublicClientAdapter(),
      registry,
      grantId
    );
  }

  async getSponsorPolicyAndQuota(
    grantId: Hex,
    sponsorAddress?: Address
  ): Promise<{
    mode: SponsorMode;
    vault: SponsorVaultStatusReport;
    policy?: LighthouseSponsorPolicyView;
  }> {
    const sponsor = this.requireSponsorAddress(sponsorAddress);
    const vault = await readSponsorVaultStatus(this.transport, {
      sponsorAddress: sponsor,
      registryAddress: this.sponsorRegistryAddress,
      mode: this.sponsorMode
    });
    if (this.sponsorMode === "LIGHTHOUSE" && vault.deployed) {
      const policy = await readLighthousePolicyAndPool(this.transport, sponsor, grantId);
      return { mode: this.sponsorMode, vault, policy };
    }
    return { mode: this.sponsorMode, vault };
  }

  async getSponsorVaultStatus(params?: {
    sponsorAddress?: Address;
    sponsorMode?: SponsorMode;
    agentAddress?: Address;
    targetAddress?: Address;
  }): Promise<SponsorVaultStatusReport> {
    const mode = params?.sponsorMode ?? this.sponsorMode;
    const sponsor = this.requireSponsorAddress(params?.sponsorAddress);
    return readSponsorVaultStatus(this.transport, {
      sponsorAddress: sponsor,
      registryAddress: this.sponsorRegistryAddress,
      mode,
      agentAddress: params?.agentAddress,
      targetAddress: params?.targetAddress
    });
  }

  buildAgentErc20Transfer(params: Parameters<typeof buildAgentErc20TransferOperation>[0]): AgentOperation {
    return buildAgentErc20TransferOperation(params);
  }

  buildAgentApprovedSwap(params: Parameters<typeof buildAgentApprovedSwapOperation>[0]): AgentOperation {
    return buildAgentApprovedSwapOperation(params);
  }

  buildSponsoredAgentTransaction(params: {
    walletAddress: Address;
    operation: AgentOperation;
    nonce: bigint;
    gasLimit: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
    payer?: Address;
    payerData?: Hex;
  }): SponsoredTxRequest {
    const payer = this.requireSponsorAddress(params.payer);
    const calldata = encodeExecuteWithGasKeyCalldata(params.operation);
    return buildSponsoredTransactionRequest({
      chainId: this.chainId,
      nonce: params.nonce,
      maxPriorityFeePerGas: params.maxPriorityFeePerGas,
      maxFeePerGas: params.maxFeePerGas,
      gasLimit: params.gasLimit,
      to: getAddress(params.walletAddress),
      value: 0n,
      data: calldata,
      payer,
      payerData: params.payerData ?? "0x"
    });
  }

  async signSponsoredTransactionRequest(
    request: SponsoredTxRequest,
    signer: LocalSecp256k1Signer
  ): Promise<SignedSponsoredTxBundle> {
    return signSponsoredTransaction(request, signer);
  }

  async preflightAgentOperation(params: {
    walletAddress: Address;
    agentAddress: Address;
    operation: AgentOperation;
    nonce?: bigint;
    gasLimit: bigint;
    maxFeePerGas: bigint;
    maxPriorityFeePerGas: bigint;
    payer?: Address;
    payerData?: Hex;
    gasKeyRegistryAddress?: Address;
    blockTimestampOverride?: bigint;
    allowOfficialSponsorUnconfirmed?: boolean;
  }): Promise<{ report: PreflightReport; nonceUsed: bigint; unsignedRequest: SponsoredTxRequest }> {
    const sponsor = this.requireSponsorAddress(params.payer);
    const nonceUsed =
      params.nonce ?? (await getTransactionCount(this.transport, getAddress(params.agentAddress), "latest"));

    const unsignedRequest = this.buildSponsoredAgentTransaction({
      walletAddress: params.walletAddress,
      operation: params.operation,
      nonce: nonceUsed,
      gasLimit: params.gasLimit,
      maxFeePerGas: params.maxFeePerGas,
      maxPriorityFeePerGas: params.maxPriorityFeePerGas,
      payer: sponsor,
      payerData: params.payerData
    });

    const report = await runPreflightGuard(this.transport, {
      expectedChainId: this.chainId,
      sponsorMode: this.sponsorMode,
      sponsorAddress: sponsor,
      registryAddress: this.sponsorRegistryAddress,
      gasKeyRegistryAddress: params.gasKeyRegistryAddress ?? this.gasKeyRegistryAddress,
      walletAddress: params.walletAddress,
      agentAddress: params.agentAddress,
      operation: params.operation,
      txParams: {
        nonce: nonceUsed,
        gasLimit: params.gasLimit,
        maxFeePerGas: params.maxFeePerGas,
        maxPriorityFeePerGas: params.maxPriorityFeePerGas,
        payerData: params.payerData
      },
      blockTimestampOverride: params.blockTimestampOverride,
      allowOfficialSponsorUnconfirmed: params.allowOfficialSponsorUnconfirmed
    });

    return { report, nonceUsed, unsignedRequest };
  }

  async submitSponsoredOperation(params: SubmitOperationParams): Promise<SubmitOperationResult> {
    const mode: ExecutionMode = params.mode ?? "READ_ONLY";
    const sponsor = this.requireSponsorAddress(params.payer);
    const { report: preflight, nonceUsed, unsignedRequest } = await this.preflightAgentOperation({
      walletAddress: params.walletAddress,
      agentAddress: params.agentAddress,
      operation: params.operation,
      nonce: params.nonce,
      gasLimit: params.gasLimit,
      maxFeePerGas: params.maxFeePerGas,
      maxPriorityFeePerGas: params.maxPriorityFeePerGas,
      payer: sponsor,
      payerData: params.payerData,
      blockTimestampOverride: params.blockTimestampOverride,
      allowOfficialSponsorUnconfirmed: params.allowOfficialSponsorUnconfirmed
    });

    if (mode === "READ_ONLY") {
      return {
        mode,
        broadcasted: false,
        blockedReason: "READ_ONLY mode never broadcasts transactions.",
        preflight,
        unsignedRequest
      };
    }

    if (!params.explicitBroadcastAuthorization) {
      return {
        mode,
        broadcasted: false,
        blockedReason:
          "Broadcast blocked: explicitBroadcastAuthorization=true is required for live or test submission.",
        preflight,
        unsignedRequest
      };
    }

    if (mode === "SPONSORED") {
      if (!preflight.eligibleForSponsoredSubmission) {
        return {
          mode,
          broadcasted: false,
          blockedReason: `Sponsored submission blocked by preflight: ${preflight.errors.map((e) => e.code).join(", ")}. No silent 0x02 fallback will occur.`,
          preflight,
          unsignedRequest
        };
      }
      if (!params.acknowledgeSenderPaymentRisk) {
        return {
          mode,
          broadcasted: false,
          blockedReason:
            "Sponsored submission requires acknowledgeSenderPaymentRisk=true because advisory preflight cannot guarantee zero sender fees on-chain.",
          preflight,
          unsignedRequest
        };
      }
    }

    if (mode === "BOUNDARY_TEST" && !params.explicitBoundaryOptIn) {
      return {
        mode,
        broadcasted: false,
        blockedReason:
          "BOUNDARY_TEST requires explicitBoundaryOptIn=true to intentionally test rejected or sender-paid fallback behavior.",
        preflight,
        unsignedRequest
      };
    }

    if (!params.signer) {
      return {
        mode,
        broadcasted: false,
        blockedReason: "LocalSecp256k1Signer is required to sign and submit transactions.",
        preflight,
        unsignedRequest
      };
    }

    const signedBundle = await this.signSponsoredTransactionRequest(unsignedRequest, params.signer);
    if (signedBundle.sender.toLowerCase() !== getAddress(params.agentAddress).toLowerCase()) {
      return {
        mode,
        broadcasted: false,
        blockedReason: `Signer address ${signedBundle.sender} does not match declared agentAddress ${params.agentAddress}.`,
        preflight,
        unsignedRequest,
        signedBundle
      };
    }

    // Re-verify signed transaction against preflight guard before touching eth_sendRawTransaction
    const signedPreflight = await runPreflightGuard(this.transport, {
      expectedChainId: this.chainId,
      sponsorMode: this.sponsorMode,
      sponsorAddress: sponsor,
      registryAddress: this.sponsorRegistryAddress,
      gasKeyRegistryAddress: this.gasKeyRegistryAddress,
      walletAddress: params.walletAddress,
      agentAddress: params.agentAddress,
      operation: params.operation,
      txParams: {
        nonce: nonceUsed,
        gasLimit: params.gasLimit,
        maxFeePerGas: params.maxFeePerGas,
        maxPriorityFeePerGas: params.maxPriorityFeePerGas,
        payerData: params.payerData
      },
      signedTx: signedBundle.tx,
      blockTimestampOverride: params.blockTimestampOverride,
      allowOfficialSponsorUnconfirmed: params.allowOfficialSponsorUnconfirmed
    });

    if (mode === "SPONSORED" && !signedPreflight.eligibleForSponsoredSubmission) {
      return {
        mode,
        broadcasted: false,
        blockedReason: `Signed payload failed preflight guard: ${signedPreflight.errors.map((e) => e.code).join(", ")}.`,
        preflight: signedPreflight,
        unsignedRequest,
        signedBundle
      };
    }

    // Snapshot pre-tx balances for attribution reconciliation
    const [senderBalanceBeforeWei, regStateBefore] = await Promise.all([
      getBalance(this.transport, signedBundle.sender, "latest").catch(() => undefined),
      readSponsorRegistryAccount(this.transport, this.sponsorRegistryAddress, sponsor).catch(
        () => undefined
      )
    ]);

    const submission = await submitRawSponsoredTransaction(
      this.transport,
      signedBundle.rawTx,
      signedBundle.txHash
    );

    if (submission.status !== "BROADCASTED" || params.pollReceipt === false) {
      const attribution = await analyzeTransactionFeeAttribution({
        rawTx: signedBundle.rawTx,
        submissionOutcome: submission,
        sponsorAddress: sponsor,
        balances: {
          senderBalanceBeforeWei,
          sponsorLockedBeforeWei: regStateBefore?.lockedBalanceWei
        }
      });
      return {
        mode,
        broadcasted: submission.status === "BROADCASTED",
        preflight: signedPreflight,
        unsignedRequest,
        signedBundle,
        submission,
        attribution
      };
    }

    const pollOutcome = await pollTransactionReceipt(this.transport, submission.txHash, {
      ...(params.pollOptions ?? {}),
      sender: signedBundle.sender,
      submittedNonce: nonceUsed
    });

    const receipt =
      pollOutcome.status === "CONFIRMED_SUCCESS" || pollOutcome.status === "CONFIRMED_REVERT"
        ? pollOutcome.receipt
        : null;

    const attribution = await collectAndAnalyzeTransaction(this.transport, {
      txHash: submission.txHash,
      sponsorAddress: sponsor,
      sponsorRegistryAddress: this.sponsorRegistryAddress,
      grantId: params.operation.grantId,
      senderBalanceBeforeWei,
      sponsorLockedBeforeWei: regStateBefore?.lockedBalanceWei,
      rawTx: signedBundle.rawTx
    }).catch(async () =>
      analyzeTransactionFeeAttribution({
        rawTx: signedBundle.rawTx,
        receipt,
        submissionOutcome: submission,
        sponsorAddress: sponsor
      })
    );

    return {
      mode,
      broadcasted: true,
      preflight: signedPreflight,
      unsignedRequest,
      signedBundle,
      submission,
      pollOutcome,
      attribution
    };
  }

  async inspectTransaction(
    txHash: Hex,
    options?: {
      sponsorAddress?: Address;
      grantId?: Hex;
      senderBalanceBeforeWei?: bigint;
      sponsorLockedBeforeWei?: bigint;
      rawTx?: Hex;
    }
  ): Promise<{
    tx: Awaited<ReturnType<typeof getTransactionByHash>>;
    receipt: Awaited<ReturnType<typeof getTransactionReceipt>>;
    attribution: FeeAttributionReport;
  }> {
    const [tx, receipt, attribution] = await Promise.all([
      getTransactionByHash(this.transport, txHash),
      getTransactionReceipt(this.transport, txHash),
      collectAndAnalyzeTransaction(this.transport, {
        txHash,
        sponsorAddress: options?.sponsorAddress ?? this.sponsorAddress,
        sponsorRegistryAddress: this.sponsorRegistryAddress,
        grantId: options?.grantId,
        senderBalanceBeforeWei: options?.senderBalanceBeforeWei,
        sponsorLockedBeforeWei: options?.sponsorLockedBeforeWei,
        rawTx: options?.rawTx
      })
    ]);

    return { tx, receipt, attribution };
  }
}

export const GasKeyClient = LighthouseClient;
