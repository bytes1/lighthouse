# Cross-agent handoff

## Current state
Part 04 native sponsorship policy (`LighthouseSponsor.sol`, `DeployPart04.s.sol`, local 5A/5B/5C/fuzz proofs in `LighthouseSponsor.t.sol`, and `evidence/part04-local-boundary-report.json`) is implemented and verified locally (`LOCAL PASS`: Foundry `50/50`, SDK `11/11`). Live Atlantic deployment, live custom sponsor activation (water level `W`), and live `0x53` broadcast remain `BLOCKED` pending independent testnet funding and organizer starter/credentials. Assigned A/B/C quotas and concurrency micro-pool remain completely untouched (`0` usage).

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

### Part 02 — Decision Record (2026-12-15)
- **Verified decisions and design choices:**
  - Reused `@openzeppelin/contracts@5.6.1` (`P256.verifyNative`, `Base64.encodeURL`, `Clones`, `ReentrancyGuard`, `SafeERC20`) via `contracts/foundry.toml` remapping (`allow_paths = ["../node_modules"]`). Bytecode targets `evm_version = "shanghai"` / `solc = "0.8.27"`, while local Foundry tests run with `--hardfork osaka` so revm executes the EIP-7951 `0x100` precompile natively.
  - `WebAuthnVerifier.sol` performs single-pass strict RFC 8259 JSON parsing on `clientDataJSON`, rejects duplicate critical keys (`type`, `challenge`, `origin`, `crossOrigin`), rejects `\uXXXX` or any escapes in top-level keys and critical values, rejects `crossOrigin: true`, enforces exact `type == "webauthn.get"`, canonical unpadded base64url `challenge`, exact `allowedOrigin`, exact `rpIdHash`, `UP` (`0x01`) + `UV` (`0x04`) flags, `BE/BS` consistency, and calls `P256.verifyNative` (low-`s` enforced, no unsafe fallback).
  - `LighthouseWallet.sol` uses EIP-1167 minimal proxy clones deployed by `LighthouseWalletFactory.sol` with atomic `initialize(...)` locked to `msg.sender == factory`, constructor-locked implementation (`_initialized = true`), EIP-712 `OwnerOperation` digest bound to `block.chainid`, `address(this)`, `kind`, `target`, `recipient`, `value`, `keccak256(data)`, `nonce`, `deadline`, and `allowedRelayer`, `nonReentrant` execution, self-call block (`target != address(this)`), zero relayer privilege, and no `delegatecall` or mutable ownership.
  - `@lighthouse/sdk` (`packages/sdk/src/passkeyWallet.ts`) adds CREATE2 prediction (byte-for-byte cross-verified against Foundry deployed wallet `0x46201797d90673eB3D5029770A6542B70946763b`), EIP-712 operation builders/digests, 91-byte P-256 SPKI parser, and ASN.1 DER signature parser with low-`s` normalization.
  - **Synthetic vs real browser distinction:** Foundry `vm.signP256` (`WebAuthnTestHelper.sol`) and Node `crypto` tests (`passkeyWallet.test.ts`) are synthetic local test fixtures. Real browser passkey verification (`navigator.credentials.create/get`) is provided by `scripts/webauthn-harness/{index.html,server.mjs}` (`http://localhost:8787`).
- **Commands that worked (without secrets):**
  - `pnpm add -D -w @openzeppelin/contracts@5.6.1` (`BypassSandbox: true`) -> exit 0.
  - `wsl --cd "d:\Light House\contracts" -- /home/Gijo/.foundry/bin/forge test --hardfork osaka -vv` (`BypassSandbox: true`) -> exit 0, `32/32` passed (`4/4` `PharosProtocolProbeTest` regression, `14/14` `WebAuthnVerifierTest` incl. `3` fuzz suites x `256` runs, `14/14` `LighthouseWalletTest` incl. `2` fuzz suites x `256` runs).
  - `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm --filter @lighthouse/sdk build }; if ($LASTEXITCODE -eq 0) { pnpm test }; if ($LASTEXITCODE -eq 0) { node --check scripts/webauthn-harness/server.mjs }` (`BypassSandbox: true`) -> exit 0 (`7/7` SDK Vitest tests passed).
- **Commands that failed / precise error:**
  - Initial `forge test` failed on OZ relative imports until `allow_paths = ["../node_modules"]` was added to `contracts/foundry.toml`.
  - Initial `WebAuthnVerifier.sol` compilation hit `Stack too deep` in `_validateClientDataJson`; fixed by extracting `_parseObjectKeyAndColon` and `_parseAndValidateTopLevelPair` with `JsonExpectations` struct and `uint8 seenMask`.
  - Initial `LighthouseWallet.t.sol` `expectRevert` tests failed because `constant RP_ID_HASH = sha256("localhost")` triggered a `STATICCALL` to precompile `0x02` before the target call; fixed by using the literal SHA-256 digest constant verified in `setUp()`.
- **Remaining blockers and exact prerequisites:**
  - Live Atlantic deployment of `WebAuthnVerifier` + `LighthouseWalletFactory` and live owner-passkey execution: `BLOCKED` pending an independently funded, explicitly authorized non-assigned `DEPLOYER_PRIVATE_KEY` (and relayer gas) in `.env`.
  - Interactive browser passkey signing against a live deployed Atlantic `WebAuthnVerifier` / `LighthouseWallet`: `BLOCKED` on the live deployment above.
- **Current deployment/evidence paths:**
  - Contracts: `contracts/src/{WebAuthnVerifier.sol,LighthouseWallet.sol,LighthouseWalletFactory.sol}`, `contracts/src/interfaces/IWebAuthnVerifier.sol`, `contracts/script/DeployPart02.s.sol`
  - Tests: `contracts/test/{WebAuthnVerifier.t.sol,LighthouseWallet.t.sol}`, `contracts/test/utils/{Vm.sol,WebAuthnTestHelper.sol}`
  - SDK: `packages/sdk/src/passkeyWallet.ts`, `packages/sdk/test/passkeyWallet.test.ts`
  - Harness: `scripts/webauthn-harness/{index.html,server.mjs}`
- **Next phase / files to read:**
  - Part 03 (`docs/prompts/03-unified-gaskey.md`), `docs/ARCHITECTURE.md`, `docs/SECURITY.md`. Notice `LighthouseWallet.sol` intentionally omits agent GasKeys in Part 02; Part 03 adds `LighthouseGasKeyRegistry` and the scoped agent execution path.

### Part 03 — Decision Record (2026-12-15)
- **Verified decisions and architecture:**
  - Single secp256k1 key pair per agent (`GasKey`), stored and enforced in `LighthouseGasKeyRegistry.sol` with unique `grantId = keccak256(abi.encode(block.chainid, wallet, agent, sponsor, walletNonce))` and at most one active grant per `(wallet, agent)`.
  - Passkey-authorized GasKey lifecycle on `LighthouseWallet.sol` (`authorizeGasKey`, `updateGasKey`, `revokeGasKey`) uses EIP-712 digests bound to `block.chainid`, `address(this)`, `opNonce`, `deadline`, `allowedRelayer`, and `expectedAuthVersion` (for updates/revokes). Static word concatenation (`bytes.concat(abi.encode(...), abi.encode(...))`) matches flat `viem` `encodeAbiParameters` byte-for-byte without hitting Solidity stack limits.
  - Typed agent execution (`executeWithGasKey`) authenticates strictly via `msg.sender == grant.agent` (independent of sponsorship), checks `activeGrantId(address(this), msg.sender) == op.grantId`, enforces `validAfter <= block.timestamp <= validUntil`, `!grant.revoked`, `maxSpendPerTx`, cumulative lifetime `maxAssetSpend` (no daily reset), exact `allowedToken`, `allowedRecipient` (transfer) or `allowedAdapter` + `allowedOutputToken` + `recipient == address(this)` (swap), clears adapter allowances to `0` (`forceApprove(..., 0)`), updates `recordAssetUsage` before external calls (CEI + `nonReentrant`), and verifies pre/post balance deltas (`UnexpectedTokenOutflow`, `InsufficientOutputAmount`).
  - Owner grant creation sets `sponsorStatus = PENDING` whenever `sponsor != address(0)`. Owner/wallet/agent cannot call `approveSponsorship`; requested gas fields (`requestedGasBudget`, `requestedMaxGasPerTx`, `requestedTxQuota`) are strictly **provisional** until the sponsor independently consents, and changing any requested gas field in `updateGasKey` resets `sponsorStatus` back to `PENDING` and zeroes approved gas fields.
- **Interfaces and assumptions required by Part 04 (`LighthouseSponsor.sol` / `willPay`):**
  1. **Registry interface (`IGasKeyRegistry`):**
     - Read: `activeGrantId(wallet, agent) -> grantId`, `getGrant(grantId) -> GasKeyGrant`, `isSponsorApproved(grantId) -> bool`.
     - Write (callable ONLY by `msg.sender == grant.sponsor`): `approveSponsorship(grantId, approvedGasBudget, approvedMaxGasPerTx, approvedTxQuota)`, `revokeSponsorship(grantId)`, `recordGasUsage(grantId, gasCostWei)`.
  2. **`PaymentContext` <-> `GasKeyGrant` linkage assumption:**
     - In a Pharos `0x53` transaction targeting `LighthouseWallet.executeWithGasKey(op)`, `ctx.sender` is the secp256k1 agent EOA (`msg.sender` on `willPay`), `ctx.calls[0].to` is `wallet`, and `ctx.calls[0].data` starts with `LighthouseWallet.executeWithGasKey.selector`.
     - `LighthouseSponsor.willPay(ctx)` MUST identify the agent solely from `ctx.sender` (`msg.sender == ctx.sender` under native protocol call), NEVER from `ctx.payerData` (which is untrusted caller bytes — critical for boundary 5A!).
     - `LighthouseSponsor` MUST check `grant = registry.getGrant(registry.activeGrantId(wallet, ctx.sender))`, require `grant.sponsor == address(this)`, `grant.sponsorStatus == SponsorApprovalStatus.APPROVED`, `!grant.revoked`, active time window, `ctx.gasLimit <= grant.approvedMaxGasPerTx`, `ctx.gasLimit * ctx.maxFeePerGas` within remaining `approvedGasBudget`, `grant.gasTxUsed < grant.approvedTxQuota`, and isolated sponsor-pool budget for `(wallet, agent)` before returning `true` and recording conservative gas reservation/usage.
  3. **Direct self-paid `willPay` & callback safety assumption:**
     - Because an EOA can call `willPay` directly in a regular transaction with `msg.sender == ctx.sender` (boundary 5B), Part 04 MUST ensure direct calls cannot charge or lock another account's quota and must document any non-protocol call behavior honestly.
- **Commands that worked (without secrets):**
  - `wsl --cd "d:\Light House\contracts" -- /home/Gijo/.foundry/bin/forge test --hardfork osaka -vv` (`BypassSandbox: true`) -> exit 0, `42/42` passed (`4/4` `PharosProtocolProbeTest`, `14/14` `WebAuthnVerifierTest`, `14/14` `LighthouseWalletTest`, `10/10` `GasKeyTest` incl. `2` fuzz suites x `256` runs).
  - `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm --filter @lighthouse/sdk build }; if ($LASTEXITCODE -eq 0) { pnpm test }` (`BypassSandbox: true`) -> exit 0 (`11/11` SDK Vitest tests passed across `sponsoredTx.test.ts`, `passkeyWallet.test.ts`, `gasKey.test.ts`).
- **Remaining blockers and exact prerequisites:**
  - Live Atlantic deployment (`DeployPart03.s.sol`) and live on-chain tests remain `BLOCKED` pending an independently funded, explicitly authorized non-assigned `DEPLOYER_PRIVATE_KEY` in `.env`.
- **Current deployment/evidence paths:**
  - Contracts: `contracts/src/{LighthouseGasKeyRegistry.sol,LighthouseWallet.sol,LighthouseWalletFactory.sol}`, `contracts/src/interfaces/{IGasKeyRegistry.sol,IDemoSwap.sol}`, `contracts/src/demo/{MockUSDC.sol,DemoSwap.sol}`, `contracts/script/DeployPart03.s.sol`
  - Tests: `contracts/test/GasKey.t.sol`
  - SDK: `packages/sdk/src/{gasKey.ts,passkeyWallet.ts,index.ts}`, `packages/sdk/test/gasKey.test.ts`
- **Next phase / files to read:**
  - Part 04 (`docs/prompts/04-native-sponsor.md`), `contracts/src/interfaces/ISponsor.sol`, `contracts/src/interfaces/ISponsorRegistry.sol`, `contracts/src/interfaces/IGasKeyRegistry.sol`, `docs/SECURITY.md`.

### Part 04 — Decision Record (2026-12-15)
- **Verified decisions and design choices:**
  - `LighthouseSponsor.sol` implements pinned `ISponsor.willPay(PaymentContext)` (`0x1e0cf379`) and `IERC165` (`0x01ffc9a7` + `0x1e0cf379`, `0xffffffff -> false`) for forward compatibility with `PharosNetwork/pharos-proposal` commit `64682a4369f17d061ebabb3bc8e3eddc4a39bb46`, while documenting that live Atlantic v18/v19 `SponsorRegistry` does not enforce ERC-165 probes.
  - Enforces strict caller & call-structure isolation: `msg.sender == ctx.sender`, `tx.origin == ctx.sender` (blocks nested contract callers), `ctx.chainId == block.chainid`, `ctx.calls.length == 1`, `ctx.calls[0].value == 0`, `walletFactory.isDeployed(ctx.calls[0].to)`, exact `292`-byte `LighthouseWallet.executeWithGasKey(AgentOperation)` calldata, embedded `grantId` == `gasKeyRegistry.activeGrantId(wallet, msg.sender)`, valid `kind <= 1` and `deadline`, non-replayed `consumedGrantNonces[grantId][ctx.nonce]`, `approvedAuthVersion == grant.authVersion`, `txUsed < txQuota`, `gasReservedWei + maxFeeWei <= gasBudgetWei`, zero pending `SponsorRegistry` withdrawal, and sufficient `lockedBalanceOf`. Never reads identity from `ctx.payerData`.
  - Independent sponsor consent & budget protection: `approveGasKeySponsorship(...)` (admin-only) requires `lockedBalanceOf >= nextCommittedBudget`, preventing over-allocation beyond vault funds; `requestUncommittedWithdraw` protects committed A/B budgets from premature withdrawal; owner `updateGasKey` changes or `revokeGasKey` block sponsorship until re-approved.
  - Atomic concurrency micro-pool (`configurePool` + `poolId` in `SponsorGrantPolicy`): locally proves Challenge 5C where at most 1 competing request succeeds against a 1-slot pool.
- **Honest protocol & accounting limitations (5B & Atlantic fallback):**
  1. *No post-execution callback / refund:* Pinned EIP-0x53 has no `postOp`; `LighthouseSponsor` conservatively debits worst-case `gasLimit * maxFeePerGas` on `willPay == true`, and accepted `willPay` writes persist even if the wallet body reverts.
  2. *Direct self-paid `willPay` observability:* Neither EVM nor Pharos EIP-0x53 provides an opcode or system-caller distinguishing a native `0x53` `willPay` call from a direct self-paid EOA transaction (`msg.sender == tx.origin == ctx.sender`). Direct calls by an authorized agent conservatively increment that agent's own quota without touching `SponsorRegistry` vault or another agent's quota.
  3. *Reconciliation requirements for Parts 05 & 06:* Vault balance alone is insufficient. SDK and Part 06 boundary runner must reconcile `0x53` tx body `payer`, receipt `status`/`gasUsed`/`effectiveGasPrice`/`blockNumber`/`transactionIndex`, pre/post sender & vault balances, `SponsorshipAuthorized`/`SponsorshipRejected` logs, and protocol settlement records.
  4. *Conditional fallback retained:* Custom sponsor live activation on Atlantic remains `BLOCKED` pending independent PHRS meeting water level `W`; keep official `FaucetSponsor`/`TargetedSponsor` path separate in SDK/Part 06.
- **Commands that worked (without secrets):**
  - `wsl --cd "d:\Light House\contracts" -- /home/Gijo/.foundry/bin/forge test --hardfork osaka -vv` (`BypassSandbox: true`) -> exit 0, `50/50` passed (`4/4` `PharosProtocolProbeTest`, `14/14` `WebAuthnVerifierTest`, `14/14` `LighthouseWalletTest`, `10/10` `GasKeyTest`, `8/8` `LighthouseSponsorTest` incl. 5A/5B/5C & `2` fuzz suites x `256` runs).
  - `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm test }` (`BypassSandbox: true`) -> exit 0, `11/11` SDK Vitest tests passed.
- **Commands that failed / precise error (resolved):**
  - Initial `LighthouseSponsorTest` compile failed on 2-arg `vm.prank(sender, origin)` missing from `contracts/test/utils/Vm.sol` and stack-too-deep in `test5B_...`; fixed by adding `prank(address,address)` to `Vm.sol` and scoping `test5B_...` steps in `{ ... }` blocks.
  - Initial `testIndependentSponsorConsentOverAllocationAndWithdrawalIsolation` failed on test setup budget mismatch, missing `receive()` on test contract for `claimWithdraw`, and stale `ctx` deadline after `vm.warp`; fixed in `LighthouseSponsor.t.sol` and verified 50/50 pass.
- **Remaining blockers and exact prerequisites:**
  - Live Atlantic deployment (`DeployPart04.s.sol`) and custom sponsor `SponsorRegistry` funding/activation remain `BLOCKED` pending independent deployer/admin PHRS meeting water level `W` and organizer starter/credentials.
- **Current deployment/evidence paths:**
  - Contracts: `contracts/src/LighthouseSponsor.sol`, `contracts/script/DeployPart04.s.sol`
  - Tests & evidence: `contracts/test/LighthouseSponsor.t.sol`, `evidence/part04-local-boundary-report.json`
- **Next phase / files to read:**
  - Part 05 (`docs/prompts/05-sdk.md`), `packages/sdk/src/{network.ts,sponsoredTx.ts,passkeyWallet.ts,gasKey.ts}`, `contracts/src/LighthouseSponsor.sol`, `evidence/part04-local-boundary-report.json`.

### Part 05 — Decision Record (2026-12-15)
- **Verified architecture & SDK API surface:**
  - `packages/sdk/src/sponsoredTx.ts` extends Part 01 serialization/digest helpers with closure-scoped `LocalSecp256k1Signer` (`toJSON` & `util.inspect` redact keys), EIP-2 low-`s` normalization, `encodeContractPayerData`, `signEoaPayerAuthorization`, `buildSponsoredTransactionRequest`, `signSponsoredTransaction`, and `inspectSignedSponsoredTransaction`.
  - `packages/sdk/src/rpcTransport.ts` implements `createHttpJsonRpcTransport`, single-send `submitRawSponsoredTransaction` (`BROADCASTED` / `RPC_REJECTED` / `AMBIGUOUS_SUBMISSION` — never blind-retries), and bounded `pollTransactionReceipt` checking `eth_getTransactionByHash` + sender nonce advancement (`REPLACED_OR_DROPPED`).
  - `packages/sdk/src/sponsor.ts` & `preflight.ts` support separate `LIGHTHOUSE` vs `OFFICIAL_CHALLENGE` sponsor paths (never assuming identical ABI or ERC-165), advisory `runPreflightGuard` returning explicit `PreflightErrorCode`s (`WRONG_CHAIN`, `NONCE_MISMATCH`, `GASKEY_NOT_FOUND`, `GASKEY_REVOKED`, `GASKEY_EXPIRED`, `SPONSOR_APPROVAL_PENDING`, `SPONSOR_NOT_ACTIVE`, `ASSET_LIMIT_EXCEEDED`, `GAS_BUDGET_EXCEEDED`, `TRANSACTION_QUOTA_EXCEEDED`, `GAS_LIMIT_EXCEEDED`, `UNAUTHORIZED_TARGET`, `UNAUTHORIZED_ENTRYPOINT`, `IDENTITY_MISMATCH`, `SPONSORSHIP_UNCONFIRMED`, `SENDER_PAYMENT_RISK`). Preflight explicitly sets `provesNativeSponsorship = false`.
  - `packages/sdk/src/feeAttribution.ts` distinguishes `SPONSORED_SUCCESS`, `SPONSORED_REVERTED_OP`, `SENDER_PAID_FALLBACK`, `DIRECT_SELF_PAID_WILLPAY`, `POLICY_REJECTED`, `RPC_REJECTED`, `AMBIGUOUS_SUBMISSION`, and `INCONCLUSIVE` (forced whenever sender delta is missing or same-block multi-tx ambiguity exists — vault balance alone is insufficient).
  - `packages/sdk/src/client.ts` exposes `LighthouseClient` (`GasKeyClient` alias) with `READ_ONLY` (default), `SPONSORED`, and `BOUNDARY_TEST` safe submission guards; never silently falls back to non-`0x53` txs.
  - `packages/sdk/src/evidence.ts` provides Challenge `5A`/`5B`/`5C` builders, `(blockNumber, transactionIndex)` receipt sorting, and `serializeEvidenceReport` private-key redaction.
  - `scripts/gaskey-cli.mjs` + root `package.json` scripts (`gaskey:{decode,pool-monitor,inspect,preflight,diagnose}`) run strictly read-only diagnostics with `--json` and human output.
- **Discovery made while aligning `preflight.ts` to `gasKey.ts`:**
  - `LighthouseGasKeyRegistry.getGrant(grantId)` returns all scope fields inline (`allowedOpsMask`, `allowedToken`, `allowedOutputToken`, `allowedAdapter`, `allowedRecipient`, `maxAssetSpend`, `maxSpendPerTx`), eliminating redundant per-field allowlist RPC calls; `buildAgentErc20TransferOperation` takes `tokenIn`/`amountIn` and `buildAgentApprovedSwapOperation` takes `walletAddress`/`tokenIn`/`tokenOut`/`adapter`/`amountIn`/`minAmountOut`.
- **Commands that worked (without secrets):**
  - `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm build:sdk }; if ($LASTEXITCODE -eq 0) { pnpm test }` (`BypassSandbox: true`) -> exit 0, `29/29` Vitest tests across `6` test files passed.
  - `pnpm gaskey:decode --raw 0x53... --json` (`BypassSandbox: true`) -> exit 0 (`LOCAL PASS`).
  - `pnpm gaskey:pool-monitor --json` (`BypassSandbox: true`) -> exit 0 (`ATLANTIC CONFIRMED` read-only at block `34710481`).
  - `wsl --cd "d:\Light House\contracts" -- /home/Gijo/.foundry/bin/forge test --hardfork osaka -vv` (`BypassSandbox: true`) -> exit 0 (`50/50` Foundry tests passed).
- **Part 06 readiness & remaining blockers:**
  - Exact Part 06 env vars, activation prerequisites, CLI commands, and evidence schemas are documented in `packages/sdk/README.md`.
  - Live Atlantic deployment, custom sponsor activation (water-level `W` funding), and live assigned A/B/C execution remain `BLOCKED` pending Part 06 approval + credentials (0 assigned quota used).
- **Next phase / files to read:**
  - Part 06 (`docs/prompts/06-boundary-tests.md`), `packages/sdk/README.md`, `Docs/CHALLENGE.md`, `Docs/SECURITY.md`, `Docs/DEPLOYMENTS.md`.

### Part 06 — Decision Record (2026-12-15)
- **Verified tooling & BYOA design (`LOCAL PASS`):**
  - Built `packages/sdk/src/boundaries.ts` and `scripts/verify-boundaries.mjs` (`pnpm verify:boundaries`) supporting the developer's **"Bring your own addresses"** registration: setting `ACCOUNT_{A,B,C}_ADDRESS` enables read-only `--check` without private keys, and setting `ACCOUNT_{A,B,C}_PRIVATE_KEY` auto-derives addresses (checking consistency if both are supplied) inside closure-isolated `LocalSecp256k1Signer` objects.
  - Strict separation between live artifacts (`evidence/part06/{manifest,prerequisites,5a-*,5b-*,account-b-control,5c-*}.json`, `evidence/receipts/<hash>.json`) and synthetic simulations (`evidence/part06/dry-run/dry-run-report.json`).
  - Mandatory safety gates: `--execute` refuses broadcast without both `--authorize-live` and `--confirm-quota-plan`, verifies prerequisites (including Account B quota > 0 preservation), blocks duplicate re-runs of `COMPLETED` manifest cases, reconciles any `IN_PROGRESS`/`AMBIGUOUS` txHash via receipt/nonce lookup on `--resume` without auto-retrying, and halts on anomalies (e.g. A quota debit in 5A or B quota debit in 5B).
- **Commands verified cleanly (`BypassSandbox: true`):**
  - `pnpm typecheck; if ($LASTEXITCODE -eq 0) { pnpm build:sdk }; if ($LASTEXITCODE -eq 0) { pnpm test }` -> exit 0 (`37/37` Vitest tests across `7` suites).
  - `pnpm verify:boundaries --check` -> exit 0 (live Atlantic RPC block `34711811`, `chainId 688689` & official sponsors `READY`; credentials/activation/deployer `BLOCKED`).
  - `pnpm verify:boundaries --dry-run` -> exit 0 (`SIMULATED`; plan A=2, B=1, 5C_slots=1).
  - `pnpm verify:boundaries --execute --case 5A` (no auth flags) -> exit 1 (`BLOCKED`).
  - `wsl --cd "d:\Light House\contracts" -- /home/Gijo/.foundry/bin/forge test --hardfork osaka --match-contract LighthouseSponsorTest -vv` -> exit 0 (`8/8` pass).
- **Exact prerequisites & developer commands to run live Part 06 verification:**
  1. Populate gitignored `.env` from `.env.example` with registered `ACCOUNT_A_{ADDRESS,PRIVATE_KEY}`, `ACCOUNT_B_{ADDRESS,PRIVATE_KEY}`, `ACCOUNT_C_{ADDRESS,PRIVATE_KEY}` (and `STARTER_REVISION`, `CHALLENGE_TARGET_CONTRACT`, optional `DEPLOYER_PRIVATE_KEY` + `WATER_LEVEL_W_WEI` if testing custom `LighthouseSponsor`, optional `CONCURRENCY_*` if running 5C).
  2. Confirm read-only prerequisites without spending quota: `pnpm verify:boundaries --check`
  3. Approve expected quota plan (`5A`: 0 A / 0 B / 1 C; `5B`: 2 A / 0 B / 1 C; `B`: 0 A / 1 B; `5C` optional: 1 micro-pool slot) and execute in order:
     - `pnpm verify:boundaries --execute --case 5A --authorize-live --confirm-quota-plan`
     - `pnpm verify:boundaries --execute --case 5B --authorize-live --confirm-quota-plan`
     - `pnpm verify:boundaries --execute --case B --authorize-live --confirm-quota-plan`
     - (Optional) `pnpm verify:boundaries --execute --case 5C --authorize-live --confirm-quota-plan`
- **Next phase / files to read:**
  - Once live Part 06 evidence confirms (or remains explicitly `BLOCKED` by missing external creds), Part 07 (`docs/prompts/07-frontend.md`), `Docs/ARCHITECTURE.md`, `Docs/IMPLEMENTATION.md`.

### Part 07 — Decision Record (2026-12-15)
- **Verified frontend architecture (`web/`):**
  - Added `web` workspace (`@lighthouse/web`) to `pnpm-workspace.yaml` with `next@15.5.29`, React `19`, Tailwind CSS `3.4`, Radix UI primitives (`dialog`, `tabs`, `separator`, `slot`), `lucide-react`, `next-themes`, and `@lighthouse/sdk`. Zero database ORM or `DATABASE_URL` dependency (`database: "none"` in `/api/health`).
  - Configured `next.config.ts` with `transpilePackages: ["@lighthouse/sdk"]` and Webpack `extensionAlias` (`".js": [".ts", ".tsx", ".js", ".jsx"]`) so `@lighthouse/sdk` ESM TypeScript exports bundle cleanly for both SSR routes and client views without external Google Font downloads.
  - Design system: Midnight-blue `#050B16` obsidian canvas & `#0B1426` cards in dark mode with restrained luminous cyan (`#22D3EE`) active navigation & CTA pills, crisp institutional Light theme, persistent `lighthouse-theme` (`dark` / `light` / `system`) via `next-themes`, and custom SVG Lighthouse beacon & Passkey Shield-Key emblems (`web/public/lighthouse-mark.svg`, `web/components/brand/LighthouseLogo.tsx`).
  - Implemented all 8 App Router routes (`/`, `/dashboard`, `/wallet`, `/agents`, `/sponsorship`, `/activity`, `/security-lab`, `/settings`) plus 3 stateless API routes (`/api/health`, `/api/network/status`, `/api/evidence`).
  - Evidence integrity: `web/lib/lighthouse/evidenceLoader.ts` loads committed public JSON files on the server only, scrubs via `redactForReport`, keeps `dry-run` reports strictly `SIMULATED`, and displays `NOT RUN`/`BLOCKED` placeholders honestly for unexecuted live 5A/5B/B/5C cases.
- **Commands verified cleanly (`BypassSandbox: true`):**
  - `pnpm install` -> exit 0
  - `pnpm typecheck:web; if ($LASTEXITCODE -eq 0) { pnpm test:web }; if ($LASTEXITCODE -eq 0) { pnpm build:web }` -> exit 0 (`tsc --noEmit` clean, `4/4` `foundation.test.ts`, Next.js build clean).
  - Static check on `web/.next/static` & `Test-Path .env` -> exit 0 (`0` secret references, `.env` absent).
  - `pnpm --filter @lighthouse/web start -p 3000` (`IsDaemon: true`) + PowerShell `Invoke-WebRequest`/`Invoke-RestMethod` -> HTTP `200` on all 8 SSR routes and 3 APIs; `/api/network/status` confirmed live Atlantic block `34713761` (server stopped cleanly afterward).
- **Blocked interactive browser check:**
  - `browser` subagent could not attach to Chrome (`DevToolsActivePort` missing at `C:\Users\gijop\AppData\Local\Google\Chrome\User Data\DevToolsActivePort`). Once the user enables `chrome://inspect/#remote-debugging` in Chrome, visual screenshots across `360px`/`768px`/`1440px`/`1920px` and click-through theme persistence can be captured without code changes.
- **Next phase / files to read:**
  - Part 08 (`docs/prompts/08-owner-wallet.md`), `packages/sdk/src/passkeyWallet.ts`, `scripts/webauthn-harness/`, `web/components/wallet/{PasskeyOnboardingShell,DashboardView,WalletView}.tsx`.

### Part 08 — Decision Record (2026-12-15)
- **Verified implementation decisions:**
  - Eliminated Node `Buffer` calls in `packages/sdk/src/passkeyWallet.ts` (`encodeBase64Url`, `parseSpkiP256PublicKey`) so all `@lighthouse/sdk` WebAuthn/P-256/EIP-712 primitives run identically in Node and browser bundles without polyfills (`37/37` SDK Vitest pass).
  - Pure-`bigint` transfer arithmetic (`web/lib/lighthouse/amounts.ts`) guarantees zero floating-point rounding across 18-decimal `PHRS` and ERC-20 `decimals`.
  - Non-secret persistence (`web/lib/lighthouse/walletStore.ts` + `activityStore.ts`) keeps only public P-256 coordinates, credential ID, salt, RP metadata, and Lighthouse-submitted tx records in `localStorage`, plus 15-minute UI unlock expiry in `sessionStorage` (UI unlock explicitly does not authorize blockchain operations).
  - Server-side relayer (`web/lib/server/relayer.ts` + `web/app/api/relay/{deploy,execute,status}/route.ts` + `web/app/api/wallet/state/route.ts`) keeps `RELAYER_ENABLED=false` by default, isolates `RELAYER_PRIVATE_KEY` inside server-only closures, checks request byte limits, same-origin CSRF, optional `x-relayer-token`, per-instance rate limits (documented as non-durable across Vercel instances), chain ID, trusted factory, deployed wallet check, `OperationKind` restriction (`0` or `1` only), nonce, deadline, `allowedRelayer`, EIP-712 digest parity, and `eth_call` simulation prior to single-attempt broadcast. Never silently falls back from `0x53` sponsorship to sender-paid transactions.
- **Commands verified cleanly (`BypassSandbox: true`):**
  - `pnpm install; pnpm build:sdk; pnpm test:sdk` -> exit 0 (`37/37` pass).
  - `pnpm typecheck:web; pnpm test:web; pnpm build:web` -> exit 0 (`tsc --noEmit` clean, `9/9` web Vitest pass, `next build` clean).
  - Static `.next/static` scan & `Test-Path .env` -> exit 0 (`0` secret strings, `.env` absent).
  - `pnpm --filter @lighthouse/web start -p 3000` + `pnpm --filter @lighthouse/web test:e2e` -> exit 0 (`LOCAL PASS (VIRTUAL_WEBAUTHN_AUTHENTICATOR)`, `consoleErrorsCount: 0`, `pageErrorsCount: 0`, `360/768/1440/1920`, Dark/Light persistence, create passkey, sign-in, EIP-712 review + passkey approval, metadata export, lock UI).
- **Important distinction & remaining blockers:**
  - E2E WebAuthn ceremonies were verified with Chrome CDP **Virtual WebAuthn Authenticator** (`ctap2`/`internal`), NOT physical hardware biometrics (Windows Hello / TouchID).
  - Live Atlantic wallet deployment & relayed owner transfer remain `BLOCKED` pending an independently funded deployer + `NEXT_PUBLIC_LIGHTHOUSE_WALLET_FACTORY` + funded `RELAYER_PRIVATE_KEY` with `RELAYER_ENABLED=true`.
- **Next phase / files to read:**
  - Part 09 (`docs/prompts/09-agent-management.md`), `packages/sdk/src/gasKey.ts`, `web/components/agents/AgentsShell.tsx`, `web/lib/server/relayer.ts`.

## Revised critical path
01–05 then 06 boundary evidence, then 07–11 UI/AI, then 12. No assigned A/B/C debugging. Never burn assigned A/B/C quotas on debugging, warmups, demos, retries or development probes: they have no resets/top-ups according to the supplied challenge feedback. Preserve the separate concurrency micro-pool too. Use local Foundry and independently funded/self-deployed infrastructure if authorized; use assigned accounts only in the approved final Part 06 verification script. Read-only inspection is allowed. If no independent live sponsor is available, mark live warmup BLOCKED and continue local verification only where safe. No automatic resubmission; on timeout inspect the original hash and nonce. Require explicit developer approval of the exact transaction sequence and quota budget before broadcasting.
Source status: 5A/5B/5C verified against official Notion Section 5 (official UTC hour cutoff and organizer starter repo still require confirmation).
Record prior broadcast hash/nonce before resuming; never rerun the final script blindly.

### Part 08 frontend motion follow-up (2026-12-16)

The browser renders the artwork in `web/components/brand/BeaconScene.tsx` with CSS animations. Reduced motion leaves the artwork static. The onboarding shell retains the create, sign-in and watch/import actions. Readiness details expand below the hero.

The first Next.js build could not resolve `@lighthouse/sdk`. Building the workspace SDK first fixed this. Chrome timed out on the local preview port, so Playwright served the production HTML and static assets from `web/.next` directly with API requests blocked. LOCAL PASS for layout, themes, pause and reduced motion. Live wallet actions and deployment were NOT RUN for this visual change.

### Part 04 deployment preflight (2026-12-16)
The public Atlantic endpoint returned -32602 PARAM_VERIFY_ERROR on the Foundry fork, including with block 34773680 pinned. Local forge script script/DeployPart04.s.sol:DeployPart04Script --chain 688689 passed without broadcasting. Use a compatible RPC and locally configured independent test signer, verify its balance and simulate before broadcast. The deployer becomes sponsor admin.

The read-only fork simulation exited 0 after translating matching block-hash references to the pinned block number. The temporary adapter rejected an unrecognized method and an upstream request returned HTTP 400. Recheck with the actual local signer and verify gas and nonce before any broadcast.

### Part 04 deployment completed (2026-12-16)
Foundry 1.9.0 simulated DeployPart04Script on Atlantic fork block 34774253 with the actual signer. The RPC adapter rejected an unsupported request and eth_getAccountInfo was unavailable, but simulation completed. Checked each CREATE payload against the compiled artifacts and constructor arguments, then used viem for local legacy signing and WSL curl for sequential eth_sendRawTransaction calls. Nonces 0–3 confirmed. Do not rebroadcast. See DEPLOYMENTS.md. Sponsor admin uses an exposed test-only signer. Replace admin before entrusting funds. Sponsor activation and application configuration remain separate.

### Frontend contract connection (2026-12-16)
The core addresses in web/config/lighthouse.ts default to the Part 04 Atlantic deployment. Setting any core address override replaces the default set to avoid mixing deployments. The wallet reads implementation() and persists derived metadata only after prediction agreement. Windows Node initially failed with UNABLE_TO_VERIFY_LEAF_SIGNATURE. web/instrumentation.ts adds Windows system CAs alongside Node defaults on supported Windows runtimes. Verified via the production server with TLS checks enabled. The relayer remains disabled. GasKey grant lookup, sponsor funding and activation remain separate.

### Part 09 — GasKey management (2026-12-16)
- /agents supports one typed scope per new grant, raw token base units, optional gas request, five-minute passkey approval and explicit versioned revocation. Only public agent addresses enter the form. An expired grant still occupies its registry slot until revoked. Inspect by wallet plus agent address or grant ID. The browser retains the latest public submission per wallet/registry for receipt recovery.
- GET /api/gaskey reads at one Atlantic block. The restricted owner relay checks the proxy runtime, registry, EIP-712 digest, nonce, relayer and deadline, then simulates the exact calldata. Owner changes are relayer-paid. Sponsor approval is independent. Never automatically resend an uncertain transaction.
- Live acceptance BLOCKED — local relay returned HTTP 403 RELAYER_DISABLED. A funded, separate owner relayer and deployed passkey wallet with owner present are required for authorized live creation and revocation. No custom sponsor activation is required for owner changes. Use the virtual browser test in web/README.md for local verification. No real grant receipt or sponsored usage was produced.

### Part 10 — Read-only sponsor monitoring (2026-12-16)
The sponsorship page uses GET /api/sponsorship for block-pinned SDK vault, optional A/B allowance and optional grant attribution reads. The price quote is separate. No self-funded or admin operations are exposed. The custom sponsor remains unfunded. GasKey budget usage reflects reservations. Receipt fees and fee payer attribution are separate.
Security Lab and sponsor history join the Part 06 manifest to hash-named receipt files. Missing or inconsistent receipts stay outside the ordered list. The saved cases are NOT RUN. For live isolation proof, preserve the original Part 06 reports and receipts after a separately approved run. Never replay assigned tests for the UI. Public account addresses and a real grant were unavailable for live comparison. No Part 11 implementation.

### Part 11 — 2026-12-16
- See agents/README.md for setup, read-only checks and recovery. Vercel AI SDK 6.0.347 supplies five typed tools. The optional model can request one simulated refill or skip. The host repeats checks and signs locally. Job and nonce records require one persistent host.
- The first install needed the existing E:\.pnpm-store and a supported pnpm invocation. Vitest initially failed to serialize BigInt in case names. Indexed names fixed collection. All 26 agent and 37 SDK tests passed.
- CLI check stopped at MISSING_AGENT_JOB_JSON. Execute without consent stopped at LIVE_APPROVAL_REQUIRED. Offline demo only. No configured AI credentials, independent signer, funded passkey wallet with approved swap grant, deployed liquid mock pair or verified active funded LighthouseSponsor available for this run.
- Next safe step after independent setup and approvals is to configure agents/job.json and run pnpm run agent check check-001. Require separate approval of exact live action and budget before broadcasting. Preserve hash and nonce, verify inclusion, actual payer and limits. No assigned quotas or pool. Part 06 receipts remain unavailable.

### Part 12 — 2026-12-16
- Drafted Track 2 materials in SUBMISSION.md and updated root and SDK quickstarts. Release checks include existing uncommitted web changes. No hosting, publication, video recording, submission or new signing. Confirm organizer cutoff and track before submission.
- WSL sandbox access denied, named Ubuntu distro missing and legacy /home/Gijo path unavailable. Default WSL distribution with ~/.foundry/bin/forge test --hardfork osaka from contracts succeeded. The old root test:contracts command contains a machine-specific path. Public RPC sandbox DNS failed with ENOTFOUND. Running pnpm exec node --use-system-ca packages/sdk/examples/verify-deployments.mjs --rpc with network access succeeded.
- Keep the owner relay disabled for previews. Replace the exposed sponsor admin before funding and rotate shared RPC credentials. Native custom activation remains unverified. Use the offline demo until the independent prerequisites above are met.
- Mandatory evidence BLOCKED. Part 06 manifest shows NOT_RUN for 5A, 5B, B and optional 5C. Confirm allowed accounts, initial balances and quotas, settlement data source and explicit sequence approval before the final run. Preserve all original evidence and update the checklist with verified receipts before manual submission.

### Essential deployment follow-up — 2026-12-16
- The authorized test pair deployment consumed nonce 4. Do not resubmit. Localhost production server started with the relay disabled. Sandboxed loopback timed out. The same wallet API check outside the sandbox confirmed the token and deployer balance. The supplied passkey address had no factory deployment or token balance at block 34785524.
- On Agents select Approved swap and Fill testnet DemoSwap addresses. Confirm the wallet deployment and transfer test input before attempting the independent agent flow. The old test signer remains exposed. Never reuse it as the zero-balance agent. Custom sponsor funding, live grant approval, agent trading, assigned challenge verification and public hosting are separate.

### Passkey deployment — 2026-12-16
- Test deployer nonce 6 transferred 1 mUSDC to the wallet. Do not repeat. The wallet now holds one example swap input. A separate zero-PHRS agent address, owner authorization, independent sponsor approval and active funding are still required.
- The wallet is now deployed. Test deployer nonce 5 is confirmed. Never replay. Keep the browser on http://localhost:3000 with the original passkey. The exported metadata cannot restore the private credential. No credential file was added to the repo. Creation proves initialization, while a passkey-authorized owner operation and independent sponsorship still need their own receipts.

### Local owner relay — 2026-12-16
- The user selected the same test signer. The scoped launcher in scripts/local-owner-relay.mjs is opt-in and only binds loopback. See web/README.md for restart instructions. No env file changes. Stop this server before rebuilding. A dedicated key is still required for safe public operation. Rotate the exposed sponsor admin before funding.
- A widened test fixture address initially failed tsc. Parsing through relay settings fixed it. Browser approval and real outgoing owner transaction NOT RUN. Use the existing passkey on localhost. Do not reuse the deployer for the agent.

### Part 08 onboarding refinement
The landing page reads browser storage locally. New registration opens the device prompt directly and saves the wallet before continuing to the dashboard. A saved wallet offers unlock or open according to session state. Import requires the original passkey and matching origin. Use Settings → Passkey details for the public coordinates. A second wallet needs another browser profile or deliberately forgetting the first wallet after export. Keep the original passkey too.

Use pnpm --dir web run test:e2e with the local server running. Screenshots are under ignored evidence/private/onboarding. The test uses isolated browser storage, a virtual credential and blocked relay writes. The existing production preview was rebuilt and restarted on the same localhost origin with the same wallet restriction.

### Part 06 organizer alternative - 2026-12-17
The organizer's reply supplied by the user permits independent FaucetSponsor and TargetedSponsor calls to ReferenceApp plus an ungranted ChallengeSponsor rejection, Foundry tests and LighthouseSponsor previews. Keep the original A/B/C manifest separate. Do not label the independent sender as B.
- [Starter v0.20.0](https://github.com/code-tsao/pharos-sponsored-tx-challenge-starter-kit/tree/9e5d8d65ab04525ca082cc3f1d99bc3fba689e9d) supplies the payment context, checkPayment decision order and ReferenceApp ABI. [Step 2 guide](https://gist.github.com/code-tsao/92d422995552b995c03150009f3c9249) lists Dec 19 15:59 UTC as the cutoff.
- Run pnpm verify:step2 for a fresh preview or append --save for an exclusive block-numbered JSON file. On this Windows host use NODE_USE_SYSTEM_CA=1 for Node 25 certificate trust. No keys, signing or broadcast support in this command. Contract reads use one block. Gas price and pending nonce are current RPC observations.
- BLOCKED pending explicit transaction and budget approval. Recheck the plan, nonce and sponsor state before signing. Stop if changed or uncertain. No automatic retries. Capture receipts, policy events, quota and fee attribution separately. The exposed test deployer also controls the sponsor. Never reuse for real assets.

### Part 06 independent evidence complete - 2026-12-17
The approval for nonces 16-18 is spent. Never replay. Use node --use-system-ca packages/sdk/scripts/step2-receipt.mjs --inspect with each nonce after pnpm build:sdk. See SUBMISSION_PROOF.md and evidence/part06/step2-* for the alternative path. Original assigned manifest remains separate. Earlier submission draft predates this evidence. No public submission made.

### FaucetSponsor wallet previews - 2026-12-17
Run pnpm build:sdk then node --use-system-ca packages/sdk/scripts/faucet-wallet.mjs. Optional --save records a new block snapshot. Each preview is independent with the same sender nonce. Synthetic salt and dummy assertions test policy only. Check the exact signed operation, estimate gas and recheck allowance before any future approved broadcast. Local relay still disallows deployments and sponsored transactions. GasKey management does not request native relay sponsorship yet.

### Owner FaucetSponsor integration - 2026-12-17
Use the restricted launcher documented in web/README.md with the intended public wallet address. It pins FaucetSponsor for local owner operations, including deployment only when the factory prediction matches that address and localhost origin. Ordinary web preview has no signer by default. Never use the exposed test deployer on a public service. Agent gas sponsorship remains separate.
- Fail closed on a denied faucet preview. Check the original hash after uncertain submission. A late policy change can charge the sender. The signer lock is process-local. Do not assume shared daily allowance covers every action.
- No environment files changed. Require a separate live test approval with operation and maximum fee, and user passkey authorization where applicable.

### Frontend RPC status recovery
AppShell now shares one network check with the dashboard. Navigation uses /api/network/status?view=connection. Dashboard uses view=dashboard with optional wallet, factory and registry reads. Retry after 5 seconds with increasing delay capped at 30 seconds, recheck on reconnect or visibility change. The existing localhost dev server had live read access at block 34867500 with the owner relayer and FaucetSponsor mode disabled. No configuration or chain changes.

### Local sponsored runtime
With explicit approval, switched the port 3000 development server to the production localhost launcher for the selected wallet ending C887. Open http://localhost:3000/wallet with the original passkey. Only a fresh reviewed passkey request can submit a transfer. Do not reuse previous assertions. Do not expose the test signer publicly.

### Localhost relay routing
Found simultaneous IPv6 development and IPv4 relay servers on port 3000. The development build also replaced production assets. The approved launcher now uses one production handler on both loopback addresses. Only run one frontend at a time. Stop the launcher before building or starting the read-only dev server. Continue using http://localhost:3000 for the passkey origin.

### Integrated development startup
pnpm dev:web now loads the relay enable flag and local test relay key from root .env through scripts/local-owner-relay.mjs. Only the previously authorized localhost wallet ending C887 is allowed in this mode. Keep the exposed test signer local. Use pnpm --dir web run dev:readonly for an explicit read-only preview. This supersedes earlier instructions requiring the separate production launcher for sponsorship.

### Wallet usability update
The overview now guides activation before sending. Security Lab and gas coverage are under Advanced tools. Test USDC GasKey limits use token amounts when decimals are available. Custom token limits use raw units. The localhost relay restriction is unchanged. Browser verification used mocked reads and no broadcasts.

### Funded transfer follow-up
The dedicated test agent ending 4Bad successfully executed the full 0.10 mUSDC limit on Atlantic. See PROGRESS.md for receipt links. The passkey authorization was sponsored and the agent paid execution gas. The grant is exhausted, separate from the revoked zero-balance agent grant. Do not resubmit either transaction. Keep the new local signer file ignored.

### External agent activity
Activity and Overview merge wallet-scoped local history with recent GasKey registry events verified against Atlantic receipts. Refresh checks recent events. Load older agent activity reads the preceding page (up to 3,000 blocks, 20 events). The browser caches up to 100 agent records. Owner transfers and wallet activations still rely on browser history.

### Shared localhost FaucetSponsor relay
Restart `pnpm dev:web` to load the shared localhost FaucetSponsor launcher. It retains the existing exposed test signer. Keep it on loopback. New wallets approve activation with their passkey. The relay reserves three submissions per wallet per rolling minute and caps maximum fees at 0.03 test PHRS per wallet and 0.10 total per UTC day. Preserve `web/.relay-data/` across restarts. Sponsor approval is still required and a late rejection can charge the relayer.

### Vercel preview
Use web as the Vercel Next.js root and include workspace files outside it. Keep RELAYER_ENABLED=false and leave keys unset. The hosted preview supports browsing and passkey registration. The local relay still handles live submissions on localhost only.
