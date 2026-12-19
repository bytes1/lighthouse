import { beforeEach, expect, it, vi } from "vitest";
import { parseEther, zeroHash } from "viem";
import { reserveHostedFee } from "../lib/server/hostedBudget";

const store = vi.hoisted(() => ({ get: vi.fn(), put: vi.fn() }));
vi.mock("@vercel/blob", () => store);
const sender = "0x1111111111111111111111111111111111111111";
const other = "0x2222222222222222222222222222222222222222";
const start = Date.parse("2026-12-19T23:59:40Z");
const reserve = (nonce: bigint, now = start, fee = 1n) =>
  reserveHostedFee(sender, other, nonce, fee, zeroHash, now);

beforeEach(() => {
  vi.resetAllMocks();
  let data = "", version = 0;
  store.get.mockImplementation(async () => !data ? null : {
    stream: new Response(data).body, statusCode: 200, blob: { etag: String(version) }
  });
  store.put.mockImplementation(async (_path, next, options) => {
    if (version ? options.ifMatch !== String(version) : options.allowOverwrite !== false) throw Error("Conflict");
    data = next;
    version++;
  });
});

it("lets one instance reserve a nonce during both creation and update", async () => {
  for (const nonce of [7n, 8n]) {
    const results = await Promise.all([reserve(nonce), reserve(nonce)]);
    expect(results.filter(x => !x)).toHaveLength(1);
    expect(await reserve(nonce)).toMatch(/pending/);
  }
  expect(store.get).toHaveBeenCalledWith(expect.any(String), { access: "private", useCache: false });
  expect(store.put).toHaveBeenLastCalledWith(expect.any(String), expect.any(String),
    expect.objectContaining({ access: "private", ifMatch: "1", addRandomSuffix: false }));
});

it("keeps rolling limits over midnight and resets daily reservations", async () => {
  expect(await reserve(1n, start, parseEther("0.03"))).toBeUndefined();
  expect(await reserve(2n)).toMatch(/daily/);
  expect(await reserve(2n, start + 21000)).toBeUndefined();
  expect(await reserve(3n, start + 22000)).toBeUndefined();
  expect(await reserve(4n, start + 23000)).toMatch(/minute/);
  expect(await reserve(4n, start + 60000)).toBeUndefined();
});

it("fails closed on storage failure and incomplete versions", async () => {
  store.get.mockRejectedValueOnce(Error("Unavailable")).mockResolvedValueOnce({ statusCode: 200, blob: {} });
  expect(await reserve(0n)).toMatch(/No transaction sent/);
  expect(await reserve(0n)).toMatch(/No transaction sent/);
  expect(store.put).not.toHaveBeenCalled();
});
