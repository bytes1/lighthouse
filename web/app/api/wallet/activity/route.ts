import { NextRequest, NextResponse } from "next/server";
import { getAddress, isAddress, zeroAddress } from "viem";
import { LIGHTHOUSE_WEB_CONFIG as config } from "@/config/lighthouse";
import { walletRpc } from "@/lib/server/walletRpc";
import { readAgentActivity } from "@/lib/server/agentActivity";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const address = request.nextUrl.searchParams.get("wallet") ?? "";
  const cursor = request.nextUrl.searchParams.get("before");
  if (!isAddress(address) || address === zeroAddress || (cursor !== null && !/^[1-9]\d{0,11}$/.test(cursor))) {
    return NextResponse.json({ error: "Invalid wallet or block." }, { status: 400 });
  }
  try {
    const rpc = walletRpc(config.network.rpcUrl, { timeoutMs: 6000 });
    const page = await readAgentActivity(rpc, getAddress(address), cursor ? Number(cursor) : undefined);
    return NextResponse.json(page, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not sync Atlantic activity." }, { status: 503 });
  }
}
