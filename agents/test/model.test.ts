import { expect, it, vi } from "vitest";
import { generateText } from "ai";
import { gatewayDecision, run } from "../src/trading-agent.js";
import { demo, demoJob } from "../src/demo.js";

vi.mock("ai", async importActual => ({
  ...await importActual<typeof import("ai")>(),
  createGateway: () => () => "mock-model",
  generateText: vi.fn()
}));

const call = { toolName: "execute", input: {} };
it.each([
  [[], false],
  [[{ toolName: "skip", input: {} }], false],
  [[call, call], false],
  [[{ ...call, invalid: true }], false],
  [[{ ...call, input: { data: "unexpected" } }], false],
  [[call], true]
] as const)("requires exactly one valid model decision %#", async (toolCalls, accepted) => {
  vi.mocked(generateText).mockResolvedValueOnce({ toolCalls } as any);
  const api = demo();
  const send = vi.spyOn(api, "execute");
  const task = run(demoJob, api, vi.fn(), new AbortController().signal, true,
    gatewayDecision("mock", "test-only-placeholder"));
  if (accepted) await task;
  else await expect(task).rejects.toThrow("MODEL_DECLINED");
  expect(send).toHaveBeenCalledTimes(accepted ? 1 : 0);
  const request = vi.mocked(generateText).mock.calls.at(-1)![0];
  expect(request.prompt).not.toMatch(/0x|test-only-placeholder/);
  expect(request.tools?.execute.execute).toBeUndefined();
});
