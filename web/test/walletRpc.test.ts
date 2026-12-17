import { afterEach, expect, it, vi } from "vitest";
import { walletRpc } from "../lib/server/walletRpc";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

it("recovers a throttled wallet read once", async () => {
  vi.useFakeTimers();
  const fetch = vi.fn().mockResolvedValueOnce(new Response(null, { status: 429 }))
    .mockResolvedValueOnce(Response.json({ result: "0x1" }));
  vi.stubGlobal("fetch", fetch);
  const result = walletRpc("mock", { timeoutMs: 6000 }).request("eth_call");
  await vi.advanceTimersByTimeAsync(1600);
  expect(await result).toBe("0x1");
  expect(fetch).toHaveBeenCalledTimes(2);
});

it("never retries a throttled transaction submission", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(null, { status: 429 }));
  vi.stubGlobal("fetch", fetch);
  await expect(walletRpc("mock", { timeoutMs: 6000 }).request("eth_sendRawTransaction"))
    .rejects.toThrow("HTTP 429");
  expect(fetch).toHaveBeenCalledTimes(1);
});
