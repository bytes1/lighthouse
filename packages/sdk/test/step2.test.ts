import { describe, expect, it, vi } from "vitest";
import { stringToHex, type PublicClient } from "viem";
import { previewStep2, step2, step2Plan } from "../src/step2.js";

function fixture(overrides: Record<string, unknown> = {}) {
  const values: Record<string, unknown> = {
    granted: false, remainingBudgetWei: 0n, allowanceOf: [10n ** 16n, 1n],
    run: 1n, lockedBalanceOf: 10n ** 21n, maxGasPriceOf: 20_000_000_000n,
    checkPayment: [9, 10n ** 15n, 0n], ...overrides
  };
  const readContract = vi.fn(async ({ functionName, address, args, blockNumber }) => {
    expect(blockNumber).toBe(88n);
    if (functionName === "willPay") return address !== step2.challenge;
    if (functionName === "preflightWillPay")
      return [false, stringToHex(!args[0].calls.length ? "INVALID_CALL_COUNT" :
        args[0].calls[0].to === step2.target ? "INVALID_CALLDATA_LEN" : "INVALID_TARGET", { size: 32 })];
    if (!(functionName in values)) throw Error(functionName);
    return values[functionName];
  });
  return {
    getChainId: async () => 688689, getBlockNumber: async () => 88n,
    getBalance: async () => 10n ** 18n, getTransactionCount: async () => 7,
    getGasPrice: async () => 10_000_000_000n, getCode: async () => "0x01", readContract
  } as unknown as PublicClient;
}

describe("independent Step 2 preview", () => {
  it("only plans zero-value run(1) with sequential nonces", () => {
    const plan = step2Plan(7n);
    expect(plan.map(p => p.tx.nonce)).toEqual([7n, 8n, 9n]);
    for (const { tx, ctx } of plan) {
      expect(tx).toMatchObject({ to: step2.target, value: 0n, payerData: "0x" });
      expect(ctx.calls).toEqual([{ to: tx.to, value: 0n, data: tx.data }]);
    }
  });
  it("separates previews from receipts", async () => {
    const report = await previewStep2(fixture());
    expect(report.blockers).toEqual([]);
    expect(report.receipts).toBe("NOT_RUN");
    expect(report.maxSenderCostWei).toBe(3n * 10n ** 15n);
  });
  it("stops on a grant even if depleted", async () => {
    await expect(previewStep2(fixture({ granted: true }))).rejects.toThrow("ungranted");
  });
  it("rejects a different reason and insufficient allowance", async () => {
    const result = await previewStep2(fixture({ checkPayment: [8, 0n, 0n], allowanceOf: [0n, 1n] }));
    expect(result.blockers).toHaveLength(2);
  });
});
