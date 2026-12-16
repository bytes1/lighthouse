import { NextRequest, NextResponse } from "next/server";
import {
  callReadOnly, createHttpJsonRpcTransport, getRpcChainId,
  LIGHTHOUSE_GASKEY_REGISTRY_ABI as abi
} from "@lighthouse/sdk";
import { encodeFunctionData, getAddress, isAddress, zeroHash, type Hex } from "viem";
import { LIGHTHOUSE_WEB_CONFIG as config } from "@/config/lighthouse";
import { decodeGrant, isGrantId } from "@/lib/lighthouse/gasKeys";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams;
  const wallet = query.get("wallet") ?? "";
  const key = query.get("key") ?? "";
  if (!isAddress(wallet) || (!isGrantId(key) && !isAddress(key))) {
    return NextResponse.json({ error: "Enter a wallet and an agent address or grant ID." }, { status: 400 });
  }
  const registry = config.deployments.gasKeyRegistry;
  if (!registry) return NextResponse.json({ error: "Registry unavailable." }, { status: 503 });
  const rpc = createHttpJsonRpcTransport(config.network.rpcUrl, { timeoutMs: 8000 });
  try {
    if (Number(await getRpcChainId(rpc)) !== config.network.chainId) throw new Error();
    const block = await rpc.request<{ number: Hex; timestamp: Hex }>("eth_getBlockByNumber", ["latest", false]);
    const read = (data: Hex) => callReadOnly(rpc, registry, data, undefined, block.number);
    const id = isGrantId(key) ? key : await read(encodeFunctionData({
      abi, functionName: "activeGrantId", args: [getAddress(wallet), getAddress(key)]
    }));
    const data = id === zeroHash ? null : await read(encodeFunctionData({
      abi, functionName: "getGrant", args: [id]
    }));
    const timestamp = BigInt(block.timestamp);
    const grant = data && decodeGrant(data, timestamp);
    if (!grant || grant.grantId === zeroHash || grant.wallet !== getAddress(wallet)) {
      return NextResponse.json({ error: "No matching grant for this wallet. For revoked grants, use the grant ID." }, { status: 404 });
    }
    return NextResponse.json({ data, timestamp: timestamp.toString(), block: BigInt(block.number).toString() });
  } catch {
    return NextResponse.json({ error: "Could not read the Atlantic registry. Try refreshing." }, { status: 502 });
  }
}
