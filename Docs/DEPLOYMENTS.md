# Deployments and live evidence

No Lighthouse contract deployments yet. Only record public information. Never put private keys or database credentials here.

| Item | Network | Address / public ID | Tx hash | Status |
|---|---|---|---|---|
| WebAuthnVerifier | Atlantic | TBD | TBD | BLOCKED (LOCAL PASS; live Atlantic deploy pending independent deployer key) |
| Factory | Atlantic | TBD | TBD | BLOCKED (LOCAL PASS; live Atlantic deploy pending independent deployer key) |
| Wallet | Atlantic | TBD | TBD | BLOCKED (LOCAL PASS; live Atlantic deploy pending independent deployer key) |
| Registry | Atlantic | TBD | TBD | BLOCKED (LOCAL PASS; live Atlantic deploy pending independent deployer key) |
| Sponsor | Atlantic | TBD | TBD | BLOCKED (LOCAL PASS; live Atlantic deploy & activation pending independent deployer + water-level PHRS funding) |
| MockUSDC | Atlantic | TBD | TBD | BLOCKED (LOCAL PASS; live Atlantic deploy pending independent deployer key) |
| DemoSwap | Atlantic | TBD | TBD | BLOCKED (LOCAL PASS; live Atlantic deploy pending independent deployer key) |

## Verified network facts (Part 01)
- **Chain ID / RPC / WSS / Explorer:** `688689` (`0xa8231`) / `https://atlantic.dplabs-internal.com` / `wss://atlantic.dplabs-internal.com` / `https://atlantic.pharosscan.xyz/` (`ATLANTIC CONFIRMED` via live RPC `eth_chainId` and `docs.pharos.xyz/getting-started/network/atlantic-testnet.md`; public RPC rate limit: 500 req / 5m, max 64 pending tx/addr, `eth_getLogs` max 1,000 blocks).
- **Official network & protocol contracts observed on Atlantic (block `34644430` / `0x210a1ce`):**
  - EIP-7951 P-256 precompile: `0x0000000000000000000000000000000000000100`
  - `ChainConfig` proxy: `0x3100000000000000000000000000000000000000` (`sponsor.enabled = "true"`, `consensus.max_block_txs_size = "1000"`, `chain.gas_price = "1000000000"`)
  - `SponsorRegistry` proxy: `0x6971878d08a820dcd2ac83a879752788ade4f6c5` -> ERC-1967 impl `0x9a68e7edab08168e5f9cdd943d4290b1ad4af21a` (`paused = false`)
  - Challenge Warmup `FaucetSponsor` proxy: `0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356` -> ERC-1967 impl `0x26851c8d750ba93156cde8c84c5aabe46e45f585` (locked balance `999950001518000000000` wei / ~`999.950001` PHRS, `periodSeconds = 86400`)
  - Challenge Core `TargetedSponsor` proxy: `0x78e4F60a08118F57b63f063bAC296cC38a4adA66` -> ERC-1967 impl `0x1c3eefb9ee179c385995600a75c0c33ed50ffdc7` (locked balance `999997798118000000000` wei / ~`999.997798` PHRS)
- **Pinned official sources & starter status:**
  - `PharosNetwork/pharos-proposal` (`proposals/sponsored_transaction.md`): commit `64682a4369f17d061ebabb3bc8e3eddc4a39bb46` (2026-10-27)
  - `PharosNetwork/examples`: commit `f08e921b7643f3ecfa5f388b8508778daa93b97a` (2026-07-31; does not include Dec 2026 gasless challenge starter)
  - `PharosNetwork/resources` (`atlantic.version`): `Pharos-Atlantic-261202` (`version=19`, `epoch=19577`, `commit=28d7a6b52`)
  - Official Notion challenge brief: `https://daffy-helicona-72b.notion.site/Build-Gasless-on-Pharos-Developer-Challenge-42be6346f1e880538bc4d1da4389ca72` (campaign baseline `v18.0`, dates `07/12/26 to 17/12/26`, exact UTC hour cutoff UNKNOWN)
  - EIP-7951 specification: `https://eips.ethereum.org/EIPS/eip-7951`
  - Organizer challenge starter repo / Quickstart & assigned A/B/C credentials: `BLOCKED / MISSING` (registration required via `https://forms.gle/7hU3vY5B9r3NMEKi7`; zero assigned quotas consumed)
- **Node/client & toolchain versions:**
  - Atlantic RPC `web3_clientVersion`: `portal/1.0.0` (latest block `baseFeePerGas`: `1000000000` wei, `eth_gasPrice`: `10000000000` wei, `eth_maxPriorityFeePerGas`: `0` wei, block `gasLimit`: `1000000000`)
  - Host toolchain: Node `v26.14.0`, pnpm `12.26.0`, git `2.56.1.windows.1`; WSL2 Ubuntu Foundry `v1.10.1` (`/home/Gijo/.foundry/bin/{forge,cast,anvil}`), `solc 0.8.27`
- **P-256 vector result:** `ATLANTIC CONFIRMED` at `0x0000000000000000000000000000000000000100` (`evidence/part01-network-probe.json`): valid 160-byte `hash || r || s || qx || qy` returned 32-byte `0x0000000000000000000000000000000000000000000000000000000000000001` (`eth_estimateGas = 39911`); 1-bit flipped hash, 1-bit flipped signature, and 32-byte truncated input all returned `0x`.
- **Native transaction format / actual payer verification:**
  - `LOCAL PASS`: 14-field EIP-2718 `0x53` RLP serialization/deserialization, `payer_digest`, `sender_digest`, EIP-2 low-`s` validation, and ECDSA recovery verified against the official `chain_id=1337` test vector (`0xc66e09ea428485b2dbf61a7c74b39acaf302aa8670b3dd7d4f212c06709607fe`) in `packages/sdk/test/sponsoredTx.test.ts`.
  - Live Atlantic `0x53` broadcast & live RPC receipt/payer verification: `BLOCKED` (no independently funded, explicitly authorized non-assigned `DEV_SENDER_PRIVATE_KEY` configured; assigned A/B/C accounts intentionally untouched).
- **Sponsor activation and funding state:**
  - Read-only `ATLANTIC CONFIRMED`: `SponsorRegistry` is unpaused, `sponsor.enabled = "true"`, `lock()` / `lockFor()` are permissionless in dry-run `eth_call` (`"Nothing to lock"` at `value=0`, not AccessControl-gated). Both `FaucetSponsor` and `TargetedSponsor` contain `willPay` selector `0x1e0cf379` and hold ~1,000 PHRS locked. Live Atlantic `SponsorRegistry` bytecode does not enforce ERC-165 (`supportsInterface` reverts on live sponsor proxies).
  - Custom sponsor live activation & address activation flow: `BLOCKED` (conditional fallback retained; requires independent PHRS funding to meet water level `W = min(M * G * P, 2^256 - 1)` and organizer Quickstart confirmation of exact `G`, `W`, and one-time address activation steps).
- **Account A/B/C public addresses and roles:**
  - Roles verified from official Notion brief Section 3: Account A (authorized, fixed quota), Account B (authorized, independent fixed quota for control tx), Account C (zero sponsorship quota for unauthorized tests).
  - Public addresses & credentials: `UNKNOWN / BLOCKED` (pending registration; zero assigned quota consumed).
- **Frontend URL and deployment commit:** `NOT RUN` (Part 07+).

## Part 02 contract & harness status
- **Contracts (`LOCAL PASS` / live Atlantic deploy `BLOCKED`):** `WebAuthnVerifier.sol`, `LighthouseWallet.sol` (EIP-1167 cloneable, immutable `verifier` + `factory`, OZ `ReentrancyGuard` + `SafeERC20`), `LighthouseWalletFactory.sol` (CREATE2 + atomic `initialize`), and `contracts/script/DeployPart02.s.sol` verified locally via `forge test --hardfork osaka -vv` (`32/32` passed, including `5` fuzz suites x `256` runs). Live Atlantic deployment and live owner-passkey transaction receipt are `BLOCKED` because no `.env` / independently funded non-assigned `DEPLOYER_PRIVATE_KEY` is present.
- **Browser WebAuthn harness (`LOCAL PASS` syntax check / live browser ceremony `NOT RUN` on Atlantic):** `scripts/webauthn-harness/{index.html,server.mjs}` provides a real `navigator.credentials.create/get` secure-context harness (`http://localhost:8787`), distinct from synthetic Foundry `vm.signP256` and Node `crypto` test fixtures.

## Part 03 contract & SDK status
- **Contracts (`LOCAL PASS` / live Atlantic deploy `BLOCKED`):** `LighthouseGasKeyRegistry.sol`, extended `LighthouseWallet.sol` (`authorizeGasKey`, `updateGasKey`, `revokeGasKey`, `executeWithGasKey`), extended `LighthouseWalletFactory.sol`, `MockUSDC.sol`, `DemoSwap.sol`, and `contracts/script/DeployPart03.s.sol` verified locally via `forge test --hardfork osaka -vv` (`42/42` passed, including `2` new GasKey fuzz suites x `256` runs and all Part 01/02 regressions). Live Atlantic deployment remains `BLOCKED` (no `.env` / independently funded non-assigned `DEPLOYER_PRIVATE_KEY`).

## Part 04 sponsor policy & local boundary status
- **Contract (`LOCAL PASS` / live Atlantic deploy & activation `BLOCKED`):** `LighthouseSponsor.sol` (implementing `ISponsor` `0x1e0cf379` + `IERC165`) and `contracts/script/DeployPart04.s.sol` verified locally via `forge test --hardfork osaka -vv` (`50/50` passed, incl. `8/8` `LighthouseSponsorTest` covering 5A/5B/5C & `2` fuzz suites x `256` runs). Live Atlantic deployment and `SponsorRegistry` locking remain `BLOCKED` (no `.env`, no independent deployer/admin PHRS meeting water level `W`; assigned A/B/C accounts untouched).
- **Early local boundary report (`SIMULATED`):** [evidence/part04-local-boundary-report.json](file:///d:/Light%20House/evidence/part04-local-boundary-report.json) documents local Foundry 5A/5B/B-control/5C proofs (`txHash: null`) and protocol limitations.

## Part 05 SDK & Read-Only CLI Status
- **SDK Build & Tests (`LOCAL PASS`):** `@lighthouse/sdk` (`packages/sdk/src/{sponsoredTx,rpcTransport,sponsor,preflight,feeAttribution,client,evidence}.ts`) compiled cleanly (`tsc --noEmit`, `tsc`) and passed `29/29` Vitest tests across `6` test files using mocked RPC transports and explicitly labeled `[SYNTHETIC_FIXTURE]` receipts.
- **CLI Read-Only Verification (`LOCAL PASS` + Live Read-Only `ATLANTIC CONFIRMED`):**
  - `pnpm gaskey:decode` (`LOCAL PASS`): decoded pinned EIP vector `0xc66e09ea428485b2dbf61a7c74b39acaf302aa8670b3dd7d4f212c06709607fe`, recovered sender `0x19E7E376E7C213B7E7e7e46cc70A5dD086DAff2A` and EOA payer `0x1563915e194D8CfBA1943570603F7606A3115508`.
  - `pnpm gaskey:pool-monitor --json` (`ATLANTIC CONFIRMED` read-only RPC at chainId `688689`, block `34710481`): confirmed `SponsorRegistry` `paused = false`, `OfficialFaucetSponsor` locked balance `999949884058000000000` wei (`periodSeconds = 86400`, pending withdraw `0`), and `OfficialTargetedSponsor` locked balance `999996891599000000000` wei (pending withdraw `0`).
- **Live Sponsored Submission / Live Attribution (`BLOCKED`):** Live `0x53` broadcast, preflight/diagnose against live deployed Lighthouse contracts, and Part 06 assigned A/B/C boundary verification remain `BLOCKED` (0 assigned quota used; awaiting Part 06 approval + independent funding/activation).

## Part 06 boundary verification tooling & prerequisite status
- **Boundary Suite & CLI (`LOCAL PASS`):** `packages/sdk/src/boundaries.ts`, `scripts/verify-boundaries.mjs` (`pnpm verify:boundaries`), and `packages/sdk/test/boundaryRunner.test.ts` passed `37/37` `@lighthouse/sdk` Vitest tests across `7` test files (`tsc --noEmit` & `tsc` clean) and `8/8` `LighthouseSponsorTest` Foundry regressions.
- **Read-Only Atlantic Prerequisite Check (`ATLANTIC CONFIRMED` network / `BLOCKED` credentials):** `pnpm verify:boundaries --check` wrote [evidence/part06/prerequisites.json](file:///d:/Light%20House/evidence/part06/prerequisites.json) at block `34711811` (`chainId 688689` `READY`, `SponsorRegistry` `READY`, official sponsors `READY`; `ACCOUNT_{A,B,C}` addresses/keys, address activation/quotas, deployer key, water-level `W` funding, and live execution authorization `BLOCKED`/`UNKNOWN`).
- **Synthetic Dry-Run (`SIMULATED`):** `pnpm verify:boundaries --dry-run` wrote [evidence/part06/dry-run/dry-run-report.json](file:///d:/Light%20House/evidence/part06/dry-run/dry-run-report.json) without touching Atlantic RPC or `evidence/receipts/`.
- **Live Case Reports (`NOT RUN` / `BLOCKED`):** [evidence/part06/manifest.json](file:///d:/Light%20House/evidence/part06/manifest.json), [evidence/part06/5a-identity-isolation.json](file:///d:/Light%20House/evidence/part06/5a-identity-isolation.json), [evidence/part06/5b-fee-reconciliation.json](file:///d:/Light%20House/evidence/part06/5b-fee-reconciliation.json), [evidence/part06/account-b-control.json](file:///d:/Light%20House/evidence/part06/account-b-control.json), and [evidence/part06/5c-concurrency.json](file:///d:/Light%20House/evidence/part06/5c-concurrency.json) contain honest `NOT RUN` placeholders; `0` assigned A/B/C quotas consumed.

## Part 07 frontend status
- **Frontend Build, SSR & Read-Only Network API (`LOCAL PASS` + Live Read-Only `ATLANTIC CONFIRMED`):** `@lighthouse/web` (`web/`) passed `tsc --noEmit`, `4/4` Vitest tests (`foundation.test.ts`), `next build` (all 8 routes & 3 stateless APIs), HTTP `200` SSR checks, and live read-only `/api/network/status` at Atlantic block `34713761` (no database; `0` secret strings in `.next/static`).
- **Interactive Chrome Inspection & Public Hosting (`BLOCKED` / `NOT RUN`):** Live Chrome DevTools verification `BLOCKED` (`DevToolsActivePort` not enabled on host); live public deployment deferred to Part 12.

## Part 08 passkey wallet & relayer status
- **Passkey Onboarding, Wallet Flows, Relayer Gates & Virtual WebAuthn E2E (`LOCAL PASS`):** Added browser-safe SDK P-256/WebAuthn support (`37/37` SDK Vitest), server-only relayer validation (`9/9` web Vitest), production `next build`, and Playwright Chrome CDP Virtual WebAuthn Authenticator E2E (`consoleErrorsCount: 0`, `pageErrorsCount: 0`, `360/768/1440/1920`, live passkey registration, sign-in, EIP-712 send signature capture, QR, metadata export/import, lock/unlock, Dark/Light persistence).
- **Live Deployed Passkey Transfer & Physical Hardware Biometrics (`BLOCKED`):** Public relayer stays disabled by default (`RELAYER_ENABLED=false`), custom factory/verifier deployments remain `BLOCKED` on independent deployer funding, and physical device (Windows Hello / TouchID) verification has not been executed (`0` assigned quota consumed).

Part 06 evidence: record 5A/5B and B control receipt references, settlement sources, quota ledger and reconciliation report; 5C optional. No assigned quota usage before approved final run.
