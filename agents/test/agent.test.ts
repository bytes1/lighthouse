import { expect, it, vi } from "vitest";
import { existsSync, mkdtempSync, readFileSync, unlinkSync, rmdirSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { demo, demoJob as job } from "../src/demo.js";
import { atlantic, matchesDemoCode } from "../src/atlantic.js";
import { pathFor, submitted, withJob } from "../src/history.js";
import { createTools, minimum, run } from "../src/trading-agent.js";

const signal = new AbortController().signal;
const snapshot = await demo().read();

it("executes once after two simulations and reports no simulated fee or payer", async () => {
  const api = demo();
  const execute = vi.spyOn(api, "execute");
  const simulate = vi.spyOn(api, "simulate");
  const log = vi.fn();
  await run(job, api, log, signal, true);
  expect(simulate).toHaveBeenCalledTimes(2);
  expect(execute).toHaveBeenCalledTimes(1);
  expect(execute.mock.calls[0][0]).toMatchObject({ amountIn: job.amountIn, deadline: 1120n,
    minAmountOut: 1990000000000000000n });
  expect(log).toHaveBeenLastCalledWith("status", { status: "SIMULATED", executed: true,
    broadcast: false, actualFeeWei: null, payer: "UNKNOWN" });
});

it.each([
  [{ active: false }, "GRANT_INACTIVE"], [{ expires: 1015n }, "GRANT_INACTIVE"],
  [{ approved: false }, "SPONSOR_NOT_APPROVED"], [{ perCall: 1n }, "ASSET_LIMIT"],
  [{ assetLeft: 0n }, "ASSET_LIMIT"], [{ input: 0n }, "ASSET_LIMIT"],
  [{ output: job.refillBelow }, "RESERVE_SUFFICIENT"], [{ callsLeft: 0 }, "GAS_LIMIT"],
  [{ gasCap: 10n }, "GAS_LIMIT"], [{ gasLeft: 1n }, "GAS_LIMIT"],
  [{ nonce: 1n }, "STALE_JOB"], [{ time: 1120n }, "STALE_JOB"]
] as const)("stops before signing when a second read changes %#", async (patch, reason) => {
  const api = demo();
  vi.spyOn(api, "read").mockResolvedValueOnce(snapshot).mockResolvedValue({ ...snapshot, ...patch });
  const send = vi.spyOn(api, "execute");
  await expect(run(job, api, vi.fn(), signal, true)).rejects.toThrow(reason);
  expect(send).not.toHaveBeenCalled();
});

it("rounds up and rejects adverse repricing", async () => {
  expect(minimum({ ...job, minimumOut: 1n }, 201n)).toEqual(200n);
  expect(() => minimum(job, 1n)).toThrow("QUOTE_BELOW_FLOOR");
  const api = demo();
  const send = vi.spyOn(api, "execute");
  vi.spyOn(api, "quote").mockResolvedValueOnce(await api.quote()).mockResolvedValue(job.minimumOut);
  await expect(run(job, api, vi.fn(), signal, true)).rejects.toThrow("QUOTE_CHANGED");
  expect(send).not.toHaveBeenCalled();
});

it("gives the decision only numeric results and honors refusal and read-only mode", async () => {
  const api = demo();
  const decide = vi.fn(async () => false);
  const send = vi.spyOn(api, "execute");
  await run(job, api, vi.fn(), signal, false, decide);
  expect(decide).not.toHaveBeenCalled();
  await expect(run(job, api, vi.fn(), signal, true, decide)).rejects.toThrow("MODEL_DECLINED");
  expect(decide).toHaveBeenCalledWith(expect.not.stringContaining("0x"), signal);
  expect(send).not.toHaveBeenCalled();
});

it("blocks out-of-order execution and timed-out runs", async () => {
  const api = demo();
  const send = vi.spyOn(api, "execute");
  await expect(createTools(job, api, signal).execute.execute!({}, { toolCallId: "1", messages: [] }))
    .rejects.toThrow("INVALID_TOOL_ORDER");
  await expect(run(job, api, vi.fn(), AbortSignal.abort(), true)).rejects.toThrow();
  expect(send).not.toHaveBeenCalled();
});

it("never loads the signer on a wrong chain", async () => {
  const load = vi.fn();
  const api = atlantic(job, { endpoint: "local", request: vi.fn().mockResolvedValue("0x1") }, vi.fn(), signal, load);
  await expect(api.read()).rejects.toThrow("WRONG_CHAIN");
  expect(load).not.toHaveBeenCalled();
});

for (const name of ["MockUSDC", "DemoSwap"] as const) {
  const artifact = "../contracts/out/" + name + ".sol/" + name + ".json";
  it.skipIf(!existsSync(artifact))("verifies the local " + name + " runtime pin", () => {
    const { deployedBytecode } = JSON.parse(readFileSync(artifact, "utf8"));
    expect(matchesDemoCode(deployedBytecode.object, name)).toBe(true);
    expect(matchesDemoCode("0xff" + deployedBytecode.object.slice(4), name)).toBe(false);
  });
}

it("preserves a hash across a timeout, blocks concurrent jobs and refuses replay", async () => {
  const dir = mkdtempSync(join(tmpdir(), "lighthouse-job-"));
  const hash = "0x" + "a".repeat(64);
  const output = vi.spyOn(console, "log").mockImplementation(() => {});
  try {
    expect(() => pathFor(dir, "../bad")).toThrow("INVALID_JOB_ID");
    await expect(withJob(dir, "one", job.agent, async log => {
      await expect(withJob(dir, "two", job.agent, vi.fn())).rejects.toThrow("AGENT_LOCKED");
      log("submission", { hash, nonce: "1" });
      throw new Error("private provider text");
    })).rejects.toThrow("private provider text");
    expect(submitted(dir, "one").hash).toBe(hash);
    await expect(withJob(dir, "two", job.agent, async log => {
      log("submission", { hash, nonce: "1" });
    })).rejects.toThrow("NONCE_ALREADY_RESERVED");
    expect(readFileSync(pathFor(dir, "one"), "utf8")).not.toContain("private provider text");
    await expect(withJob(dir, "one", job.agent, vi.fn())).rejects.toThrow("JOB_ALREADY_EXISTS");
  } finally {
    output.mockRestore();
    unlinkSync(pathFor(dir, "one"));
    unlinkSync(pathFor(dir, "two"));
    unlinkSync(join(dir, job.agent + "-1.submitted"));
    rmdirSync(dir);
  }
});
