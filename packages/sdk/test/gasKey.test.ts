import util from "node:util";
import { describe, expect, it } from "vitest";
import { getAddress, type Hex } from "viem";
import {
  AgentActionKind,
  OP_APPROVED_SWAP,
  OP_ERC20_TRANSFER,
  SponsorApprovalStatus,
  buildAgentApprovedSwapOperation,
  buildAgentErc20TransferOperation,
  buildCreateGasKeyParams,
  buildUpdateGasKeyParams,
  computeCreateGasKeyDigest,
  computeRevokeGasKeyDigest,
  computeUpdateGasKeyDigest,
  encodeAuthorizeGasKeyCalldata,
  encodeExecuteWithGasKeyCalldata,
  encodeRevokeGasKeyCalldata,
  encodeUpdateGasKeyCalldata,
  formatGasKeyGrantView,
  generateAgentGasKey,
  type RawGasKeyGrant
} from "../src/gasKey.js";
import { ZERO_ADDRESS } from "../src/sponsoredTx.js";

// Cross-verified against Foundry GasKeyTest::testPasskeyAuthorizeAgentAndIndependentSponsorConsent()
const FOUNDRY_GASKEY_VECTOR = {
  chainId: 688689n,
  wallet: getAddress("0x1b5898E6F83319A4FD289D7F28585bEA4c243AB6"),
  params: buildCreateGasKeyParams({
    agent: getAddress("0x0000000000000000000000000000000000A11111"),
    sponsor: getAddress("0x0000000000000000000000000000000000590050"),
    allowedOpsMask: OP_ERC20_TRANSFER | OP_APPROVED_SWAP,
    allowedToken: getAddress("0xa0Cb889707d426A7A386870A03bc70d1b0697598"),
    allowedOutputToken: getAddress("0x1d1499e622D69689cdf9004d05Ec547d650Ff211"),
    allowedAdapter: getAddress("0x212224D2F2d262cd093eE13240ca4873fcCBbA3C"),
    allowedRecipient: getAddress("0x0000000000000000000000000000000000E11111"),
    maxAssetSpend: 500_000_000n,
    maxSpendPerTx: 200_000_000n,
    requestedGasBudget: 500_000_000_000_000_000n,
    requestedMaxGasPerTx: 300_000n,
    requestedTxQuota: 10,
    validAfter: 1_700_000_000n,
    validUntil: 1_700_003_600n
  }),
  opNonce: 0n,
  deadline: 1_700_000_300n,
  allowedRelayer: getAddress("0x0000000000000000000000000000000000beef02"),
  expectedDigest: "0xa00d7cf4ed9fc22320e7f0332b19bb43b69068d916e51b3644477ef45c2b00e1" as Hex
};

describe("Lighthouse GasKey SDK helpers", () => {
  it("generates secp256k1 agent keys locally and redacts private keys on serialization/inspect", () => {
    const key = generateAgentGasKey();
    expect(key.address).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(key.privateKey).toMatch(/^0x[0-9a-fA-F]{64}$/);
    expect(JSON.stringify(key)).not.toContain(key.privateKey);
    expect(JSON.stringify(key)).toContain("[REDACTED]");
    expect(util.inspect(key)).not.toContain(key.privateKey);
    expect(util.inspect(key)).toContain("[REDACTED]");
  });

  it("matches Foundry GasKey EIP-712 digest exactly and binds wallet/chain/nonce/version", () => {
    const digest = computeCreateGasKeyDigest({
      chainId: FOUNDRY_GASKEY_VECTOR.chainId,
      walletAddress: FOUNDRY_GASKEY_VECTOR.wallet,
      createParams: FOUNDRY_GASKEY_VECTOR.params,
      opNonce: FOUNDRY_GASKEY_VECTOR.opNonce,
      deadline: FOUNDRY_GASKEY_VECTOR.deadline,
      allowedRelayer: FOUNDRY_GASKEY_VECTOR.allowedRelayer
    });
    expect(digest).toBe(FOUNDRY_GASKEY_VECTOR.expectedDigest);

    // Changing chain, wallet, nonce, or gas request changes digest
    expect(
      computeCreateGasKeyDigest({
        chainId: 1n,
        walletAddress: FOUNDRY_GASKEY_VECTOR.wallet,
        createParams: FOUNDRY_GASKEY_VECTOR.params,
        opNonce: 0n,
        deadline: FOUNDRY_GASKEY_VECTOR.deadline
      })
    ).not.toBe(digest);

    const sampleGrantId =
      "0x1111111111111111111111111111111111111111111111111111111111111111" as Hex;
    const upd = buildUpdateGasKeyParams({
      grantId: sampleGrantId,
      expectedAuthVersion: 1,
      sponsor: FOUNDRY_GASKEY_VECTOR.params.sponsor,
      allowedOpsMask: OP_ERC20_TRANSFER,
      allowedToken: FOUNDRY_GASKEY_VECTOR.params.allowedToken,
      allowedRecipient: FOUNDRY_GASKEY_VECTOR.params.allowedRecipient,
      maxAssetSpend: 600_000_000n,
      maxSpendPerTx: 200_000_000n,
      requestedGasBudget: 500_000_000_000_000_000n,
      requestedMaxGasPerTx: 300_000n,
      requestedTxQuota: 10,
      validAfter: 1_700_000_000n,
      validUntil: 1_700_003_600n
    });
    const upd1 = computeUpdateGasKeyDigest({
      chainId: 688689n,
      walletAddress: FOUNDRY_GASKEY_VECTOR.wallet,
      updateParams: upd,
      opNonce: 1n,
      deadline: 1_700_000_300n
    });
    const upd2 = computeUpdateGasKeyDigest({
      chainId: 688689n,
      walletAddress: FOUNDRY_GASKEY_VECTOR.wallet,
      updateParams: { ...upd, expectedAuthVersion: 2 },
      opNonce: 1n,
      deadline: 1_700_000_300n
    });
    expect(upd1).not.toBe(upd2);

    const rev1 = computeRevokeGasKeyDigest({
      chainId: 688689n,
      walletAddress: FOUNDRY_GASKEY_VECTOR.wallet,
      grantId: sampleGrantId,
      expectedAuthVersion: 1,
      opNonce: 2n,
      deadline: 1_700_000_300n
    });
    expect(rev1).toHaveLength(66);
  });

  it("constructs scoped agent operations and calldata while rejecting invalid configurations", () => {
    const sampleGrantId =
      "0x2222222222222222222222222222222222222222222222222222222222222222" as Hex;
    const transferOp = buildAgentErc20TransferOperation({
      grantId: sampleGrantId,
      tokenIn: FOUNDRY_GASKEY_VECTOR.params.allowedToken,
      recipient: FOUNDRY_GASKEY_VECTOR.params.allowedRecipient,
      amountIn: 100_000_000n,
      deadline: 1_700_000_500n
    });
    expect(transferOp.kind).toBe(AgentActionKind.ERC20_TRANSFER);
    expect(transferOp.tokenOut).toBe(ZERO_ADDRESS);

    const swapOp = buildAgentApprovedSwapOperation({
      grantId: sampleGrantId,
      walletAddress: FOUNDRY_GASKEY_VECTOR.wallet,
      tokenIn: FOUNDRY_GASKEY_VECTOR.params.allowedToken,
      tokenOut: FOUNDRY_GASKEY_VECTOR.params.allowedOutputToken,
      adapter: FOUNDRY_GASKEY_VECTOR.params.allowedAdapter,
      amountIn: 50_000_000n,
      minAmountOut: 25_000_000_000_000_000_000n,
      deadline: 1_700_000_500n
    });
    expect(swapOp.kind).toBe(AgentActionKind.APPROVED_SWAP);
    expect(swapOp.recipient).toBe(FOUNDRY_GASKEY_VECTOR.wallet);

    const dummyAssertion = {
      authenticatorData: "0x" + "00".repeat(37),
      clientDataJSON: "{}",
      r: ("0x" + "01".padStart(64, "0")) as Hex,
      s: ("0x" + "01".padStart(64, "0")) as Hex
    } as const;

    expect(
      encodeAuthorizeGasKeyCalldata({
        createParams: FOUNDRY_GASKEY_VECTOR.params,
        opNonce: 0n,
        deadline: 1_700_000_300n,
        assertion: { ...dummyAssertion, authenticatorData: dummyAssertion.authenticatorData as Hex }
      }).length
    ).toBeGreaterThan(10);

    expect(
      encodeUpdateGasKeyCalldata({
        updateParams: buildUpdateGasKeyParams({
          grantId: sampleGrantId,
          expectedAuthVersion: 1,
          allowedOpsMask: OP_ERC20_TRANSFER,
          allowedToken: FOUNDRY_GASKEY_VECTOR.params.allowedToken,
          allowedRecipient: FOUNDRY_GASKEY_VECTOR.params.allowedRecipient,
          maxAssetSpend: 500_000_000n,
          maxSpendPerTx: 200_000_000n,
          validAfter: 1_700_000_000n,
          validUntil: 1_700_003_600n
        }),
        opNonce: 1n,
        deadline: 1_700_000_300n,
        assertion: { ...dummyAssertion, authenticatorData: dummyAssertion.authenticatorData as Hex }
      }).length
    ).toBeGreaterThan(10);

    expect(
      encodeRevokeGasKeyCalldata({
        grantId: sampleGrantId,
        expectedAuthVersion: 1,
        opNonce: 2n,
        deadline: 1_700_000_300n,
        assertion: { ...dummyAssertion, authenticatorData: dummyAssertion.authenticatorData as Hex }
      }).length
    ).toBeGreaterThan(10);

    expect(encodeExecuteWithGasKeyCalldata(swapOp).length).toBeGreaterThan(10);

    // Reject zero minAmountOut on swap
    expect(() =>
      buildAgentApprovedSwapOperation({
        grantId: sampleGrantId,
        walletAddress: FOUNDRY_GASKEY_VECTOR.wallet,
        tokenIn: FOUNDRY_GASKEY_VECTOR.params.allowedToken,
        tokenOut: FOUNDRY_GASKEY_VECTOR.params.allowedOutputToken,
        adapter: FOUNDRY_GASKEY_VECTOR.params.allowedAdapter,
        amountIn: 50_000_000n,
        minAmountOut: 0n,
        deadline: 1_700_000_500n
      })
    ).toThrow(/positive/i);

    // Reject sponsor gas request without sponsor address
    expect(() =>
      buildCreateGasKeyParams({
        agent: FOUNDRY_GASKEY_VECTOR.params.agent,
        allowedOpsMask: OP_ERC20_TRANSFER,
        allowedToken: FOUNDRY_GASKEY_VECTOR.params.allowedToken,
        allowedRecipient: FOUNDRY_GASKEY_VECTOR.params.allowedRecipient,
        maxAssetSpend: 100n,
        maxSpendPerTx: 50n,
        requestedGasBudget: 1000n,
        validAfter: 100n,
        validUntil: 200n
      })
    ).toThrow(/zero/i);
  });

  it("formats GasKey grant views and keeps PENDING sponsorship distinct from APPROVED", () => {
    const pendingGrant: RawGasKeyGrant = {
      grantId: "0x3333333333333333333333333333333333333333333333333333333333333333",
      wallet: FOUNDRY_GASKEY_VECTOR.wallet,
      agent: FOUNDRY_GASKEY_VECTOR.params.agent,
      sponsor: FOUNDRY_GASKEY_VECTOR.params.sponsor,
      createdAt: 1_700_000_000n,
      allowedOpsMask: OP_ERC20_TRANSFER,
      allowedToken: FOUNDRY_GASKEY_VECTOR.params.allowedToken,
      allowedOutputToken: ZERO_ADDRESS,
      allowedAdapter: ZERO_ADDRESS,
      allowedRecipient: FOUNDRY_GASKEY_VECTOR.params.allowedRecipient,
      maxAssetSpend: 500_000_000n,
      maxSpendPerTx: 200_000_000n,
      requestedGasBudget: 500_000_000_000_000_000n,
      requestedMaxGasPerTx: 300_000n,
      requestedTxQuota: 10,
      sponsorStatus: SponsorApprovalStatus.PENDING,
      approvedGasBudget: 0n,
      approvedMaxGasPerTx: 0n,
      approvedTxQuota: 0,
      validAfter: 1_700_000_000n,
      validUntil: 1_700_003_600n,
      authVersion: 1,
      revoked: false,
      assetSpent: 150_000_000n,
      assetExecutions: 1,
      gasSpentWei: 0n,
      gasTxUsed: 0
    };

    const view = formatGasKeyGrantView(pendingGrant, 1_700_000_100n);
    expect(view.sponsorStatusLabel).toBe("PENDING");
    expect(view.isAssetWindowActive).toBe(true);
    expect(view.isSponsorApproved).toBe(false);
    expect(view.remainingAssetSpend).toBe(350_000_000n);
    expect(view.remainingApprovedGasBudget).toBe(0n);
    expect(view.remainingApprovedTxQuota).toBe(0);
  });
});
