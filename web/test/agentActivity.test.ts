import { expect, it } from "vitest";
import { encodeAbiParameters, padHex, parseAbiParameters, toEventSelector, type Address, type Hex } from "viem";
import type { NormalizedTransactionReceipt } from "@lighthouse/sdk";
import { decodeAgentActivity } from "../lib/server/agentActivity";
import { mergeActivity, type WalletActivityRecord } from "../lib/lighthouse/activityStore";

const address = (digit: string) => ("0x" + digit.repeat(40)) as Address;
const [wallet, registry, agent, recipient, token] = ["1", "2", "3", "4", "5"].map(address);
const grant = padHex("0x12");
const usage = toEventSelector("GasKeyAssetUsed(bytes32,address,uint256,uint256,uint32)");
const execution = toEventSelector("GasKeyExecuted(bytes32,address,uint8,address,address,address,uint256,uint256)");
const receipt: NormalizedTransactionReceipt = {
  txHash: padHex("0xab"), from: agent, to: wallet, blockNumber: 123n, transactionIndex: 0,
  succeeded: true, status: "0x1", type: "0x2", gasUsed: 100n, effectiveGasPrice: 1n, cumulativeGasUsed: 100n,
  logs: [
    { address: registry, topics: [usage, grant, padHex(wallet)], data: "0x" },
    { address: wallet, topics: [execution, grant, padHex(agent), padHex("0x00")],
      data: encodeAbiParameters(parseAbiParameters("address,address,address,uint256,uint256"),
        [token, address("0"), recipient, 100000n, 0n]) }
  ]
};

it("reads the recipient and amount from the wallet event paired with registry usage", () => {
  expect(decodeAgentActivity(wallet, registry, receipt)).toMatchObject({
    agent, recipient, grantId: grant, amountRaw: "100000", kind: "AGENT_TRANSFER", tokenAddress: token
  });
});

it("rejects unrelated, failed and incomplete receipts", () => {
  for (const override of [{ from: recipient }, { succeeded: false }, { logs: receipt.logs.slice(1) },
    { logs: receipt.logs.slice(0, 1) }, { to: registry }]) {
    expect(decodeAgentActivity(wallet, registry, { ...receipt, ...override })).toBeNull();
  }
});

it("merges cached and new history by hash, newest first, scoped to one wallet", () => {
  const row = (txHash: Hex, blockNumber: string, walletAddress = wallet) =>
    ({ txHash, blockNumber, walletAddress } as WalletActivityRecord);
  expect(mergeActivity(wallet, [row("0xaa", "8"), row("0xBB", "9"), row("0xbb", "10"),
    row("0xcc", "11", recipient)])).toEqual([row("0xbb", "10"), row("0xaa", "8")]);
});
