import util from "node:util";
import { describe, expect, it } from "vitest";
import { type Hex, keccak256 } from "viem";
import {
  type JsonRpcTransport,
  JsonRpcError,
  buildSponsoredTransactionRequest,
  computePayerDigest,
  computeSenderDigest,
  createLocalSecp256k1Signer,
  decodeSponsoredTransaction,
  encodeContractPayerData,
  inspectSignedSponsoredTransaction,
  pollTransactionReceipt,
  recoverEoaPayer,
  recoverSponsoredSender,
  signEoaPayerAuthorization,
  signSponsoredTransaction,
  submitRawSponsoredTransaction
} from "../src/index.js";

const TEST_SENDER_PK =
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d" as const;
const TEST_PAYER_PK =
  "0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a" as const;
const TEST_CONTRACT = "0x1111111111111111111111111111111111111111" as const;
const TEST_SPONSOR = "0x2222222222222222222222222222222222222222" as const;

describe("nativeAdapter (Part 05)", () => {
  it("redacts private key from LocalSecp256k1Signer properties, JSON, and inspect", () => {
    const signer = createLocalSecp256k1Signer(TEST_SENDER_PK);
    expect(Object.keys(signer)).not.toContain("privateKey");
    expect(JSON.stringify(signer)).not.toContain(TEST_SENDER_PK.slice(2));
    expect(util.inspect(signer)).not.toContain(TEST_SENDER_PK.slice(2));
    expect(JSON.parse(JSON.stringify(signer)).address).toBe(signer.address);
  });

  it("signs, serializes, decodes, and inspects a 0x53 transaction with contract payerData", async () => {
    const signer = createLocalSecp256k1Signer(TEST_SENDER_PK);
    const payerData = encodeContractPayerData({
      claimedSender: signer.address,
      grantId: `0x${"ab".repeat(32)}` as Hex
    });

    const req = buildSponsoredTransactionRequest({
      chainId: 688689n,
      nonce: 7n,
      maxPriorityFeePerGas: 1_000_000_000n,
      maxFeePerGas: 2_000_000_000n,
      gasLimit: 250_000n,
      to: TEST_CONTRACT,
      value: 0n,
      data: "0xdeadbeef",
      payer: TEST_SPONSOR,
      payerData
    });

    const bundle = await signSponsoredTransaction(req, signer);
    expect(bundle.rawTx.startsWith("0x53")).toBe(true);
    expect(bundle.txHash).toBe(keccak256(bundle.rawTx));
    expect(bundle.sender).toBe(signer.address);

    const decoded = decodeSponsoredTransaction(bundle.rawTx);
    expect(decoded.chainId).toBe(688689n);
    expect(decoded.nonce).toBe(7n);
    expect(decoded.payer).toBe(TEST_SPONSOR);
    expect(await recoverSponsoredSender(decoded)).toBe(signer.address);
    expect(computeSenderDigest(decoded)).toBe(bundle.senderDigest);

    const inspected = await inspectSignedSponsoredTransaction(bundle.rawTx);
    expect(inspected.payerDataKind).toBe("CONTRACT_DATA");
    expect(inspected.maxWorstCaseFeeWei).toBe(250_000n * 2_000_000_000n);
  });

  it("produces consistent EOA payer and sender digests across signing and recovery", async () => {
    const senderSigner = createLocalSecp256k1Signer(TEST_SENDER_PK);
    const payerSigner = createLocalSecp256k1Signer(TEST_PAYER_PK);

    const base = {
      chainId: 688689n,
      nonce: 0n,
      maxPriorityFeePerGas: 10n,
      maxFeePerGas: 100n,
      gasLimit: 50_000n,
      to: TEST_CONTRACT,
      value: 0n,
      data: "0x" as Hex,
      accessList: []
    };

    const eoaPayerSig = await signEoaPayerAuthorization(payerSigner, {
      ...base,
      sender: senderSigner.address
    });

    const recoveredPayer = await recoverEoaPayer(
      { ...base, sender: senderSigner.address },
      eoaPayerSig
    );
    expect(recoveredPayer).toBe(payerSigner.address);
    expect(computePayerDigest({ ...base, sender: senderSigner.address })).toHaveLength(66);

    const req = buildSponsoredTransactionRequest({
      ...base,
      payer: payerSigner.address,
      payerData: eoaPayerSig
    });
    const signed = await signSponsoredTransaction(req, senderSigner);
    const inspected = await inspectSignedSponsoredTransaction(signed.rawTx);
    expect(inspected.payerDataKind).toBe("EOA_SIG_65B");
    expect(inspected.recoveredEoaPayer).toBe(payerSigner.address);
  });

  it("rejects malformed payloads and invalid signatures on decode", () => {
    expect(() => decodeSponsoredTransaction("0x02f800")).toThrow();
    expect(() => decodeSponsoredTransaction("0x53")).toThrow();
    expect(() => decodeSponsoredTransaction("0x53deadbeef")).toThrow();
  });

  it("never auto-retries eth_sendRawTransaction on RPC timeout/network error (AMBIGUOUS_SUBMISSION)", async () => {
    let calls = 0;
    const timeoutTransport: JsonRpcTransport = {
      endpoint: "http://mock-rpc",
      async request() {
        calls++;
        throw new Error("The operation was aborted due to timeout");
      }
    };

    const outcome = await submitRawSponsoredTransaction(
      timeoutTransport,
      "0x53dead",
      `0x${"11".repeat(32)}`
    );
    expect(calls).toBe(1);
    expect(outcome.status).toBe("AMBIGUOUS_SUBMISSION");
    if (outcome.status === "AMBIGUOUS_SUBMISSION") {
      expect(outcome.retrySafe).toBe(false);
    }
  });

  it("distinguishes explicit JSON-RPC rejections from replaced/dropped vs confirmed receipts", async () => {
    const rejectedTransport: JsonRpcTransport = {
      endpoint: "http://mock-rpc",
      async request() {
        throw new JsonRpcError(-32000, "insufficient sponsor balance");
      }
    };
    const rejected = await submitRawSponsoredTransaction(rejectedTransport, "0x53dead");
    expect(rejected.status).toBe("RPC_REJECTED");

    const droppedTransport: JsonRpcTransport = {
      endpoint: "http://mock-rpc",
      async request(method) {
        if (method === "eth_getTransactionReceipt") return null;
        if (method === "eth_getTransactionByHash") return null;
        if (method === "eth_getTransactionCount") return "0x5";
        return null;
      }
    };
    const pollDropped = await pollTransactionReceipt(
      droppedTransport,
      `0x${"22".repeat(32)}`,
      {
        maxPolls: 2,
        pollIntervalMs: 1,
        sleepFn: async () => {},
        sender: TEST_SPONSOR,
        submittedNonce: 3n
      }
    );
    expect(pollDropped.status).toBe("REPLACED_OR_DROPPED");

    const revertTransport: JsonRpcTransport = {
      endpoint: "http://mock-rpc",
      async request(method) {
        if (method === "eth_getTransactionReceipt") {
          return {
            transactionHash: `0x${"33".repeat(32)}`,
            blockNumber: "0xa",
            transactionIndex: "0x1",
            status: "0x0",
            gasUsed: "0x5208",
            effectiveGasPrice: "0x3b9aca00",
            cumulativeGasUsed: "0x5208",
            from: TEST_SPONSOR,
            to: TEST_CONTRACT,
            type: "0x53",
            logs: []
          };
        }
        return null;
      }
    };
    const pollRevert = await pollTransactionReceipt(revertTransport, `0x${"33".repeat(32)}`, {
      maxPolls: 1
    });
    expect(pollRevert.status).toBe("CONFIRMED_REVERT");
    if (pollRevert.status === "CONFIRMED_REVERT") {
      expect(pollRevert.receipt.blockNumber).toBe(10n);
      expect(pollRevert.receipt.transactionIndex).toBe(1);
    }
  });
});
