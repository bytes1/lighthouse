# Deployments and live evidence

No Lighthouse contract deployments yet. Only record public information. Never put private keys or database credentials here.

| Item | Network | Address / public ID | Tx hash | Status |
|---|---|---|---|---|
| WebAuthnVerifier | Atlantic (`688689`) | `0x53c628EA8B9A47BCdC9b6aF3caCDD6eE9a0360EF` | `0x8d7d088e2ac821a6ddb58e2fa2b71ea3b18a12c5c74bb8d71e04fb9aa4675a4b` | `ATLANTIC CONFIRMED` (deployer `0xC176c1c6cDf68C852A8b4B80DDBcB9AacCf44E27`) |
| Factory | Atlantic (`688689`) | `0xaD782C2c3062219FfD58B06685cF1FaD47367980` | `0xe57656ad7c0865c1444e4dbb2aa7d4d37c7ed531321ea1687fb3463202029df1` | `ATLANTIC CONFIRMED` |
| Wallet Implementation (EIP-1167) | Atlantic (`688689`) | `0x79Ef668929c4B59932c07a76BfE106783D3cE3Db` | `0xe57656ad7c0865c1444e4dbb2aa7d4d37c7ed531321ea1687fb3463202029df1` | `ATLANTIC CONFIRMED` (`factory.implementation()`) |
| Registry (`LighthouseGasKeyRegistry`) | Atlantic (`688689`) | `0xb380c01694de4E412dde3897413E4156eab8c451` | `0x16046c9ceefc6fab768111f47ac52ce30d770208f495f994329f4ddc2ff63b42` | `ATLANTIC CONFIRMED` |
| Sponsor (`LighthouseSponsor`) | Atlantic | TBD | TBD | `BLOCKED` (live Atlantic deploy & activation pending water-level PHRS funding) |
| MockUSDC (`mUSDC`) | Atlantic (`688689`) | `0x812c5Be1E30D2De59755ca8dC9D04f8c2c54e73a` | `0x1e7e3366f3bf6097c96099997f65845616680785f372b9250243ffd53e55b2af` | `ATLANTIC CONFIRMED` (6 decimals) |
| MockWPHRS (`mWPHRS`) | Atlantic (`688689`) | `0xFF02780Aca17Bb005525BC02a024CC38343325D6` | `0x0cada59b726b124a647e7f95aef0c48a407acb900e76ed0d3b25aa6663d96c9c` | `ATLANTIC CONFIRMED` (18 decimals) |
| DemoSwap | Atlantic (`688689`) | `0x56D2871cCE0e6798e40B0c89c6c65A639fA2f806` | `0xf4f14bbb7b938f4d7acbafc1a24a6bab684af4ff8d209b9403db3479fb93dc08` | `ATLANTIC CONFIRMED` (`setRate` pairs configured) |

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

### Part 04 deployment preflight (2026-12-16)
ATLANTIC CONFIRMED (read-only) chain ID 688689 and code at the configured SponsorRegistry. Deployment BLOCKED pending local signer and compatible fork RPC. No transactions, receipts, sponsor funding or assigned quota use.

SIMULATED follow-up at Atlantic block 34774008 using a temporary signer and read-only local RPC adapter. Forge estimated 12,935,966 gas at 10 gwei (0.12935966 PHRS). No broadcast. Live deployment BLOCKED on locally available signer.

### Part 04 core deployments — 2026-12-16 — ATLANTIC CONFIRMED

Atlantic 688689. Deployer and sponsor admin `0xC176c1c6cDf68C852A8b4B80DDBcB9AacCf44E27`. All four CREATE receipts returned status 1. Code checked at each address. This supersedes the earlier deployment blocker. Test only.

| Contract | Address | Block | Gas used | Transaction |
|---|---|---:|---:|---|
| WebAuthnVerifier | `0x4e6a49b021f01fbbA71408de556aA41aC491A426` | 34774398 | 1720624 | [0x71908a598ab84eaeb0639e0422a570eccbf34814cdff4edcc3a8c1d2ea0709f5](https://atlantic.pharosscan.xyz/tx/0x71908a598ab84eaeb0639e0422a570eccbf34814cdff4edcc3a8c1d2ea0709f5) |
| LighthouseGasKeyRegistry | `0xb3A7ab7be5116737b05B7682aCaC62e7D54B1477` | 34774407 | 1979387 | [0x02f2b0d2ab4f8d89f3a003fa81c1d6170c4a2a3ade894b1df4dcdf2e046b6016](https://atlantic.pharosscan.xyz/tx/0x02f2b0d2ab4f8d89f3a003fa81c1d6170c4a2a3ade894b1df4dcdf2e046b6016) |
| LighthouseWalletFactory | `0x3118372cAc92B14d2C733bA625739f1A31084701` | 34774415 | 3152887 | [0x8fa7e9dab9982e34ff3a99e1701476e3118c7beeda706801547881dc52b7fe69](https://atlantic.pharosscan.xyz/tx/0x8fa7e9dab9982e34ff3a99e1701476e3118c7beeda706801547881dc52b7fe69) |
| LighthouseSponsor | `0xc6b9400170389ba5938c6d271b76496cb6aba501` | 34774423 | 3097846 | [0x89dd43bdf3cc0f5ecdf058e55c077a5379a4c62cf7765a918bc2f0e4210536a6](https://atlantic.pharosscan.xyz/tx/0x89dd43bdf3cc0f5ecdf058e55c077a5379a4c62cf7765a918bc2f0e4210536a6) |

Factory-created LighthouseWallet implementation `0x5Edbdd9b39F503E400A728cdBE98463f87A92813` has code. Verified factory verifier and registry, sponsor factory, registry, admin and Atlantic SponsorRegistry via cast call. Total 9,950,744 gas at 10 gwei = 0.09950744 PHRS. Balance after deployment 1.95049256 PHRS. Sponsor funding, activation and assigned-account tests NOT RUN.

### Frontend connection — 2026-12-16
ATLANTIC CONFIRMED (read-only) via the local production Next.js server. Network status reported block 34774942 and code for all four Part 04 contracts. Wallet state returned the factory implementation recorded above and a matching SDK and factory prediction for a sample identity. Frontend hosting and new transactions NOT RUN.

### Part 09 — 2026-12-16
Existing Atlantic GasKey registry queried read-only through /api/gaskey. Sample lookup returned HTTP 404 (no matching grant). New deployments, grant and revoke broadcasts, sponsor approvals and quota usage NOT RUN. Browser receipt and usage fixtures are SIMULATED.

### Part 10 — 2026-12-16
ATLANTIC CONFIRMED read-only via the local production sponsorship API at block 34776171. TargetedSponsor locked 999985996526000000000 wei, FaucetSponsor locked 999949362380000000000 wei. LighthouseSponsor locked, committed, cumulatively reserved and uncommitted balances all 0 wei. Registry and custom policy unpaused. Native activation unverified. No new deployment, funding, withdrawal, grant approval, challenge broadcast or quota use.

### Part 11 — 2026-12-16
No deployments, funding, approvals or live broadcasts. No assigned quota or pool use. Mock pair deployment, liquidity and independent sponsorship remain BLOCKED for live acceptance. evidence/part11/demo.jsonl is SIMULATED with no receipt, fee or verified payer.

### Part 12 — 2026-12-16
ATLANTIC CONFIRMED read-only at block 34784907 on chain 688689. The [SDK verification example](../packages/sdk/examples/verify-deployments.mjs) rechecked all four CREATE transaction hashes, success statuses, blocks and contract addresses listed above and found code at all four addresses. This check establishes runtime presence only. No new deployment, admin transfer, funding, hosting, sponsor activation or challenge transaction. Frontend production build served locally. No public URL.

### Independent Atlantic demo pair — 2026-12-16
ATLANTIC CONFIRMED [creation receipt](https://atlantic.pharosscan.xyz/tx/0x86ca3609bcf1ee643a91d328a64dbadd19b150ff9aa00355339ac5756743f4d3) at block 34785327 index 0. Test deployer nonce 4, zero value, gas used 1,650,930 at 10 gwei, fee 0.0165093 PHRS. One approved transaction, no assigned quota. Do not replay.

- LighthouseDemoPair `0xF17B736E053581E3E104cEC20c80D5d5c6C93099` has no callable mint or rate setter.
- MockUSDC mUSDC `0x8118DaE718cd039231B18b9EbD086B50312af919` issued 100,000,000 base units to the deployer.
- MockUSDC mLHT `0xca39c24A1f85202C712312a911429bEa77a4D82A` issued 200 × 10^18 units to DemoSwap `0xc8Ce90aa2ACf131610c18726447c58776cE109ff`.
- All three child runtime pins matched the agent checks. On-chain quote for 10^6 input was 2 × 10^18 output. Live swap NOT RUN. Sponsor locked and committed balances zero at block 34785208.
- The extended SDK verifier rechecked all five deployment receipts and all eight contract runtimes at block 34785617 (presence only). The three child contracts share the pair creation receipt.

### Passkey wallet — 2026-12-16
ATLANTIC CONFIRMED [factory creation receipt](https://atlantic.pharosscan.xyz/tx/0xfac0f534d3d732cf6e47781b8758807a441d9269ad9b940b71f26ba4dfd09bf8) at block 34785805, transaction index 0. Wallet `0x48e53cAa70C94Ab4AeC6C091589F90F207dAC887`. The test deployer paid 192,060 gas at 10 gwei (0.0019206 PHRS) using nonce 5. Zero native value. No native sponsorship or assigned quota.

Local CREATE2 and factory predictions matched. At the receipt block the proxy runtime, factory registration and address, public P-256 owner coordinates, RP ID hash, origin and initial wallet nonce all matched. Origin is fixed to `http://localhost:3000`. An owner-authorized transaction is still NOT RUN.

ATLANTIC CONFIRMED [1 mUSDC transfer](https://atlantic.pharosscan.xyz/tx/0xfa2454b268478ddac0e9a819bfc4fb43f88da6b0f1a04a92e1efc58160de9458) at block 34785900 index 0. Test deployer nonce 6, 51,507 gas at 10 gwei, 0.00051507 PHRS fee. Verified the token Transfer event and local production API balance of 1,000,000 mUSDC base units and 0 wei at block 34785910. No grant, swap, sponsor payment or assigned quota usage.

### Owner relay readiness — 2026-12-16
ATLANTIC CONFIRMED read-only wallet API snapshot at block 34786387. The local owner relayer uses the existing test deployer ending 4E27 with 1.93154759 PHRS observed. Restricted to the deployed wallet ending C887. RELAYER_FUNDED mode. No sponsorship, new deployment, outgoing owner transaction or assigned quota consumption.

### Independent Step 2 observations - 2026-12-17
ATLANTIC CONFIRMED via eth_call only. See evidence/part06/step2-preview-34843461.json. At block 34843461 the test deployer had no grant and zero ChallengeSponsor budget. ReferenceApp.run(1) returned 1. FaucetSponsor and TargetedSponsor returned true, ChallengeSponsor returned false with checkPayment decision 9. LighthouseSponsor rejected the ReferenceApp calldata length, a no-code target and an empty call list. Factory.isDeployed checks code length only, explaining the initial expectation mismatch preserved at block 34843369. No deployment, transaction, assigned quota or pool use.

### Independent Atlantic receipts - 2026-12-17
No deployment changes. ATLANTIC CONFIRMED for ReferenceApp.run(1), chain 688689, type 0x53. See SUBMISSION_PROOF.md for fee reconciliation.
- FaucetSponsor block 34844314 status 1 hash 0x0b91eb9afe97c68bf62adf90235e47a2bc99fc35275031276ca2980120e11b04
- TargetedSponsor block 34844356 status 1 hash 0xfa63a5422c2d4bd992db9a2be48c5428d26e16885b10a85ebc2ffecc24de7395
- ChallengeSponsor block 34844403 status 0 hash 0x7403d95d9454d1f3d6bd85a7bf2141c739112649d8fcda602c7913c50de52e10. Sender paid 28612000000000 wei.

### FaucetSponsor wallet reads - 2026-12-17
See evidence/part06/faucet-wallet-34846408.json. Relayer allowance 0.0099 PROS. Four individual policy approvals at both fee caps. Maximum aggregate fees 0.024 PROS at 10 gwei and 0.0096 at 4 gwei. Actual quota debit and lower-cap admission unproven. No deployment, configuration change, signing, broadcast or quota use.

### Owner relay integration checks - 2026-12-17
ATLANTIC CONFIRMED read-only. New server verifier matched the saved FaucetSponsor approval log, nonce and sender balance evidence for block 34844314. The first lookup used the DemoSwap constructor and was rejected during ABI decoding. Using the public factory creation call at 34785805 with a changed test salt, the new sponsored deployment preview passed at 330027 gas including headroom. No wallet deployment, relay signing, broadcast, or quota consumption in these checks.

### Restricted FaucetSponsor runtime
ATLANTIC CONFIRMED via read-only wallet API at block 34868063. Local relay on 127.0.0.1:3000 restricted to wallet ending C887, reported SPONSORSHIP_AVAILABLE with shared allowance 0.0099 PROS, nonce 0 and 1 mUSDC. No deployment, transfer or quota consumption. Individual sponsorship still requires preflight and receipt verification.

### Local relay listener verification
Both ::1 and 127.0.0.1 on port 3000 served by one process. Chrome connected via IPv6 and verified wallet owner, factory prediction and SPONSORSHIP_AVAILABLE with 0.0099 PROS shared allowance. Wallet nonce 0, 1 mUSDC. No transaction sent.

### Sponsored development server check
ATLANTIC CONFIRMED read-only through localhost on port 3000. Owner verified, wallet nonce 1, balance 700000 mUSDC base units, shared faucet allowance 0.00920123 PROS. No new transaction or deployment.
