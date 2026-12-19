import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseEther, type Address } from "viem";
import { afterEach, beforeEach, expect, it } from "vitest";
import { reserveRelayFee } from "../lib/server/relayBudget";

let dir: string;
const wallet = "0x1111111111111111111111111111111111111111";
const other = "0x2222222222222222222222222222222222222222";
const start = Date.parse("2026-12-19T23:59:40Z");
beforeEach(() => { dir = mkdtempSync(join(tmpdir(), "lighthouse-fees-")); });
afterEach(() => rmSync(dir, { recursive: true, force: true }));

it("limits each wallet across UTC midnight and resets the daily amount", () => {
  for (let i = 0; i < 3; i++) {
    expect(reserveRelayFee(wallet, parseEther("0.01"), start, dir)).toBeUndefined();
  }
  expect(reserveRelayFee(wallet, 1n, start + 21000, dir)).toMatch(/minute/);
  expect(reserveRelayFee(other, 1n, start + 21000, dir)).toBeUndefined();
  expect(reserveRelayFee(wallet, 1n, start + 60000, dir)).toBeUndefined();
});

it("enforces both daily ceilings from disk", () => {
  for (const digit of ["1", "2", "3"]) {
    const address = ("0x" + digit.repeat(40)) as Address;
    expect(reserveRelayFee(address, parseEther("0.03"), start, dir)).toBeUndefined();
    expect(reserveRelayFee(address, 1n, start, dir)).toMatch(/Wallet daily/);
  }
  const fourth = "0x4444444444444444444444444444444444444444";
  expect(reserveRelayFee(fourth, parseEther("0.01"), start, dir)).toBeUndefined();
  expect(reserveRelayFee(fourth, 1n, start, dir)).toMatch(/Shared daily/);
});

it.each(["signer.lock", "2026-12-19.log"])("fails closed on an unavailable ledger (%s)", file => {
  writeFileSync(join(dir, file), "incomplete");
  expect(reserveRelayFee(wallet, 1n, start, dir)).toMatch(/Cannot reserve/);
});
