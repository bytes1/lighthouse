# Progress ledger

Initial status: planning kit only; Parts 01–04 local implementation and tests pass (`LOCAL PASS`), while live Atlantic deployment, live `0x53` broadcast, custom sponsor activation, and organizer starter/credentials remain blocked.

| Part | Status | Evidence / notes |
|---|---|---|
| 01 | BLOCKED (LOCAL PASS + READ-ONLY ATLANTIC CONFIRMED) | `evidence/part01-network-probe.json`, SDK 3/3 (`LOCAL PASS`), Forge 4/4 (`LOCAL PASS`), P-256 `0x100` & `SponsorRegistry` (`ATLANTIC CONFIRMED`); live `0x53` broadcast & custom sponsor activation `BLOCKED` |
| 02 | BLOCKED (LOCAL PASS; LIVE ATLANTIC DEPLOY BLOCKED) | Forge 32/32 (`LOCAL PASS`, incl. 5 fuzz suites), SDK 7/7 (`LOCAL PASS`), `scripts/webauthn-harness/` (`LOCAL PASS` syntax check); live Atlantic deploy & browser passkey tx `BLOCKED` |
| 03 | BLOCKED (LOCAL PASS; LIVE ATLANTIC DEPLOY BLOCKED) | Forge 42/42 (`LOCAL PASS`, incl. 10 new GasKey tests & 2 fuzz suites), SDK 11/11 (`LOCAL PASS`, incl. 4 GasKey tests); live Atlantic deploy `BLOCKED` |
| 04 | BLOCKED (LOCAL PASS; LIVE ACTIVATION BLOCKED) | `LighthouseSponsor.sol`, Forge 50/50 (`LOCAL PASS`, incl. 8 sponsor/5A/5B/5C/fuzz tests), SDK 11/11 (`LOCAL PASS`), `evidence/part04-local-boundary-report.json` (`SIMULATED`); live Atlantic deploy & activation `BLOCKED` |
| 05 | BLOCKED (LOCAL PASS + READ-ONLY CLI ATLANTIC CONFIRMED; LIVE 0x53 TX BLOCKED) | `@lighthouse/sdk` 29/29 Vitest (`LOCAL PASS`), `tsc` build clean, Foundry 50/50 regression (`LOCAL PASS`), `gaskey:decode` (`LOCAL PASS`), `gaskey:pool-monitor` (`ATLANTIC CONFIRMED` read-only at block `34710481`); live `0x53` submission & assigned A/B/C execution `BLOCKED` |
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
