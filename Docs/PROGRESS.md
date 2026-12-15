# Progress ledger

Initial status: planning kit only; Part 01 completed with local tests passing and read-only Atlantic verification confirmed; live `0x53` broadcast and organizer starter/credentials remain blocked.

| Part | Status | Evidence / notes |
|---|---|---|
| 01 | BLOCKED (LOCAL PASS + READ-ONLY ATLANTIC CONFIRMED) | `evidence/part01-network-probe.json`, SDK 3/3 (`LOCAL PASS`), Forge 4/4 (`LOCAL PASS`), P-256 `0x100` & `SponsorRegistry` (`ATLANTIC CONFIRMED`); live `0x53` broadcast & custom sponsor activation `BLOCKED` |
| 02 | NOT RUN | Passkey wallet |
| 03 | NOT RUN | Agent permissions |
| 04 | NOT RUN | Sponsorship policy |
| 05 | NOT RUN | Native SDK |
| 06 | NOT RUN | Mandatory 5A/5B, B control; optional 5C |
| 07 | NOT RUN | Database-free frontend |
| 08 | NOT RUN | Owner experience |
| 09 | NOT RUN | GasKey management |
| 10 | NOT RUN | Sponsor dashboard and Security Lab |
| 11 | NOT RUN | Autonomous agent |
| 12 | NOT RUN | Deployment and submission |

## Phase record template
- Part / date / status:
- Changed files:
- Commands and actual results:
- Local tests / live tests / skipped tests:
- Public receipt links and evidence paths:
- Acceptance criteria met / unmet:
- Security limitations:
- Suggested commit:

### Part 01 Record
- **Part / date / status:** Part 01 / 2026-12-14 / `BLOCKED` (`LOCAL PASS` + read-only `ATLANTIC CONFIRMED`; live `0x53` broadcast & custom sponsor activation `BLOCKED`)
- **Changed files:**
  - Root config & instructions: `AGENTS.md`, `.gitignore`, `.env.example`, `package.json`, `pnpm-workspace.yaml`, `pnpm-lock.yaml`
  - SDK skeleton: `packages/sdk/package.json`, `packages/sdk/tsconfig.json`, `packages/sdk/src/index.ts`, `packages/sdk/src/network.ts`, `packages/sdk/src/sponsoredTx.ts`, `packages/sdk/test/sponsoredTx.test.ts`
  - Foundry workspace: `contracts/foundry.toml`, `contracts/src/interfaces/ISponsor.sol`, `contracts/src/interfaces/ISponsorRegistry.sol`, `contracts/test/PharosProtocolProbe.t.sol`
  - Probe & evidence: `scripts/verify-network.mjs`, `evidence/part01-network-probe.json`, `evidence/receipts/.gitkeep`
  - Ledger updates: `Docs/PROGRESS.md`, `Docs/HANDOFF.md`, `Docs/DEPLOYMENTS.md`
- **Commands and actual results:**
  - `pnpm install` -> exit 0 (`esbuild@0.21.5` built, lockfile generated).
  - `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm test }` -> exit 0 (`tsc --noEmit` clean; `vitest run` 3/3 passed).
  - `wsl --cd "d:\Light House\contracts" -- /home/Gijo/.foundry/bin/forge test -vv` -> exit 0 (`solc 0.8.27`, 4/4 passed in `PharosProtocolProbeTest`).
  - `pnpm verify:network` -> exit 0 (Atlantic chainId `688689`, `portal/1.0.0`, block `34644430`, `sponsor.enabled=true`, P-256 `0x100` valid/invalid verified, `SponsorRegistry`/`FaucetSponsor`/`TargetedSponsor` state verified, wrote `evidence/part01-network-probe.json`, live `0x53` broadcast reported `BLOCKED`).
- **Local tests / live tests / skipped tests:**
  - Local (`LOCAL PASS`): 3/3 `@lighthouse/sdk` Vitest tests (official `0x53` 14-field vector round-trip, digest & ECDSA recovery, negative field/RLP tests); 4/4 Foundry Solidity tests (`willPay` & `SponsorRegistry` selectors, `PaymentContext` ABI round-trip, EIP-7951 160-byte layout).
  - Live read-only (`ATLANTIC CONFIRMED`): RPC/chainId `688689`, `ChainConfig`, EIP-7951 `0x100` positive (`0x01`, estGas `39911`) & 3 negative vectors (`0x`), `SponsorRegistry` unpaused & dry-run `lock()`/`lockFor()`, `FaucetSponsor` (~999.95 PHRS) & `TargetedSponsor` (~999.99 PHRS) `willPay` selector & vault balances.
  - Live broadcast (`BLOCKED` / `NOT RUN`): No live `0x53` transaction submitted, no live `willPay` / sender-paid fallback test executed, no custom sponsor deployed/activated (missing independent funded key, organizer starter repo, and activation prerequisites).
- **Public receipt links and evidence paths:**
  - `evidence/part01-network-probe.json` (no live tx receipts yet; `evidence/receipts/` initialized).
- **Acceptance criteria met / unmet:**
  - Met: workspace & lockfile initialized; official Notion brief & `sponsored_transaction.md` (`64682a4369f17d061ebabb3bc8e3eddc4a39bb46`) retrieved and reconciled; Atlantic RPC/chainId/P-256 `0x100` valid/invalid vectors verified; exact `ISponsor` / `PaymentContext` / `SponsorRegistry` read-only ABI & funding state recorded; zero assigned A/B/C quota spent.
  - Unmet (`BLOCKED`): actual live native `0x53` sponsored receipt & payer evidence on Atlantic; live custom sponsor activation; organizer starter commit & exact UTC cutoff hour.
- **Security limitations:**
  - Live Atlantic `SponsorRegistry` does not enforce ERC-165 on `FaucetSponsor`/`TargetedSponsor` (`supportsInterface` reverts), differing from the Oct 27 EIP draft.
  - Direct `willPay` call (`msg.sender == sender`) and fallback behavior discrepancy between EIP (`invalid tx not included`) and Notion Section 2 (`rejected tx included on-chain may charge sender`) remain unverified on live Atlantic.
  - Custom sponsor live policy remains a conditional fallback until water level `W` and independent PHRS funding are confirmed.
- **Suggested commit:** `chore: initialize Lighthouse and verify Pharos native capabilities`

## Assigned quota ledger (no live calls yet)
- A/B/C starting quotas: UNKNOWN (read-only verification pending; credentials not yet provisioned).
- Concurrency micro-pool: UNKNOWN.
- Approved final live plan / hashes / remaining quotas: NOT RUN.
- 5A / 5B / B control: NOT RUN. 5C bonus: NOT RUN.
