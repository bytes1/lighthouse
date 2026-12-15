import {
  type Address,
  type Hex,
  type PublicClient,
  encodeAbiParameters,
  encodeFunctionData,
  encodePacked,
  getAddress,
  isAddress,
  isHex,
  keccak256,
  parseAbi,
  size,
  toHex
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import {
  LIGHTHOUSE_WALLET_ABI,
  type WebAuthnAssertion,
  computeWalletDomainSeparator
} from "./passkeyWallet.js";
import { ZERO_ADDRESS } from "./sponsoredTx.js";

export const OP_ERC20_TRANSFER = 1 << 0;
export const OP_APPROVED_SWAP = 1 << 1;

export enum SponsorApprovalStatus {
  NONE = 0,
  PENDING = 1,
  APPROVED = 2,
  REVOKED = 3
}

export enum AgentActionKind {
  ERC20_TRANSFER = 0,
  APPROVED_SWAP = 1
}

export interface GasKeyCreateParams {
  agent: Address;
  sponsor: Address;
  allowedOpsMask: number;
  allowedToken: Address;
  allowedOutputToken: Address;
  allowedAdapter: Address;
  allowedRecipient: Address;
  maxAssetSpend: bigint;
  maxSpendPerTx: bigint;
  requestedGasBudget: bigint;
  requestedMaxGasPerTx: bigint;
  requestedTxQuota: number;
  validAfter: bigint;
  validUntil: bigint;
}

export interface GasKeyUpdateParams {
  grantId: Hex;
  expectedAuthVersion: number;
  allowedOpsMask: number;
  allowedToken: Address;
  allowedOutputToken: Address;
  allowedAdapter: Address;
  allowedRecipient: Address;
  maxAssetSpend: bigint;
  maxSpendPerTx: bigint;
  requestedGasBudget: bigint;
  requestedMaxGasPerTx: bigint;
  requestedTxQuota: number;
  validAfter: bigint;
  validUntil: bigint;
}

export interface AgentOperation {
  grantId: Hex;
  kind: AgentActionKind;
  tokenIn: Address;
  tokenOut: Address;
  adapter: Address;
  recipient: Address;
  amountIn: bigint;
  minAmountOut: bigint;
  deadline: bigint;
}

export interface RawGasKeyGrant {
  grantId: Hex;
  wallet: Address;
  agent: Address;
  sponsor: Address;
  createdAt: bigint;
  allowedOpsMask: number;
  allowedToken: Address;
  allowedOutputToken: Address;
  allowedAdapter: Address;
  allowedRecipient: Address;
  maxAssetSpend: bigint;
  maxSpendPerTx: bigint;
  requestedGasBudget: bigint;
  requestedMaxGasPerTx: bigint;
  requestedTxQuota: number;
  sponsorStatus: number;
  approvedGasBudget: bigint;
  approvedMaxGasPerTx: bigint;
  approvedTxQuota: number;
  validAfter: bigint;
  validUntil: bigint;
  authVersion: number;
  revoked: boolean;
  assetSpent: bigint;
  assetExecutions: number;
  gasSpentWei: bigint;
  gasTxUsed: number;
}

export interface GasKeyGrantView extends RawGasKeyGrant {
  sponsorStatusLabel: "NONE" | "PENDING" | "APPROVED" | "REVOKED";
  remainingAssetSpend: bigint;
  remainingApprovedGasBudget: bigint;
  remainingApprovedTxQuota: number;
  isAssetWindowActive: boolean;
  isSponsorApproved: boolean;
}

export interface LocalAgentGasKey {
  readonly address: Address;
  readonly privateKey: Hex;
  toJSON(): { address: Address; privateKey: "[REDACTED]" };
}

export const LIGHTHOUSE_GASKEY_REGISTRY_ABI = parseAbi([
  "function registerGrant((address agent, address sponsor, uint8 allowedOpsMask, address allowedToken, address allowedOutputToken, address allowedAdapter, address allowedRecipient, uint256 maxAssetSpend, uint256 maxSpendPerTx, uint256 requestedGasBudget, uint64 requestedMaxGasPerTx, uint32 requestedTxQuota, uint64 validAfter, uint64 validUntil) params) external returns (bytes32 grantId)",
  "function updateGrant((bytes32 grantId, uint32 expectedAuthVersion, uint8 allowedOpsMask, address allowedToken, address allowedOutputToken, address allowedAdapter, address allowedRecipient, uint256 maxAssetSpend, uint256 maxSpendPerTx, uint256 requestedGasBudget, uint64 requestedMaxGasPerTx, uint32 requestedTxQuota, uint64 validAfter, uint64 validUntil) params) external",
  "function revokeGrant(bytes32 grantId, uint32 expectedAuthVersion) external",
  "function approveSponsorship(bytes32 grantId, uint256 approvedGasBudget, uint64 approvedMaxGasPerTx, uint32 approvedTxQuota) external",
  "function revokeSponsorship(bytes32 grantId) external",
  "function getGrant(bytes32 grantId) external view returns ((bytes32 grantId, address wallet, address agent, address sponsor, uint64 createdAt, uint8 allowedOpsMask, address allowedToken, address allowedOutputToken, address allowedAdapter, address allowedRecipient, uint256 maxAssetSpend, uint256 maxSpendPerTx, uint256 requestedGasBudget, uint64 requestedMaxGasPerTx, uint32 requestedTxQuota, uint8 sponsorStatus, uint256 approvedGasBudget, uint64 approvedMaxGasPerTx, uint32 approvedTxQuota, uint64 validAfter, uint64 validUntil, uint32 authVersion, bool revoked, uint256 assetSpent, uint32 assetExecutions, uint256 gasSpentWei, uint32 gasTxUsed))",
  "function activeGrantId(address wallet, address agent) external view returns (bytes32)",
  "function isSponsorApproved(bytes32 grantId) external view returns (bool)",
  "function remainingAssetAllowance(bytes32 grantId) external view returns (uint256)",
  "function walletGrantNonces(address wallet) external view returns (uint256)"
]);

export const DEMO_SWAP_ABI = parseAbi([
  "function rateE18(address tokenIn, address tokenOut) external view returns (uint256)",
  "function quoteExactIn(address tokenIn, address tokenOut, uint256 amountIn) external view returns (uint256)",
  "function swapExactTokensForTokens(address tokenIn, address tokenOut, uint256 amountIn, uint256 minAmountOut, address recipient, uint256 deadline) external returns (uint256 amountOut)"
]);

export const MOCK_USDC_ABI = parseAbi([
  "function name() external view returns (string)",
  "function symbol() external view returns (string)",
  "function decimals() external view returns (uint8)",
  "function balanceOf(address owner) external view returns (uint256)",
  "function allowance(address owner, address spender) external view returns (uint256)"
]);

const GASKEY_CREATE_TYPEHASH = keccak256(
  toHex(
    "AuthorizeGasKey(address agent,address sponsor,uint8 allowedOpsMask,address allowedToken,address allowedOutputToken,address allowedAdapter,address allowedRecipient,uint256 maxAssetSpend,uint256 maxSpendPerTx,uint256 requestedGasBudget,uint64 requestedMaxGasPerTx,uint32 requestedTxQuota,uint64 validAfter,uint64 validUntil,uint256 opNonce,uint64 deadline,address allowedRelayer)"
  )
);

const GASKEY_UPDATE_TYPEHASH = keccak256(
  toHex(
    "UpdateGasKey(bytes32 grantId,uint32 expectedAuthVersion,uint8 allowedOpsMask,address allowedToken,address allowedOutputToken,address allowedAdapter,address allowedRecipient,uint256 maxAssetSpend,uint256 maxSpendPerTx,uint256 requestedGasBudget,uint64 requestedMaxGasPerTx,uint32 requestedTxQuota,uint64 validAfter,uint64 validUntil,uint256 opNonce,uint64 deadline,address allowedRelayer)"
  )
);

const GASKEY_REVOKE_TYPEHASH = keccak256(
  toHex(
    "RevokeGasKey(bytes32 grantId,uint32 expectedAuthVersion,uint256 opNonce,uint64 deadline,address allowedRelayer)"
  )
);

function assertAddr(addr: string, label: string): Address {
  if (!isAddress(addr, { strict: false })) {
    throw new Error(`${label} is not a valid address`);
  }
  return getAddress(addr);
}

function assertBytes32(hex: Hex, label: string): Hex {
  if (!isHex(hex) || size(hex) !== 32) {
    throw new Error(`${label} must be 32-byte hex`);
  }
  return hex.toLowerCase() as Hex;
}

/**
 * Generates a fresh secp256k1 agent GasKey pair locally.
 * Redacts the private key on JSON serialization and Node `util.inspect` to avoid accidental logging.
 */
export function generateAgentGasKey(): LocalAgentGasKey {
  const privateKey = generatePrivateKey();
  const account = privateKeyToAccount(privateKey);
  const keyObj: LocalAgentGasKey = {
    address: account.address,
    privateKey,
    toJSON() {
      return { address: account.address, privateKey: "[REDACTED]" };
    }
  };
  Object.defineProperty(keyObj, Symbol.for("nodejs.util.inspect.custom"), {
    value() {
      return `LocalAgentGasKey { address: ${account.address}, privateKey: "[REDACTED]" }`;
    }
  });
  return keyObj;
}

function validatePolicyScope(p: {
  allowedOpsMask: number;
  allowedToken: Address;
  allowedOutputToken: Address;
  allowedAdapter: Address;
  allowedRecipient: Address;
  maxAssetSpend: bigint;
  maxSpendPerTx: bigint;
  sponsor: Address;
  requestedGasBudget: bigint;
  requestedMaxGasPerTx: bigint;
  requestedTxQuota: number;
  validAfter: bigint;
  validUntil: bigint;
}): void {
  if (p.allowedOpsMask === 0 || (p.allowedOpsMask & ~0x03) !== 0) {
    throw new Error("allowedOpsMask must enable ERC20_TRANSFER and/or APPROVED_SWAP");
  }
  if (assertAddr(p.allowedToken, "allowedToken") === ZERO_ADDRESS) {
    throw new Error("allowedToken must be non-zero");
  }
  const allowTransfer = (p.allowedOpsMask & OP_ERC20_TRANSFER) !== 0;
  const allowSwap = (p.allowedOpsMask & OP_APPROVED_SWAP) !== 0;
  if (allowTransfer && assertAddr(p.allowedRecipient, "allowedRecipient") === ZERO_ADDRESS) {
    throw new Error("allowedRecipient must be non-zero when ERC20_TRANSFER is enabled");
  }
  if (!allowTransfer && assertAddr(p.allowedRecipient, "allowedRecipient") !== ZERO_ADDRESS) {
    throw new Error("allowedRecipient must be zero when ERC20_TRANSFER is disabled");
  }
  if (allowSwap) {
    if (
      assertAddr(p.allowedOutputToken, "allowedOutputToken") === ZERO_ADDRESS ||
      assertAddr(p.allowedOutputToken, "allowedOutputToken") === assertAddr(p.allowedToken, "allowedToken")
    ) {
      throw new Error("allowedOutputToken must be non-zero and distinct from allowedToken");
    }
    if (assertAddr(p.allowedAdapter, "allowedAdapter") === ZERO_ADDRESS) {
      throw new Error("allowedAdapter must be non-zero when APPROVED_SWAP is enabled");
    }
  } else {
    if (
      assertAddr(p.allowedOutputToken, "allowedOutputToken") !== ZERO_ADDRESS ||
      assertAddr(p.allowedAdapter, "allowedAdapter") !== ZERO_ADDRESS
    ) {
      throw new Error("allowedOutputToken and allowedAdapter must be zero when APPROVED_SWAP is disabled");
    }
  }
  if (p.maxAssetSpend <= 0n || p.maxSpendPerTx <= 0n || p.maxSpendPerTx > p.maxAssetSpend) {
    throw new Error("Invalid maxAssetSpend / maxSpendPerTx bounds");
  }
  if (p.validUntil <= p.validAfter) {
    throw new Error("validUntil must exceed validAfter");
  }
  if (assertAddr(p.sponsor, "sponsor") === ZERO_ADDRESS) {
    if (p.requestedGasBudget !== 0n || p.requestedMaxGasPerTx !== 0n || p.requestedTxQuota !== 0) {
      throw new Error("Requested gas fields must be zero when sponsor is zero");
    }
  } else if (p.requestedGasBudget <= 0n || p.requestedMaxGasPerTx <= 0n || p.requestedTxQuota <= 0) {
    throw new Error("Requested gas fields must be positive when sponsor is set");
  }
}

export function buildCreateGasKeyParams(params: {
  agent: Address;
  sponsor?: Address;
  allowedOpsMask: number;
  allowedToken: Address;
  allowedOutputToken?: Address;
  allowedAdapter?: Address;
  allowedRecipient?: Address;
  maxAssetSpend: bigint;
  maxSpendPerTx: bigint;
  requestedGasBudget?: bigint;
  requestedMaxGasPerTx?: bigint;
  requestedTxQuota?: number;
  validAfter: bigint;
  validUntil: bigint;
}): GasKeyCreateParams {
  const built: GasKeyCreateParams = {
    agent: assertAddr(params.agent, "agent"),
    sponsor: assertAddr(params.sponsor ?? ZERO_ADDRESS, "sponsor"),
    allowedOpsMask: params.allowedOpsMask,
    allowedToken: assertAddr(params.allowedToken, "allowedToken"),
    allowedOutputToken: assertAddr(params.allowedOutputToken ?? ZERO_ADDRESS, "allowedOutputToken"),
    allowedAdapter: assertAddr(params.allowedAdapter ?? ZERO_ADDRESS, "allowedAdapter"),
    allowedRecipient: assertAddr(params.allowedRecipient ?? ZERO_ADDRESS, "allowedRecipient"),
    maxAssetSpend: params.maxAssetSpend,
    maxSpendPerTx: params.maxSpendPerTx,
    requestedGasBudget: params.requestedGasBudget ?? 0n,
    requestedMaxGasPerTx: params.requestedMaxGasPerTx ?? 0n,
    requestedTxQuota: params.requestedTxQuota ?? 0,
    validAfter: params.validAfter,
    validUntil: params.validUntil
  };
  if (built.agent === ZERO_ADDRESS || built.agent === built.sponsor) {
    throw new Error("Invalid agent address");
  }
  validatePolicyScope(built);
  return built;
}

export function buildUpdateGasKeyParams(params: {
  grantId: Hex;
  expectedAuthVersion: number;
  sponsor?: Address;
  allowedOpsMask: number;
  allowedToken: Address;
  allowedOutputToken?: Address;
  allowedAdapter?: Address;
  allowedRecipient?: Address;
  maxAssetSpend: bigint;
  maxSpendPerTx: bigint;
  requestedGasBudget?: bigint;
  requestedMaxGasPerTx?: bigint;
  requestedTxQuota?: number;
  validAfter: bigint;
  validUntil: bigint;
}): GasKeyUpdateParams {
  const built: GasKeyUpdateParams = {
    grantId: assertBytes32(params.grantId, "grantId"),
    expectedAuthVersion: params.expectedAuthVersion,
    allowedOpsMask: params.allowedOpsMask,
    allowedToken: assertAddr(params.allowedToken, "allowedToken"),
    allowedOutputToken: assertAddr(params.allowedOutputToken ?? ZERO_ADDRESS, "allowedOutputToken"),
    allowedAdapter: assertAddr(params.allowedAdapter ?? ZERO_ADDRESS, "allowedAdapter"),
    allowedRecipient: assertAddr(params.allowedRecipient ?? ZERO_ADDRESS, "allowedRecipient"),
    maxAssetSpend: params.maxAssetSpend,
    maxSpendPerTx: params.maxSpendPerTx,
    requestedGasBudget: params.requestedGasBudget ?? 0n,
    requestedMaxGasPerTx: params.requestedMaxGasPerTx ?? 0n,
    requestedTxQuota: params.requestedTxQuota ?? 0,
    validAfter: params.validAfter,
    validUntil: params.validUntil
  };
  validatePolicyScope({
    ...built,
    sponsor: assertAddr(params.sponsor ?? ZERO_ADDRESS, "sponsor")
  });
  return built;
}

export function buildAgentErc20TransferOperation(params: {
  grantId: Hex;
  tokenIn: Address;
  recipient: Address;
  amountIn: bigint;
  deadline: bigint;
}): AgentOperation {
  if (params.amountIn <= 0n || params.deadline <= 0n) {
    throw new Error("amountIn and deadline must be positive");
  }
  const recipient = assertAddr(params.recipient, "recipient");
  if (recipient === ZERO_ADDRESS) {
    throw new Error("recipient must be non-zero");
  }
  return {
    grantId: assertBytes32(params.grantId, "grantId"),
    kind: AgentActionKind.ERC20_TRANSFER,
    tokenIn: assertAddr(params.tokenIn, "tokenIn"),
    tokenOut: ZERO_ADDRESS,
    adapter: ZERO_ADDRESS,
    recipient,
    amountIn: params.amountIn,
    minAmountOut: 0n,
    deadline: params.deadline
  };
}

export function buildAgentApprovedSwapOperation(params: {
  grantId: Hex;
  walletAddress: Address;
  tokenIn: Address;
  tokenOut: Address;
  adapter: Address;
  amountIn: bigint;
  minAmountOut: bigint;
  deadline: bigint;
}): AgentOperation {
  if (params.amountIn <= 0n || params.minAmountOut <= 0n || params.deadline <= 0n) {
    throw new Error("amountIn, minAmountOut, and deadline must be positive");
  }
  return {
    grantId: assertBytes32(params.grantId, "grantId"),
    kind: AgentActionKind.APPROVED_SWAP,
    tokenIn: assertAddr(params.tokenIn, "tokenIn"),
    tokenOut: assertAddr(params.tokenOut, "tokenOut"),
    adapter: assertAddr(params.adapter, "adapter"),
    recipient: assertAddr(params.walletAddress, "walletAddress"),
    amountIn: params.amountIn,
    minAmountOut: params.minAmountOut,
    deadline: params.deadline
  };
}

export function computeCreateGasKeyDigest(params: {
  chainId: bigint;
  walletAddress: Address;
  createParams: GasKeyCreateParams;
  opNonce: bigint;
  deadline: bigint;
  allowedRelayer?: Address;
}): Hex {
  const domainSeparator = computeWalletDomainSeparator(params.chainId, params.walletAddress);
  const p = params.createParams;
  const relayer = assertAddr(params.allowedRelayer ?? ZERO_ADDRESS, "allowedRelayer");
  const structHash = keccak256(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "address" },
        { type: "address" },
        { type: "uint8" },
        { type: "address" },
        { type: "address" },
        { type: "address" },
        { type: "address" },
        { type: "uint256" },
        { type: "uint256" },
        { type: "uint256" },
        { type: "uint64" },
        { type: "uint32" },
        { type: "uint64" },
        { type: "uint64" },
        { type: "uint256" },
        { type: "uint64" },
        { type: "address" }
      ],
      [
        GASKEY_CREATE_TYPEHASH,
        assertAddr(p.agent, "agent"),
        assertAddr(p.sponsor, "sponsor"),
        p.allowedOpsMask,
        assertAddr(p.allowedToken, "allowedToken"),
        assertAddr(p.allowedOutputToken, "allowedOutputToken"),
        assertAddr(p.allowedAdapter, "allowedAdapter"),
        assertAddr(p.allowedRecipient, "allowedRecipient"),
        p.maxAssetSpend,
        p.maxSpendPerTx,
        p.requestedGasBudget,
        p.requestedMaxGasPerTx,
        p.requestedTxQuota,
        p.validAfter,
        p.validUntil,
        params.opNonce,
        params.deadline,
        relayer
      ]
    )
  );
  return keccak256(encodePacked(["bytes2", "bytes32", "bytes32"], ["0x1901", domainSeparator, structHash]));
}

export function computeUpdateGasKeyDigest(params: {
  chainId: bigint;
  walletAddress: Address;
  updateParams: GasKeyUpdateParams;
  opNonce: bigint;
  deadline: bigint;
  allowedRelayer?: Address;
}): Hex {
  const domainSeparator = computeWalletDomainSeparator(params.chainId, params.walletAddress);
  const p = params.updateParams;
  const relayer = assertAddr(params.allowedRelayer ?? ZERO_ADDRESS, "allowedRelayer");
  const structHash = keccak256(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "uint32" },
        { type: "uint8" },
        { type: "address" },
        { type: "address" },
        { type: "address" },
        { type: "address" },
        { type: "uint256" },
        { type: "uint256" },
        { type: "uint256" },
        { type: "uint64" },
        { type: "uint32" },
        { type: "uint64" },
        { type: "uint64" },
        { type: "uint256" },
        { type: "uint64" },
        { type: "address" }
      ],
      [
        GASKEY_UPDATE_TYPEHASH,
        assertBytes32(p.grantId, "grantId"),
        p.expectedAuthVersion,
        p.allowedOpsMask,
        assertAddr(p.allowedToken, "allowedToken"),
        assertAddr(p.allowedOutputToken, "allowedOutputToken"),
        assertAddr(p.allowedAdapter, "allowedAdapter"),
        assertAddr(p.allowedRecipient, "allowedRecipient"),
        p.maxAssetSpend,
        p.maxSpendPerTx,
        p.requestedGasBudget,
        p.requestedMaxGasPerTx,
        p.requestedTxQuota,
        p.validAfter,
        p.validUntil,
        params.opNonce,
        params.deadline,
        relayer
      ]
    )
  );
  return keccak256(encodePacked(["bytes2", "bytes32", "bytes32"], ["0x1901", domainSeparator, structHash]));
}

export function computeRevokeGasKeyDigest(params: {
  chainId: bigint;
  walletAddress: Address;
  grantId: Hex;
  expectedAuthVersion: number;
  opNonce: bigint;
  deadline: bigint;
  allowedRelayer?: Address;
}): Hex {
  const domainSeparator = computeWalletDomainSeparator(params.chainId, params.walletAddress);
  const relayer = assertAddr(params.allowedRelayer ?? ZERO_ADDRESS, "allowedRelayer");
  const structHash = keccak256(
    encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "bytes32" },
        { type: "uint32" },
        { type: "uint256" },
        { type: "uint64" },
        { type: "address" }
      ],
      [
        GASKEY_REVOKE_TYPEHASH,
        assertBytes32(params.grantId, "grantId"),
        params.expectedAuthVersion,
        params.opNonce,
        params.deadline,
        relayer
      ]
    )
  );
  return keccak256(encodePacked(["bytes2", "bytes32", "bytes32"], ["0x1901", domainSeparator, structHash]));
}

export function encodeAuthorizeGasKeyCalldata(params: {
  createParams: GasKeyCreateParams;
  opNonce: bigint;
  deadline: bigint;
  allowedRelayer?: Address;
  assertion: WebAuthnAssertion;
}): Hex {
  return encodeFunctionData({
    abi: LIGHTHOUSE_WALLET_ABI,
    functionName: "authorizeGasKey",
    args: [
      params.createParams,
      params.opNonce,
      params.deadline,
      assertAddr(params.allowedRelayer ?? ZERO_ADDRESS, "allowedRelayer"),
      params.assertion
    ]
  });
}

export function encodeUpdateGasKeyCalldata(params: {
  updateParams: GasKeyUpdateParams;
  opNonce: bigint;
  deadline: bigint;
  allowedRelayer?: Address;
  assertion: WebAuthnAssertion;
}): Hex {
  return encodeFunctionData({
    abi: LIGHTHOUSE_WALLET_ABI,
    functionName: "updateGasKey",
    args: [
      params.updateParams,
      params.opNonce,
      params.deadline,
      assertAddr(params.allowedRelayer ?? ZERO_ADDRESS, "allowedRelayer"),
      params.assertion
    ]
  });
}

export function encodeRevokeGasKeyCalldata(params: {
  grantId: Hex;
  expectedAuthVersion: number;
  opNonce: bigint;
  deadline: bigint;
  allowedRelayer?: Address;
  assertion: WebAuthnAssertion;
}): Hex {
  return encodeFunctionData({
    abi: LIGHTHOUSE_WALLET_ABI,
    functionName: "revokeGasKey",
    args: [
      assertBytes32(params.grantId, "grantId"),
      params.expectedAuthVersion,
      params.opNonce,
      params.deadline,
      assertAddr(params.allowedRelayer ?? ZERO_ADDRESS, "allowedRelayer"),
      params.assertion
    ]
  });
}

export function encodeExecuteWithGasKeyCalldata(op: AgentOperation): Hex {
  return encodeFunctionData({
    abi: LIGHTHOUSE_WALLET_ABI,
    functionName: "executeWithGasKey",
    args: [op]
  });
}

const SPONSOR_STATUS_LABELS: Record<number, "NONE" | "PENDING" | "APPROVED" | "REVOKED"> = {
  0: "NONE",
  1: "PENDING",
  2: "APPROVED",
  3: "REVOKED"
};

export function formatGasKeyGrantView(
  grant: RawGasKeyGrant,
  nowSeconds: bigint = BigInt(Math.floor(Date.now() / 1000))
): GasKeyGrantView {
  const sponsorStatusLabel = SPONSOR_STATUS_LABELS[grant.sponsorStatus] ?? "NONE";
  const remainingAssetSpend =
    grant.revoked || nowSeconds > grant.validUntil || grant.assetSpent >= grant.maxAssetSpend
      ? 0n
      : grant.maxAssetSpend - grant.assetSpent;
  const remainingApprovedGasBudget =
    grant.sponsorStatus !== SponsorApprovalStatus.APPROVED ||
    grant.gasSpentWei >= grant.approvedGasBudget
      ? 0n
      : grant.approvedGasBudget - grant.gasSpentWei;
  const remainingApprovedTxQuota =
    grant.sponsorStatus !== SponsorApprovalStatus.APPROVED ||
    grant.gasTxUsed >= grant.approvedTxQuota
      ? 0
      : grant.approvedTxQuota - grant.gasTxUsed;
  const isAssetWindowActive =
    !grant.revoked &&
    grant.wallet !== ZERO_ADDRESS &&
    nowSeconds >= grant.validAfter &&
    nowSeconds <= grant.validUntil;
  const isSponsorApproved =
    isAssetWindowActive && grant.sponsorStatus === SponsorApprovalStatus.APPROVED;

  return {
    ...grant,
    sponsorStatusLabel,
    remainingAssetSpend,
    remainingApprovedGasBudget,
    remainingApprovedTxQuota,
    isAssetWindowActive,
    isSponsorApproved
  };
}

export async function readGasKeyGrant(
  publicClient: PublicClient,
  registryAddress: Address,
  grantId: Hex,
  nowSeconds?: bigint
): Promise<GasKeyGrantView> {
  const raw = (await publicClient.readContract({
    address: assertAddr(registryAddress, "registryAddress"),
    abi: LIGHTHOUSE_GASKEY_REGISTRY_ABI,
    functionName: "getGrant",
    args: [assertBytes32(grantId, "grantId")]
  })) as unknown as RawGasKeyGrant;
  return formatGasKeyGrantView(raw, nowSeconds);
}

export async function readActiveGasKeyForAgent(
  publicClient: PublicClient,
  registryAddress: Address,
  walletAddress: Address,
  agentAddress: Address,
  nowSeconds?: bigint
): Promise<GasKeyGrantView | null> {
  const reg = assertAddr(registryAddress, "registryAddress");
  const grantId = (await publicClient.readContract({
    address: reg,
    abi: LIGHTHOUSE_GASKEY_REGISTRY_ABI,
    functionName: "activeGrantId",
    args: [assertAddr(walletAddress, "walletAddress"), assertAddr(agentAddress, "agentAddress")]
  })) as Hex;
  if (grantId === "0x0000000000000000000000000000000000000000000000000000000000000000") {
    return null;
  }
  return readGasKeyGrant(publicClient, reg, grantId, nowSeconds);
}
