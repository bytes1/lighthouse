import { NextRequest, NextResponse } from "next/server";
import { createHttpJsonRpcTransport } from "@lighthouse/sdk";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import { parseSponsorQuery, readSponsorship } from "@/lib/server/sponsorship";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  let query;
  try {
    query = parseSponsorQuery(request.nextUrl.searchParams);
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }
  const transport = createHttpJsonRpcTransport(LIGHTHOUSE_WEB_CONFIG.network.rpcUrl, { timeoutMs: 8000 });
  try {
    return NextResponse.json(await readSponsorship(transport, query), {
      headers: { "Cache-Control": "no-store" }
    });
  } catch {
    return NextResponse.json({ error: "Unable to read the Atlantic sponsor registry." }, { status: 502 });
  }
}
