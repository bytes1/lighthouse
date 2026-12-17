import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { GET } from "../app/api/network/status/route";

const status = "http://localhost:3000/api/network/status?view=";
function mockRpc(chain = "0xa8231") {
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
    const { method, id } = JSON.parse(String(init.body));
    calls.push(method);
    if (method !== "eth_chainId" && method !== "eth_blockNumber") {
      return new Response(null, { status: 429 });
    }
    return Response.json({ jsonrpc: "2.0", id, result: method === "eth_chainId" ? chain : "0x10" });
  });
  return calls;
}

describe("Atlantic connection status", () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it("uses only two RPC reads for navigation", async () => {
    const calls = mockRpc();
    const response = await GET(new NextRequest(status + "connection"));
    expect(await response.json()).toEqual({ rpcReachable: true, chainId: 688689, blockNumber: "16" });
    expect(calls.sort()).toEqual(["eth_blockNumber", "eth_chainId"]);
  });

  it("keeps the chain online when wallet and registry reads are throttled", async () => {
    const calls = mockRpc();
    const response = await GET(new NextRequest(status + "dashboard&wallet=0x1111111111111111111111111111111111111111"));
    expect(await response.json()).toMatchObject({
      rpcReachable: true, watchedWallet: { nativeBalanceWei: null, deployed: null },
      sponsorRegistry: { paused: null }, contractCode: { walletFactory: null }
    });
    expect(calls).toContain("eth_getBalance");
  });

  it("rejects a response from the wrong network", async () => {
    mockRpc("0x1");
    const response = await GET(new NextRequest(status + "connection"));
    expect((await response.json()).rpcReachable).toBe(false);
  });
});
