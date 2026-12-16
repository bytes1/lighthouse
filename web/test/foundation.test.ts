import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  PHAROS_ATLANTIC,
  decodeSponsoredTransaction,
  redactForReport
} from "@lighthouse/sdk";
import { LIGHTHOUSE_WEB_CONFIG, hasCustomLighthouseDeployment } from "../config/lighthouse";
import { loadCommittedSecurityLabEvidence } from "../lib/lighthouse/evidenceLoader";
import {
  formatWeiToPhrs,
  validateAddressInput,
  validateGasKeyDraft
} from "../lib/utils";

function collectSourceFiles(dir: string, acc: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (entry === "node_modules" || entry === ".next") continue;
    const st = statSync(full);
    if (st.isDirectory()) {
      collectSourceFiles(full, acc);
    } else if (/\.(ts|tsx|mjs)$/.test(entry)) {
      acc.push(full);
    }
  }
  return acc;
}

describe("Lighthouse web foundation (Part 07)", () => {
  it("imports @lighthouse/sdk workspace package cleanly and loads centralized config without fake deployments", () => {
    expect(LIGHTHOUSE_WEB_CONFIG.network.chainId).toBe(688689);
    expect(PHAROS_ATLANTIC.chainId).toBe(688689);
    expect(typeof decodeSponsoredTransaction).toBe("function");
    expect(redactForReport({ privateKey: "0xabc" })).toEqual({ privateKey: "[REDACTED]" });

    expect(LIGHTHOUSE_WEB_CONFIG.deployments).toMatchObject({
      webAuthnVerifier: "0x4e6a49b021f01fbbA71408de556aA41aC491A426",
      walletFactory: "0x3118372cAc92B14d2C733bA625739f1A31084701",
      gasKeyRegistry: "0xb3A7ab7be5116737b05B7682aCaC62e7D54B1477",
      lighthouseSponsor: "0xc6b9400170389ba5938c6d271b76496cb6aba501",
      mockUsdc: null,
      demoSwap: null
    });
    expect(hasCustomLighthouseDeployment()).toBe(true);
    expect(hasCustomLighthouseDeployment({
      ...LIGHTHOUSE_WEB_CONFIG.deployments, walletFactory: null
    })).toBe(false);
  });

  it("validates watched wallet addresses, formats PHRS balances, and checks GasKey drafts", () => {
    expect(validateAddressInput("").valid).toBe(false);
    expect(validateAddressInput("0x1234").valid).toBe(false);
    const okAddr = validateAddressInput("0x6971878d08a820dcd2ac83a879752788ade4f6c5");
    expect(okAddr.valid).toBe(true);
    expect(okAddr.normalized).toBe("0x6971878D08a820dCd2ac83a879752788aDE4F6C5");

    expect(formatWeiToPhrs(null)).toBe("Unavailable");
    expect(formatWeiToPhrs("1000000000000000000")).toBe("1.00");
    expect(formatWeiToPhrs("1250000000000000000", 2)).toBe("1.25");

    const invalidDraft = validateGasKeyDraft({
      agentName: "",
      agentAddress: "bad",
      actionKind: "ERC20_TRANSFER",
      allowedToken: "",
      allowedRecipient: "bad",
      maxAssetSpend: "10",
      maxSpendPerTx: "20",
      requestedGasBudgetPhrs: "0",
      requestedTxQuota: "0",
      expiryHours: "0"
    });
    expect(invalidDraft.valid).toBe(false);
    expect(Object.keys(invalidDraft.errors).length).toBeGreaterThanOrEqual(5);

    const validDraft = validateGasKeyDraft({
      agentName: "Treasury Agent",
      agentAddress: "0x1111111111111111111111111111111111111111",
      actionKind: "ERC20_TRANSFER",
      allowedToken: "0x2222222222222222222222222222222222222222",
      allowedRecipient: "0x3333333333333333333333333333333333333333",
      maxAssetSpend: "100",
      maxSpendPerTx: "25",
      requestedGasBudgetPhrs: "0.05",
      requestedTxQuota: "3",
      expiryHours: "24"
    });
    expect(validDraft.valid).toBe(true);
  });

  it("loads committed public evidence with truthful labels and never marks synthetic dry-run as Atlantic confirmed", () => {
    const evidence = loadCommittedSecurityLabEvidence();
    expect(evidence.assignedQuotasConsumed).toBe(0);
    expect(evidence.concurrencyPoolConsumed).toBe(0);
    expect(evidence.part01P256.status).toBe("ATLANTIC CONFIRMED — read-only");
    expect(evidence.localSimulation.foundry50Tests.status).toBe("LOCAL PASS");
    expect(evidence.localSimulation.sdk37Tests.status).toBe("LOCAL PASS");
    expect(evidence.localSimulation.syntheticDryRun.status).toBe("SIMULATED");
    expect(evidence.challengeCases.case5A.status).toBe("NOT RUN");
    expect(evidence.challengeCases.case5B.status).toBe("NOT RUN");
    expect(evidence.challengeCases.caseBControl.status).toBe("NOT RUN");
    expect(evidence.challengeCases.case5C.status).toBe("NOT RUN");
    expect(evidence.prerequisites.status).toBe("BLOCKED");
  });

  it("never references server-side private key env vars or database ORMs across web source files", () => {
    const webRoot = path.resolve(__dirname, "..");
    const files = collectSourceFiles(webRoot);
    const forbidden = [
      "DEV_SENDER_PRIVATE_KEY",
      "DEPLOYER_PRIVATE_KEY",
      "ACCOUNT_A_PRIVATE_KEY",
      "ACCOUNT_B_PRIVATE_KEY",
      "ACCOUNT_C_PRIVATE_KEY",
      "SPONSOR_ADMIN_PRIVATE_KEY",
      "RELAYER_PRIVATE_KEY",
      "@neondatabase/serverless",
      "prisma",
      "drizzle-orm"
    ];

    for (const file of files) {
      if (file.endsWith("foundation.test.ts") || file.endsWith("passkeyWalletFlow.test.ts")) {
        continue;
      }
      const isServerRelayer = file.includes(`${path.sep}lib${path.sep}server${path.sep}`);
      const src = readFileSync(file, "utf8");
      for (const token of forbidden) {
        if (token === "RELAYER_PRIVATE_KEY" && isServerRelayer) continue;
        expect(src, `${token} should not appear in ${file}`).not.toContain(token);
      }
    }
  });
});
