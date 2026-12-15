import {
  type Address,
  type Hex,
  decodeFunctionResult,
  encodeFunctionData,
  getAddress,
  hexToString,
  isHex,
  parseAbi
} from "viem";
import { PHAROS_ATLANTIC } from "./network.js";
import { type JsonRpcTransport, callReadOnly, getCode } from "./rpcTransport.js";

export type SponsorMode = "LIGHTHOUSE" | "OFFICIAL_CHALLENGE";

export const ZERO_BYTES32: Hex = `0x${"00".repeat(32)}`;

export const SPONSOR_REGISTRY_ABI = parseAbi([
  "function cfg() view returns (address)",
  "function paused() view returns (bool)",
  "function lockedBalanceOf(address sponsor) view returns (uint256)",
  "function withdrawalOf(address sponsor) view returns (uint256 amount, uint256 timestamp)"
]);

export const LIGHTHOUSE_SPONSOR_ABI = parseAbi([
  "function sponsorRegistry() view returns (address)",
  "function gasKeyRegistry() view returns (address)",
  "function walletFactory() view returns (address)",
  "function paused() view returns (bool)",
  "function maxAllowedGasPrice() view returns (uint256)",
  "function totalCommittedBudgetWei() view returns (uint256)",
  "function totalReservedGasWei() view returns (uint256)",
  "function uncommittedVaultBalance() view returns (uint256)",
  "function consumedGrantNonces(bytes32 grantId, uint64 txNonce) view returns (bool)",
  "function remainingGrantGasBudget(bytes32 grantId) view returns (uint256)",
  "function remainingGrantTxQuota(bytes32 grantId) view returns (uint32)",
  "function getPolicy(bytes32 grantId) view returns ((bool active, uint32 approvedAuthVersion, uint64 approvedMaxGasPerTx, uint32 txQuota, uint32 txUsed, uint256 gasBudgetWei, uint256 gasReservedWei, bytes32 poolId))",
  "function getPool(bytes32 poolId) view returns ((uint32 maxSlots, uint32 usedSlots, bool active))",
  "function preflightWillPay((uint256 chainId, address sender, uint64 nonce, uint64 gasLimit, uint256 maxFeePerGas, uint256 maxPriorityFeePerGas, (address to, uint256 value, bytes data)[] calls, bytes payerData) ctx) view returns (bool willing, bytes32 reasonCode, bytes32 grantId, uint256 maxFeeWei)",
  "event SponsorshipAuthorized(bytes32 indexed grantId, address indexed wallet, address indexed agent, uint64 txNonce, uint64 gasLimit, uint256 maxFeePerGas, uint256 reservedMaxFeeWei, uint32 txUsed, uint256 gasReservedWei, bytes32 poolId)",
  "event SponsorshipRejected(address indexed caller, address indexed claimedSender, uint64 txNonce, bytes32 reasonCode)"
]);

export const OFFICIAL_CHALLENGE_SPONSOR_ABI = parseAbi([
  "function registry() view returns (address)",
  "function lockedBalance() view returns (uint256)",
  "function allowanceOf(address account) view returns (uint256)",
  "function periodSeconds() view returns (uint256)",
  "function sponsoredTarget(address target) view returns (bool)"
]);

export interface PaymentCall {
  to: Address;
  value: bigint;
  data: Hex;
}

export interface PaymentContextInput {
  chainId: bigint;
  sender: Address;
  nonce: bigint;
  gasLimit: bigint;
  maxFeePerGas: bigint;
  maxPriorityFeePerGas: bigint;
  calls: PaymentCall[];
  payerData: Hex;
}

export interface SponsorRegistryAccountState {
  registryAddress: Address;
  sponsorAddress: Address;
  registryPaused: boolean;
  cfgAddress?: Address;
  lockedBalanceWei: bigint;
  pendingWithdrawalWei: bigint;
  withdrawalTimestamp: bigint;
}

export interface LighthouseSponsorPolicyView {
  active: boolean;
  approvedAuthVersion: number;
  approvedMaxGasPerTx: bigint;
  txQuota: number;
  txUsed: number;
  remainingTxQuota: number;
  gasBudgetWei: bigint;
  gasReservedWei: bigint;
  remainingGasBudgetWei: bigint;
  poolId: Hex;
  pool?: {
    maxSlots: number;
    usedSlots: number;
    remainingSlots: number;
    active: boolean;
  };
}

export interface SponsorVaultStatusReport {
  mode: SponsorMode;
  sponsorAddress: Address;
  registryAddress: Address;
  deployed: boolean;
  registryPaused?: boolean;
  lockedBalanceWei?: bigint;
  pendingWithdrawalWei?: bigint;
  withdrawalTimestamp?: bigint;
  paused?: boolean;
  maxAllowedGasPriceWei?: bigint;
  totalCommittedBudgetWei?: bigint;
  totalReservedGasWei?: bigint;
  uncommittedVaultBalanceWei?: bigint;
  gasKeyRegistryAddress?: Address;
  walletFactoryAddress?: Address;
  officialAllowanceWei?: bigint;
  officialPeriodSeconds?: bigint;
  officialTargetSponsored?: boolean;
  notes: string[];
}

export interface DryRunPreflightResult {
  advisoryOnly: true;
  provesNativeSponsorship: false;
  willing: boolean;
  reasonCodeHex: Hex;
  reasonCode: string;
  grantId: Hex;
  maxFeeWei: bigint;
}

export function decodeBytes32Reason(reasonHex: Hex): string {
  if (!isHex(reasonHex)) {
    return String(reasonHex);
  }
  try {
    return hexToString(reasonHex, { size: 32 }).replace(/\0+$/g, "") || reasonHex;
  } catch {
    return reasonHex;
  }
}

export function buildPaymentContext(input: PaymentContextInput): PaymentContextInput {
  return {
    chainId: input.chainId,
    sender: getAddress(input.sender),
    nonce: input.nonce,
    gasLimit: input.gasLimit,
    maxFeePerGas: input.maxFeePerGas,
    maxPriorityFeePerGas: input.maxPriorityFeePerGas,
    calls: input.calls.map((c) => ({
      to: getAddress(c.to),
      value: c.value,
      data: c.data
    })),
    payerData: input.payerData
  };
}

async function callContractView<T>(
  transport: JsonRpcTransport,
  contractAddress: Address,
  abi: ReturnType<typeof parseAbi>,
  functionName: string,
  args: readonly unknown[] = []
): Promise<T> {
  const data = encodeFunctionData({
    abi: abi as readonly unknown[],
    functionName,
    args
  });
  const raw = await callReadOnly(transport, contractAddress, data);
  return decodeFunctionResult({
    abi: abi as readonly unknown[],
    functionName,
    data: raw
  }) as T;
}

export async function readSponsorRegistryAccount(
  transport: JsonRpcTransport,
  registryAddress: Address,
  sponsorAddress: Address
): Promise<SponsorRegistryAccountState> {
  const normalizedRegistry = getAddress(registryAddress);
  const normalizedSponsor = getAddress(sponsorAddress);

  const [registryPaused, lockedBalanceWei, withdrawalTuple, cfgAddress] = await Promise.all([
    callContractView<boolean>(transport, normalizedRegistry, SPONSOR_REGISTRY_ABI, "paused"),
    callContractView<bigint>(transport, normalizedRegistry, SPONSOR_REGISTRY_ABI, "lockedBalanceOf", [
      normalizedSponsor
    ]),
    callContractView<readonly [bigint, bigint]>(
      transport,
      normalizedRegistry,
      SPONSOR_REGISTRY_ABI,
      "withdrawalOf",
      [normalizedSponsor]
    ),
    callContractView<Address>(transport, normalizedRegistry, SPONSOR_REGISTRY_ABI, "cfg").catch(
      () => undefined
    )
  ]);

  return {
    registryAddress: normalizedRegistry,
    sponsorAddress: normalizedSponsor,
    registryPaused,
    cfgAddress: cfgAddress ? getAddress(cfgAddress) : undefined,
    lockedBalanceWei,
    pendingWithdrawalWei: withdrawalTuple[0],
    withdrawalTimestamp: withdrawalTuple[1]
  };
}

export async function readLighthousePolicyAndPool(
  transport: JsonRpcTransport,
  sponsorAddress: Address,
  grantId: Hex
): Promise<LighthouseSponsorPolicyView> {
  const sponsor = getAddress(sponsorAddress);
  const [policyTuple, remainingBudget, remainingQuota] = await Promise.all([
    callContractView<{
      active: boolean;
      approvedAuthVersion: number;
      approvedMaxGasPerTx: bigint;
      txQuota: number;
      txUsed: number;
      gasBudgetWei: bigint;
      gasReservedWei: bigint;
      poolId: Hex;
    }>(transport, sponsor, LIGHTHOUSE_SPONSOR_ABI, "getPolicy", [grantId]),
    callContractView<bigint>(transport, sponsor, LIGHTHOUSE_SPONSOR_ABI, "remainingGrantGasBudget", [
      grantId
    ]),
    callContractView<number>(transport, sponsor, LIGHTHOUSE_SPONSOR_ABI, "remainingGrantTxQuota", [
      grantId
    ])
  ]);

  let pool: LighthouseSponsorPolicyView["pool"];
  if (policyTuple.poolId !== ZERO_BYTES32) {
    const rawPool = await callContractView<{
      maxSlots: number;
      usedSlots: number;
      active: boolean;
    }>(transport, sponsor, LIGHTHOUSE_SPONSOR_ABI, "getPool", [policyTuple.poolId]);
    pool = {
      maxSlots: Number(rawPool.maxSlots),
      usedSlots: Number(rawPool.usedSlots),
      remainingSlots:
        rawPool.active && Number(rawPool.maxSlots) > Number(rawPool.usedSlots)
          ? Number(rawPool.maxSlots) - Number(rawPool.usedSlots)
          : 0,
      active: rawPool.active
    };
  }

  return {
    active: policyTuple.active,
    approvedAuthVersion: Number(policyTuple.approvedAuthVersion),
    approvedMaxGasPerTx: BigInt(policyTuple.approvedMaxGasPerTx),
    txQuota: Number(policyTuple.txQuota),
    txUsed: Number(policyTuple.txUsed),
    remainingTxQuota: Number(remainingQuota),
    gasBudgetWei: BigInt(policyTuple.gasBudgetWei),
    gasReservedWei: BigInt(policyTuple.gasReservedWei),
    remainingGasBudgetWei: remainingBudget,
    poolId: policyTuple.poolId,
    pool
  };
}

export async function isNonceConsumedOnSponsor(
  transport: JsonRpcTransport,
  sponsorAddress: Address,
  grantId: Hex,
  txNonce: bigint
): Promise<boolean> {
  return callContractView<boolean>(
    transport,
    getAddress(sponsorAddress),
    LIGHTHOUSE_SPONSOR_ABI,
    "consumedGrantNonces",
    [grantId, txNonce]
  );
}

export async function dryRunLighthousePreflightWillPay(
  transport: JsonRpcTransport,
  sponsorAddress: Address,
  ctx: PaymentContextInput
): Promise<DryRunPreflightResult> {
  const result = await callContractView<readonly [boolean, Hex, Hex, bigint]>(
    transport,
    getAddress(sponsorAddress),
    LIGHTHOUSE_SPONSOR_ABI,
    "preflightWillPay",
    [buildPaymentContext(ctx)]
  );
  return {
    advisoryOnly: true,
    provesNativeSponsorship: false,
    willing: result[0],
    reasonCodeHex: result[1],
    reasonCode: decodeBytes32Reason(result[1]),
    grantId: result[2],
    maxFeeWei: result[3]
  };
}

export interface ReadSponsorStatusParams {
  sponsorAddress: Address;
  registryAddress?: Address;
  mode: SponsorMode;
  agentAddress?: Address;
  targetAddress?: Address;
}

export async function readSponsorVaultStatus(
  transport: JsonRpcTransport,
  params: ReadSponsorStatusParams
): Promise<SponsorVaultStatusReport> {
  const sponsorAddress = getAddress(params.sponsorAddress);
  const registryAddress = getAddress(params.registryAddress ?? PHAROS_ATLANTIC.sponsorRegistry);
  const notes: string[] = [];

  const code = await getCode(transport, sponsorAddress);
  const deployed = code !== "0x" && code.length > 2;
  if (!deployed) {
    return {
      mode: params.mode,
      sponsorAddress,
      registryAddress,
      deployed: false,
      notes: ["No contract bytecode deployed at sponsorAddress on connected RPC"]
    };
  }

  const registryState = await readSponsorRegistryAccount(transport, registryAddress, sponsorAddress);

  if (params.mode === "LIGHTHOUSE") {
    const [
      paused,
      maxAllowedGasPriceWei,
      totalCommittedBudgetWei,
      totalReservedGasWei,
      uncommittedVaultBalanceWei,
      gasKeyRegistryAddress,
      walletFactoryAddress
    ] = await Promise.all([
      callContractView<boolean>(transport, sponsorAddress, LIGHTHOUSE_SPONSOR_ABI, "paused"),
      callContractView<bigint>(
        transport,
        sponsorAddress,
        LIGHTHOUSE_SPONSOR_ABI,
        "maxAllowedGasPrice"
      ),
      callContractView<bigint>(
        transport,
        sponsorAddress,
        LIGHTHOUSE_SPONSOR_ABI,
        "totalCommittedBudgetWei"
      ),
      callContractView<bigint>(
        transport,
        sponsorAddress,
        LIGHTHOUSE_SPONSOR_ABI,
        "totalReservedGasWei"
      ),
      callContractView<bigint>(
        transport,
        sponsorAddress,
        LIGHTHOUSE_SPONSOR_ABI,
        "uncommittedVaultBalance"
      ),
      callContractView<Address>(
        transport,
        sponsorAddress,
        LIGHTHOUSE_SPONSOR_ABI,
        "gasKeyRegistry"
      ),
      callContractView<Address>(transport, sponsorAddress, LIGHTHOUSE_SPONSOR_ABI, "walletFactory")
    ]);

    notes.push(
      "Conservative policy accounting reserves worst-case gasLimit * maxFeePerGas at willPay acceptance; unused fee deltas are not automatically refunded on-chain."
    );

    return {
      mode: "LIGHTHOUSE",
      sponsorAddress,
      registryAddress,
      deployed: true,
      registryPaused: registryState.registryPaused,
      lockedBalanceWei: registryState.lockedBalanceWei,
      pendingWithdrawalWei: registryState.pendingWithdrawalWei,
      withdrawalTimestamp: registryState.withdrawalTimestamp,
      paused,
      maxAllowedGasPriceWei,
      totalCommittedBudgetWei,
      totalReservedGasWei,
      uncommittedVaultBalanceWei,
      gasKeyRegistryAddress: getAddress(gasKeyRegistryAddress),
      walletFactoryAddress: getAddress(walletFactoryAddress),
      notes
    };
  }

  // OFFICIAL_CHALLENGE mode: avoid assuming custom LighthouseSponsor methods or ERC-165.
  let officialAllowanceWei: bigint | undefined;
  let officialPeriodSeconds: bigint | undefined;
  let officialTargetSponsored: boolean | undefined;

  if (params.agentAddress) {
    officialAllowanceWei = await callContractView<bigint>(
      transport,
      sponsorAddress,
      OFFICIAL_CHALLENGE_SPONSOR_ABI,
      "allowanceOf",
      [getAddress(params.agentAddress)]
    ).catch(() => undefined);
  }
  officialPeriodSeconds = await callContractView<bigint>(
    transport,
    sponsorAddress,
    OFFICIAL_CHALLENGE_SPONSOR_ABI,
    "periodSeconds"
  ).catch(() => undefined);

  if (params.targetAddress) {
    officialTargetSponsored = await callContractView<boolean>(
      transport,
      sponsorAddress,
      OFFICIAL_CHALLENGE_SPONSOR_ABI,
      "sponsoredTarget",
      [getAddress(params.targetAddress)]
    ).catch(() => undefined);
  }

  notes.push(
    "Official challenge sponsors do not expose LighthouseGasKeyRegistry policy storage or ERC-165; per-grant preflight remains unconfirmed until Atlantic execution verification."
  );

  return {
    mode: "OFFICIAL_CHALLENGE",
    sponsorAddress,
    registryAddress,
    deployed: true,
    registryPaused: registryState.registryPaused,
    lockedBalanceWei: registryState.lockedBalanceWei,
    pendingWithdrawalWei: registryState.pendingWithdrawalWei,
    withdrawalTimestamp: registryState.withdrawalTimestamp,
    officialAllowanceWei,
    officialPeriodSeconds,
    officialTargetSponsored,
    notes
  };
}
