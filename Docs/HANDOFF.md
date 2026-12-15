# Cross-agent handoff

## Current state
Part 01 initialization and protocol feasibility verification completed with `LOCAL PASS` + read-only `ATLANTIC CONFIRMED`, while live `0x53` transaction broadcast, live custom sponsor activation, and organizer starter/account retrieval remain `BLOCKED` pending an independently funded non-assigned account and challenge registration. Assigned A/B/C quotas and concurrency micro-pool remain completely untouched (`0` usage).

## Binding decisions
- P-256 master passkey; one secp256k1 agent GasKey with independently enforced asset and sponsorship permissions.
- Pharos native 0x53, no ERC-4337. Official EIP spec pinned (`PharosNetwork/pharos-proposal` commit `64682a4369f17d061ebabb3bc8e3eddc4a39bb46`) with 14-field RLP payload and 8-field `PaymentContext` / `ISponsor.willPay` (`0x1e0cf379`).
- Windows + WSL2 Foundry (`/home/Gijo/.foundry/bin/forge`, `solc 0.8.27`), `pnpm` (`allowBuilds: { esbuild: true }` in `pnpm-workspace.yaml`), Next.js/shadcn, database-free MVP; manual Git commits.
- Target one testnet sponsor, one wallet, one useful autonomous agent, assigned A/B/C accounts for boundary proof. Prefer evidence over polish.
- **Conditional fallback for custom sponsor policy:** Until an independent PHRS balance sufficient for `SponsorRegistry` water level `W` and exact organizer activation instructions are available, keep the local custom `willPay` policy track separate from live official sponsor (`FaucetSponsor`/`TargetedSponsor`) usage and do not claim live custom sponsor activation.

## Open gates
- Official brief and exact deadline / track rules: **PARTIALLY VERIFIED** — Notion brief retrieved (`07/12/26 to 17/12/26`, baseline `v18.0`, Tracks 1/2/3, Section 5 boundary rules A/B/C match developer-supplied 5A/5B/5C); exact UTC hour cutoff on `17/12/26` and Quickstart repo remain `UNKNOWN / BLOCKED`.
- Official starter revision, credentials and account roles: **ROLES VERIFIED / CREDENTIALS BLOCKED** — A/B/C roles confirmed from Notion Section 3; organizer starter repo, Quickstart details, and A/B/C addresses require registration (`https://forms.gle/7hU3vY5B9r3NMEKi7`).
- Atlantic chain configuration and precompile vectors: **ATLANTIC CONFIRMED (read-only)** — chainId `688689` (`0xa8231`), `ChainConfig.sponsor.enabled = "true"`, EIP-7951 P-256 precompile `0x100` verified with positive and 3 negative vectors.
- 0x53 encoding, payer evidence, fallback semantics: **LOCAL PASS / LIVE TX BLOCKED** — exact 14-field codec & official test vector pass locally; live `0x53` broadcast, actual RPC receipt inspection, and sender-paid fallback behavior on Atlantic remain `BLOCKED` until an independently funded non-assigned account is explicitly authorized.
- Custom sponsor activation, funding, native `willPay` inputs: **INTERFACE VERIFIED / LIVE ACTIVATION BLOCKED** — 8-field `PaymentContext` & `SponsorRegistry` (`0x6971878d08a820dcd2ac83a879752788ade4f6c5`) verified; live `willPay` test and `lock()` funding require independent PHRS balance meeting water level `W` and confirmation of organizer address-activation prerequisite.

## Append after every part

### Part 01 — Decision Record (2026-12-14)
- **Verified decisions and source paths/URLs:**
  - Official Notion brief (`https://daffy-helicona-72b.notion.site/Build-Gasless-on-Pharos-Developer-Challenge-42be6346f1e880538bc4d1da4389ca72`): Pharos Atlantic Testnet (`688689`), `PHRS`, baseline `v18.0`, dates `07/12/26 to 17/12/26` (exact UTC hour cutoff unstated -> `UNKNOWN`), 3 tracks (Track 1 Custom `willPay`, Track 2 Guardrails/Diagnostics SDK/CLI, Track 3 Minimal Gasless App/Agent Loop), Warmup `FaucetSponsor` (`0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356`), Core `TargetedSponsor` (`0x78e4F60a08118F57b63f063bAC296cC38a4adA66`). Reconciled 5A/5B/5C: Notion Section 5 matches developer feedback (at least 2 boundary cases from A/B + clean Account B control tx; C optional concurrent 1-slot bonus).
  - Official EIP (`https://github.com/PharosNetwork/pharos-proposal/blob/main/proposals/sponsored_transaction.md`, commit `64682a4369f17d061ebabb3bc8e3eddc4a39bb46`): 14-field `0x53` envelope, `sender_digest`, `payer_digest` (`0x53 || 0x00 || rlp(...)`), 8-field `PaymentContext`, `ISponsor.willPay` (`0x1e0cf379`) called non-static with `msg.sender == sender`, `value == 0`, call depth 1, gas cap `min(G, 20_000_000)`. Receipt has no `payer` field; payer comes from tx body + balance/settlement reconciliation.
  - **Protocol nuances & discrepancies to guard against in Parts 04–06:**
    1. *Direct `willPay` invocation:* Because the protocol calls `willPay` with `msg.sender == sender` (and an EOA can also call `willPay` directly in a self-paid tx), Part 04 must bind quota accounting strictly to `ctx.sender` (and `msg.sender == ctx.sender`), never trust `ctx.payerData` for identity, and ensure direct self-paid calls cannot corrupt sponsored quota or gas accounting where distinguishable.
    2. *Fallback semantics discrepancy:* `sponsored_transaction.md` states a rejected `willPay` rolls back auth state and makes the tx invalid (no receipt/fee/nonce), whereas Notion Section 2 states *"A rejected transaction that is included on-chain may charge gas to the sender."* Live Atlantic confirmation on an independent zero/low-balance test account is required before relying on strict no-fallback.
    3. *ERC-165 discrepancy:* `sponsored_transaction.md` requires `SponsorRegistry.lock()`/`lockFor()` to probe ERC-165 (`0x01ffc9a7`, `0xffffffff`, `0x1e0cf379`), but live Atlantic v18/v19 `SponsorRegistry` bytecode does not include `0x1e0cf379` and both `FaucetSponsor`/`TargetedSponsor` revert on `supportsInterface`. Part 04 contracts should still implement `IERC165` + `ISponsor` for forward compatibility.
    4. *Water level `W` & permissionless `lock()`:* `SponsorRegistry.lock()`/`lockFor()` are permissionless in dry-run `eth_call` (`"Nothing to lock"` at `value=0`), and both active sponsors hold ~1,000 PHRS locked. Exact block `G` (max tx gas limit) and `max_gasprice` `P` for water level `W = min(M * G * P, 2^256 - 1)` were not confirmed live because `withdrawalOf` / internal registry getter semantics await starter ABI.
  - `PharosNetwork/examples` pinned at `f08e921b7643f3ecfa5f388b8508778daa93b97a`; `PharosNetwork/resources/atlantic.version` pinned at `Pharos-Atlantic-261202` (`version=19`, `epoch=19577`, `commit=28d7a6b52`).
- **Commands that worked (without secrets):**
  - `pnpm install` (with `BypassSandbox: true`, `allowBuilds: { esbuild: true }`) -> exit 0.
  - `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm test }` (with `BypassSandbox: true`) -> exit 0, 3/3 tests passed in `@lighthouse/sdk`.
  - `wsl --cd "d:\Light House\contracts" -- /home/Gijo/.foundry/bin/forge test -vv` (with `BypassSandbox: true`) -> exit 0, 4/4 tests passed in `PharosProtocolProbeTest`.
  - `pnpm verify:network` (with `BypassSandbox: true`) -> exit 0, wrote `evidence/part01-network-probe.json`.
- **Commands that failed / precise error:**
  - Sandbox execution of `node`, `pnpm`, and `wsl` in this Windows environment failed with `UnauthorizedAccessException` / `Wsl/E_ACCESSDENIED` and required `BypassSandbox: true`.
  - Initial `pnpm install` failed with `ERR_PNPM_IGNORED_BUILDS` for `esbuild@0.21.5`; resolved via `allowBuilds: { esbuild: true }` in `pnpm-workspace.yaml`.
  - Initial `sponsoredTx.test.ts` run failed 1 assertion due to uppercase vs EIP-55 checksummed address casing in the test constant; fixed with `getAddress(...)` and re-ran to 3/3 pass.
- **Remaining blockers and exact prerequisites:**
  1. *Live Atlantic `0x53` transaction & fallback verification:* Blocked on having an independently funded, explicitly authorized non-assigned Atlantic test address (`DEV_SENDER_PRIVATE_KEY`) and completing one-time address activation as described in the organizer Quickstart.
  2. *Organizer starter repo, Quickstart & A/B/C accounts:* Blocked on developer registration at `https://forms.gle/7hU3vY5B9r3NMEKi7` and private provisioning of starter materials / A/B/C credentials (reserved strictly for Part 06).
  3. *Custom sponsor live activation:* Blocked on independent PHRS funding sufficient for `SponsorRegistry` water level `W` and organizer confirmation of `W` / `withdrawalOf` unlock rules.
- **Current deployment/evidence paths:**
  - `evidence/part01-network-probe.json`
  - `packages/sdk/src/network.ts`, `packages/sdk/src/sponsoredTx.ts`, `packages/sdk/test/sponsoredTx.test.ts`
  - `contracts/src/interfaces/ISponsor.sol`, `contracts/src/interfaces/ISponsorRegistry.sol`, `contracts/test/PharosProtocolProbe.t.sol`
  - `scripts/verify-network.mjs`
- **Next phase / files to read:**
  - Part 02 (`docs/prompts/02-passkey-wallet.md`), `docs/ARCHITECTURE.md`, `docs/SECURITY.md`, `evidence/part01-network-probe.json`. Note: P-256 precompile `0x100` is `ATLANTIC CONFIRMED` (`39,911` estimated gas), so Part 02 can build directly on `0x100`; live Part 02 Atlantic deployment remains gated on an independently funded non-assigned deployer/relayer key.

## Revised critical path
01–05 then 06 boundary evidence, then 07–11 UI/AI, then 12. No assigned A/B/C debugging. Never burn assigned A/B/C quotas on debugging, warmups, demos, retries or development probes: they have no resets/top-ups according to the supplied challenge feedback. Preserve the separate concurrency micro-pool too. Use local Foundry and independently funded/self-deployed infrastructure if authorized; use assigned accounts only in the approved final Part 06 verification script. Read-only inspection is allowed. If no independent live sponsor is available, mark live warmup BLOCKED and continue local verification only where safe. No automatic resubmission; on timeout inspect the original hash and nonce. Require explicit developer approval of the exact transaction sequence and quota budget before broadcasting.
Source status: 5A/5B/5C verified against official Notion Section 5 (official UTC hour cutoff and organizer starter repo still require confirmation).
Record prior broadcast hash/nonce before resuming; never rerun the final script blindly.
