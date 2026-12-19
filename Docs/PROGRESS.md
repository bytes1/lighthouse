# Progress ledger

Initial status: planning kit only; Parts 01–04 local implementation and tests pass (`LOCAL PASS`), while live Atlantic deployment, live `0x53` broadcast, custom sponsor activation, and organizer starter/credentials remain blocked.

| Part | Status | Evidence / notes |
|---|---|---|
| 01 | BLOCKED (LOCAL PASS + READ-ONLY ATLANTIC CONFIRMED) | `evidence/part01-network-probe.json`, SDK 3/3 (`LOCAL PASS`), Forge 4/4 (`LOCAL PASS`), P-256 `0x100` & `SponsorRegistry` (`ATLANTIC CONFIRMED`); live `0x53` broadcast & custom sponsor activation `BLOCKED` |
| 02 | BLOCKED (LOCAL PASS; LIVE ATLANTIC DEPLOY BLOCKED) | Forge 32/32 (`LOCAL PASS`, incl. 5 fuzz suites), SDK 7/7 (`LOCAL PASS`), `scripts/webauthn-harness/` (`LOCAL PASS` syntax check); live Atlantic deploy & browser passkey tx `BLOCKED` |
| 03 | BLOCKED (LOCAL PASS; LIVE ATLANTIC DEPLOY BLOCKED) | Forge 42/42 (`LOCAL PASS`, incl. 10 new GasKey tests & 2 fuzz suites), SDK 11/11 (`LOCAL PASS`, incl. 4 GasKey tests); live Atlantic deploy `BLOCKED` |
| 04 | BLOCKED (LOCAL PASS; LIVE ACTIVATION BLOCKED) | `LighthouseSponsor.sol`, Forge 50/50 (`LOCAL PASS`, incl. 8 sponsor/5A/5B/5C/fuzz tests), SDK 11/11 (`LOCAL PASS`), `evidence/part04-local-boundary-report.json` (`SIMULATED`); live Atlantic deploy & activation `BLOCKED` |
| 05 | BLOCKED (LOCAL PASS + READ-ONLY CLI ATLANTIC CONFIRMED; LIVE 0x53 TX BLOCKED) | `@lighthouse/sdk` 29/29 Vitest (`LOCAL PASS`), `tsc` build clean, Foundry 50/50 regression (`LOCAL PASS`), `gaskey:decode` (`LOCAL PASS`), `gaskey:pool-monitor` (`ATLANTIC CONFIRMED` read-only at block `34710481`); live `0x53` submission & assigned A/B/C execution `BLOCKED` |
| 06 | BLOCKED (TOOLING & LOCAL TESTS PASS + READ-ONLY CHECK ATLANTIC CONFIRMED; LIVE 5A/5B/B/5C BLOCKED) | `verify:boundaries` CLI (`--check`, `--dry-run`, `--execute` safety gate), `boundaries.ts` (`37/37` SDK Vitest `LOCAL PASS`, `8/8` `LighthouseSponsorTest` `LOCAL PASS`), `evidence/part06/prerequisites.json` (`ATLANTIC CONFIRMED` at block `34711811` + missing BYOA creds/activation `BLOCKED`), `evidence/part06/dry-run/dry-run-report.json` (`SIMULATED`); `0` assigned quota consumed |
| 07 | LOCAL PASS (BUILD + TESTS + SSR + READ-ONLY ATLANTIC API CONFIRMED; INTERACTIVE CHROME CHECK BLOCKED) | `web/` Next.js 15.5.29 App Router + TypeScript + Tailwind + shadcn/ui + `next-themes`, 8 routes & 3 stateless API routes (`database: "none"`), `typecheck`/`vitest` `4/4`/`next build` (`LOCAL PASS`), HTTP `200` on all 8 routes + live `/api/network/status` at block `34713761` (`ATLANTIC CONFIRMED — read-only`), zero `.next/static` secret exposure; headless Chrome DevTools check `BLOCKED` (`DevToolsActivePort` absent) |
| 08 | LOCAL PASS (WEBAUTHN VIRTUAL AUTHENTICATOR + RELAYER TESTS + BUILD PASS; LIVE ATLANTIC DEPLOY & PHYSICAL BIOMETRIC TX BLOCKED) | SDK `passkeyWallet.ts` browser-safe (`37/37` Vitest `LOCAL PASS`), `@lighthouse/web` `9/9` Vitest (`LOCAL PASS`), `next build` clean, Playwright Chrome Virtual WebAuthn E2E pass (`consoleErrors=0`, `360/768/1440/1920`, theme reload persistence, P-256 create + EIP-712 send review & passkey sig); live Atlantic wallet deploy/relay & physical Windows Hello/TouchID `BLOCKED` |
| 09 | LOCAL PASS · live writes BLOCKED | Passkey authorization and revocation, registry lookup, pending receipt recovery, separate asset and sponsorship limits. Virtual browser flow with SIMULATED relay and registry. |
| 10 | LOCAL PASS · ATLANTIC CONFIRMED (read-only) · live isolation BLOCKED | Sponsor snapshots, A/B allowance lookup, grant consent and receipt timeline. No Part 06 live receipts yet. |
| 11 | LOCAL PASS / LIVE BLOCKED | One DemoSwap refill agent, simulated non-AI evidence |
| 12 | LOCAL PASS / ATLANTIC CONFIRMED (deployments only) / SUBMISSION BLOCKED | [Review packet](../SUBMISSION.md), missing 5A, 5B and B control |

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

### Part 02 Record
- **Part / date / status:** Part 02 / 2026-12-15 / `BLOCKED` (`LOCAL PASS`; live Atlantic deploy & live owner passkey tx `BLOCKED`)
- **Changed files:**
  - Workspace & config: `package.json`, `pnpm-lock.yaml`, `contracts/foundry.toml`
  - Contracts & deploy script: `contracts/src/interfaces/IWebAuthnVerifier.sol`, `contracts/src/WebAuthnVerifier.sol`, `contracts/src/LighthouseWallet.sol`, `contracts/src/LighthouseWalletFactory.sol`, `contracts/script/DeployPart02.s.sol`
  - Contract tests: `contracts/test/utils/Vm.sol`, `contracts/test/utils/WebAuthnTestHelper.sol`, `contracts/test/WebAuthnVerifier.t.sol`, `contracts/test/LighthouseWallet.t.sol`
  - SDK: `packages/sdk/src/passkeyWallet.ts`, `packages/sdk/src/index.ts`, `packages/sdk/test/passkeyWallet.test.ts`
  - Browser harness: `scripts/webauthn-harness/index.html`, `scripts/webauthn-harness/server.mjs`
  - Ledger updates: `Docs/PROGRESS.md`, `Docs/HANDOFF.md`, `Docs/DEPLOYMENTS.md`
- **Commands and actual results:**
  - `pnpm add -D -w @openzeppelin/contracts@5.6.1` -> exit 0 (`@openzeppelin/contracts 5.6.1` installed).
  - `wsl --cd "d:\Light House\contracts" -- /home/Gijo/.foundry/bin/forge test --hardfork osaka -vv` -> exit 0 (`32/32` tests passed, `0` failed, `0` skipped).
  - `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm --filter @lighthouse/sdk build }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { node --check scripts/webauthn-harness/server.mjs }` -> exit 0 (`7/7` Vitest tests passed, TypeScript build clean, harness JS syntax valid).
- **Local tests / live tests / skipped tests:**
  - Local (`LOCAL PASS`): `4/4` `PharosProtocolProbeTest` (Part 01 regression); `14/14` `WebAuthnVerifierTest` (valid standard & extended JSON, wrong challenge/padded base64/type/origin/spoofed origin/rpIdHash, missing UP/UV, invalid BE/BS, truncated authData, malformed/duplicate/`crossOrigin:true`/escaped-key JSON, high-`s`/corrupted/zero sig, off-curve key, `3` fuzz suites x `256` runs); `14/14` `LighthouseWalletTest` (CREATE2 prediction, identity salt binding, duplicate/takeover/init protection, native/standard ERC20/non-standard ERC20/contract call via unprivileged relayer, wrong chain/wallet/nonce/expiry, relayer tampering, self-call, reentrancy, `2` fuzz suites x `256` runs); `7/7` `@lighthouse/sdk` Vitest tests (exact Foundry CREATE2 address cross-check, EIP-712 digest binding, SPKI & DER low-`s` parsing, Part 01 `0x53` regression).
  - Live Atlantic / interactive browser (`BLOCKED` / `NOT RUN`): `DeployPart02.s.sol` broadcast and live Atlantic owner-passkey tx not run (missing independent funded `DEPLOYER_PRIVATE_KEY` / `.env`; assigned A/B/C accounts untouched).
- **Public receipt links and evidence paths:**
  - None yet (`BLOCKED` on independent Atlantic deployer key). Local deploy script: `contracts/script/DeployPart02.s.sol`; browser harness: `scripts/webauthn-harness/index.html`.
- **Acceptance criteria met / unmet:**
  - Met (`LOCAL PASS`): `WebAuthnVerifier`, `LighthouseWallet`, `LighthouseWalletFactory`, SDK helpers, secure-context browser harness, and comprehensive local unit/security/fuzz/regression tests all pass.
  - Unmet (`BLOCKED`): Live Atlantic deployment and live real-browser WebAuthn owner operation receipt.
- **Security limitations:**
  - No wallet recovery or key rotation in MVP (matches scope; warn users in UI/docs).
  - Local `vm.signP256` and Node `crypto` fixtures are synthetic P-256 tests, not real hardware/browser authenticator ceremonies (browser harness provided for interactive testing).
  - `LighthouseWallet` is intentionally single-owner passkey only in Part 02; scoped agent GasKeys (`executeWithGasKey`) are deferred to Part 03.
- **Suggested commit:** `feat: implement P-256 passkey smart wallet and factory`

### Part 03 Record
- **Part / date / status:** Part 03 / 2026-12-15 / `BLOCKED` (`LOCAL PASS`; live Atlantic deploy `BLOCKED`)
- **Changed files:**
  - Contracts & scripts: `contracts/src/interfaces/IGasKeyRegistry.sol`, `contracts/src/interfaces/IDemoSwap.sol`, `contracts/src/LighthouseGasKeyRegistry.sol`, `contracts/src/demo/MockUSDC.sol`, `contracts/src/demo/DemoSwap.sol`, `contracts/src/LighthouseWallet.sol`, `contracts/src/LighthouseWalletFactory.sol`, `contracts/script/DeployPart02.s.sol`, `contracts/script/DeployPart03.s.sol`
  - Contract tests: `contracts/test/GasKey.t.sol`, `contracts/test/LighthouseWallet.t.sol`
  - SDK: `packages/sdk/src/gasKey.ts`, `packages/sdk/src/passkeyWallet.ts`, `packages/sdk/src/index.ts`, `packages/sdk/test/gasKey.test.ts`
  - Ledger updates: `Docs/PROGRESS.md`, `Docs/HANDOFF.md`, `Docs/DEPLOYMENTS.md`
- **Commands and actual results:**
  - `wsl --cd "d:\Light House\contracts" -- /home/Gijo/.foundry/bin/forge test --hardfork osaka -vv` -> exit 0 (`42/42` tests passed, `0` failed, `0` skipped).
  - `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm --filter @lighthouse/sdk build }; if ($LASTEXITCODE -eq 0) { pnpm test }` -> exit 0 (`11/11` Vitest tests passed, `tsc --noEmit` & `tsc` clean).
- **Local tests / live tests / skipped tests:**
  - Local (`LOCAL PASS`): `10/10` `GasKeyTest` (passkey creation & pending sponsor status, owner cannot self-approve, agent ERC-20 transfer & DemoSwap without second passkey, zero residual allowance, unauthorized callers, per-tx & cumulative lifetime caps, token/recipient/adapter/slippage substitutions, `validAfter`/`validUntil`/revocation, `updateGasKey` version/replay/no-spend-reset/gas-change-resets-sponsor, cross-wallet isolation, local Account A vs Account B independent allocations, privilege escalation, over-draining token, reentrant token, lying swap adapter, `2` fuzz suites x `256` runs); `14/14` `LighthouseWalletTest` (Part 02 regression); `14/14` `WebAuthnVerifierTest` (Part 02 regression); `4/4` `PharosProtocolProbeTest` (Part 01 regression); `11/11` `@lighthouse/sdk` Vitest tests (local key gen & secret redaction, Foundry EIP-712 GasKey digest cross-check, builders/encoders, grant view formatting, Part 01/02 regressions).
  - Live Atlantic (`BLOCKED` / `NOT RUN`): `DeployPart03.s.sol` broadcast and live sponsored/agent tx not run (missing independent funded `DEPLOYER_PRIVATE_KEY` / `.env`; assigned A/B/C accounts untouched).
- **Public receipt links and evidence paths:**
  - None yet (`BLOCKED` on independent Atlantic deployer key). Local deploy script: `contracts/script/DeployPart03.s.sol`.
- **Acceptance criteria met / unmet:**
  - Met (`LOCAL PASS`): Unified GasKey registry, passkey-authorized create/update/revoke, scoped `executeWithGasKey` via `msg.sender`, controlled `MockUSDC`/`DemoSwap` adapters, independent sponsor consent separation, Account A vs Account B local isolation, SDK helpers, and full local unit/security/fuzz/regression tests pass.
  - Unmet (`BLOCKED`): Live Atlantic deployment (pending independent funded deployer key); native `willPay` sponsorship policy deferred to Part 04.
- **Security limitations:**
  - Requested gas fields (`requestedGasBudget`, `requestedMaxGasPerTx`, `requestedTxQuota`) remain provisional until `LighthouseSponsor` / `willPay` is implemented in Part 04 and the sponsor independently calls `approveSponsorship`.
  - MVP enforces cumulative lifetime asset limits (no daily reset) and one active grant per `(wallet, agent)`.
- **Suggested commit:** `feat: add unified agent GasKeys and scoped wallet execution`

### Part 04 Record
- **Part / date / status:** Part 04 / 2026-12-15 / `BLOCKED` (`LOCAL PASS` / `SIMULATED`; live Atlantic deploy & custom sponsor activation `BLOCKED`)
- **Changed files:**
  - Contracts & deploy script: `contracts/src/LighthouseSponsor.sol`, `contracts/script/DeployPart04.s.sol`
  - Contract tests: `contracts/test/LighthouseSponsor.t.sol`, `contracts/test/utils/Vm.sol`
  - Evidence report: `evidence/part04-local-boundary-report.json`
  - Ledger updates: `Docs/PROGRESS.md`, `Docs/HANDOFF.md`, `Docs/DEPLOYMENTS.md`
- **Commands and actual results:**
  - `wsl --cd "d:\Light House\contracts" -- /home/Gijo/.foundry/bin/forge test --hardfork osaka -vv` -> exit 0 (`50/50` tests passed, `0` failed, `0` skipped).
  - `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm test }` -> exit 0 (`11/11` SDK Vitest tests passed, `tsc --noEmit` clean).
- **Local tests / live tests / skipped tests:**
  - Local (`LOCAL PASS` / `SIMULATED`): `8/8` `LighthouseSponsorTest` (ERC-165 & `0x1e0cf379` compliance, independent sponsor consent, over-allocation guard, uncommitted-only withdraw & pending withdrawal block, authVersion update invalidation, 5A `payerData` spoofing & cross-wallet/entrypoint/value/nested-call isolation, 5B interleaved sponsored success + sponsored app-revert + direct self-paid `willPay` + rejected/sender-paid fallback + Account B control with full wei reconciliation against `MockSponsorRegistry`, 5C atomic 1-slot concurrency pool in both orderings, `2` fuzz suites x `256` runs); `42/42` Part 01–03 Foundry regression tests; `11/11` `@lighthouse/sdk` Vitest regression tests.
  - Live Atlantic (`BLOCKED` / `NOT RUN`): `DeployPart04.s.sol` broadcast, live `SponsorRegistry` locking at water level `W`, and live `0x53` `willPay` execution not run (no independent funded deployer/admin key; assigned A/B/C accounts untouched).
- **Public receipt links and evidence paths:**
  - `evidence/part04-local-boundary-report.json` (`txHash: null`, explicitly labeled `LOCAL_FOUNDRY_SIMULATION`).
- **Acceptance criteria met / unmet:**
  - Met (`LOCAL PASS`): Pinned `ISponsor.willPay` implemented, independent sponsor consent & committed budget isolation enforced, local 5A/5B/B-control/5C/fuzz proofs pass, and Part 01–03 regressions pass.
  - Unmet (`BLOCKED`): Live Atlantic deployment and live custom sponsor activation (conditional fallback retained until water-level `W` PHRS funding and organizer confirmation).
- **Security limitations:**
  - Pinned EIP-0x53 provides no post-execution refund/settlement callback and no EVM-level separator between native `0x53` `willPay` and direct self-paid EOA `willPay` (`msg.sender == tx.origin == ctx.sender`); `LighthouseSponsor` reserves worst-case `gasLimit * maxFeePerGas` and isolates per-grant quotas.
  - Live Atlantic v18/v19 `SponsorRegistry` does not enforce ERC-165 checks (`LighthouseSponsor` implements `IERC165` for forward compatibility).
- **Suggested commit:** `feat: implement native sponsorship policy and isolated gas budgets`

## Assigned quota ledger (no live calls yet)
- A/B/C starting quotas: UNKNOWN (read-only verification pending; credentials not yet provisioned).
- Concurrency micro-pool: UNKNOWN.
- Approved final live plan / hashes / remaining quotas: NOT RUN.
- 5A / 5B / B control: NOT RUN. 5C bonus: NOT RUN.

### Part 05 Record
- **Part / date / status:** Part 05 / 2026-12-15 / `BLOCKED` (`LOCAL PASS` + read-only `gaskey:pool-monitor` `ATLANTIC CONFIRMED`; live `0x53` broadcast & assigned A/B/C execution `BLOCKED`)
- **Changed files:**
  - SDK source & docs: `packages/sdk/src/{sponsoredTx.ts,rpcTransport.ts,sponsor.ts,preflight.ts,feeAttribution.ts,client.ts,evidence.ts,index.ts}`, `packages/sdk/README.md`
  - SDK tests: `packages/sdk/test/{nativeAdapter.test.ts,preflightAndClient.test.ts,feeAttributionAndEvidence.test.ts}`
  - Developer CLI & root scripts: `scripts/gaskey-cli.mjs`, `package.json`
  - Ledger & security docs: `Docs/{SECURITY.md,DEPLOYMENTS.md,HANDOFF.md,PROGRESS.md}`
- **Commands and actual results:**
  - `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm build:sdk }; if ($LASTEXITCODE -eq 0) { pnpm test }` (`BypassSandbox: true`) -> exit 0 (`tsc --noEmit` & `tsc` clean; `29/29` Vitest tests passed across `6` test files: `passkeyWallet` 4, `sponsoredTx` 3, `gasKey` 4, `nativeAdapter` 6, `preflightAndClient` 6, `feeAttributionAndEvidence` 6).
  - `pnpm gaskey:decode --raw 0x53... --json` (`BypassSandbox: true`) -> exit 0 (`LOCAL PASS`, decoded EIP vector `0xc66e09ea428485b2dbf61a7c74b39acaf302aa8670b3dd7d4f212c06709607fe`, recovered sender `0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A`, EOA payer `0x1563915e194D8CfBA1943570603F7606A3115508`).
  - `pnpm gaskey:pool-monitor --json` (`BypassSandbox: true`) -> exit 0 (`ATLANTIC CONFIRMED` read-only live RPC at chainId `688689`, block `34710481`).
  - `wsl --cd "d:\Light House\contracts" -- /home/Gijo/.foundry/bin/forge test --hardfork osaka -vv` (`BypassSandbox: true`) -> exit 0 (`50/50` contract regression tests passed, `0` failed, `0` skipped).
- **Local tests / live tests / skipped tests:**
  - Local (`LOCAL PASS`): 18 new Part 05 SDK Vitest tests (`nativeAdapter`, `preflightAndClient`, `feeAttributionAndEvidence` synthetic fixtures) + 11 existing SDK regression tests (`29/29`) + `gaskey:decode` CLI + 50/50 Foundry contract regression tests.
  - Live read-only (`ATLANTIC CONFIRMED`): `gaskey:pool-monitor --json` against `https://atlantic.dplabs-internal.com`.
  - Live broadcast (`BLOCKED` / `NOT RUN`): live `0x53` transaction submission and `inspect`/`preflight`/`diagnose` against live deployed Lighthouse contracts (awaiting independent funded deployer/sender keys, custom sponsor activation or approved Part 06 assigned A/B/C execution).
- **Public receipt links and evidence paths:**
  - None broadcast (`BLOCKED`; 0 assigned A/B/C quota consumed). Synthetic fixture suite & schemas prepared in `packages/sdk/src/evidence.ts` and `packages/sdk/test/feeAttributionAndEvidence.test.ts`.
- **Acceptance criteria met / unmet:**
  - Met (`LOCAL PASS` / read-only `ATLANTIC CONFIRMED`): Full `@lighthouse/sdk` native `0x53` signing/decoding, single-send RPC submission & bounded receipt polling, `LighthouseClient`/`GasKeyClient` with `READ_ONLY`/`SPONSORED`/`BOUNDARY_TEST`, comprehensive preflight guard, conservative fee attribution & settlement reconciliation engine, 5A/5B/5C evidence schemas, 5 read-only CLI commands, private key redaction, SDK docs, Part 06 runbook & env/schema prep, and passing SDK + Foundry suites.
  - Unmet (`BLOCKED`): Live Atlantic `0x53` smoke tx and Part 06 assigned A/B/C boundary verification.
- **Security limitations:**
  - Advisory preflight (`SENDER_PAYMENT_RISK`) cannot guarantee zero sender fee exposure on-chain; `LighthouseClient` enforces explicit authorization + fallback risk acknowledgement rather than claiming deterministic exemption.
  - Receipt `0x53` absence of `payer` and absence of post-op refund callbacks mean fee attribution requires independent before/after sender & vault deltas or protocol settlement records (`INCONCLUSIVE` otherwise), and unused reserved gas stays debited against conservative policy budgets.
- **Suggested commit:** `feat: add native Pharos Lighthouse SDK and transaction diagnostics`

### Part 06 Record
- **Part / date / status:** Part 06 / 2026-12-15 / `BLOCKED` (`LOCAL PASS` tooling/tests + read-only `check` `ATLANTIC CONFIRMED` + `--dry-run` `SIMULATED`; live assigned Atlantic execution `BLOCKED`)
- **Changed files:**
  - Config template: `.env.example` (added BYOA `ACCOUNT_{A,B,C}_{ADDRESS,PRIVATE_KEY}`, `DEPLOYER_PRIVATE_KEY`, `CHALLENGE_*`, `LIGHTHOUSE_*`, `CONCURRENCY_*`, `WATER_LEVEL_W_WEI`, `PART06_LIVE_EXECUTION_AUTHORIZED`)
  - SDK: `packages/sdk/src/boundaries.ts`, `packages/sdk/src/index.ts`, `packages/sdk/test/boundaryRunner.test.ts`, `packages/sdk/README.md`
  - CLI & scripts: `scripts/verify-boundaries.mjs`, `package.json`
  - Evidence artifacts (`CHECK` / `SIMULATED` / `NOT RUN` placeholders): `evidence/part06/{prerequisites.json,manifest.json,5a-identity-isolation.json,5b-fee-reconciliation.json,account-b-control.json,5c-concurrency.json,summary.md}`, `evidence/part06/dry-run/{dry-run-report.json,summary.md}`
  - Docs & ledgers: `Docs/{CHALLENGE.md,PROGRESS.md,HANDOFF.md,DEPLOYMENTS.md}`, `Docs/evidence/README.md`
- **Commands and actual results:**
  - `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm build:sdk }; if ($LASTEXITCODE -eq 0) { pnpm test }` (`BypassSandbox: true`) -> exit 0 (`tsc --noEmit` & `tsc` clean; **`37/37`** Vitest tests passed across `7` test files, incl. `8/8` new `boundaryRunner.test.ts`).
  - `pnpm verify:boundaries --check` (`BypassSandbox: true`) -> exit 0 (read-only live Atlantic RPC check at block `34711811`; `chainId 688689` `READY`, `SponsorRegistry` `READY`, `FaucetSponsor`/`TargetedSponsor` `READY`, missing BYOA A/B/C credentials, deployer key & live authorization `BLOCKED`).
  - `pnpm verify:boundaries --dry-run` (`BypassSandbox: true`) -> exit 0 (`SIMULATED`; plan `A=2, B=1, 5C_slots=1`; output isolated in `evidence/part06/dry-run/dry-run-report.json`).
  - `pnpm verify:boundaries --execute --case 5A` (`BypassSandbox: true`) -> exit 1 (`BLOCKED`; refused live broadcast without `--authorize-live --confirm-quota-plan`).
  - `wsl --cd "d:\Light House\contracts" -- /home/Gijo/.foundry/bin/forge test --hardfork osaka --match-contract LighthouseSponsorTest -vv` (`BypassSandbox: true`) -> exit 0 (**`8/8`** sponsor 5A/5B/5C tests passed).
  - `Test-Path .env` -> exit 0 (`False`; `.env` untouched).
- **Local tests / live tests / skipped tests:**
  - Local (`LOCAL PASS` / `SIMULATED`): `37/37` `@lighthouse/sdk` Vitest tests, `8/8` Foundry `LighthouseSponsorTest`, CLI `--dry-run`, CLI `--execute` safety gate.
  - Live read-only (`ATLANTIC CONFIRMED`): `pnpm verify:boundaries --check` at Atlantic block `34711811`.
  - Live boundary execution (`BLOCKED` / `NOT RUN`): 5A, 5B, Account B control, optional 5C, and custom LighthouseSponsor Atlantic run blocked pending BYOA A/B/C credentials in `.env`, confirmed address activation/quotas, independent deployer funds (if custom sponsor is used), and explicit `--authorize-live --confirm-quota-plan` approval.
- **Public receipt links and evidence paths:**
  - None broadcast (`BLOCKED`; `0` assigned quota used).
  - Reports created: `evidence/part06/prerequisites.json`, `evidence/part06/summary.md`, `evidence/part06/manifest.json`, `evidence/part06/dry-run/dry-run-report.json`.
- **Acceptance criteria met / unmet:**
  - Met (`LOCAL PASS`): Reproducible `pnpm verify:boundaries` CLI (`--check`, `--dry-run`, `--execute` safety gate), BYOA config loader, prerequisite matrix, expected quota plan, duplicate & ambiguous tx protection, 5A/5B/B/5C collection & `(blockNumber, transactionIndex)` concurrency ordering, secret redaction, and targeted test coverage.
  - Unmet (`BLOCKED`): Confirmed on-chain Atlantic 5A/5B boundary receipts, verified Account B control receipt, and protocol settlement logs.
- **Security limitations:**
  - Official `TargetedSponsor` / `FaucetSponsor` live activation/quota state cannot be asserted without the developer's registered A/B/C addresses in `.env`; if `allowanceOf` reverts on an external sponsor contract, quota checks honestly report `UNKNOWN` until organizer portal confirmation.
- **Suggested commit:** `test: verify native sponsorship boundaries and account isolation`

### Part 07 Record
- **Part / date / status:** Part 07 / 2026-12-15 / `LOCAL PASS` (Typecheck, Vitest `4/4`, Production Next.js build, HTTP `200` across all 8 SSR routes & 3 APIs, live read-only `/api/network/status` `ATLANTIC CONFIRMED`; interactive Chrome DevTools browser verification `BLOCKED`)
- **Changed files:**
  - Workspace configs: `pnpm-workspace.yaml`, `package.json`, `web/{package.json,next.config.ts,tsconfig.json,postcss.config.mjs,tailwind.config.ts,vitest.config.ts,components.json,README.md}`
  - Design system & brand SVGs: `web/app/globals.css`, `web/public/lighthouse-mark.svg`, `web/components/brand/LighthouseLogo.tsx`
  - Centralized config, hooks, evidence & APIs: `web/config/lighthouse.ts`, `web/lib/utils.ts`, `web/lib/lighthouse/{types.ts,evidenceLoader.ts}`, `web/hooks/{usePasskeyCapabilities.ts,useWatchedWallet.ts,useNetworkStatus.ts}`, `web/app/api/{health,network/status,evidence}/route.ts`
  - UI primitives & layout shell: `web/components/ui/{button,card,badge,input,separator,tabs,dialog,status-badge}.tsx`, `web/components/layout/{ThemeProvider,ThemeSwitcher,AppShell}.tsx`
  - Route shells & all 8 App Router pages: `web/app/layout.tsx`, `web/app/{page.tsx,dashboard/page.tsx,wallet/page.tsx,agents/page.tsx,sponsorship/page.tsx,activity/page.tsx,security-lab/page.tsx,settings/page.tsx}`, `web/components/wallet/{PasskeyOnboardingShell,DashboardView,WalletView,ActivityView}.tsx`, `web/components/agents/AgentsShell.tsx`, `web/components/sponsorship/SponsorshipView.tsx`, `web/components/security/{SecurityLabView,SettingsView}.tsx`
  - Tests & ledgers: `web/test/foundation.test.ts`, `Docs/{PROGRESS,HANDOFF,DEPLOYMENTS}.md`
- **Commands and actual results:**
  - `pnpm install` (`BypassSandbox: true`) -> exit 0 (installed Next `15.5.29`, React `19`, Tailwind `3.4`, Radix primitives, `lucide-react`, `next-themes`).
  - `pnpm typecheck:web; if ($LASTEXITCODE -eq 0) { pnpm test:web }; if ($LASTEXITCODE -eq 0) { pnpm build:web }` (`BypassSandbox: true`) -> exit 0 (`tsc --noEmit` clean; `4/4` Vitest tests passed in `web/test/foundation.test.ts`; `next build` compiled all 8 routes & 3 API routes cleanly).
  - Static secret scan on `web/.next/static` & `Test-Path .env` -> exit 0 (`CLEAN: 0 secret references in .next/static`; `.env` absent).
  - `pnpm --filter @lighthouse/web start -p 3000` (`IsDaemon: true`, `BypassSandbox: true`) -> live SSR check returned HTTP `200` on `/`, `/dashboard`, `/wallet`, `/agents`, `/sponsorship`, `/activity`, `/security-lab`, `/settings`, `/api/health`, `/api/network/status` (block `34713761`), `/api/evidence`; daemon killed cleanly afterward.
  - `browser` subagent -> `BLOCKED` (`Could not find DevToolsActivePort` at `C:\Users\gijop\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`).
- **Local tests / live tests / skipped tests:**
  - Local (`LOCAL PASS`): `4/4` `foundation.test.ts` (SDK imports, config null-safety, address/GasKey draft validation, truthful evidence labels, zero private-key env vars / DB ORM scan), TypeScript typecheck, Next.js production build, static `.next` secret scan, all 8 SSR + 3 API HTTP `200` routes.
  - Live read-only (`ATLANTIC CONFIRMED`): `/api/network/status` confirmed Atlantic chainId `688689` block `34713761`, `SponsorRegistry` unpaused, and official `FaucetSponsor`/`TargetedSponsor` locked balances without spending assigned quota.
  - Interactive Chrome verification (`BLOCKED`): Chrome remote debugging (`chrome://inspect/#remote-debugging`) was not active on host.
- **Public receipt links and evidence paths:**
  - None broadcast (`0` assigned quota used; Part 07 is strictly read-only/foundation UI).
- **Acceptance criteria met / unmet:**
  - Met (`LOCAL PASS` + read-only `ATLANTIC CONFIRMED`): Database-free Next.js App Router frontend in `web/`, midnight-blue/cyan visual system, lightweight custom SVG branding, Dark/Light/System theme toggle, responsive sidebar + mobile navigation, all 8 routes rendering with HTTP `200` and honest `BLOCKED`/`NOT RUN`/`SIMULATED`/`LOCAL PASS`/`ATLANTIC CONFIRMED — read-only` badges, production build, and unit/security checks.
  - Unmet / deferred (`BLOCKED` / future parts): Live Chrome DevTools interactive screenshot/viewport inspection (`BLOCKED` pending `chrome://inspect/#remote-debugging`); full passkey onboarding/relayer (Part 08), GasKey signing (Part 09), Security Lab actions (Part 10), AI agent (Part 11), and public hosting (Part 12).
- **Security limitations:**
  - No database, no server-side secrets, and zero private-key env var imports across `web/`.
  - Custom `Lighthouse*` contract deployment addresses remain `null` until deployed, and passkey/GasKey execute controls are cleanly gated off until Parts 08–09.
- **Suggested commit:** `feat: initialize database-free wallet frontend`

### Part 08 Record
- **Part / date / status:** Part 08 / 2026-12-15 / `BLOCKED` (`LOCAL PASS` + `VIRTUAL_WEBAUTHN_AUTHENTICATOR` E2E; live Atlantic deployment, live owner transfer & physical hardware biometric device verification `BLOCKED`)
- **Changed files:**
  - Browser-safe SDK fix: `packages/sdk/src/passkeyWallet.ts` (replaced Node `Buffer` calls in `encodeBase64Url` and `parseSpkiP256PublicKey` with pure `Uint8Array` helpers)
  - Web package & dependencies: `web/package.json`, `pnpm-lock.yaml` (added `qrcode`, `@types/qrcode`, `playwright-core`, `test:e2e`)
  - Client stores, amounts & WebAuthn: `web/lib/lighthouse/{amounts,walletStore,activityStore,webauthnClient}.ts`, `web/hooks/usePasskeyWallet.ts`
  - Server-side relayer & APIs: `web/lib/server/relayer.ts`, `web/app/api/wallet/state/route.ts`, `web/app/api/relay/{deploy,execute,status}/route.ts`
  - Upgraded UI & layout: `web/app/layout.tsx`, `web/components/layout/AppShell.tsx`, `web/components/wallet/{ReceiveQrCode,PasskeyOnboardingShell,DashboardView,WalletView,ActivityView}.tsx`, `web/components/security/SettingsView.tsx`
  - Tests & E2E script: `web/test/foundation.test.ts`, `web/test/passkeyWalletFlow.test.ts`, `web/scripts/e2e-webauthn.mjs`
  - Docs & ledgers: `Docs/{PROGRESS,HANDOFF,DEPLOYMENTS,SECURITY}.md`, `web/README.md`
- **Commands and actual results:**
  - `pnpm install; if ($LASTEXITCODE -eq 0) { pnpm build:sdk }; if ($LASTEXITCODE -eq 0) { pnpm test:sdk }` (`BypassSandbox: true`) -> exit 0 (`37/37` SDK Vitest tests pass).
  - `pnpm typecheck:web; if ($LASTEXITCODE -eq 0) { pnpm test:web }; if ($LASTEXITCODE -eq 0) { pnpm build:web }` (`BypassSandbox: true`) -> exit 0 (`tsc --noEmit` clean; `9/9` web Vitest tests pass across `foundation.test.ts` & `passkeyWalletFlow.test.ts`; `next build` compiled cleanly).
  - Static secret scan on `web/.next/static` & `Test-Path .env` -> exit 0 (`CLEAN: 0 secret references in .next/static`; `.env` absent).
  - `pnpm --filter @lighthouse/web start -p 3000` (`IsDaemon: true`) + `pnpm --filter @lighthouse/web test:e2e` (`BypassSandbox: true`) -> exit 0 (`LOCAL PASS (VIRTUAL_WEBAUTHN_AUTHENTICATOR)`, `consoleErrorsCount: 0`, `pageErrorsCount: 0`, verified `/`, `/dashboard`, `/wallet`, `/agents`, `/sponsorship`, `/activity`, `/security-lab`, `/settings`, viewports `360/768/1440/1920`, Dark/Light reload persistence, passkey registration, passkey sign-in, EIP-712 send review + operation-bound P-256 passkey signature capture, metadata export, lock UI). Server killed cleanly afterward.
- **Local tests / live tests / skipped tests:**
  - Local (`LOCAL PASS`): `37/37` SDK Vitest, `9/9` `@lighthouse/web` Vitest (pure-`bigint` math, P-256 SPKI parsing, DER low-`s` decoding, CREATE2 prediction, metadata export/import & tampering checks, relayer security gates & validation checks), Playwright Chromium + CDP Virtual WebAuthn Authenticator E2E.
  - Physical Hardware WebAuthn & Live Atlantic Owner Relay (`BLOCKED` / `NOT RUN`): Physical Windows Hello / TouchID / YubiKey prompt not run in headless Chrome; live Atlantic `Deploy` & `executeWithPasskey` transfers blocked pending deployed `LighthouseWalletFactory`, funded `RELAYER_PRIVATE_KEY`, and `RELAYER_ENABLED=true` authorization (0 assigned A/B/C quota used).
- **Public receipt links and evidence paths:**
  - None broadcast (`0` assigned quota used). Browser screenshots saved in conversation artifacts (`part08-landing-1440.png`, `part08-dashboard-1440.png`, `part08-wallet-1440.png`, `part08-settings-light-1440.png`, `part08-mobile-360.png`).
- **Acceptance criteria met / unmet:**
  - Met (`LOCAL PASS` + Virtual Authenticator): Browser passkey registration/assertion, P-256 coordinate validation, honest `WALLET NOT DEPLOYED` vs deterministic CREATE2 handling, pure-`bigint` token inputs, Receive QR, metadata export/import/lock/forget, EIP-712 review & signature capture, server relayer validation & disabled-by-default safeguards, and full Playwright E2E pass.
  - Unmet (`BLOCKED`): Deployed Atlantic wallet + live relayed owner transfer receipt; physical biometric device test.
- **Security limitations:**
  - Per-instance in-memory rate limiting in `web/lib/server/relayer.ts` is not a durable multi-instance safeguard on serverless platforms like Vercel.
  - Metadata JSON export does NOT back up passkey private keys; passkey recovery and ownership rotation remain unsupported in MVP.
- **Suggested commit:** `feat: implement passkey onboarding and wallet operations`

### Part 08 frontend motion follow-up (2026-12-16)

- LOCAL PASS — Replaced the static onboarding emblem with an SVG lighthouse, animated reflections and beam, pause control and reduced-motion styling. Added short app page entrances and grouped readiness details in an expandable section.
- `pnpm --dir packages/sdk build`, `pnpm --dir web build` and `pnpm --dir web test` passed (9/9 tests). Checked the compiled onboarding page in headless Chrome with APIs blocked. No transactions, deployment or assigned quota use.

### Part 04 deployment preflight (2026-12-16)
Corrected the SponsorRegistry address checksum in DeployPart04.s.sol. LOCAL PASS with Foundry 1.9.0 on Ubuntu-22.04, 50/50 tests using forge test --hardfork osaka. Default test execution lacked the P-256 precompile. SIMULATED local script gas 10,113,241.

### Part 04 core deployment follow-up (2026-12-16)
ATLANTIC CONFIRMED — all four core contracts deployed, factory implementation code and contract references checked. See DEPLOYMENTS.md for receipts. No activation, relayer operation or Part 06 quota use.

### Frontend contract connection (2026-12-16)
LOCAL PASS — pnpm --dir web build, typecheck and test (10/10). Headless Chrome checked Settings, Dashboard, Wallet, Sponsorship and Agents using responses captured from the production Next.js API. ATLANTIC CONFIRMED (read-only) — all four contract addresses returned code and the SDK prediction matched the factory for a sample identity. No transactions or quota use.

### Part 09 — GasKey management (2026-12-16)
- LOCAL PASS — pnpm --dir web test (14/14), pnpm --dir web typecheck, pnpm --dir web build. The first typecheck of the new test fixture widened an address to string. Preserving literal types fixed it.
- LOCAL PASS — Foundry 1.9.0 in WSL Ubuntu-22.04, forge test --hardfork osaka --match-contract GasKeyTest -vv (10/10 including two 256-run fuzz tests).
- LOCAL PASS — pnpm --dir web exec node scripts/e2e-gaskey.mjs with Chrome virtual WebAuthn and SIMULATED wallet, relay, receipts and registry. Covered authorize, pending reload, sponsor pending, revoke. Separate preview check passed at 320, 390 and 1440 pixels after correcting the test button locator.
- ATLANTIC CONFIRMED read-only registry lookup returned no matching grant. Live owner writes BLOCKED. No assigned quotas or concurrency slots consumed. No Part 10 work.
- Suggested commit — feat: add passkey-authorized GasKey management dashboard

### Part 10 — Sponsor dashboard and Security Lab (2026-12-16)
- LOCAL PASS — pnpm --dir web test (22/22, including eight sponsorship and receipt tests), pnpm --dir web typecheck, pnpm --dir web build. Fixed an initial TypeScript error in the invalid-query fixture by using query strings. No contract changes.
- Production Next.js API and headless Chrome checked the dashboard, fee estimate and Security Lab tabs. No horizontal overflow at 320, 390 or 1440 pixels. ATLANTIC CONFIRMED read-only vault snapshot at block 34776171. Allowance and grant policy test data were SIMULATED.
- UI acceptance met for read-only monitoring. Live quota isolation remains BLOCKED on approved Part 06 receipts. No wallet writes, admin operations or assigned quota use.
- Suggested commit — feat: add sponsor funding and quota monitoring dashboard

### Part 11 — 2026-12-16
- LOCAL PASS on Windows with Node 25.2.1 and pnpm 12.26.0. pnpm --dir agents run build passed, pnpm --dir agents test passed 26 tests including runtime pins and mocked AI decisions, pnpm test:sdk passed 37 tests.
- pnpm run agent demo part11-local produced evidence/part11/demo.jsonl (SIMULATED, deterministic non-AI). Live model and sponsored execution NOT RUN. Real payer and on-chain limit acceptance BLOCKED.
- Suggested commit — feat: integrate autonomous gasless trading agent

### Part 12 — 2026-12-16
- LOCAL PASS with Node 25.2.1, pnpm 12.26.0 and Forge 1.9.0. pnpm build:sdk, pnpm --dir agents run build and pnpm build:web succeeded. pnpm test:sdk (37), pnpm --dir agents test (26), pnpm test:web (22) and forge test --hardfork osaka (50) passed. Local production HTTP checks returned 200 for eight pages and /api/health. Browser E2E and live writes NOT RUN this phase.
- ATLANTIC CONFIRMED for four core deployment receipts. Submission BLOCKED on role snapshots, 5A/5B receipts, B control and settlement evidence. See [submission checklist](../SUBMISSION.md). No quota used.
- Suggested commit — docs: finalize Lighthouse deployment and challenge evidence

### Essential deployment follow-up — 2026-12-16
- Owner relayer LOCAL PASS. pnpm test:web 23/23, pnpm test:sdk 37/37, pnpm --dir web exec tsc --noEmit --incremental false and pnpm build:web passed. Production loopback checks returned 403 for deployment, other wallet and unrelated origin, 400 for missing owner operation. No live approval or broadcast.
- ATLANTIC CONFIRMED for 1 mUSDC received in the deployed wallet. Transfer event and wallet API verified. No passkey-authorized outgoing action yet.
- ATLANTIC CONFIRMED for the [passkey wallet](https://atlantic.pharosscan.xyz/tx/0xfac0f534d3d732cf6e47781b8758807a441d9269ad9b940b71f26ba4dfd09bf8). Local prediction, factory simulation and on-chain owner configuration matched. Production wallet API returned deployed at block 34785830. The relayer and sponsored agent flow remain separate.
- LOCAL PASS for 52 Foundry tests, 22 web tests, 26 agent tests and pnpm build:web. ATLANTIC CONFIRMED for the [test pair deployment](https://atlantic.pharosscan.xyz/tx/0x86ca3609bcf1ee643a91d328a64dbadd19b150ff9aa00355339ac5756743f4d3). The wallet API returned 100 mUSDC for the test deployer at block 34785498. The frontend and example agent job now share the confirmed contracts.

### Part 08 onboarding refinement
- LOCAL PASS for pnpm test:web (23 tests), TypeScript, pnpm build:web and pnpm --dir web run test:e2e with virtual WebAuthn. Registration, reopening, unlock, import, invalid input, theme persistence and responsive layouts passed with no browser errors. A visible artwork edge found on small screens was fixed and rechecked.
- pnpm --dir web exec node scripts/e2e-gaskey.mjs passed with simulated relay and registry. Physical biometrics and live writes NOT RUN. No quota use or new chain deployment.

### Part 06 independent Step 2 preflight - 2026-12-17
- LOCAL PASS with pnpm build:sdk, pnpm test:sdk (41/41) and WSL ~/.foundry/bin/forge test --offline --hardfork osaka (52/52). The legacy /home/Gijo path was unavailable. Corrected checksum-sensitive test fixtures and the expected ReferenceApp rejection after the first preview.
- ATLANTIC CONFIRMED read-only with pnpm verify:step2 --save at 34843461. All three sponsor previews and three Lighthouse policy checks matched. Live receipt collection NOT RUN. Original assigned cases unchanged.

### Part 06 independent live evidence - 2026-12-17
ATLANTIC CONFIRMED for the organizer alternative. Nonces 16 and 17 succeeded and 18 produced the expected sender-paid rejection. Re-read all three receipts and adjacent state with --inspect. LOCAL PASS for pnpm build:sdk, pnpm test:sdk (41/41) and node --check. First preflight stopped before signing, then a fresh check succeeded. One broadcast per nonce. Original assigned suite NOT RUN.

### FaucetSponsor wallet eligibility - 2026-12-17
ATLANTIC CONFIRMED read-only policy checks at 34846379 and 34846408. Initial RPC rate limit resolved with paced requests. Four positive individual willPay calls at 10 gwei and four at 4 gwei. Signed wallet execution and transaction admission NOT RUN.

### Owner FaucetSponsor integration - 2026-12-17
- LOCAL PASS for pnpm typecheck:web, pnpm test:web (33/33), pnpm build:web and pnpm --dir web exec node scripts/e2e-gaskey.mjs (virtual passkey, SIMULATED relay and registry). The source guard initially rejected a test reference to a server environment name. The fixture now injects an ephemeral signer.
- Scoped factory deployment, transfers and GasKey authorization/revocation use native 0x53 in faucet mode. Mock tests cover decoded submissions, grant scope, denial, allowance, nonce, cap and estimate guards, and receipt attribution. Live broadcasts for these four actions NOT RUN.

### Frontend RPC status recovery
LOCAL PASS for pnpm test:web (36/36), pnpm --dir web exec tsc --noEmit --incremental false and isolated Chrome dashboard check. Simulated first status failure followed by automatic recovery to live Atlantic block 34867474. Network status tests cover lightweight navigation, optional RPC throttling and wrong chain.

### Local transfer readiness
LOCAL PASS for pnpm test:web (36/36), pnpm build:web and a mobile Chrome check with simulated status and a virtual credential. The browser test guard initially blocked GET requests. After correcting it, the test verified disabled read-only reviews, sponsored review and clearing after amount edits, with zero POSTs. WalletView no longer captures or displays local-only transfer signatures.

### Dual-loopback relay recovery
LOCAL PASS for 38 web tests, nonincremental TypeScript check and production build. Added bounded retry for transient read failures after an intermittent unavailable preview in Chrome. Test confirms no automatic resubmission. Browser check used only GET requests.

### Integrated localhost development relay
LOCAL PASS for pnpm test:web (38/38) and pnpm dev:web startup. Isolated mobile Chrome with public wallet metadata and a dummy credential reached the MockUSDC transfer review with zero read-only warnings. Browser writes blocked. Live signing and submission NOT RUN.

### Wallet usability update
LOCAL PASS for 38/38 web tests and nonincremental TypeScript. SIMULATED desktop and mobile Chrome checks used a virtual passkey, fixture balances and blocked writes. Checked setup, QR receive, transfer review reset and GasKey token conversion. Live signing, broadcasts and production build NOT RUN.

### Brave GasKey live test — 2026-12-18
- ATLANTIC CONFIRMED. Wallet 0x48e53cAa70C94Ab4AeC6C091589F90F207dAC887 authorized grant 0xf2819d440e3dcb9f7520667c986408d2fd7c93a18292fd3a41bec72a591ff646 in block 34964495 ([creation](https://atlantic.pharosscan.xyz/tx/0xb789c47f026baeeeec6052c0b90cc45ed75886684271d2e0cef1e4fd8a48e263)) and revoked it in block 34964787 ([revocation](https://atlantic.pharosscan.xyz/tx/0x070819233bf511a10c29e8767614638e70c02fa36cb263f8f8a072c90024b715)). Both type 0x53 receipts had FaucetSponsor approval events and unchanged sender balances. Fees were 909900000000000 and 411728000000000 wei respectively.
- FAILED to confirm execution. Agent 0x19EFd07ebACB809B76f23790cE19C76d7a1e1a29 attempted one 0.10 mUSDC transfer to 0xC176c1c6cDf68C852A8b4B80DDBcB9AacCf44E27. RPC error -32600, hash 0x84165f125daac9d7757b68c898e8996b1652055b747a6ea98893d3ff5753ecc3 visible without a block, no receipt through block 34964921 after operation deadline 1797615050. No retries. Wallet balance 0.70 mUSDC, grant v2 revoked with zero asset usage.
- SIMULATED via historical Atlantic eth_call. Identical executeWithGasKey transfer calldata from the agent returned zero at 34964786 and reverted InactiveGasKey() (0xe861823a) at 34964787. No live agent execution success claimed.

### Funded agent transfer — 2026-12-18
ATLANTIC CONFIRMED on chain 688689. A separate agent avoided the previous pending nonce.
- [Funding](https://atlantic.pharosscan.xyz/tx/0x259592de0f7e920aa5c7121083cd7a14a7bafe65a6723bbc0cef3fa71bedb10e) in block 34965146 sent 0.003 test PHRS to 0x07Ef3b9f6C3a33Fb0A1e3BcA21990F87A9964Bad. Funding fee 0.000042 PHRS.
- [Brave passkey authorization](https://atlantic.pharosscan.xyz/tx/0x7ab932b17961d5602f27c816f639a38c8fcd47abbc3a31393b71623103bdcaab) in block 34965310 created grant 0xaf6342d71148b85d6d4df4c652e20874590b4348e4cd4d3d8e4df79377e8592b. FaucetSponsor paid 0.000876406 PHRS on the type 0x53 transaction.
- [Agent execution](https://atlantic.pharosscan.xyz/tx/0x5db86e43de58caced8a076af51921c2effcb024b4b76988a88dc26b04ab6f385) in block 34965359 used executeWithGasKey, nonce 0, type 0x02. The local agent paid 0.0003049 PHRS directly (152450 gas), retaining 0.0026951 PHRS. The Transfer log and balanceOf at blocks 34965358 and 34965359 confirmed 100000 units of test USDC from 0x48e53cAa70C94Ab4AeC6C091589F90F207dAC887 to 0xC176c1c6cDf68C852A8b4B80DDBcB9AacCf44E27. Wallet balance fell from 0.70 to 0.60 mUSDC.
- Verified via eth_getTransactionReceipt, eth_getTransactionByHash, eth_getBalance, eth_call and Brave Read grant at block 34965399. One execution, limit exhausted, no revocation of this new grant. No custom sponsor or assigned quota used.

### Wallet activity sync
LOCAL PASS for pnpm test:web (41/41) and pnpm --dir web exec tsc --noEmit --incremental false. ATLANTIC CONFIRMED read-only in Brave. All showed five distinct transactions after refresh, Transfers showed two, and Agents showed four. The 0.10 mUSDC transfer at 34965359 showed the agent-paid 0.0003049 PHRS fee. No transactions submitted.

### Shared localhost FaucetSponsor relay
LOCAL PASS for `pnpm --filter @lighthouse/web test` (49/49), `pnpm --filter @lighthouse/web exec tsc --noEmit --incremental false` and both launcher syntax checks. Mock RPC tests cover passkey activation, transfers and GasKey grants and revocations. Local file tests cover fee limits and midnight rollover. Live Atlantic and browser activation NOT RUN. No broadcast or deployment.

### Vercel preview
LOCAL PASS with pnpm --filter @lighthouse/web test (50/50) and the web/vercel.json build command from web with VERCEL=1. The initial build traced ignored private evidence. After narrowing file resolution, all three evidence routes included the nine public reports and the server traces excluded private evidence, environment files and the relay ledger. Hosted deployment NOT RUN.
