import {
  callReadOnly, getRpcChainId, readLighthousePolicyAndPool, readSponsorVaultStatus,
  LIGHTHOUSE_GASKEY_REGISTRY_ABI, OFFICIAL_CHALLENGE_SPONSOR_ABI,
  type JsonRpcTransport, type SponsorVaultStatusReport
} from "@lighthouse/sdk";
import { decodeFunctionResult, encodeFunctionData, getAddress, isAddress, zeroAddress, zeroHash, type Address, type Hex } from "viem";
import { LIGHTHOUSE_WEB_CONFIG as config } from "@/config/lighthouse";
import { decodeGrant, isGrantId } from "../lighthouse/gasKeys";

export function parseSponsorQuery(search: URLSearchParams) {
  const account = (name: string) => {
    const value = search.get(name)?.trim();
    if (!value) return null;
    if (!isAddress(value) || value === zeroAddress) throw new Error("Enter a valid public address.");
    return getAddress(value);
  };
  const a = account("a");
  const b = account("b");
  if (a && a === b) throw new Error("Use distinct addresses for A and B.");
  const grant = search.get("grant")?.trim() || null;
  if (grant && (!isGrantId(grant) || grant === zeroHash)) throw new Error("Invalid grant ID.");
  return { a, b, grant: grant as Hex | null };
}

function vault(report: SponsorVaultStatusReport | null) {
  return {
    deployed: report?.deployed ?? null,
    locked: report?.lockedBalanceWei?.toString() ?? null,
    pending: report?.pendingWithdrawalWei?.toString() ?? null,
    frozen: report?.registryPaused ?? null
  };
}

async function allowance(rpc: JsonRpcTransport, account: Address | null) {
  if (!account) return null;
  const abi = OFFICIAL_CHALLENGE_SPONSOR_ABI;
  const functionName = "allowanceOf";
  const data = await callReadOnly(rpc, config.protocol.targetedSponsor,
    encodeFunctionData({ abi, functionName, args: [account] }));
  return decodeFunctionResult({ abi, functionName, data }).toString();
}

async function approval(rpc: JsonRpcTransport, id: Hex, timestamp: bigint) {
  const { gasKeyRegistry, lighthouseSponsor } = config.deployments;
  if (!gasKeyRegistry || !lighthouseSponsor) return null;
  const raw = await callReadOnly(rpc, gasKeyRegistry, encodeFunctionData({
    abi: LIGHTHOUSE_GASKEY_REGISTRY_ABI, functionName: "getGrant", args: [id]
  }));
  const grant = decodeGrant(raw, timestamp);
  if (grant.grantId !== id.toLowerCase() || grant.sponsor !== getAddress(lighthouseSponsor)) return null;
  const policy = await readLighthousePolicyAndPool(rpc, lighthouseSponsor, id);
  return {
    id, agent: grant.agent, status: grant.sponsorStatusLabel,
    approved: grant.isSponsorApproved && policy.active && policy.approvedAuthVersion === grant.authVersion,
    requested: grant.requestedGasBudget.toString(), allocated: policy.gasBudgetWei.toString(),
    reserved: policy.gasReservedWei.toString(), remaining: policy.remainingGasBudgetWei.toString(),
    calls: policy.txUsed, quota: policy.txQuota, callsLeft: policy.remainingTxQuota,
    gasCap: policy.approvedMaxGasPerTx.toString()
  };
}

export async function readSponsorship(transport: JsonRpcTransport, query: ReturnType<typeof parseSponsorQuery>) {
  if (Number(await getRpcChainId(transport)) !== config.network.chainId) throw new Error("Wrong chain");
  const block = await transport.request<{ number: Hex; timestamp: Hex }>("eth_getBlockByNumber", ["latest", false]);
  const timestamp = BigInt(block.timestamp);
  // Keep vaults, allowances and policy reads at the same block even across RPC round trips.
  const rpc: JsonRpcTransport = {
    endpoint: transport.endpoint,
    request(method, params = []) {
      if (method !== "eth_call" && method !== "eth_getCode") throw new Error("Read-only sponsor query");
      return transport.request(method, [params[0], block.number]);
    }
  };
  const read = (sponsorAddress: Address | null, mode: "LIGHTHOUSE" | "OFFICIAL_CHALLENGE") =>
    sponsorAddress ? readSponsorVaultStatus(rpc, {
      sponsorAddress, registryAddress: config.protocol.sponsorRegistry, mode
    }).catch(() => null) : null;

  const [targeted, faucet, custom, a, b, grant, price] = await Promise.all([
    read(config.protocol.targetedSponsor, "OFFICIAL_CHALLENGE"),
    read(config.protocol.faucetSponsor, "OFFICIAL_CHALLENGE"),
    read(config.deployments.lighthouseSponsor, "LIGHTHOUSE"),
    allowance(rpc, query.a).catch(() => null),
    allowance(rpc, query.b).catch(() => null),
    query.grant ? approval(rpc, query.grant, timestamp).catch(() => null) : null,
    transport.request<Hex>("eth_gasPrice").then(value => BigInt(value).toString()).catch(() => null)
  ]);
  return {
    block: BigInt(block.number).toString(), price, query,
    targeted: vault(targeted), faucet: vault(faucet), a, b, grant,
    custom: {
      ...vault(custom), paused: custom?.paused ?? null,
      committed: custom?.totalCommittedBudgetWei?.toString() ?? null,
      reserved: custom?.totalReservedGasWei?.toString() ?? null,
      uncommitted: custom?.uncommittedVaultBalanceWei?.toString() ?? null,
      priceCap: custom?.maxAllowedGasPriceWei?.toString() ?? null
    }
  };
}

export type SponsorSnapshot = Awaited<ReturnType<typeof readSponsorship>>;
