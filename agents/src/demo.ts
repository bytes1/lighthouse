import { jobSchema, type Adapter } from "./trading-agent.js";

// Fixed, offline fixture. No RPC, signer, model, or manufactured transaction receipts.
export const demoJob = jobSchema.parse({
  wallet: "0x" + "1".repeat(40), agent: "0x" + "2".repeat(40),
  tokenIn: "0x" + "3".repeat(40), tokenOut: "0x" + "4".repeat(40), adapter: "0x" + "5".repeat(40),
  grantId: "0x" + "6".repeat(64), amountIn: "1000000", refillBelow: "3000000000000000000",
  minimumOut: "1900000000000000000", slippageBps: 50, gasLimit: "450000",
  maxFeePerGas: "10000000000", maxReservationWei: "5000000000000000"
});

export function demo(): Adapter {
  let executed = false;
  const quote = 2n * 10n ** 18n;
  return {
    async read() {
      return {
        input: 5000000n, output: 0n, assetLeft: 4000000n, perCall: 1000000n,
        gasLeft: 20000000000000000n, callsLeft: 3, gasCap: 500000n,
        time: 1000n, expires: 4000n, active: true, approved: true, nonce: 0n
      };
    },
    async quote() { return quote; },
    async simulate() { return quote; },
    async execute() { executed = true; },
    async status() {
      return { status: "SIMULATED", executed, broadcast: false, actualFeeWei: null, payer: "UNKNOWN" };
    }
  };
}
