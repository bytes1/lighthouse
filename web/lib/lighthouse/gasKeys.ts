import {
  buildCreateGasKeyParams, computeCreateGasKeyDigest, computeRevokeGasKeyDigest,
  encodeAuthorizeGasKeyCalldata, encodeRevokeGasKeyCalldata, formatGasKeyGrantView,
  LIGHTHOUSE_GASKEY_REGISTRY_ABI, OP_APPROVED_SWAP, OP_ERC20_TRANSFER, ZERO_ADDRESS,
  type GasKeyCreateParams, type GasKeyGrantView, type WebAuthnAssertion
} from "@lighthouse/sdk";
import { decodeFunctionResult, getAddress, isAddress, type Address, type Hex } from "viem";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import { parseTokenAmountToBigInt } from "./amounts";

export const chainId = BigInt(LIGHTHOUSE_WEB_CONFIG.network.chainId);
export const isGrantId = (value: string): value is Hex => /^0x[0-9a-f]{64}$/i.test(value);

export interface GrantForm {
  agent: string;
  operation: "transfer" | "swap";
  token: string;
  recipient: string;
  output: string;
  adapter: string;
  total: string;
  perCall: string;
  sponsor: string;
  budget: string;
  maxGas: string;
  quota: string;
  expires: string;
}

function address(value: string, label: string) {
  if (!isAddress(value.trim()) || getAddress(value.trim()) === ZERO_ADDRESS) {
    throw new Error(`Enter a valid nonzero ${label} address.`);
  }
  return getAddress(value.trim());
}

function amount(value: string, label: string, bits = 256, decimals = 0) {
  const parsed = parseTokenAmountToBigInt(value, decimals);
  if (!parsed.value || parsed.value >= 1n << BigInt(bits)) {
    throw new Error(`${label}: ${parsed.error ?? "Value exceeds the contract limit."}`);
  }
  return parsed.value;
}

export function grantParams(form: GrantForm, wallet: Address | null, now: bigint) {
  const swap = form.operation === "swap";
  const sponsored = Boolean(form.sponsor.trim());
  const expiry = Date.parse(form.expires);
  if (!Number.isFinite(expiry) || expiry <= Number(now) * 1000) {
    throw new Error("Choose a future expiration.");
  }
  const params = buildCreateGasKeyParams({
    agent: address(form.agent, "agent"),
    allowedOpsMask: swap ? OP_APPROVED_SWAP : OP_ERC20_TRANSFER,
    allowedToken: address(form.token, "input token"),
    allowedRecipient: swap ? ZERO_ADDRESS : address(form.recipient, "recipient"),
    allowedAdapter: swap ? address(form.adapter, "swap adapter") : ZERO_ADDRESS,
    allowedOutputToken: swap ? address(form.output, "output token") : ZERO_ADDRESS,
    maxAssetSpend: amount(form.total, "Total limit"),
    maxSpendPerTx: amount(form.perCall, "Per-call limit"),
    sponsor: sponsored ? address(form.sponsor, "sponsor") : ZERO_ADDRESS,
    requestedGasBudget: sponsored ? amount(form.budget, "Gas budget", 256, 18) : 0n,
    requestedMaxGasPerTx: sponsored ? amount(form.maxGas, "Gas limit", 64) : 0n,
    requestedTxQuota: sponsored ? Number(amount(form.quota, "Quota", 32)) : 0,
    validAfter: now,
    validUntil: BigInt(Math.floor(expiry / 1000))
  });
  if (wallet && [params.agent, params.allowedRecipient, params.allowedAdapter].includes(getAddress(wallet))) {
    throw new Error("Agent, recipient and adapter must differ from the owner wallet.");
  }
  return params;
}

export type GasKeyAction =
  | { kind: "authorize"; createParams: GasKeyCreateParams }
  | { kind: "revoke"; grantId: Hex; expectedAuthVersion: number };

export type Approval = GasKeyAction & {
  walletAddress: Address;
  opNonce: bigint;
  deadline: bigint;
  allowedRelayer: Address;
};

export function digestFor(action: Approval) {
  return action.kind === "authorize"
    ? computeCreateGasKeyDigest({ ...action, chainId })
    : computeRevokeGasKeyDigest({ ...action, chainId });
}

export function calldataFor(action: Approval, assertion: WebAuthnAssertion) {
  return action.kind === "authorize"
    ? encodeAuthorizeGasKeyCalldata({ ...action, assertion })
    : encodeRevokeGasKeyCalldata({ ...action, assertion });
}

export function decodeGrant(data: Hex, timestamp: bigint) {
  const grant = decodeFunctionResult({
    abi: LIGHTHOUSE_GASKEY_REGISTRY_ABI, functionName: "getGrant", data
  });
  return formatGasKeyGrantView(grant, timestamp);
}

export function grantStatus(grant: GasKeyGrantView, now: bigint) {
  if (grant.revoked) return "Revoked";
  if (now > grant.validUntil) return "Expired";
  if (now < grant.validAfter) return "Scheduled";
  return grant.remainingAssetSpend === 0n ? "Limit reached" : "Active";
}

export function transactionStatus(status: unknown) {
  if (status === "CONFIRMED" || status === "REVERTED" || status === "PENDING") return status;
  throw new Error("Receipt unavailable. Check the original hash before retrying.");
}
