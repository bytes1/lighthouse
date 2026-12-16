import { createGateway, generateText, tool } from "ai";
import { z } from "zod";
import { getAddress, isAddress, zeroAddress, type Hex } from "viem";
import { buildAgentApprovedSwapOperation, type AgentOperation } from "@lighthouse/sdk";

const address = z.string().refine(value => isAddress(value) && value !== zeroAddress).transform(value => getAddress(value));
const units = z.string().regex(/^[1-9]\d{0,77}$/).transform(BigInt).refine(n => n < 2n ** 256n);
export const jobSchema = z.strictObject({
  wallet: address, agent: address, tokenIn: address, tokenOut: address, adapter: address,
  grantId: z.string().regex(/^0x[0-9a-f]{64}$/i).transform(value => value.toLowerCase() as Hex),
  amountIn: units, refillBelow: units, minimumOut: units,
  slippageBps: z.number().int().min(0).max(100),
  gasLimit: units.refine(n => n <= 1_200_000n),
  maxFeePerGas: units.refine(n => n <= 50_000_000_000n),
  maxReservationWei: units
}).refine(j => new Set([j.wallet, j.agent, j.tokenIn, j.tokenOut, j.adapter]).size === 5)
  .refine(j => j.gasLimit * j.maxFeePerGas <= j.maxReservationWei);
export type Job = z.infer<typeof jobSchema>;
export type Snapshot = {
  input: bigint; output: bigint; assetLeft: bigint; perCall: bigint; gasLeft: bigint;
  callsLeft: number; gasCap: bigint; expires: bigint; time: bigint; nonce: bigint;
  active: boolean; approved: boolean;
};
export type Log = (event: string, fields?: Record<string, unknown>) => void;
export interface Adapter {
  read(): Promise<Snapshot>;
  quote(): Promise<bigint>;
  simulate(op: AgentOperation, nonce: bigint): Promise<bigint>;
  execute(op: AgentOperation, nonce: bigint): Promise<void>;
  status(): Promise<Record<string, unknown>>;
}

export class Denied extends Error {}
export function requireSafe(condition: unknown, reason: string): asserts condition {
  if (!condition) throw new Denied(reason);
}

export function checkLimits(job: Job, s: Snapshot) {
  requireSafe(s.active && s.expires > s.time + 15n, "GRANT_INACTIVE");
  requireSafe(s.approved, "SPONSOR_NOT_APPROVED");
  requireSafe(s.output < job.refillBelow, "RESERVE_SUFFICIENT");
  requireSafe(job.amountIn <= s.input && job.amountIn <= s.assetLeft && job.amountIn <= s.perCall, "ASSET_LIMIT");
  requireSafe(s.callsLeft > 0 && job.gasLimit <= s.gasCap &&
    job.gasLimit * job.maxFeePerGas <= s.gasLeft, "GAS_LIMIT");
}

export function minimum(job: Job, quote: bigint) {
  requireSafe(quote >= job.minimumOut, "QUOTE_BELOW_FLOOR");
  const bounded = (quote * BigInt(10000 - job.slippageBps) + 9999n) / 10000n;
  return bounded > job.minimumOut ? bounded : job.minimumOut;
}

const noArgs = z.strictObject({});
// No tool accepts addresses, amounts, text, calldata or credentials from the model.
export function createTools(job: Job, api: Adapter, signal: AbortSignal) {
  let state: Snapshot;
  let op: AgentOperation;
  let stage = 0;
  function enter(expected: number) {
    signal.throwIfAborted();
    requireSafe(stage === expected, "INVALID_TOOL_ORDER");
    stage = -1; // A failed or concurrent call cannot advance the state machine.
  }
  return {
    read: tool({
      description: "Check the fixed wallet reserve, grant and sponsor limits.", inputSchema: noArgs,
      execute: async () => {
        enter(0);
        state = await api.read();
        checkLimits(job, state);
        stage = 1;
        return { output: String(state.output), refillBelow: String(job.refillBelow),
          assetLeft: String(state.assetLeft), gasLeft: String(state.gasLeft), callsLeft: state.callsLeft };
      }
    }),
    quote: tool({
      description: "Quote the fixed mock-token pair on DemoSwap.", inputSchema: noArgs,
      execute: async () => {
        enter(1);
        const quote = await api.quote();
        op = buildAgentApprovedSwapOperation({
          walletAddress: job.wallet, grantId: job.grantId, tokenIn: job.tokenIn, tokenOut: job.tokenOut,
          adapter: job.adapter, amountIn: job.amountIn, minAmountOut: minimum(job, quote),
          deadline: state.expires < state.time + 120n ? state.expires : state.time + 120n
        });
        stage = 2;
        return { amountIn: String(job.amountIn), quote: String(quote), minimumOut: String(op.minAmountOut) };
      }
    }),
    simulate: tool({
      description: "Check the exact swap and sponsorship without broadcasting.", inputSchema: noArgs,
      execute: async () => {
        enter(2);
        const output = await api.simulate(op, state.nonce);
        requireSafe(output >= op.minAmountOut, "SIMULATED_SLIPPAGE");
        stage = 3;
        return { output: String(output), reservationWei: String(job.gasLimit * job.maxFeePerGas) };
      }
    }),
    execute: tool({
      description: "Request one pre-approved reserve refill at the simulated limits.", inputSchema: noArgs,
      execute: async () => {
        enter(3);
        const latest = await api.read();
        checkLimits(job, latest);
        requireSafe(latest.nonce === state.nonce && latest.time < op.deadline, "STALE_JOB");
        requireSafe(await api.quote() >= op.minAmountOut, "QUOTE_CHANGED");
        requireSafe(await api.simulate(op, state.nonce) >= op.minAmountOut, "SIMULATED_SLIPPAGE");
        signal.throwIfAborted();
        await api.execute(op, state.nonce);
        stage = 4;
        return { attempted: true };
      }
    }),
    status: tool({
      description: "Inspect the original transaction without resubmitting.", inputSchema: noArgs,
      execute: async () => {
        enter(4);
        return api.status();
      }
    })
  };
}

type Decision = (context: string, signal: AbortSignal) => Promise<boolean>;

export function gatewayDecision(model: string, apiKey: string): Decision {
  const gateway = createGateway({ apiKey });
  return async (context, abortSignal) => {
    // Give the provider a schema only. Dispatch locally after checking the entire response.
    const result = await generateText({
      model: gateway(model), maxRetries: 0, maxOutputTokens: 256, abortSignal,
      prompt: "Refill the mock output reserve only if it is below threshold and simulation satisfies the floor. Otherwise skip. Values are integer base units. " + context,
      tools: {
        execute: tool({ inputSchema: noArgs, description: "Request one refill within the simulated limits." }),
        skip: tool({ inputSchema: noArgs, description: "Stop this job without spending." })
      },
      toolChoice: "required"
    });
    const [call] = result.toolCalls;
    return result.toolCalls.length === 1 && call.toolName === "execute" &&
      !call.invalid && noArgs.safeParse(call.input).success;
  };
}

export async function run(job: Job, api: Adapter, log: Log, signal: AbortSignal,
  execute: boolean, decide?: Decision) {
  const tools = createTools(job, api, signal);
  const context: Record<string, unknown> = {};
  for (const name of ["read", "quote", "simulate", "execute", "status"] as const) {
    if (name === "execute") {
      if (!execute) { log("READ_ONLY"); return; }
      if (decide) requireSafe(await decide(JSON.stringify(context), signal), "MODEL_DECLINED");
    }
    const output = await tools[name].execute!({}, { toolCallId: name, messages: [], abortSignal: signal });
    context[name] = output;
    log(name, output as Record<string, unknown>);
  }
}
