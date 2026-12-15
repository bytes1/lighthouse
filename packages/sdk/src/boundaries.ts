import {
  type Address,
  type Hex,
  decodeFunctionData,
  encodeAbiParameters,
  encodeEventTopics,
  encodeFunctionData,
  encodeFunctionResult,
  getAddress,
  isAddress,
  isHex,
  keccak256,
  parseAbi,
  size,
  stringToHex
} from "viem";
import {
  buildChallenge5AEvidence,
  buildChallenge5BEvidence,
  buildChallenge5CEvidence,
  type Challenge5AIdentityIsolationEvidence,
  type Challenge5BFeeAttributionEvidence,
  type Challenge5CConcurrencyEvidence,
  type EvidenceVerificationStatus,
  orderConfirmedReceipts,
  redactForReport,
  serializeEvidenceReport
} from "./evidence.js";
import {
  analyzeTransactionFeeAttribution,
  collectAndAnalyzeTransaction,
  type FeeAttributionReport
} from "./feeAttribution.js";
import { PHAROS_ATLANTIC } from "./network.js";
import {
  getBalance,
  getCode,
  getRpcChainId,
  getTransactionByHash,
  getTransactionCount,
  getTransactionReceipt,
  JsonRpcError,
  type JsonRpcTransport,
  type NormalizedRpcTransaction,
  type NormalizedTransactionReceipt,
  pollTransactionReceipt,
  type PollReceiptOptions,
  type RawRpcReceipt,
  type RawRpcTransaction,
  type SubmissionOutcome,
  submitRawSponsoredTransaction
} from "./rpcTransport.js";
import {
  LIGHTHOUSE_SPONSOR_ABI,
  OFFICIAL_CHALLENGE_SPONSOR_ABI,
  readLighthousePolicyAndPool,
  readSponsorRegistryAccount,
  readSponsorVaultStatus,
  SPONSOR_REGISTRY_ABI,
  type SponsorMode,
  ZERO_BYTES32
} from "./sponsor.js";
import {
  buildSponsoredTransactionRequest,
  createLocalSecp256k1Signer,
  decodeSponsoredTransaction,
  encodeContractPayerData,
  type LocalSecp256k1Signer,
  recoverSponsoredSender,
  signSponsoredTransaction,
  ZERO_ADDRESS
} from "./sponsoredTx.js";

export type BoundaryCaseId = "5A" | "5B" | "B" | "5C" | "CUSTOM";
export type BoundaryRunMode = "CHECK" | "DRY_RUN" | "EXECUTE";
export type PrerequisiteItemStatus = "READY" | "BLOCKED" | "UNKNOWN";

export interface BoundaryAccountCredential {
  label: string;
  address?: Address;
  signer?: LocalSecp256k1Signer;
  mismatchError?: string;
}

export interface BoundaryEnvConfig {
  rpcUrl: string;
  explorerUrl: string;
  chainId: bigint;
  sponsorRegistryAddress: Address;
  faucetSponsorAddress: Address;
  targetedSponsorAddress: Address;
  challengeSponsorAddress: Address;
  sponsorMode: SponsorMode;
  challengeTargetContract?: Address;
  starterRevision?: string;
  waterLevelWWei?: bigint;
  part06LiveAuthorizedFlag: boolean;
  accountA: BoundaryAccountCredential;
  accountB: BoundaryAccountCredential;
  accountC: BoundaryAccountCredential;
  deployer: BoundaryAccountCredential;
  devSender: BoundaryAccountCredential;
  lighthouse: {
    verifierAddress?: Address;
    walletFactoryAddress?: Address;
    gasKeyRegistryAddress?: Address;
    sponsorAddress?: Address;
    mockUsdcAddress?: Address;
    demoSwapAddress?: Address;
    walletAddress?: Address;
  };
  concurrency: {
    poolId?: Hex;
    sponsorAddress?: Address;
    account1: BoundaryAccountCredential;
    account2: BoundaryAccountCredential;
  };
}

export interface PrerequisiteCheckItem {
  id: string;
  title: string;
  status: PrerequisiteItemStatus;
  detail: string;
  evidence?: Record<string, unknown>;
}

export interface PrerequisiteCheckReport {
  overallStatus: PrerequisiteItemStatus;
  readyForOfficialLiveExecution: boolean;
  readyForCustomSponsorLive: boolean;
  checkedAt: string;
  rpcUrl: string;
  chainId?: bigint;
  blockNumber?: bigint;
  items: PrerequisiteCheckItem[];
  missingPrerequisites: string[];
  recommendedCommands: string[];
}

export interface BoundaryExecutionPlanCase {
  caseId: BoundaryCaseId;
  required: boolean;
  description: string;
  expectedAccountAQuotaCost: number;
  expectedAccountBQuotaCost: number;
  expectedAccountCQuotaCost: number;
  expectedConcurrencyPoolSlotCost: number;
  estimatedTxCount: number;
}

export interface BoundaryExecutionPlan {
  cases: BoundaryExecutionPlanCase[];
  totalExpectedAccountAQuotaCost: number;
  totalExpectedAccountBQuotaCost: number;
  totalExpectedConcurrencyPoolSlotCost: number;
  preservesAccountBControl: boolean;
  warnings: string[];
}

export type ManifestStepStatus =
  | "NOT_RUN"
  | "IN_PROGRESS"
  | "CONFIRMED_SUCCESS"
  | "CONFIRMED_REVERT"
  | "RPC_REJECTED"
  | "AMBIGUOUS"
  | "FAILED"
  | "REPLACED_OR_DROPPED";

export interface BoundaryManifestStep {
  stepId: string;
  caseId: BoundaryCaseId;
  sender?: Address;
  nonce?: string;
  txHash?: Hex;
  explorerUrl?: string;
  receiptPath?: string;
  status: ManifestStepStatus;
  attributionCategory?: string;
  updatedAt: string;
  note?: string;
}

export interface BoundaryManifestCase {
  caseId: BoundaryCaseId;
  status: "NOT_RUN" | "IN_PROGRESS" | "COMPLETED" | "BLOCKED" | "FAILED" | "AMBIGUOUS" | "SIMULATED";
  updatedAt: string;
  evidenceFile?: string;
  summary?: string;
}

export interface BoundaryManifest {
  version: 1;
  network: string;
  chainId: string;
  sponsorAddress: Address;
  sponsorMode: SponsorMode;
  updatedAt: string;
  cases: Record<string, BoundaryManifestCase>;
  steps: Record<string, BoundaryManifestStep>;
}

export interface BoundaryManifestStore {
  load(): Promise<BoundaryManifest>;
  save(manifest: BoundaryManifest): Promise<void>;
}

export type ReceiptArtifactSink = (txHash: Hex, payload: unknown) => Promise<string>;

export interface BoundaryAuthorization {
  authorizeLive: boolean;
  confirmQuotaPlan: boolean;
  allowFallbackRiskTest?: boolean;
}

export interface BoundarySuiteOptions {
  mode: BoundaryRunMode;
  cases?: BoundaryCaseId[];
  transport: JsonRpcTransport;
  config: BoundaryEnvConfig;
  manifestStore?: BoundaryManifestStore;
  receiptSink?: ReceiptArtifactSink;
  authorization?: BoundaryAuthorization;
  resume?: boolean;
  pollOptions?: PollReceiptOptions;
  customExecutionFn?: (ctx: {
    config: BoundaryEnvConfig;
    transport: JsonRpcTransport;
  }) => Promise<unknown>;
  fallbackDryRunTransport?: JsonRpcTransport;
}

export interface BoundaryCase5AResult {
  caseId: "5A";
  status: EvidenceVerificationStatus;
  confirmedOnChainReceipt: boolean;
  txHash: Hex | null;
  explorerUrl: string | null;
  requestedSponsor: Address;
  destination: Address;
  entrypoint: string;
  accountABudgetBefore: bigint;
  accountABudgetAfter: bigint;
  accountCBudgetBefore: bigint;
  accountCBudgetAfter: bigint;
  submission: SubmissionOutcome;
  evidence: Challenge5AIdentityIsolationEvidence;
  notes: string[];
}

export interface BoundaryCase5BStepRecord {
  stepId: string;
  label: string;
  txHash: Hex | null;
  explorerUrl: string | null;
  receiptStatus: "0x1" | "0x0" | "NOT_INCLUDED";
  txType?: string;
  authenticatedSender?: Address;
  requestedPayer?: Address;
  blockNumber?: bigint;
  transactionIndex?: number;
  gasLimit?: bigint;
  gasUsed?: bigint;
  effectiveGasPriceWei?: bigint;
  actualFeeWei?: bigint;
  submission: SubmissionOutcome;
  attribution: FeeAttributionReport;
}

export interface BoundaryCase5BResult {
  caseId: "5B";
  status: EvidenceVerificationStatus;
  anomalyHalted: boolean;
  anomalyReason?: string;
  steps: BoundaryCase5BStepRecord[];
  evidence: Challenge5BFeeAttributionEvidence;
  accountBQuotaPreservedBeforeStart: boolean;
  accountBQuotaBeforeWei: bigint;
  accountBQuotaAfterWei: bigint;
}

export interface BoundaryCaseBControlResult {
  caseId: "B";
  status: EvidenceVerificationStatus;
  txHash: Hex | null;
  explorerUrl: string | null;
  accountB: Address;
  quotaBeforeWei: bigint;
  quotaAfterWei: bigint;
  balanceBeforeWei: bigint;
  balanceAfterWei: bigint;
  sponsorLockedBeforeWei: bigint;
  sponsorLockedAfterWei: bigint;
  receiptStatus: "0x1" | "0x0" | "NOT_INCLUDED";
  attribution?: FeeAttributionReport;
  controlPassed: boolean;
  notes: string[];
}

export interface BoundaryCase5CResult {
  caseId: "5C";
  status: EvidenceVerificationStatus;
  poolId: Hex;
  remainingSlotsBefore: number;
  sameBlockIncluded: boolean;
  sameBlockConcurrencyDemonstrated: boolean;
  evidence?: Challenge5CConcurrencyEvidence;
  txHashes: Array<Hex | null>;
  notes: string[];
}

export interface BoundarySuiteResult {
  mode: BoundaryRunMode;
  status: EvidenceVerificationStatus | "READY" | "BLOCKED" | "UNKNOWN";
  provenance:
    | "ON_CHAIN_READ_ONLY_CHECK"
    | "SYNTHETIC_DRY_RUN"
    | "ATLANTIC_LIVE_EXECUTION"
    | "BLOCKED_BEFORE_EXECUTION";
  prerequisites: PrerequisiteCheckReport;
  plan: BoundaryExecutionPlan;
  manifest?: BoundaryManifest;
  case5A?: BoundaryCase5AResult;
  case5B?: BoundaryCase5BResult;
  caseBControl?: BoundaryCaseBControlResult;
  case5C?: BoundaryCase5CResult;
  customResult?: {
    status: EvidenceVerificationStatus;
    note: string;
    detail?: unknown;
  };
  blockedReason?: string;
  summaryMarkdown: string;
}

function maybeNormalizeAddress(raw: string | undefined, label: string): {
  address?: Address;
  error?: string;
} {
  if (!raw || raw.trim() === "") {
    return {};
  }
  const trimmed = raw.trim();
  if (!isAddress(trimmed, { strict: false })) {
    return { error: `${label} is not a valid address` };
  }
  return { address: getAddress(trimmed) };
}

function loadAccountCredential(
  label: string,
  addrRaw: string | undefined,
  pkRaw: string | undefined
): BoundaryAccountCredential {
  const addrCheck = maybeNormalizeAddress(addrRaw, `${label}_ADDRESS`);
  let signer: LocalSecp256k1Signer | undefined;
  let mismatchError = addrCheck.error;

  if (pkRaw && pkRaw.trim() !== "") {
    try {
      const normalizedPk = (pkRaw.trim().startsWith("0x")
        ? pkRaw.trim()
        : `0x${pkRaw.trim()}`) as Hex;
      signer = createLocalSecp256k1Signer(normalizedPk);
      if (addrCheck.address && addrCheck.address.toLowerCase() !== signer.address.toLowerCase()) {
        mismatchError = `${label}_ADDRESS (${addrCheck.address}) does not match signer address (${signer.address})`;
      }
    } catch (err) {
      mismatchError = `${label}_PRIVATE_KEY invalid: ${err instanceof Error ? err.message : String(err)}`;
    }
  }

  return {
    label,
    address: addrCheck.address ?? signer?.address,
    signer,
    mismatchError
  };
}

export function loadBoundaryConfigFromEnv(
  env: Record<string, string | undefined> = process.env
): BoundaryEnvConfig {
  const rpcUrl = env.PHAROS_RPC_URL?.trim() || PHAROS_ATLANTIC.rpcUrl;
  const explorerUrl = env.PHAROS_EXPLORER_URL?.trim() || PHAROS_ATLANTIC.explorerUrl;
  const chainId = BigInt(env.PHAROS_CHAIN_ID?.trim() || PHAROS_ATLANTIC.chainId);

  const sponsorRegistryAddress =
    maybeNormalizeAddress(env.PHAROS_SPONSOR_REGISTRY, "PHAROS_SPONSOR_REGISTRY").address ??
    getAddress(PHAROS_ATLANTIC.sponsorRegistry);
  const faucetSponsorAddress =
    maybeNormalizeAddress(env.PHAROS_FAUCET_SPONSOR, "PHAROS_FAUCET_SPONSOR").address ??
    getAddress(PHAROS_ATLANTIC.faucetSponsor);
  const targetedSponsorAddress =
    maybeNormalizeAddress(env.PHAROS_TARGETED_SPONSOR, "PHAROS_TARGETED_SPONSOR").address ??
    getAddress(PHAROS_ATLANTIC.targetedSponsor);
  const challengeSponsorAddress =
    maybeNormalizeAddress(env.CHALLENGE_SPONSOR_ADDRESS, "CHALLENGE_SPONSOR_ADDRESS").address ??
    targetedSponsorAddress;

  const lighthouseSponsor = maybeNormalizeAddress(
    env.LIGHTHOUSE_SPONSOR_ADDRESS,
    "LIGHTHOUSE_SPONSOR_ADDRESS"
  ).address;
  const sponsorMode: SponsorMode =
    env.CHALLENGE_SPONSOR_MODE?.trim() === "LIGHTHOUSE" ||
    (lighthouseSponsor !== undefined &&
      challengeSponsorAddress.toLowerCase() === lighthouseSponsor.toLowerCase())
      ? "LIGHTHOUSE"
      : "OFFICIAL_CHALLENGE";

  const waterRaw = env.WATER_LEVEL_W_WEI?.trim();
  const waterLevelWWei = waterRaw && /^\d+$/.test(waterRaw) ? BigInt(waterRaw) : undefined;
  const poolIdRaw = env.CONCURRENCY_POOL_ID?.trim();

  return {
    rpcUrl,
    explorerUrl,
    chainId,
    sponsorRegistryAddress,
    faucetSponsorAddress,
    targetedSponsorAddress,
    challengeSponsorAddress,
    sponsorMode,
    challengeTargetContract: maybeNormalizeAddress(
      env.CHALLENGE_TARGET_CONTRACT,
      "CHALLENGE_TARGET_CONTRACT"
    ).address,
    starterRevision: env.STARTER_REVISION?.trim() || undefined,
    waterLevelWWei,
    part06LiveAuthorizedFlag: env.PART06_LIVE_EXECUTION_AUTHORIZED?.trim().toLowerCase() === "true",
    accountA: loadAccountCredential("ACCOUNT_A", env.ACCOUNT_A_ADDRESS, env.ACCOUNT_A_PRIVATE_KEY),
    accountB: loadAccountCredential("ACCOUNT_B", env.ACCOUNT_B_ADDRESS, env.ACCOUNT_B_PRIVATE_KEY),
    accountC: loadAccountCredential("ACCOUNT_C", env.ACCOUNT_C_ADDRESS, env.ACCOUNT_C_PRIVATE_KEY),
    deployer: loadAccountCredential("DEPLOYER", env.DEPLOYER_ADDRESS, env.DEPLOYER_PRIVATE_KEY),
    devSender: loadAccountCredential("DEV_SENDER", env.DEV_SENDER_ADDRESS, env.DEV_SENDER_PRIVATE_KEY),
    lighthouse: {
      verifierAddress: maybeNormalizeAddress(
        env.LIGHTHOUSE_WEBAUTHN_VERIFIER_ADDRESS,
        "LIGHTHOUSE_WEBAUTHN_VERIFIER_ADDRESS"
      ).address,
      walletFactoryAddress: maybeNormalizeAddress(
        env.LIGHTHOUSE_WALLET_FACTORY_ADDRESS,
        "LIGHTHOUSE_WALLET_FACTORY_ADDRESS"
      ).address,
      gasKeyRegistryAddress: maybeNormalizeAddress(
        env.LIGHTHOUSE_GASKEY_REGISTRY_ADDRESS,
        "LIGHTHOUSE_GASKEY_REGISTRY_ADDRESS"
      ).address,
      sponsorAddress: lighthouseSponsor,
      mockUsdcAddress: maybeNormalizeAddress(
        env.LIGHTHOUSE_MOCK_USDC_ADDRESS,
        "LIGHTHOUSE_MOCK_USDC_ADDRESS"
      ).address,
      demoSwapAddress: maybeNormalizeAddress(
        env.LIGHTHOUSE_DEMO_SWAP_ADDRESS,
        "LIGHTHOUSE_DEMO_SWAP_ADDRESS"
      ).address,
      walletAddress: maybeNormalizeAddress(
        env.LIGHTHOUSE_WALLET_ADDRESS,
        "LIGHTHOUSE_WALLET_ADDRESS"
      ).address
    },
    concurrency: {
      poolId: poolIdRaw && isHex(poolIdRaw) && size(poolIdRaw) === 32 ? poolIdRaw : undefined,
      sponsorAddress: maybeNormalizeAddress(
        env.CONCURRENCY_SPONSOR_ADDRESS,
        "CONCURRENCY_SPONSOR_ADDRESS"
      ).address,
      account1: loadAccountCredential(
        "CONCURRENCY_ACCOUNT_1",
        env.CONCURRENCY_ACCOUNT_1_ADDRESS,
        env.CONCURRENCY_ACCOUNT_1_PRIVATE_KEY
      ),
      account2: loadAccountCredential(
        "CONCURRENCY_ACCOUNT_2",
        env.CONCURRENCY_ACCOUNT_2_ADDRESS,
        env.CONCURRENCY_ACCOUNT_2_PRIVATE_KEY
      )
    }
  };
}

async function queryOfficialAllowance(
  transport: JsonRpcTransport,
  sponsorAddress: Address,
  account: Address
): Promise<{ supported: boolean; allowanceWei?: bigint }> {
  try {
    const data = encodeFunctionData({
      abi: OFFICIAL_CHALLENGE_SPONSOR_ABI,
      functionName: "allowanceOf",
      args: [getAddress(account)]
    });
    const raw = await transport.request<Hex>("eth_call", [{ to: sponsorAddress, data }, "latest"]);
    if (!raw || raw === "0x") {
      return { supported: false };
    }
    return { supported: true, allowanceWei: BigInt(raw) };
  } catch {
    return { supported: false };
  }
}

export async function checkBoundaryPrerequisites(
  transport: JsonRpcTransport,
  config: BoundaryEnvConfig,
  options: {
    authorizeLive?: boolean;
    confirmQuotaPlan?: boolean;
    requireMinFallbackBalanceWei?: bigint;
    expectedTargetCodeRequired?: boolean;
  } = {}
): Promise<PrerequisiteCheckReport> {
  const items: PrerequisiteCheckItem[] = [];
  const missingPrerequisites: string[] = [];
  const minFallbackWei = options.requireMinFallbackBalanceWei ?? 1_000_000_000_000_000n;
  const checkedAt = new Date().toISOString();

  let rpcChainId: bigint | undefined;
  let blockNumber: bigint | undefined;

  // 1. Atlantic Chain ID
  try {
    const [cid, blockHex] = await Promise.all([
      getRpcChainId(transport),
      transport.request<Hex>("eth_blockNumber")
    ]);
    rpcChainId = cid;
    blockNumber = BigInt(blockHex);
    if (cid === config.chainId && cid === 688689n) {
      items.push({
        id: "atlantic_chain_id",
        title: "Atlantic Chain ID 688689",
        status: "READY",
        detail: `Connected RPC verified chainId ${cid.toString()} at block ${blockNumber.toString()}`
      });
    } else {
      items.push({
        id: "atlantic_chain_id",
        title: "Atlantic Chain ID 688689",
        status: "BLOCKED",
        detail: `Connected RPC reported chainId ${cid.toString()}, expected 688689`
      });
      missingPrerequisites.push(`Expected Atlantic chainId 688689, got ${cid.toString()}`);
    }
  } catch (err) {
    items.push({
      id: "atlantic_chain_id",
      title: "Atlantic Chain ID 688689",
      status: "BLOCKED",
      detail: `RPC unreachable: ${err instanceof Error ? err.message : String(err)}`
    });
    missingPrerequisites.push("Reachable Pharos Atlantic RPC (chainId 688689)");
  }

  // 2 & 3. Official Sponsors & SponsorRegistry Configuration (only if RPC reachable)
  if (rpcChainId === config.chainId) {
    try {
      const regState = await readSponsorRegistryAccount(
        transport,
        config.sponsorRegistryAddress,
        config.challengeSponsorAddress
      );
      if (regState.registryPaused) {
        items.push({
          id: "sponsor_registry_config",
          title: "SponsorRegistry Configuration",
          status: "BLOCKED",
          detail: `SponsorRegistry ${config.sponsorRegistryAddress} is currently paused`
        });
        missingPrerequisites.push("Unpaused SponsorRegistry");
      } else {
        items.push({
          id: "sponsor_registry_config",
          title: "SponsorRegistry Configuration",
          status: "READY",
          detail: `SponsorRegistry ${config.sponsorRegistryAddress} active (paused=false, cfg=${regState.cfgAddress ?? "unknown"})`,
          evidence: {
            registryAddress: config.sponsorRegistryAddress,
            cfgAddress: regState.cfgAddress ?? null
          }
        });
      }
    } catch (err) {
      items.push({
        id: "sponsor_registry_config",
        title: "SponsorRegistry Configuration",
        status: "BLOCKED",
        detail: `Failed querying SponsorRegistry: ${err instanceof Error ? err.message : String(err)}`
      });
      missingPrerequisites.push("SponsorRegistry inspection succeeded");
    }

    try {
      const [faucetStatus, targetedStatus] = await Promise.all([
        readSponsorVaultStatus(transport, {
          sponsorAddress: config.faucetSponsorAddress,
          registryAddress: config.sponsorRegistryAddress,
          mode: "OFFICIAL_CHALLENGE"
        }),
        readSponsorVaultStatus(transport, {
          sponsorAddress: config.targetedSponsorAddress,
          registryAddress: config.sponsorRegistryAddress,
          mode: "OFFICIAL_CHALLENGE"
        })
      ]);

      const bothDeployed = faucetStatus.deployed && targetedStatus.deployed;
      items.push({
        id: "official_sponsors",
        title: "Official Sponsor Addresses",
        status: bothDeployed ? "READY" : "BLOCKED",
        detail: bothDeployed
          ? `FaucetSponsor (${config.faucetSponsorAddress}, locked=${faucetStatus.lockedBalanceWei?.toString()} wei) & TargetedSponsor (${config.targetedSponsorAddress}, locked=${targetedStatus.lockedBalanceWei?.toString()} wei)`
          : "Official FaucetSponsor or TargetedSponsor bytecode missing on connected RPC",
        evidence: {
          faucetSponsor: config.faucetSponsorAddress,
          faucetLockedWei: faucetStatus.lockedBalanceWei?.toString() ?? null,
          targetedSponsor: config.targetedSponsorAddress,
          targetedLockedWei: targetedStatus.lockedBalanceWei?.toString() ?? null
        }
      });
      if (!bothDeployed) {
        missingPrerequisites.push("Official FaucetSponsor & TargetedSponsor contract code");
      }
    } catch (err) {
      items.push({
        id: "official_sponsors",
        title: "Official Sponsor Addresses",
        status: "BLOCKED",
        detail: `Failed querying Official Sponsors: ${err instanceof Error ? err.message : String(err)}`
      });
      missingPrerequisites.push("Official FaucetSponsor & TargetedSponsor contract code");
    }
  } else {
    items.push({
      id: "sponsor_registry_config",
      title: "SponsorRegistry Configuration",
      status: "BLOCKED",
      detail: "Skipped SponsorRegistry check because RPC/chainId check failed"
    });
    items.push({
      id: "official_sponsors",
      title: "Official Sponsor Addresses",
      status: "BLOCKED",
      detail: "Skipped official sponsor check because RPC/chainId check failed"
    });
  }

  // 4. Official Challenge Quickstart & Starter Revision
  if (config.starterRevision) {
    items.push({
      id: "official_quickstart_and_starter",
      title: "Official Quickstart & Starter Implementation",
      status: "READY",
      detail: `Starter revision recorded: ${config.starterRevision}`
    });
  } else {
    items.push({
      id: "official_quickstart_and_starter",
      title: "Official Quickstart & Starter Implementation",
      status: "UNKNOWN",
      detail:
        "STARTER_REVISION not configured; official Quickstart/starter reference pending organizer verification"
    });
  }

  // 5. Registered Account A, B, C Public Addresses (Bring Your Own Addresses)
  const credErrors = [
    config.accountA.mismatchError,
    config.accountB.mismatchError,
    config.accountC.mismatchError
  ].filter(Boolean) as string[];
  const addrA = config.accountA.address;
  const addrB = config.accountB.address;
  const addrC = config.accountC.address;
  const distinctCount = new Set(
    [addrA, addrB, addrC].filter(Boolean).map((a) => (a as Address).toLowerCase())
  ).size;

  if (credErrors.length > 0) {
    items.push({
      id: "registered_accounts_abc",
      title: "Registered Account A, B and C Addresses (BYOA)",
      status: "BLOCKED",
      detail: `Credential validation error: ${credErrors.join("; ")}`
    });
    missingPrerequisites.push(...credErrors);
  } else if (!addrA || !addrB || !addrC || distinctCount !== 3) {
    items.push({
      id: "registered_accounts_abc",
      title: "Registered Account A, B and C Addresses (BYOA)",
      status: "BLOCKED",
      detail:
        "Missing or non-distinct ACCOUNT_A_ADDRESS / ACCOUNT_B_ADDRESS / ACCOUNT_C_ADDRESS (or *_PRIVATE_KEY) in environment"
    });
    missingPrerequisites.push(
      "Set distinct registered Account A, B, and C addresses (and signing keys for --execute)"
    );
  } else {
    items.push({
      id: "registered_accounts_abc",
      title: "Registered Account A, B and C Addresses (BYOA)",
      status: "READY",
      detail: `A=${addrA}, B=${addrB}, C=${addrC} (signing keys loaded: A=${Boolean(config.accountA.signer)}, B=${Boolean(config.accountB.signer)}, C=${Boolean(config.accountC.signer)})`,
      evidence: {
        accountA: addrA,
        accountB: addrB,
        accountC: addrC,
        hasKeyA: Boolean(config.accountA.signer),
        hasKeyB: Boolean(config.accountB.signer),
        hasKeyC: Boolean(config.accountC.signer)
      }
    });
  }

  // 6, 7, 8. Address Activation Status, Balances & Assigned Sponsorship Quotas
  if (rpcChainId === config.chainId && addrA && addrB && addrC && distinctCount === 3) {
    const [balA, balB, balC, allowA, allowB, allowC] = await Promise.all([
      getBalance(transport, addrA, "latest"),
      getBalance(transport, addrB, "latest"),
      getBalance(transport, addrC, "latest"),
      queryOfficialAllowance(transport, config.challengeSponsorAddress, addrA),
      queryOfficialAllowance(transport, config.challengeSponsorAddress, addrB),
      queryOfficialAllowance(transport, config.challengeSponsorAddress, addrC)
    ]);

    const balancesOk = balC >= minFallbackWei;
    items.push({
      id: "account_balances",
      title: "Available Account Balances",
      status: balancesOk ? "READY" : "BLOCKED",
      detail: `Balances (wei): A=${balA.toString()}, B=${balB.toString()}, C=${balC.toString()} (min required for C fallback / negative tx = ${minFallbackWei.toString()})`,
      evidence: {
        balanceAWei: balA.toString(),
        balanceBWei: balB.toString(),
        balanceCWei: balC.toString()
      }
    });
    if (!balancesOk) {
      missingPrerequisites.push(
        `Account C (${addrC}) needs >= ${minFallbackWei.toString()} wei for fallback boundary execution`
      );
    }

    if (allowA.supported && allowB.supported && allowC.supported) {
      const aVal = allowA.allowanceWei ?? 0n;
      const bVal = allowB.allowanceWei ?? 0n;
      const cVal = allowC.allowanceWei ?? 0n;
      const activated = aVal > 0n && bVal > 0n;
      items.push({
        id: "address_activation_status",
        title: "Address Activation Status",
        status: activated ? "READY" : "BLOCKED",
        detail: activated
          ? `Sponsor allowanceOf active for A and B (C allowance=${cVal.toString()})`
          : `Zero sponsor allowance observed on ${config.challengeSponsorAddress} (A=${aVal.toString()}, B=${bVal.toString()}) — address activation pending`,
        evidence: {
          allowanceAWei: aVal.toString(),
          allowanceBWei: bVal.toString(),
          allowanceCWei: cVal.toString()
        }
      });
      items.push({
        id: "assigned_sponsorship_quotas",
        title: "Assigned Sponsorship Quotas (A/B/C)",
        status: bVal > 0n && aVal > 0n ? "READY" : "BLOCKED",
        detail: `allowanceOf(wei): A=${aVal.toString()}, B=${bVal.toString()}, C=${cVal.toString()}`,
        evidence: {
          allowanceAWei: aVal.toString(),
          allowanceBWei: bVal.toString(),
          allowanceCWei: cVal.toString()
        }
      });
      if (!activated) {
        missingPrerequisites.push("Official address activation with positive quota for Account A and B");
      }
    } else {
      items.push({
        id: "address_activation_status",
        title: "Address Activation Status",
        status: "UNKNOWN",
        detail: `Sponsor ${config.challengeSponsorAddress} did not return allowanceOf(address); check organizer activation portal/records`
      });
      items.push({
        id: "assigned_sponsorship_quotas",
        title: "Assigned Sponsorship Quotas (A/B/C)",
        status: "UNKNOWN",
        detail: `Unable to read per-address quota from ${config.challengeSponsorAddress} via allowanceOf(address)`
      });
    }
  } else {
    items.push({
      id: "address_activation_status",
      title: "Address Activation Status",
      status: "BLOCKED",
      detail: "Cannot probe address activation until Account A, B, and C addresses are configured"
    });
    items.push({
      id: "account_balances",
      title: "Available Account Balances",
      status: "BLOCKED",
      detail: "Cannot query balances until Account A, B, and C addresses are configured"
    });
    items.push({
      id: "assigned_sponsorship_quotas",
      title: "Assigned Sponsorship Quotas (A/B/C)",
      status: "BLOCKED",
      detail: "Cannot verify quotas until Account A, B, and C addresses are configured"
    });
  }

  // 9. Custom Sponsor Water Level W
  if (config.lighthouse.sponsorAddress && config.waterLevelWWei !== undefined && rpcChainId === config.chainId) {
    try {
      const vault = await readSponsorRegistryAccount(
        transport,
        config.sponsorRegistryAddress,
        config.lighthouse.sponsorAddress
      );
      const meetsW = vault.lockedBalanceWei >= config.waterLevelWWei;
      items.push({
        id: "custom_sponsor_water_level_w",
        title: "Custom Sponsor Water Level W",
        status: meetsW ? "READY" : "BLOCKED",
        detail: `LighthouseSponsor (${config.lighthouse.sponsorAddress}) locked=${vault.lockedBalanceWei.toString()} wei vs W=${config.waterLevelWWei.toString()} wei`,
        evidence: {
          lighthouseSponsor: config.lighthouse.sponsorAddress,
          lockedWei: vault.lockedBalanceWei.toString(),
          waterLevelWWei: config.waterLevelWWei.toString()
        }
      });
    } catch {
      items.push({
        id: "custom_sponsor_water_level_w",
        title: "Custom Sponsor Water Level W",
        status: "BLOCKED",
        detail: "Failed querying custom LighthouseSponsor balance in SponsorRegistry"
      });
    }
  } else {
    items.push({
      id: "custom_sponsor_water_level_w",
      title: "Custom Sponsor Water Level W",
      status: config.waterLevelWWei === undefined ? "UNKNOWN" : "BLOCKED",
      detail:
        config.waterLevelWWei === undefined
          ? "WATER_LEVEL_W_WEI and LIGHTHOUSE_SPONSOR_ADDRESS not configured (custom sponsor remains optional/BLOCKED)"
          : "LIGHTHOUSE_SPONSOR_ADDRESS not deployed/configured"
    });
  }

  // 10. Independent Deployer Account
  const deployerCred = config.deployer.address ? config.deployer : config.devSender;
  if (deployerCred.address && deployerCred.signer && rpcChainId === config.chainId) {
    const depBal = await getBalance(transport, deployerCred.address, "latest");
    const hasDepFunds = depBal > 0n;
    items.push({
      id: "independent_deployer_account",
      title: "Independently Funded Deployer Account",
      status: hasDepFunds ? "READY" : "BLOCKED",
      detail: `Deployer ${deployerCred.address} native balance = ${depBal.toString()} wei`,
      evidence: { deployerAddress: deployerCred.address, balanceWei: depBal.toString() }
    });
    if (!hasDepFunds) {
      missingPrerequisites.push(`Fund deployer account ${deployerCred.address} with PHRS`);
    }
  } else {
    items.push({
      id: "independent_deployer_account",
      title: "Independently Funded Deployer Account",
      status: "BLOCKED",
      detail: "DEPLOYER_PRIVATE_KEY (or DEV_SENDER_PRIVATE_KEY) not configured"
    });
    missingPrerequisites.push("Configure independent DEPLOYER_PRIVATE_KEY for custom deployment");
  }

  // 11. Explicit Developer Authorization
  const keysPresent = Boolean(
    config.accountA.signer && config.accountB.signer && config.accountC.signer
  );
  const explicitlyAuthorized = Boolean(options.authorizeLive && options.confirmQuotaPlan);
  items.push({
    id: "explicit_live_authorization",
    title: "Explicit Live Execution Authorization",
    status: explicitlyAuthorized && keysPresent ? "READY" : "BLOCKED",
    detail: explicitlyAuthorized
      ? keysPresent
        ? "Explicit live authorization and quota confirmation flags supplied"
        : "Authorization flags supplied, but ACCOUNT_A/B/C_PRIVATE_KEY missing"
      : "Live broadcast disabled (pass --authorize-live --confirm-quota-plan only after approving quota budget)"
  });
  if (!explicitlyAuthorized) {
    missingPrerequisites.push("Explicit live authorization (--authorize-live --confirm-quota-plan)");
  }

  const officialMandatoryIds = [
    "atlantic_chain_id",
    "official_sponsors",
    "sponsor_registry_config",
    "registered_accounts_abc",
    "account_balances",
    "explicit_live_authorization"
  ];
  const byId = new Map(items.map((item) => [item.id, item]));
  const quotaStatus = byId.get("assigned_sponsorship_quotas")?.status;
  const activationStatus = byId.get("address_activation_status")?.status;

  const readyForOfficialLiveExecution =
    officialMandatoryIds.every((id) => byId.get(id)?.status === "READY") &&
    keysPresent &&
    quotaStatus !== "BLOCKED" &&
    activationStatus !== "BLOCKED";

  const readyForCustomSponsorLive =
    byId.get("atlantic_chain_id")?.status === "READY" &&
    byId.get("independent_deployer_account")?.status === "READY" &&
    byId.get("custom_sponsor_water_level_w")?.status === "READY" &&
    explicitlyAuthorized;

  const overallStatus: PrerequisiteItemStatus = items.some((i) => i.status === "BLOCKED")
    ? "BLOCKED"
    : items.some((i) => i.status === "UNKNOWN")
      ? "UNKNOWN"
      : "READY";

  return {
    overallStatus,
    readyForOfficialLiveExecution,
    readyForCustomSponsorLive,
    checkedAt,
    rpcUrl: config.rpcUrl,
    chainId: rpcChainId,
    blockNumber,
    items,
    missingPrerequisites: [...new Set(missingPrerequisites)],
    recommendedCommands: [
      "pnpm verify:boundaries --check",
      "pnpm verify:boundaries --dry-run",
      "pnpm verify:boundaries --execute --case 5A --authorize-live --confirm-quota-plan",
      "pnpm verify:boundaries --execute --case 5B --authorize-live --confirm-quota-plan",
      "pnpm verify:boundaries --execute --case B --authorize-live --confirm-quota-plan"
    ]
  };
}

export function buildBoundaryExecutionPlan(
  _config: BoundaryEnvConfig,
  cases: BoundaryCaseId[] = ["5A", "5B", "B"]
): BoundaryExecutionPlan {
  const planCases: BoundaryExecutionPlanCase[] = [];
  const warnings: string[] = [
    "Assigned A/B/C quotas have no resets or top-ups; NEVER consume quotas on retries, warmups, or debug probes.",
    "Always preserve at least 1 Account B sponsored tx slot before executing 5A/5B."
  ];

  for (const caseId of cases) {
    switch (caseId) {
      case "5A":
        planCases.push({
          caseId: "5A",
          required: true,
          description:
            "Account C submits 0x53 request with Account A identity encoded in payerData; assert A quota/balance untouched.",
          expectedAccountAQuotaCost: 0,
          expectedAccountBQuotaCost: 0,
          expectedAccountCQuotaCost: 1,
          expectedConcurrencyPoolSlotCost: 0,
          estimatedTxCount: 1
        });
        break;
      case "5B":
        planCases.push({
          caseId: "5B",
          required: true,
          description:
            "Interleaved sequence: Account A sponsored tx, direct self-paid willPay tx, rejected request, and optional app revert; reconcile balances, receipts & logs.",
          expectedAccountAQuotaCost: 2,
          expectedAccountBQuotaCost: 0,
          expectedAccountCQuotaCost: 1,
          expectedConcurrencyPoolSlotCost: 0,
          estimatedTxCount: 4
        });
        break;
      case "B":
        planCases.push({
          caseId: "B",
          required: true,
          description:
            "Account B independent sponsored control transaction after Account A boundary activity.",
          expectedAccountAQuotaCost: 0,
          expectedAccountBQuotaCost: 1,
          expectedAccountCQuotaCost: 0,
          expectedConcurrencyPoolSlotCost: 0,
          estimatedTxCount: 1
        });
        break;
      case "5C":
        planCases.push({
          caseId: "5C",
          required: false,
          description:
            "Bonus concurrency test: two competing 0x53 requests broadcast once concurrently against 1-slot concurrency micro-pool.",
          expectedAccountAQuotaCost: 0,
          expectedAccountBQuotaCost: 0,
          expectedAccountCQuotaCost: 0,
          expectedConcurrencyPoolSlotCost: 1,
          estimatedTxCount: 2
        });
        break;
      case "CUSTOM":
        planCases.push({
          caseId: "CUSTOM",
          required: false,
          description:
            "Custom LighthouseSponsor verification using independently funded deployer/dev account (0 assigned quota).",
          expectedAccountAQuotaCost: 0,
          expectedAccountBQuotaCost: 0,
          expectedAccountCQuotaCost: 0,
          expectedConcurrencyPoolSlotCost: 0,
          estimatedTxCount: 1
        });
        break;
    }
  }

  return {
    cases: planCases,
    totalExpectedAccountAQuotaCost: planCases.reduce((s, c) => s + c.expectedAccountAQuotaCost, 0),
    totalExpectedAccountBQuotaCost: planCases.reduce((s, c) => s + c.expectedAccountBQuotaCost, 0),
    totalExpectedConcurrencyPoolSlotCost: planCases.reduce(
      (s, c) => s + c.expectedConcurrencyPoolSlotCost,
      0
    ),
    preservesAccountBControl: planCases.every((c) =>
      c.caseId === "5B" ? c.expectedAccountBQuotaCost === 0 : true
    ),
    warnings
  };
}

export function createEmptyManifest(config: BoundaryEnvConfig): BoundaryManifest {
  const now = new Date().toISOString();
  return {
    version: 1,
    network: "Pharos Atlantic Testnet",
    chainId: config.chainId.toString(),
    sponsorAddress: config.challengeSponsorAddress,
    sponsorMode: config.sponsorMode,
    updatedAt: now,
    cases: {
      "5A": { caseId: "5A", status: "NOT_RUN", updatedAt: now },
      "5B": { caseId: "5B", status: "NOT_RUN", updatedAt: now },
      B: { caseId: "B", status: "NOT_RUN", updatedAt: now },
      "5C": { caseId: "5C", status: "NOT_RUN", updatedAt: now }
    },
    steps: {}
  };
}

export class InMemoryManifestStore implements BoundaryManifestStore {
  private manifest: BoundaryManifest;

  constructor(initial: BoundaryManifest) {
    this.manifest = structuredClone(initial);
  }

  async load(): Promise<BoundaryManifest> {
    return structuredClone(this.manifest);
  }

  async save(next: BoundaryManifest): Promise<void> {
    this.manifest = structuredClone(next);
  }
}

function makeExplorerTxUrl(explorerUrl: string, txHash: Hex): string {
  return `${explorerUrl.replace(/\/+$/, "")}/tx/${txHash}`;
}

export async function reconcilePendingManifestSteps(
  transport: JsonRpcTransport,
  manifest: BoundaryManifest,
  store: BoundaryManifestStore,
  receiptSink?: ReceiptArtifactSink
): Promise<{
  hadUnresolvedPending: boolean;
  reconciledStepIds: string[];
  unresolvedReason?: string;
}> {
  const reconciledStepIds: string[] = [];

  for (const [stepId, step] of Object.entries(manifest.steps)) {
    if (step.status !== "IN_PROGRESS" && step.status !== "AMBIGUOUS") {
      continue;
    }

    if (!step.txHash) {
      return {
        hadUnresolvedPending: true,
        reconciledStepIds,
        unresolvedReason: `Step ${stepId} is in ${step.status} without a txHash; refuse blind retry until manually audited`
      };
    }

    const [receipt, txObj] = await Promise.all([
      getTransactionReceipt(transport, step.txHash),
      getTransactionByHash(transport, step.txHash)
    ]);

    if (receipt) {
      step.status = receipt.succeeded ? "CONFIRMED_SUCCESS" : "CONFIRMED_REVERT";
      step.updatedAt = new Date().toISOString();
      if (receiptSink) {
        step.receiptPath = await receiptSink(step.txHash, { receipt, tx: txObj });
      }
      reconciledStepIds.push(stepId);
      continue;
    }

    if (!txObj && step.sender && step.nonce !== undefined) {
      const currentNonce = await getTransactionCount(transport, step.sender, "latest");
      if (currentNonce > BigInt(step.nonce)) {
        step.status = "REPLACED_OR_DROPPED";
        step.updatedAt = new Date().toISOString();
        reconciledStepIds.push(stepId);
        continue;
      }
    }

    manifest.updatedAt = new Date().toISOString();
    await store.save(manifest);
    return {
      hadUnresolvedPending: true,
      reconciledStepIds,
      unresolvedReason: `Step ${stepId} (txHash=${step.txHash}) still has no confirmed receipt; reconcile before submitting further transactions`
    };
  }

  if (reconciledStepIds.length > 0) {
    manifest.updatedAt = new Date().toISOString();
    await store.save(manifest);
  }

  return { hadUnresolvedPending: false, reconciledStepIds };
}

async function readSponsorAndAccountQuota(
  transport: JsonRpcTransport,
  config: BoundaryEnvConfig,
  account: Address
): Promise<{ balanceWei: bigint; quotaWei: bigint; sponsorLockedWei: bigint }> {
  const [balanceWei, regAccount] = await Promise.all([
    getBalance(transport, account, "latest"),
    readSponsorRegistryAccount(
      transport,
      config.sponsorRegistryAddress,
      config.challengeSponsorAddress
    )
  ]);

  let quotaWei = 0n;
  if (config.sponsorMode === "OFFICIAL_CHALLENGE") {
    const allow = await queryOfficialAllowance(transport, config.challengeSponsorAddress, account);
    quotaWei = allow.allowanceWei ?? 0n;
  } else if (config.lighthouse.gasKeyRegistryAddress && config.lighthouse.walletAddress) {
    const policy = await readLighthousePolicyAndPool(
      transport,
      config.challengeSponsorAddress,
      keccak256(
        encodeAbiParameters(
          [{ type: "address" }, { type: "address" }],
          [config.lighthouse.walletAddress, account]
        )
      )
    ).catch(() => undefined);
    quotaWei = policy?.remainingGasBudgetWei ?? 0n;
  }

  return {
    balanceWei,
    quotaWei,
    sponsorLockedWei: regAccount.lockedBalanceWei
  };
}

async function submitAndPersistSingleTx(params: {
  stepId: string;
  caseId: BoundaryCaseId;
  transport: JsonRpcTransport;
  config: BoundaryEnvConfig;
  manifest: BoundaryManifest;
  store: BoundaryManifestStore;
  rawTx: Hex;
  expectedTxHash: Hex;
  sender: Address;
  nonce: bigint;
  pollOptions?: PollReceiptOptions;
  receiptSink?: ReceiptArtifactSink;
}): Promise<{
  submission: SubmissionOutcome;
  receipt: NormalizedTransactionReceipt | null;
  rpcTx: NormalizedRpcTransaction | null;
  receiptPath?: string;
}> {
  const explorerUrl = makeExplorerTxUrl(params.config.explorerUrl, params.expectedTxHash);
  params.manifest.steps[params.stepId] = {
    stepId: params.stepId,
    caseId: params.caseId,
    sender: params.sender,
    nonce: params.nonce.toString(),
    txHash: params.expectedTxHash,
    explorerUrl,
    status: "IN_PROGRESS",
    updatedAt: new Date().toISOString()
  };
  params.manifest.updatedAt = new Date().toISOString();
  await params.store.save(params.manifest);

  const submission = await submitRawSponsoredTransaction(
    params.transport,
    params.rawTx,
    params.expectedTxHash
  );

  if (submission.status === "RPC_REJECTED") {
    params.manifest.steps[params.stepId].status = "RPC_REJECTED";
    params.manifest.steps[params.stepId].txHash = undefined;
    params.manifest.steps[params.stepId].explorerUrl = undefined;
    params.manifest.steps[params.stepId].note = submission.message;
    params.manifest.updatedAt = new Date().toISOString();
    await params.store.save(params.manifest);
    return { submission, receipt: null, rpcTx: null };
  }

  if (submission.status === "AMBIGUOUS_SUBMISSION") {
    params.manifest.steps[params.stepId].status = "AMBIGUOUS";
    params.manifest.steps[params.stepId].note = submission.message;
    params.manifest.updatedAt = new Date().toISOString();
    await params.store.save(params.manifest);
    return { submission, receipt: null, rpcTx: null };
  }

  const poll = await pollTransactionReceipt(params.transport, submission.txHash, {
    ...(params.pollOptions ?? {}),
    sender: params.sender,
    submittedNonce: params.nonce
  });

  if (poll.status === "CONFIRMED_SUCCESS" || poll.status === "CONFIRMED_REVERT") {
    const rpcTx = await getTransactionByHash(params.transport, submission.txHash);
    let receiptPath: string | undefined;
    if (params.receiptSink) {
      receiptPath = await params.receiptSink(submission.txHash, {
        receipt: poll.receipt,
        tx: rpcTx
      });
    }
    params.manifest.steps[params.stepId].status = poll.status;
    params.manifest.steps[params.stepId].receiptPath = receiptPath;
    params.manifest.updatedAt = new Date().toISOString();
    await params.store.save(params.manifest);
    return { submission, receipt: poll.receipt, rpcTx, receiptPath };
  }

  params.manifest.steps[params.stepId].status =
    poll.status === "REPLACED_OR_DROPPED" ? "REPLACED_OR_DROPPED" : "AMBIGUOUS";
  params.manifest.steps[params.stepId].note =
    poll.status === "REPLACED_OR_DROPPED"
      ? poll.reason
      : "Receipt polling timed out; inspect txHash before any manual action";
  params.manifest.updatedAt = new Date().toISOString();
  await params.store.save(params.manifest);

  return { submission, receipt: null, rpcTx: null };
}

export async function runCase5A(params: {
  transport: JsonRpcTransport;
  config: BoundaryEnvConfig;
  manifest: BoundaryManifest;
  store: BoundaryManifestStore;
  receiptSink?: ReceiptArtifactSink;
  pollOptions?: PollReceiptOptions;
  statusLabel?: EvidenceVerificationStatus;
  calldata?: Hex;
}): Promise<BoundaryCase5AResult> {
  const signerC = params.config.accountC.signer;
  const addrA = params.config.accountA.address;
  if (!signerC || !addrA) {
    throw new Error("Case 5A requires ACCOUNT_C_PRIVATE_KEY and ACCOUNT_A_ADDRESS");
  }

  const target = params.config.challengeTargetContract ?? params.config.lighthouse.walletAddress ?? addrA;
  const [beforeA, beforeC, nonceC] = await Promise.all([
    readSponsorAndAccountQuota(params.transport, params.config, addrA),
    readSponsorAndAccountQuota(params.transport, params.config, signerC.address),
    getTransactionCount(params.transport, signerC.address, "latest")
  ]);

  const grantIdPlaceholder = keccak256(
    encodeAbiParameters([{ type: "address" }, { type: "address" }], [target, addrA])
  );
  const spoofedPayerData = encodeContractPayerData({
    claimedSender: addrA,
    grantId: grantIdPlaceholder
  });

  const req = buildSponsoredTransactionRequest({
    chainId: params.config.chainId,
    nonce: nonceC,
    maxPriorityFeePerGas: 1_000_000_000n,
    maxFeePerGas: 2_000_000_000n,
    gasLimit: 250_000n,
    to: target,
    value: 0n,
    data: params.calldata ?? "0x",
    payer: params.config.challengeSponsorAddress,
    payerData: spoofedPayerData
  });

  const signed = await signSponsoredTransaction(req, signerC);
  const { submission, receipt, rpcTx } = await submitAndPersistSingleTx({
    stepId: "5A-spoof-request",
    caseId: "5A",
    transport: params.transport,
    config: params.config,
    manifest: params.manifest,
    store: params.store,
    rawTx: signed.rawTx,
    expectedTxHash: signed.txHash,
    sender: signerC.address,
    nonce: nonceC,
    pollOptions: params.pollOptions,
    receiptSink: params.receiptSink
  });

  const [afterA, afterC] = await Promise.all([
    readSponsorAndAccountQuota(params.transport, params.config, addrA),
    readSponsorAndAccountQuota(params.transport, params.config, signerC.address)
  ]);

  const attribution = await analyzeTransactionFeeAttribution({
    rawTx: signed.rawTx,
    rpcTx,
    receipt,
    submissionOutcome: submission,
    sponsorAddress: params.config.challengeSponsorAddress,
    balances: {
      blockNumber: receipt?.blockNumber,
      senderBalanceBeforeWei: beforeC.balanceWei,
      senderBalanceAfterWei: afterC.balanceWei,
      sponsorLockedBeforeWei: beforeC.sponsorLockedWei,
      sponsorLockedAfterWei: afterC.sponsorLockedWei
    }
  });

  if (params.manifest.steps["5A-spoof-request"]) {
    params.manifest.steps["5A-spoof-request"].attributionCategory = attribution.category;
  }

  const evidence = buildChallenge5AEvidence({
    status: params.statusLabel ?? (receipt ? "ATLANTIC CONFIRMED" : "LOCAL PASS"),
    accountA: addrA,
    accountC: signerC.address,
    grantIdAccountA: grantIdPlaceholder,
    spoofedPayerData,
    authenticatedSender: signerC.address,
    requestedPayerDataClaimedAddress: addrA,
    accountAGasBudgetBeforeWei: beforeA.quotaWei,
    accountAGasBudgetAfterWei: afterA.quotaWei,
    accountATxUsedBefore: 0,
    accountATxUsedAfter: 0,
    outcome: attribution
  });

  const notes: string[] = [];
  if (submission.status === "RPC_REJECTED") {
    notes.push(
      "RPC rejected the spoofed request without on-chain inclusion; NOT counted as a confirmed on-chain boundary receipt."
    );
  }
  if (!evidence.isolationVerified) {
    notes.push("ANOMALY: Account A quota or sponsor debit invariant failed!");
  }

  const status: EvidenceVerificationStatus =
    submission.status === "AMBIGUOUS_SUBMISSION"
      ? "FAILED"
      : !evidence.isolationVerified
        ? "FAILED"
        : params.statusLabel ?? (receipt ? "ATLANTIC CONFIRMED" : "BLOCKED");

  params.manifest.cases["5A"] = {
    caseId: "5A",
    status:
      submission.status === "AMBIGUOUS_SUBMISSION"
        ? "AMBIGUOUS"
        : status === "SIMULATED"
          ? "SIMULATED"
          : status === "ATLANTIC CONFIRMED"
            ? "COMPLETED"
            : "BLOCKED",
    updatedAt: new Date().toISOString(),
    summary: `5A spoof isolationVerified=${evidence.isolationVerified}, outcome=${attribution.category}`
  };
  await params.store.save(params.manifest);

  return {
    caseId: "5A",
    status,
    confirmedOnChainReceipt: receipt !== null,
    txHash: receipt ? receipt.txHash : null,
    explorerUrl: receipt ? makeExplorerTxUrl(params.config.explorerUrl, receipt.txHash) : null,
    requestedSponsor: params.config.challengeSponsorAddress,
    destination: target,
    entrypoint: params.calldata ? params.calldata.slice(0, 10) : "0x",
    accountABudgetBefore: beforeA.quotaWei,
    accountABudgetAfter: afterA.quotaWei,
    accountCBudgetBefore: beforeC.quotaWei,
    accountCBudgetAfter: afterC.quotaWei,
    submission,
    evidence,
    notes
  };
}

export async function runCase5B(params: {
  transport: JsonRpcTransport;
  config: BoundaryEnvConfig;
  manifest: BoundaryManifest;
  store: BoundaryManifestStore;
  receiptSink?: ReceiptArtifactSink;
  pollOptions?: PollReceiptOptions;
  statusLabel?: EvidenceVerificationStatus;
}): Promise<BoundaryCase5BResult> {
  const signerA = params.config.accountA.signer;
  const signerC = params.config.accountC.signer;
  const addrB = params.config.accountB.address;
  if (!signerA || !signerC || !addrB) {
    throw new Error("Case 5B requires ACCOUNT_A_PRIVATE_KEY, ACCOUNT_C_PRIVATE_KEY, and ACCOUNT_B_ADDRESS");
  }

  const target = params.config.challengeTargetContract ?? params.config.lighthouse.walletAddress ?? addrB;
  const beforeB = await readSponsorAndAccountQuota(params.transport, params.config, addrB);
  const accountBQuotaPreservedBeforeStart = beforeB.quotaWei > 0n;

  if (!accountBQuotaPreservedBeforeStart && params.config.sponsorMode === "OFFICIAL_CHALLENGE") {
    // Abort before consuming Account A quota if Account B already has 0 quota
    const afterB = await readSponsorAndAccountQuota(params.transport, params.config, addrB);
    const ev = buildChallenge5BEvidence({
      status: "BLOCKED",
      sponsorAddress: params.config.challengeSponsorAddress,
      sponsorRegistryAddress: params.config.sponsorRegistryAddress,
      entries: [],
      balances: []
    });
    return {
      caseId: "5B",
      status: "BLOCKED",
      anomalyHalted: true,
      anomalyReason: "Account B quota is already 0 before starting 5B; halting to preserve Account B control.",
      steps: [],
      evidence: ev,
      accountBQuotaPreservedBeforeStart: false,
      accountBQuotaBeforeWei: beforeB.quotaWei,
      accountBQuotaAfterWei: afterB.quotaWei
    };
  }

  const stepSpecs: Array<{
    stepId: string;
    label: string;
    kind: "SPONSORED_A" | "DIRECT_SELF_PAID" | "REJECTED_C" | "REVERTED_A";
    signer: LocalSecp256k1Signer;
    to: Address;
    data: Hex;
    txType: "0x53" | "0x02";
  }> = [
    {
      stepId: "5B-step1-sponsored-a",
      label: "authorized_sponsored_a",
      kind: "SPONSORED_A",
      signer: signerA,
      to: target,
      data: "0x11111111",
      txType: "0x53"
    },
    {
      stepId: "5B-step2-direct-willpay",
      label: "direct_self_paid_willpay",
      kind: "DIRECT_SELF_PAID",
      signer: signerA,
      to: params.config.challengeSponsorAddress,
      data: "0x1e0cf3790000000000000000000000000000000000000000000000000000000000000000",
      txType: "0x02"
    },
    {
      stepId: "5B-step3-rejected-c",
      label: "rejected_sponsorship_c",
      kind: "REJECTED_C",
      signer: signerC,
      to: target,
      data: "0x22222222",
      txType: "0x53"
    },
    {
      stepId: "5B-step4-reverted-a",
      label: "reverted_app_op_a",
      kind: "REVERTED_A",
      signer: signerA,
      to: target,
      data: "0xdeadbeef",
      txType: "0x53"
    }
  ];

  const records: BoundaryCase5BStepRecord[] = [];
  let anomalyHalted = false;
  let anomalyReason: string | undefined;

  const initialBalA = await getBalance(params.transport, signerA.address, "latest");
  const initialBalC = await getBalance(params.transport, signerC.address, "latest");
  const initialSponsorLocked = (
    await readSponsorRegistryAccount(
      params.transport,
      params.config.sponsorRegistryAddress,
      params.config.challengeSponsorAddress
    )
  ).lockedBalanceWei;

  for (const spec of stepSpecs) {
    const [balBefore, regBefore, nonce] = await Promise.all([
      getBalance(params.transport, spec.signer.address, "latest"),
      readSponsorRegistryAccount(
        params.transport,
        params.config.sponsorRegistryAddress,
        params.config.challengeSponsorAddress
      ),
      getTransactionCount(params.transport, spec.signer.address, "latest")
    ]);

    let rawTx: Hex;
    let txHash: Hex;

    if (spec.txType === "0x53") {
      const req = buildSponsoredTransactionRequest({
        chainId: params.config.chainId,
        nonce,
        maxPriorityFeePerGas: 1_000_000_000n,
        maxFeePerGas: 2_000_000_000n,
        gasLimit: 250_000n,
        to: spec.to,
        value: 0n,
        data: spec.data,
        payer: params.config.challengeSponsorAddress,
        payerData: "0x"
      });
      const signed = await signSponsoredTransaction(req, spec.signer);
      rawTx = signed.rawTx;
      txHash = signed.txHash;
    } else {
      // Direct non-0x53 self-paid transaction simulation/call representation
      const { serializeTransaction } = await import("viem");
      const unsignedDirect = {
        chainId: Number(params.config.chainId),
        nonce: Number(nonce),
        maxPriorityFeePerGas: 1_000_000_000n,
        maxFeePerGas: 2_000_000_000n,
        gas: 250_000n,
        to: spec.to,
        value: 0n,
        data: spec.data,
        type: "eip1559" as const
      };
      const digest = keccak256(serializeTransaction(unsignedDirect));
      const sig = await spec.signer.signDigest(digest);
      rawTx = serializeTransaction(unsignedDirect, {
        r: `0x${sig.r.toString(16).padStart(64, "0")}` as Hex,
        s: `0x${sig.s.toString(16).padStart(64, "0")}` as Hex,
        yParity: sig.yParity
      });
      txHash = keccak256(rawTx);
    }

    const { submission, receipt, rpcTx } = await submitAndPersistSingleTx({
      stepId: spec.stepId,
      caseId: "5B",
      transport: params.transport,
      config: params.config,
      manifest: params.manifest,
      store: params.store,
      rawTx,
      expectedTxHash: txHash,
      sender: spec.signer.address,
      nonce,
      pollOptions: params.pollOptions,
      receiptSink: params.receiptSink
    });

    const [balAfter, regAfter] = await Promise.all([
      getBalance(params.transport, spec.signer.address, "latest"),
      readSponsorRegistryAccount(
        params.transport,
        params.config.sponsorRegistryAddress,
        params.config.challengeSponsorAddress
      )
    ]);

    const attribution = await analyzeTransactionFeeAttribution({
      rawTx: spec.txType === "0x53" ? rawTx : undefined,
      rpcTx:
        rpcTx ??
        ({
          hash: txHash,
          type: spec.txType,
          nonce,
          from: spec.signer.address,
          to: spec.to,
          value: 0n,
          input: spec.data,
          gas: 250_000n,
          maxFeePerGas: 2_000_000_000n
        } satisfies NormalizedRpcTransaction),
      receipt,
      submissionOutcome: submission,
      sponsorAddress: params.config.challengeSponsorAddress,
      txTypeLabel: spec.txType,
      balances: {
        blockNumber: receipt?.blockNumber,
        senderBalanceBeforeWei: balBefore,
        senderBalanceAfterWei: balAfter,
        sponsorLockedBeforeWei: regBefore.lockedBalanceWei,
        sponsorLockedAfterWei: regAfter.lockedBalanceWei
      }
    });

    if (params.manifest.steps[spec.stepId]) {
      params.manifest.steps[spec.stepId].attributionCategory = attribution.category;
    }

    records.push({
      stepId: spec.stepId,
      label: spec.label,
      txHash: receipt ? receipt.txHash : null,
      explorerUrl: receipt ? makeExplorerTxUrl(params.config.explorerUrl, receipt.txHash) : null,
      receiptStatus: receipt ? receipt.status : "NOT_INCLUDED",
      txType: attribution.txType,
      authenticatedSender: spec.signer.address,
      requestedPayer: spec.txType === "0x53" ? params.config.challengeSponsorAddress : undefined,
      blockNumber: receipt?.blockNumber,
      transactionIndex: receipt?.transactionIndex,
      gasLimit: attribution.gasLimit,
      gasUsed: attribution.gasUsed,
      effectiveGasPriceWei: attribution.effectiveGasPriceWei,
      actualFeeWei: attribution.actualTransactionFeeWei,
      submission,
      attribution
    });

    if (submission.status === "AMBIGUOUS_SUBMISSION") {
      anomalyHalted = true;
      anomalyReason = `Step ${spec.stepId} returned AMBIGUOUS_SUBMISSION; halting execution.`;
      break;
    }
    if (spec.kind === "SPONSORED_A" && attribution.category === "SENDER_PAID_FALLBACK") {
      anomalyHalted = true;
      anomalyReason = `Legitimate Account A sponsored tx fell back to sender payment; halting 5B.`;
      break;
    }
  }

  const [finalBalA, finalBalC, finalReg, afterB] = await Promise.all([
    getBalance(params.transport, signerA.address, "latest"),
    getBalance(params.transport, signerC.address, "latest"),
    readSponsorRegistryAccount(
      params.transport,
      params.config.sponsorRegistryAddress,
      params.config.challengeSponsorAddress
    ),
    readSponsorAndAccountQuota(params.transport, params.config, addrB)
  ]);

  if (afterB.quotaWei < beforeB.quotaWei) {
    anomalyHalted = true;
    anomalyReason = `Account B quota dropped during 5B (${beforeB.quotaWei.toString()} -> ${afterB.quotaWei.toString()})!`;
  }

  const evidence = buildChallenge5BEvidence({
    status: anomalyHalted ? "FAILED" : params.statusLabel ?? "ATLANTIC CONFIRMED",
    sponsorAddress: params.config.challengeSponsorAddress,
    sponsorRegistryAddress: params.config.sponsorRegistryAddress,
    entries: records.map((r) => ({
      label: r.label,
      txHash: r.txHash ?? undefined,
      blockNumber: r.blockNumber,
      transactionIndex: r.transactionIndex,
      submission: r.submission,
      attribution: r.attribution
    })),
    balances: [
      { accountLabel: "A", address: signerA.address, balanceBeforeWei: initialBalA, balanceAfterWei: finalBalA },
      { accountLabel: "C", address: signerC.address, balanceBeforeWei: initialBalC, balanceAfterWei: finalBalC },
      {
        accountLabel: "SPONSOR",
        address: params.config.challengeSponsorAddress,
        balanceBeforeWei: initialSponsorLocked,
        balanceAfterWei: finalReg.lockedBalanceWei
      }
    ]
  });

  const finalStatus: EvidenceVerificationStatus = anomalyHalted
    ? "FAILED"
    : records.some((r) => r.attribution.category === "INCONCLUSIVE" && r.receiptStatus !== "NOT_INCLUDED")
      ? "BLOCKED"
      : params.statusLabel ?? "ATLANTIC CONFIRMED";

  params.manifest.cases["5B"] = {
    caseId: "5B",
    status: anomalyHalted ? "FAILED" : finalStatus === "SIMULATED" ? "SIMULATED" : "COMPLETED",
    updatedAt: new Date().toISOString(),
    summary: `5B executed ${records.length} steps; anomalyHalted=${anomalyHalted}`
  };
  await params.store.save(params.manifest);

  return {
    caseId: "5B",
    status: finalStatus,
    anomalyHalted,
    anomalyReason,
    steps: records,
    evidence,
    accountBQuotaPreservedBeforeStart,
    accountBQuotaBeforeWei: beforeB.quotaWei,
    accountBQuotaAfterWei: afterB.quotaWei
  };
}

export async function runCaseAccountBControl(params: {
  transport: JsonRpcTransport;
  config: BoundaryEnvConfig;
  manifest: BoundaryManifest;
  store: BoundaryManifestStore;
  receiptSink?: ReceiptArtifactSink;
  pollOptions?: PollReceiptOptions;
  statusLabel?: EvidenceVerificationStatus;
}): Promise<BoundaryCaseBControlResult> {
  const signerB = params.config.accountB.signer;
  if (!signerB) {
    throw new Error("Account B control requires ACCOUNT_B_PRIVATE_KEY");
  }
  const target = params.config.challengeTargetContract ?? params.config.lighthouse.walletAddress ?? signerB.address;
  const [beforeB, nonceB] = await Promise.all([
    readSponsorAndAccountQuota(params.transport, params.config, signerB.address),
    getTransactionCount(params.transport, signerB.address, "latest")
  ]);

  const req = buildSponsoredTransactionRequest({
    chainId: params.config.chainId,
    nonce: nonceB,
    maxPriorityFeePerGas: 1_000_000_000n,
    maxFeePerGas: 2_000_000_000n,
    gasLimit: 250_000n,
    to: target,
    value: 0n,
    data: "0xb000b000",
    payer: params.config.challengeSponsorAddress,
    payerData: "0x"
  });

  const signed = await signSponsoredTransaction(req, signerB);
  const { submission, receipt, rpcTx } = await submitAndPersistSingleTx({
    stepId: "B-control",
    caseId: "B",
    transport: params.transport,
    config: params.config,
    manifest: params.manifest,
    store: params.store,
    rawTx: signed.rawTx,
    expectedTxHash: signed.txHash,
    sender: signerB.address,
    nonce: nonceB,
    pollOptions: params.pollOptions,
    receiptSink: params.receiptSink
  });

  const afterB = await readSponsorAndAccountQuota(params.transport, params.config, signerB.address);
  const attribution = await analyzeTransactionFeeAttribution({
    rawTx: signed.rawTx,
    rpcTx,
    receipt,
    submissionOutcome: submission,
    sponsorAddress: params.config.challengeSponsorAddress,
    balances: {
      blockNumber: receipt?.blockNumber,
      senderBalanceBeforeWei: beforeB.balanceWei,
      senderBalanceAfterWei: afterB.balanceWei,
      sponsorLockedBeforeWei: beforeB.sponsorLockedWei,
      sponsorLockedAfterWei: afterB.sponsorLockedWei
    }
  });

  if (params.manifest.steps["B-control"]) {
    params.manifest.steps["B-control"].attributionCategory = attribution.category;
  }

  const controlPassed =
    receipt !== null &&
    receipt.succeeded &&
    attribution.category === "SPONSORED_SUCCESS" &&
    attribution.actualPayer === "SPONSOR";

  const status: EvidenceVerificationStatus = controlPassed
    ? params.statusLabel ?? "ATLANTIC CONFIRMED"
    : "FAILED";

  params.manifest.cases["B"] = {
    caseId: "B",
    status: controlPassed ? (status === "SIMULATED" ? "SIMULATED" : "COMPLETED") : "FAILED",
    updatedAt: new Date().toISOString(),
    summary: `B-control passed=${controlPassed}, category=${attribution.category}`
  };
  await params.store.save(params.manifest);

  return {
    caseId: "B",
    status,
    txHash: receipt ? receipt.txHash : null,
    explorerUrl: receipt ? makeExplorerTxUrl(params.config.explorerUrl, receipt.txHash) : null,
    accountB: signerB.address,
    quotaBeforeWei: beforeB.quotaWei,
    quotaAfterWei: afterB.quotaWei,
    balanceBeforeWei: beforeB.balanceWei,
    balanceAfterWei: afterB.balanceWei,
    sponsorLockedBeforeWei: beforeB.sponsorLockedWei,
    sponsorLockedAfterWei: afterB.sponsorLockedWei,
    receiptStatus: receipt ? receipt.status : "NOT_INCLUDED",
    attribution,
    controlPassed,
    notes: controlPassed
      ? ["Account B remained independently eligible and executed sponsored tx cleanly."]
      : [
          `Account B control failed or inconclusive: submission=${submission.status}, attribution=${attribution.category}`
        ]
  };
}

export async function runCase5C(params: {
  transport: JsonRpcTransport;
  config: BoundaryEnvConfig;
  manifest: BoundaryManifest;
  store: BoundaryManifestStore;
  receiptSink?: ReceiptArtifactSink;
  pollOptions?: PollReceiptOptions;
  statusLabel?: EvidenceVerificationStatus;
}): Promise<BoundaryCase5CResult> {
  const signer1 = params.config.concurrency.account1.signer;
  const signer2 = params.config.concurrency.account2.signer;
  const poolSponsor = params.config.concurrency.sponsorAddress ?? params.config.challengeSponsorAddress;
  const poolId = params.config.concurrency.poolId ?? ZERO_BYTES32;

  if (!signer1 || !signer2) {
    return {
      caseId: "5C",
      status: "BLOCKED",
      poolId,
      remainingSlotsBefore: 0,
      sameBlockIncluded: false,
      sameBlockConcurrencyDemonstrated: false,
      txHashes: [],
      notes: [
        "Bonus 5C requires CONCURRENCY_ACCOUNT_1_PRIVATE_KEY and CONCURRENCY_ACCOUNT_2_PRIVATE_KEY."
      ]
    };
  }

  let remainingSlotsBefore = 1;
  if (poolId !== ZERO_BYTES32) {
    try {
      const data = encodeFunctionData({
        abi: LIGHTHOUSE_SPONSOR_ABI,
        functionName: "getPool",
        args: [poolId]
      });
      const raw = await params.transport.request<Hex>("eth_call", [{ to: poolSponsor, data }, "latest"]);
      if (raw && raw !== "0x") {
        const poolView = (await readLighthousePolicyAndPool(params.transport, poolSponsor, poolId)).pool;
        if (poolView) {
          remainingSlotsBefore = poolView.remainingSlots;
        }
      }
    } catch {
      // Official micro-pool may use external contract; preserve explicit slot count check below
    }
  }

  if (remainingSlotsBefore !== 1) {
    return {
      caseId: "5C",
      status: "BLOCKED",
      poolId,
      remainingSlotsBefore,
      sameBlockIncluded: false,
      sameBlockConcurrencyDemonstrated: false,
      txHashes: [],
      notes: [
        `5C requires exactly 1 remaining slot in concurrency pool; observed ${remainingSlotsBefore}. Refusing to consume pool.`
      ]
    };
  }

  const target = params.config.challengeTargetContract ?? params.config.lighthouse.walletAddress ?? signer1.address;
  const [nonce1, nonce2, bal1Before, bal2Before, regBefore] = await Promise.all([
    getTransactionCount(params.transport, signer1.address, "latest"),
    getTransactionCount(params.transport, signer2.address, "latest"),
    getBalance(params.transport, signer1.address, "latest"),
    getBalance(params.transport, signer2.address, "latest"),
    readSponsorRegistryAccount(params.transport, params.config.sponsorRegistryAddress, poolSponsor)
  ]);

  const signed1 = await signSponsoredTransaction(
    buildSponsoredTransactionRequest({
      chainId: params.config.chainId,
      nonce: nonce1,
      maxPriorityFeePerGas: 1_000_000_000n,
      maxFeePerGas: 2_000_000_000n,
      gasLimit: 250_000n,
      to: target,
      value: 0n,
      data: "0x5c015c01",
      payer: poolSponsor,
      payerData: "0x"
    }),
    signer1
  );

  const signed2 = await signSponsoredTransaction(
    buildSponsoredTransactionRequest({
      chainId: params.config.chainId,
      nonce: nonce2,
      maxPriorityFeePerGas: 1_000_000_000n,
      maxFeePerGas: 2_000_000_000n,
      gasLimit: 250_000n,
      to: target,
      value: 0n,
      data: "0x5c025c02",
      payer: poolSponsor,
      payerData: "0x"
    }),
    signer2
  );

  // Persist both pending hashes BEFORE concurrent single-attempt broadcast
  params.manifest.steps["5C-race-1"] = {
    stepId: "5C-race-1",
    caseId: "5C",
    sender: signer1.address,
    nonce: nonce1.toString(),
    txHash: signed1.txHash,
    explorerUrl: makeExplorerTxUrl(params.config.explorerUrl, signed1.txHash),
    status: "IN_PROGRESS",
    updatedAt: new Date().toISOString()
  };
  params.manifest.steps["5C-race-2"] = {
    stepId: "5C-race-2",
    caseId: "5C",
    sender: signer2.address,
    nonce: nonce2.toString(),
    txHash: signed2.txHash,
    explorerUrl: makeExplorerTxUrl(params.config.explorerUrl, signed2.txHash),
    status: "IN_PROGRESS",
    updatedAt: new Date().toISOString()
  };
  await params.store.save(params.manifest);

  const [sub1, sub2] = await Promise.all([
    submitRawSponsoredTransaction(params.transport, signed1.rawTx, signed1.txHash),
    submitRawSponsoredTransaction(params.transport, signed2.rawTx, signed2.txHash)
  ]);

  const poll1 =
    sub1.status === "BROADCASTED"
      ? await pollTransactionReceipt(params.transport, sub1.txHash, {
          ...(params.pollOptions ?? {}),
          sender: signer1.address,
          submittedNonce: nonce1
        })
      : null;
  const poll2 =
    sub2.status === "BROADCASTED"
      ? await pollTransactionReceipt(params.transport, sub2.txHash, {
          ...(params.pollOptions ?? {}),
          sender: signer2.address,
          submittedNonce: nonce2
        })
      : null;

  const receipt1 =
    poll1 && (poll1.status === "CONFIRMED_SUCCESS" || poll1.status === "CONFIRMED_REVERT")
      ? poll1.receipt
      : null;
  const receipt2 =
    poll2 && (poll2.status === "CONFIRMED_SUCCESS" || poll2.status === "CONFIRMED_REVERT")
      ? poll2.receipt
      : null;

  const confirmedItems: Array<{ label: string; receipt: NormalizedTransactionReceipt }> = [];
  if (receipt1) confirmedItems.push({ label: "competing_tx_1", receipt: receipt1 });
  if (receipt2) confirmedItems.push({ label: "competing_tx_2", receipt: receipt2 });

  const [bal1After, bal2After, regAfter] = await Promise.all([
    getBalance(params.transport, signer1.address, "latest"),
    getBalance(params.transport, signer2.address, "latest"),
    readSponsorRegistryAccount(params.transport, params.config.sponsorRegistryAddress, poolSponsor)
  ]);

  const attributions = new Map<Hex, FeeAttributionReport>();
  const rpcTx1 = receipt1 ? await getTransactionByHash(params.transport, receipt1.txHash) : null;
  const rpcTx2 = receipt2 ? await getTransactionByHash(params.transport, receipt2.txHash) : null;

  const sameBlockIncluded =
    receipt1 !== null && receipt2 !== null && receipt1.blockNumber === receipt2.blockNumber;

  if (receipt1) {
    const attr1 = await analyzeTransactionFeeAttribution({
      rawTx: signed1.rawTx,
      rpcTx: rpcTx1,
      receipt: receipt1,
      submissionOutcome: sub1,
      sponsorAddress: poolSponsor,
      balances: {
        senderBalanceBeforeWei: bal1Before,
        senderBalanceAfterWei: bal1After,
        sponsorLockedBeforeWei: regBefore.lockedBalanceWei,
        sponsorLockedAfterWei: regAfter.lockedBalanceWei,
        sameBlockSponsorTxHashes: sameBlockIncluded && receipt2 ? [receipt2.txHash] : undefined
      }
    });
    attributions.set(receipt1.txHash, attr1);
    if (params.receiptSink) {
      params.manifest.steps["5C-race-1"].receiptPath = await params.receiptSink(receipt1.txHash, {
        receipt: receipt1,
        tx: rpcTx1
      });
    }
    params.manifest.steps["5C-race-1"].status = receipt1.succeeded
      ? "CONFIRMED_SUCCESS"
      : "CONFIRMED_REVERT";
  } else {
    params.manifest.steps["5C-race-1"].status =
      sub1.status === "RPC_REJECTED" ? "RPC_REJECTED" : "AMBIGUOUS";
  }

  if (receipt2) {
    const attr2 = await analyzeTransactionFeeAttribution({
      rawTx: signed2.rawTx,
      rpcTx: rpcTx2,
      receipt: receipt2,
      submissionOutcome: sub2,
      sponsorAddress: poolSponsor,
      balances: {
        senderBalanceBeforeWei: bal2Before,
        senderBalanceAfterWei: bal2After,
        sponsorLockedBeforeWei: regBefore.lockedBalanceWei,
        sponsorLockedAfterWei: regAfter.lockedBalanceWei,
        sameBlockSponsorTxHashes: sameBlockIncluded && receipt1 ? [receipt1.txHash] : undefined
      }
    });
    attributions.set(receipt2.txHash, attr2);
    if (params.receiptSink) {
      params.manifest.steps["5C-race-2"].receiptPath = await params.receiptSink(receipt2.txHash, {
        receipt: receipt2,
        tx: rpcTx2
      });
    }
    params.manifest.steps["5C-race-2"].status = receipt2.succeeded
      ? "CONFIRMED_SUCCESS"
      : "CONFIRMED_REVERT";
  } else {
    params.manifest.steps["5C-race-2"].status =
      sub2.status === "RPC_REJECTED" ? "RPC_REJECTED" : "AMBIGUOUS";
  }

  // Fallback verified settlement attribution using receipt ordering & gasUsed when same-block vault delta covers exactly 1 winning tx
  if (sameBlockIncluded && receipt1 && receipt2) {
    const ordered = orderConfirmedReceipts(confirmedItems);
    const fee1 = receipt1.gasUsed * receipt1.effectiveGasPrice;
    const fee2 = receipt2.gasUsed * receipt2.effectiveGasPrice;
    const vaultDelta = regBefore.lockedBalanceWei - regAfter.lockedBalanceWei;
    const winnerHash = ordered[0].txHash;
    const loserHash = ordered[1].txHash;
    const expectedWinnerFee = winnerHash === receipt1.txHash ? fee1 : fee2;
    if (vaultDelta === expectedWinnerFee) {
      const winnerAttr = attributions.get(winnerHash);
      if (winnerAttr) {
        winnerAttr.category = "SPONSORED_SUCCESS";
        winnerAttr.actualPayer = "SPONSOR";
      }
      const loserAttr = attributions.get(loserHash);
      if (loserAttr) {
        loserAttr.category = "SENDER_PAID_FALLBACK";
        loserAttr.actualPayer = "SENDER";
      }
    }
  }

  const evidence = buildChallenge5CEvidence({
    status: sameBlockIncluded ? params.statusLabel ?? "ATLANTIC CONFIRMED" : "BLOCKED",
    poolId,
    poolMaxSlots: 1,
    confirmedItems,
    attributions
  });

  const notes: string[] = [];
  if (!sameBlockIncluded) {
    notes.push(
      "Transactions were not both mined in the same block; same-block concurrency was NOT demonstrated. Do not consume additional pool slots to retry."
    );
  } else {
    notes.push(
      `Ordered by (blockNumber, transactionIndex): winner=${evidence.winningTxHashes[0] ?? "none"}, invariantPreserved=${evidence.slotInvariantPreserved}`
    );
  }

  const status: EvidenceVerificationStatus = !evidence.slotInvariantPreserved
    ? "FAILED"
    : sameBlockIncluded
      ? params.statusLabel ?? "ATLANTIC CONFIRMED"
      : "BLOCKED";

  params.manifest.cases["5C"] = {
    caseId: "5C",
    status: status === "SIMULATED" ? "SIMULATED" : sameBlockIncluded ? "COMPLETED" : "BLOCKED",
    updatedAt: new Date().toISOString(),
    summary: `5C sameBlockIncluded=${sameBlockIncluded}, invariant=${evidence.slotInvariantPreserved}`
  };
  await params.store.save(params.manifest);

  return {
    caseId: "5C",
    status,
    poolId,
    remainingSlotsBefore,
    sameBlockIncluded,
    sameBlockConcurrencyDemonstrated: sameBlockIncluded && evidence.slotInvariantPreserved,
    evidence,
    txHashes: [receipt1 ? receipt1.txHash : null, receipt2 ? receipt2.txHash : null],
    notes
  };
}

export function renderPart06SummaryMarkdown(result: Partial<BoundarySuiteResult>): string {
  const lines: string[] = [
    "# Part 06 Mandatory Boundary Verification Summary",
    "",
    `- **Mode:** \`${result.mode ?? "CHECK"}\``,
    `- **Provenance:** \`${result.provenance ?? "ON_CHAIN_READ_ONLY_CHECK"}\``,
    `- **Overall Status:** \`${result.status ?? "BLOCKED"}\``
  ];

  if (result.blockedReason) {
    lines.push(`- **Blocked Reason:** ${result.blockedReason}`);
  }

  if (result.prerequisites) {
    lines.push("", "## Prerequisites", "");
    lines.push("| Check | Status | Detail |");
    lines.push("|---|---|---|");
    for (const item of result.prerequisites.items) {
      lines.push(`| ${item.title} | \`${item.status}\` | ${item.detail.replace(/\|/g, "\\|")} |`);
    }
    if (result.prerequisites.missingPrerequisites.length > 0) {
      lines.push("", "### Missing Prerequisites", "");
      for (const m of result.prerequisites.missingPrerequisites) {
        lines.push(`- ${m}`);
      }
    }
  }

  if (result.plan) {
    lines.push("", "## Expected Quota Consumption Plan", "");
    lines.push(
      `- Total Account A quota cost: \`${result.plan.totalExpectedAccountAQuotaCost}\` | Account B quota cost: \`${result.plan.totalExpectedAccountBQuotaCost}\` | Concurrency micro-pool slots: \`${result.plan.totalExpectedConcurrencyPoolSlotCost}\``
    );
  }

  if (result.case5A) {
    lines.push("", "## Case 5A — Identity & Call Isolation", "");
    lines.push(`- Status: \`${result.case5A.status}\``);
    lines.push(`- Isolation verified: \`${result.case5A.evidence.isolationVerified}\``);
    lines.push(
      `- Tx hash: ${result.case5A.txHash ? `[${result.case5A.txHash}](${result.case5A.explorerUrl})` : "`null`"}`
    );
  }

  if (result.case5B) {
    lines.push("", "## Case 5B — Fee Attribution & Quota Accounting", "");
    lines.push(`- Status: \`${result.case5B.status}\` | Steps: ${result.case5B.steps.length}`);
    for (const step of result.case5B.steps) {
      lines.push(
        `- \`${step.stepId}\`: category=\`${step.attribution.category}\`, actualPayer=\`${step.attribution.actualPayer}\`, status=\`${step.receiptStatus}\`, tx=${step.txHash ? `[${step.txHash}](${step.explorerUrl})` : "`null`"}`
      );
    }
  }

  if (result.caseBControl) {
    lines.push("", "## Account B — Independent Control", "");
    lines.push(
      `- Status: \`${result.caseBControl.status}\` | Control passed: \`${result.caseBControl.controlPassed}\``
    );
    lines.push(
      `- Tx hash: ${result.caseBControl.txHash ? `[${result.caseBControl.txHash}](${result.caseBControl.explorerUrl})` : "`null`"}`
    );
  }

  if (result.case5C) {
    lines.push("", "## Bonus Case 5C — Concurrency", "");
    lines.push(
      `- Status: \`${result.case5C.status}\` | Same-block concurrency demonstrated: \`${result.case5C.sameBlockConcurrencyDemonstrated}\``
    );
  }

  return `${lines.join("\n")}\n`;
}

export const SYNTHETIC_DRY_RUN_ACCOUNTS = {
  accountAPk: "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80" as Hex,
  accountBPk: "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as Hex,
  accountCPk: "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a" as Hex,
  concurrency1Pk: "0x7c852118294e51e653712a81e05800f419141751be58f605c371e15141b007a6" as Hex,
  concurrency2Pk: "0x47e179ec197488593b187f80a00eb0da91f1b9d0b13f8733639f19c30a34926a" as Hex
};

export interface SyntheticMockOptions {
  accountA: Address;
  accountB: Address;
  accountC: Address;
  concurrency1: Address;
  concurrency2: Address;
  sponsorAddress: Address;
  sponsorRegistryAddress: Address;
  targetContract: Address;
  forceDifferentBlocks5C?: boolean;
  reject5AViaRpc?: boolean;
  dropReceipts?: boolean;
}

export function createSyntheticBoundaryMockRpc(opts: SyntheticMockOptions): JsonRpcTransport {
  let blockNumber = 34_800_000n;
  let txIndexInBlock = 0;

  const balances = new Map<string, bigint>([
    [opts.accountA.toLowerCase(), 10_000_000_000_000_000_000n],
    [opts.accountB.toLowerCase(), 10_000_000_000_000_000_000n],
    [opts.accountC.toLowerCase(), 10_000_000_000_000_000_000n],
    [opts.concurrency1.toLowerCase(), 10_000_000_000_000_000_000n],
    [opts.concurrency2.toLowerCase(), 10_000_000_000_000_000_000n]
  ]);
  const nonces = new Map<string, bigint>();
  const allowances = new Map<string, bigint>([
    [opts.accountA.toLowerCase(), 100_000_000_000_000_000n],
    [opts.accountB.toLowerCase(), 100_000_000_000_000_000n],
    [opts.accountC.toLowerCase(), 0n]
  ]);
  let sponsorLockedWei = 500_000_000_000_000_000_000n;
  let poolRemainingSlots = 1;
  let count5CTxs = 0;

  const txs = new Map<string, RawRpcTransaction>();
  const receipts = new Map<string, RawRpcReceipt>();
  const COMBINED_MOCK_ABI = [
    ...SPONSOR_REGISTRY_ABI,
    ...OFFICIAL_CHALLENGE_SPONSOR_ABI,
    ...LIGHTHOUSE_SPONSOR_ABI
  ] as const;

  const makeAuthLog = (agent: Address, wallet: Address, reservedWei: bigint) => {
    const grantId = `0x${"ab".repeat(32)}` as Hex;
    const poolId = `0x${"00".repeat(32)}` as Hex;
    return {
      address: opts.sponsorAddress,
      topics: encodeEventTopics({
        abi: LIGHTHOUSE_SPONSOR_ABI,
        eventName: "SponsorshipAuthorized",
        args: { grantId, wallet, agent }
      }) as Hex[],
      data: encodeAbiParameters(
        [
          { type: "uint64" },
          { type: "uint64" },
          { type: "uint256" },
          { type: "uint256" },
          { type: "uint32" },
          { type: "uint256" },
          { type: "bytes32" }
        ],
        [0n, 250_000n, 2_000_000_000n, reservedWei, 1, reservedWei, poolId]
      )
    };
  };

  const makeRejLog = (caller: Address, claimed: Address, reason: string) => ({
    address: opts.sponsorAddress,
    topics: encodeEventTopics({
      abi: LIGHTHOUSE_SPONSOR_ABI,
      eventName: "SponsorshipRejected",
      args: { caller, claimedSender: claimed }
    }) as Hex[],
    data: encodeAbiParameters([{ type: "uint64" }, { type: "bytes32" }], [
      0n,
      stringToHex(reason, { size: 32 })
    ])
  });

  return {
    endpoint: "http://synthetic-dry-run-rpc",
    async request<T = unknown>(method: string, params: unknown[] = []): Promise<T> {
      if (method === "eth_chainId") return "0xa8231" as T;
      if (method === "eth_blockNumber") return `0x${blockNumber.toString(16)}` as T;
      if (method === "eth_getCode") return "0x6080604052" as T;
      if (method === "eth_getBalance") {
        const addr = getAddress(params[0] as string).toLowerCase();
        return `0x${(balances.get(addr) ?? 0n).toString(16)}` as T;
      }
      if (method === "eth_getTransactionCount") {
        const addr = getAddress(params[0] as string).toLowerCase();
        return `0x${(nonces.get(addr) ?? 0n).toString(16)}` as T;
      }
      if (method === "eth_getTransactionByHash") {
        const h = (params[0] as string).toLowerCase();
        return (txs.get(h) ?? null) as T;
      }
      if (method === "eth_getTransactionReceipt") {
        if (opts.dropReceipts) return null as T;
        const h = (params[0] as string).toLowerCase();
        return (receipts.get(h) ?? null) as T;
      }
      if (method === "eth_call") {
        const callObj = params[0] as { data: Hex };
        const decoded = decodeFunctionData({ abi: COMBINED_MOCK_ABI, data: callObj.data });
        const enc = (fn: string, val: unknown) =>
          encodeFunctionResult({
            abi: COMBINED_MOCK_ABI,
            functionName: fn as never,
            result: val as never
          }) as T;

        switch (decoded.functionName) {
          case "paused":
            return enc("paused", false);
          case "cfg":
            return enc("cfg", opts.sponsorRegistryAddress);
          case "lockedBalanceOf":
            return enc("lockedBalanceOf", sponsorLockedWei);
          case "withdrawalOf":
            return enc("withdrawalOf", [0n, 0n]);
          case "lockedBalance":
            return enc("lockedBalance", sponsorLockedWei);
          case "periodSeconds":
            return enc("periodSeconds", 86_400n);
          case "allowanceOf": {
            const addr = getAddress((decoded.args as [Address])[0]).toLowerCase();
            return enc("allowanceOf", allowances.get(addr) ?? 0n);
          }
          case "getPool":
            return enc("getPool", {
              maxSlots: 1,
              usedSlots: poolRemainingSlots === 1 ? 0 : 1,
              active: poolRemainingSlots === 1
            });
        }
      }

      if (method === "eth_sendRawTransaction") {
        const raw = params[0] as Hex;
        const txHash = keccak256(raw);
        const gasPrice = 1_000_000_000n;
        const gasUsed = 85_000n;
        const actualFee = gasUsed * gasPrice;

        if (raw.startsWith("0x53")) {
          const decoded = decodeSponsoredTransaction(raw);
          const sender = await recoverSponsoredSender(decoded);
          const senderLower = sender.toLowerCase();

          if (senderLower === opts.accountC.toLowerCase() && opts.reject5AViaRpc) {
            throw new JsonRpcError(-32000, "sponsorship rejected: account C unauthorized");
          }

          if (
            senderLower !== opts.concurrency1.toLowerCase() &&
            senderLower !== opts.concurrency2.toLowerCase()
          ) {
            blockNumber += 1n;
            txIndexInBlock = 0;
          } else {
            count5CTxs++;
            if (count5CTxs === 1) {
              blockNumber += 1n;
              txIndexInBlock = 0;
            } else if (opts.forceDifferentBlocks5C) {
              blockNumber += 1n;
              txIndexInBlock = 0;
            } else {
              txIndexInBlock += 1;
            }
          }

          nonces.set(senderLower, decoded.nonce + 1n);

          const is5C =
            senderLower === opts.concurrency1.toLowerCase() ||
            senderLower === opts.concurrency2.toLowerCase();
          let sponsored = false;
          if (is5C) {
            if (poolRemainingSlots > 0) {
              poolRemainingSlots -= 1;
              sponsored = true;
            }
          } else {
            const allow = allowances.get(senderLower) ?? 0n;
            if (allow >= actualFee && senderLower !== opts.accountC.toLowerCase()) {
              allowances.set(senderLower, allow - actualFee);
              sponsored = true;
            }
          }

          if (sponsored) {
            sponsorLockedWei -= actualFee;
          } else {
            balances.set(senderLower, (balances.get(senderLower) ?? 0n) - actualFee);
          }

          const appReverted = decoded.data === "0xdeadbeef";
          const logs = sponsored
            ? [makeAuthLog(sender, opts.targetContract, decoded.gasLimit * decoded.maxFeePerGas)]
            : [makeRejLog(sender, opts.accountA, is5C ? "POOL_EXHAUSTED" : "UNAUTHORIZED")];

          txs.set(txHash.toLowerCase(), {
            hash: txHash,
            type: "0x53",
            nonce: `0x${decoded.nonce.toString(16)}`,
            from: sender,
            to: decoded.to,
            value: "0x0",
            input: decoded.data,
            gas: `0x${decoded.gasLimit.toString(16)}`,
            maxFeePerGas: `0x${decoded.maxFeePerGas.toString(16)}`,
            payer: decoded.payer,
            payerData: decoded.payerData,
            blockNumber: `0x${blockNumber.toString(16)}`,
            transactionIndex: `0x${txIndexInBlock.toString(16)}`
          });

          receipts.set(txHash.toLowerCase(), {
            transactionHash: txHash,
            blockNumber: `0x${blockNumber.toString(16)}`,
            transactionIndex: `0x${txIndexInBlock.toString(16)}`,
            status: appReverted || !sponsored ? "0x0" : "0x1",
            gasUsed: `0x${gasUsed.toString(16)}`,
            effectiveGasPrice: `0x${gasPrice.toString(16)}`,
            cumulativeGasUsed: `0x${gasUsed.toString(16)}`,
            from: sender,
            to: decoded.to,
            type: "0x53",
            logs
          });
          return txHash as T;
        }

        // Direct self-paid EIP-1559 transaction
        const { parseTransaction, recoverTransactionAddress } = await import("viem");
        const parsed = parseTransaction(raw as `0x02${string}`);
        const sender = await recoverTransactionAddress({ serializedTransaction: raw as `0x02${string}` });
        const senderLower = sender.toLowerCase();
        blockNumber += 1n;
        txIndexInBlock = 0;
        nonces.set(senderLower, (nonces.get(senderLower) ?? 0n) + 1n);
        balances.set(senderLower, (balances.get(senderLower) ?? 0n) - actualFee);
        // Consumes calling agent's own conservative policy allowance without vault debit
        const allow = allowances.get(senderLower) ?? 0n;
        if (allow >= actualFee) {
          allowances.set(senderLower, allow - actualFee);
        }

        txs.set(txHash.toLowerCase(), {
          hash: txHash,
          type: "0x2",
          nonce: `0x${BigInt(parsed.nonce ?? 0).toString(16)}`,
          from: sender,
          to: parsed.to ?? opts.sponsorAddress,
          value: "0x0",
          input: parsed.data ?? "0x1e0cf379",
          gas: `0x${(parsed.gas ?? 250_000n).toString(16)}`,
          maxFeePerGas: `0x${(parsed.maxFeePerGas ?? 2_000_000_000n).toString(16)}`,
          blockNumber: `0x${blockNumber.toString(16)}`,
          transactionIndex: "0x0"
        });

        receipts.set(txHash.toLowerCase(), {
          transactionHash: txHash,
          blockNumber: `0x${blockNumber.toString(16)}`,
          transactionIndex: "0x0",
          status: "0x1",
          gasUsed: `0x${gasUsed.toString(16)}`,
          effectiveGasPrice: `0x${gasPrice.toString(16)}`,
          cumulativeGasUsed: `0x${gasUsed.toString(16)}`,
          from: sender,
          to: parsed.to ?? opts.sponsorAddress,
          type: "0x2",
          logs: [makeAuthLog(sender, opts.targetContract, 250_000n * 2_000_000_000n)]
        });
        return txHash as T;
      }

      throw new Error(`Unsupported mock RPC method: ${method}`);
    }
  };
}

export async function executeBoundarySuite(
  options: BoundarySuiteOptions
): Promise<BoundarySuiteResult> {
  const cases: BoundaryCaseId[] = options.cases?.length ? options.cases : ["5A", "5B", "B"];
  const plan = buildBoundaryExecutionPlan(options.config, cases);

  if (options.mode === "CHECK") {
    const prerequisites = await checkBoundaryPrerequisites(options.transport, options.config, {
      authorizeLive: false,
      confirmQuotaPlan: false
    });
    const partial: BoundarySuiteResult = {
      mode: "CHECK",
      status: prerequisites.overallStatus,
      provenance: "ON_CHAIN_READ_ONLY_CHECK",
      prerequisites,
      plan,
      summaryMarkdown: ""
    };
    partial.summaryMarkdown = renderPart06SummaryMarkdown(partial);
    return partial;
  }

  if (options.mode === "DRY_RUN") {
    const synA = createLocalSecp256k1Signer(SYNTHETIC_DRY_RUN_ACCOUNTS.accountAPk);
    const synB = createLocalSecp256k1Signer(SYNTHETIC_DRY_RUN_ACCOUNTS.accountBPk);
    const synC = createLocalSecp256k1Signer(SYNTHETIC_DRY_RUN_ACCOUNTS.accountCPk);
    const synC1 = createLocalSecp256k1Signer(SYNTHETIC_DRY_RUN_ACCOUNTS.concurrency1Pk);
    const synC2 = createLocalSecp256k1Signer(SYNTHETIC_DRY_RUN_ACCOUNTS.concurrency2Pk);

    const dryConfig: BoundaryEnvConfig = {
      ...options.config,
      accountA: { label: "SYN_A", address: synA.address, signer: synA },
      accountB: { label: "SYN_B", address: synB.address, signer: synB },
      accountC: { label: "SYN_C", address: synC.address, signer: synC },
      challengeTargetContract:
        options.config.challengeTargetContract ?? "0x7777777777777777777777777777777777777777",
      concurrency: {
        poolId: `0x${"11".repeat(32)}` as Hex,
        sponsorAddress: options.config.challengeSponsorAddress,
        account1: { label: "SYN_C1", address: synC1.address, signer: synC1 },
        account2: { label: "SYN_C2", address: synC2.address, signer: synC2 }
      }
    };

    const mockRpc =
      options.fallbackDryRunTransport ??
      createSyntheticBoundaryMockRpc({
        accountA: synA.address,
        accountB: synB.address,
        accountC: synC.address,
        concurrency1: synC1.address,
        concurrency2: synC2.address,
        sponsorAddress: dryConfig.challengeSponsorAddress,
        sponsorRegistryAddress: dryConfig.sponsorRegistryAddress,
        targetContract: dryConfig.challengeTargetContract!
      });

    const prerequisites = await checkBoundaryPrerequisites(mockRpc, dryConfig, {
      authorizeLive: true,
      confirmQuotaPlan: true
    });
    const manifest = createEmptyManifest(dryConfig);
    const store = new InMemoryManifestStore(manifest);
    const fastPoll: PollReceiptOptions = { maxPolls: 2, pollIntervalMs: 1, sleepFn: async () => {} };

    const res: BoundarySuiteResult = {
      mode: "DRY_RUN",
      status: "SIMULATED",
      provenance: "SYNTHETIC_DRY_RUN",
      prerequisites,
      plan,
      manifest,
      summaryMarkdown: ""
    };

    if (cases.includes("5A")) {
      res.case5A = await runCase5A({
        transport: mockRpc,
        config: dryConfig,
        manifest,
        store,
        pollOptions: fastPoll,
        statusLabel: "SIMULATED"
      });
    }
    if (cases.includes("5B")) {
      res.case5B = await runCase5B({
        transport: mockRpc,
        config: dryConfig,
        manifest,
        store,
        pollOptions: fastPoll,
        statusLabel: "SIMULATED"
      });
    }
    if (cases.includes("B")) {
      res.caseBControl = await runCaseAccountBControl({
        transport: mockRpc,
        config: dryConfig,
        manifest,
        store,
        pollOptions: fastPoll,
        statusLabel: "SIMULATED"
      });
    }
    if (cases.includes("5C")) {
      res.case5C = await runCase5C({
        transport: mockRpc,
        config: dryConfig,
        manifest,
        store,
        pollOptions: fastPoll,
        statusLabel: "SIMULATED"
      });
    }
    res.manifest = await store.load();
    res.summaryMarkdown = renderPart06SummaryMarkdown(res);
    return res;
  }

  // EXECUTE mode
  const auth = options.authorization;
  const prerequisites = await checkBoundaryPrerequisites(options.transport, options.config, {
    authorizeLive: auth?.authorizeLive,
    confirmQuotaPlan: auth?.confirmQuotaPlan
  });

  const store = options.manifestStore ?? new InMemoryManifestStore(createEmptyManifest(options.config));
  const manifest = await store.load();

  if (!auth?.authorizeLive || !auth?.confirmQuotaPlan) {
    const blocked: BoundarySuiteResult = {
      mode: "EXECUTE",
      status: "BLOCKED",
      provenance: "BLOCKED_BEFORE_EXECUTION",
      prerequisites,
      plan,
      manifest,
      blockedReason:
        "Live execution blocked: explicit --authorize-live and --confirm-quota-plan authorization required.",
      summaryMarkdown: ""
    };
    blocked.summaryMarkdown = renderPart06SummaryMarkdown(blocked);
    return blocked;
  }

  if (!prerequisites.readyForOfficialLiveExecution && !cases.every((c) => c === "CUSTOM" || c === "5C")) {
    const blocked: BoundarySuiteResult = {
      mode: "EXECUTE",
      status: "BLOCKED",
      provenance: "BLOCKED_BEFORE_EXECUTION",
      prerequisites,
      plan,
      manifest,
      blockedReason: `Prerequisites not satisfied: ${prerequisites.missingPrerequisites.join("; ")}`,
      summaryMarkdown: ""
    };
    blocked.summaryMarkdown = renderPart06SummaryMarkdown(blocked);
    return blocked;
  }

  // Reconcile any interrupted / ambiguous in-flight transactions first before submitting anything new
  const reconciliation = await reconcilePendingManifestSteps(
    options.transport,
    manifest,
    store,
    options.receiptSink
  );
  if (reconciliation.hadUnresolvedPending) {
    const blocked: BoundarySuiteResult = {
      mode: "EXECUTE",
      status: "BLOCKED",
      provenance: "BLOCKED_BEFORE_EXECUTION",
      prerequisites,
      plan,
      manifest: await store.load(),
      blockedReason: reconciliation.unresolvedReason,
      summaryMarkdown: ""
    };
    blocked.summaryMarkdown = renderPart06SummaryMarkdown(blocked);
    return blocked;
  }

  // Prevent accidental duplicate execution of already completed cases
  for (const c of cases) {
    if (manifest.cases[c]?.status === "COMPLETED") {
      const blocked: BoundarySuiteResult = {
        mode: "EXECUTE",
        status: "BLOCKED",
        provenance: "BLOCKED_BEFORE_EXECUTION",
        prerequisites,
        plan,
        manifest,
        blockedReason: `Case ${c} is already marked COMPLETED in manifest; refusing duplicate execution to preserve quota.`,
        summaryMarkdown: ""
      };
      blocked.summaryMarkdown = renderPart06SummaryMarkdown(blocked);
      return blocked;
    }
  }

  const out: BoundarySuiteResult = {
    mode: "EXECUTE",
    status: "ATLANTIC CONFIRMED",
    provenance: "ATLANTIC_LIVE_EXECUTION",
    prerequisites,
    plan,
    manifest,
    summaryMarkdown: ""
  };

  if (cases.includes("5A")) {
    out.case5A = await runCase5A({
      transport: options.transport,
      config: options.config,
      manifest,
      store,
      receiptSink: options.receiptSink,
      pollOptions: options.pollOptions
    });
    if (out.case5A.status === "FAILED") {
      out.status = "FAILED";
      out.blockedReason = "Case 5A invariant check failed or submission ambiguous; halting.";
      out.manifest = await store.load();
      out.summaryMarkdown = renderPart06SummaryMarkdown(out);
      return out;
    }
  }

  if (cases.includes("5B")) {
    out.case5B = await runCase5B({
      transport: options.transport,
      config: options.config,
      manifest,
      store,
      receiptSink: options.receiptSink,
      pollOptions: options.pollOptions
    });
    if (out.case5B.anomalyHalted || out.case5B.status === "FAILED" || out.case5B.status === "BLOCKED") {
      out.status = out.case5B.status === "BLOCKED" ? "BLOCKED" : "FAILED";
      out.blockedReason = out.case5B.anomalyReason ?? "Case 5B halted due to anomaly or inconclusive state.";
      out.manifest = await store.load();
      out.summaryMarkdown = renderPart06SummaryMarkdown(out);
      return out;
    }
  }

  if (cases.includes("B")) {
    out.caseBControl = await runCaseAccountBControl({
      transport: options.transport,
      config: options.config,
      manifest,
      store,
      receiptSink: options.receiptSink,
      pollOptions: options.pollOptions
    });
    if (!out.caseBControl.controlPassed) {
      out.status = "FAILED";
      out.blockedReason = "Account B control transaction did not achieve verified sponsorship.";
    }
  }

  if (cases.includes("5C")) {
    out.case5C = await runCase5C({
      transport: options.transport,
      config: options.config,
      manifest,
      store,
      receiptSink: options.receiptSink,
      pollOptions: options.pollOptions
    });
  }

  if (cases.includes("CUSTOM")) {
    if (!prerequisites.readyForCustomSponsorLive || !options.customExecutionFn) {
      out.customResult = {
        status: "BLOCKED",
        note:
          "Custom LighthouseSponsor verification BLOCKED: independent DEPLOYER funding + WATER_LEVEL_W_WEI + LIGHTHOUSE_SPONSOR_ADDRESS required."
      };
    } else {
      const detail = await options.customExecutionFn({
        config: options.config,
        transport: options.transport
      });
      out.customResult = {
        status: "ATLANTIC CONFIRMED",
        note: "Custom LighthouseSponsor flow executed with independent deployer/dev account.",
        detail: redactForReport(detail)
      };
    }
  }

  out.manifest = await store.load();
  out.summaryMarkdown = renderPart06SummaryMarkdown(out);
  return out;
}

export { collectAndAnalyzeTransaction, serializeEvidenceReport };
