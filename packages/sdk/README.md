# @lighthouse/sdk

### Read-only deployment example

After `pnpm build:sdk` at the workspace root, run `pnpm exec node packages/sdk/examples/verify-deployments.mjs`. The [example](examples/verify-deployments.mjs) compares the four core deployments and demo pair with the frontend defaults, agent example, README and deployment ledger. Add `--rpc` to check the Atlantic chain ID, five CREATE receipts and runtime presence for all eight addresses at a common head. It loads no signer. The printed Part 06 statuses come from the local manifest. Successful deployment checks never establish fee attribution.

Reusable TypeScript SDK and read-only CLI diagnostics for Pharos native `0x53` sponsored transactions, EIP-7951 P-256 passkey smart wallets (`LighthouseWallet`), unified secp256k1 agent `GasKey` grants (`LighthouseGasKeyRegistry`), and native sponsorship policy inspection (`LighthouseSponsor` and official challenge sponsors).

Pinned Pharos proposal commit: `64682a4369f17d061ebabb3bc8e3eddc4a39bb46`.

---

## Core Modules

- `network.ts`: Pharos Atlantic network constants (`chainId: 688689`), precompile (`0x...0100`), `SponsorRegistry` (`0x6971878d08a820dcd2ac83a879752788ade4f6c5`), official `FaucetSponsor` (`0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356`), `TargetedSponsor` (`0x78e4F60a08118F57b63f063bAC296cC38a4adA66`).
- `sponsoredTx.ts`: 14-field EIP-2718 `0x53` serialization/decoding, `computeSenderDigest`, `computePayerDigest`, EIP-2 low-`s` enforcement, `createLocalSecp256k1Signer` (closure-isolated key with `toJSON`/`inspect` redaction), `encodeContractPayerData`, `signEoaPayerAuthorization`, `buildSponsoredTransactionRequest`, `signSponsoredTransaction`, `inspectSignedSponsoredTransaction`.
- `passkeyWallet.ts`: CREATE2 address derivation, WebAuthn assertion encoding, and EIP-712 owner operation builders.
- `gasKey.ts`: Local secp256k1 agent key generation, passkey-authorized GasKey create/update/revoke builders, typed `AgentOperation` builders (`buildAgentErc20TransferOperation`, `buildAgentApprovedSwapOperation`), and `GasKeyGrantView` readers.
- `rpcTransport.ts`: JSON-RPC HTTP transport (`createHttpJsonRpcTransport`), single-attempt `submitRawSponsoredTransaction` (`BROADCASTED` / `RPC_REJECTED` / `AMBIGUOUS_SUBMISSION` with `retrySafe: false` — never auto-retries), bounded `pollTransactionReceipt` (`CONFIRMED_SUCCESS` / `CONFIRMED_REVERT` / `REPLACED_OR_DROPPED` / `PENDING_TIMEOUT`).
- `sponsor.ts`: Separate adapters for `LIGHTHOUSE` (`LighthouseSponsor` policy/pool views & advisory `preflightWillPay`) vs `OFFICIAL_CHALLENGE` sponsors (`FaucetSponsor`/`TargetedSponsor`), plus `SponsorRegistry` queries (`paused`, `lockedBalanceOf`, `withdrawalOf`).
- `preflight.ts`: Deterministic advisory `runPreflightGuard` returning structured checks and explicit `PreflightErrorCode`s (`WRONG_CHAIN`, `NONCE_MISMATCH`, `GASKEY_NOT_FOUND`, `GASKEY_REVOKED`, `GASKEY_EXPIRED`, `SPONSOR_APPROVAL_PENDING`, `SPONSOR_NOT_ACTIVE`, `ASSET_LIMIT_EXCEEDED`, `GAS_BUDGET_EXCEEDED`, `TRANSACTION_QUOTA_EXCEEDED`, `GAS_LIMIT_EXCEEDED`, `UNAUTHORIZED_TARGET`, `UNAUTHORIZED_ENTRYPOINT`, `IDENTITY_MISMATCH`, `SPONSORSHIP_UNCONFIRMED`, `SENDER_PAYMENT_RISK`). Never claims `eth_call` `willPay` proves native protocol sponsorship.
- `feeAttribution.ts`: Independent transaction fee attribution (`analyzeTransactionFeeAttribution`, `collectAndAnalyzeTransaction`) reconciling tx type/body, receipt status/`gasUsed`/`effectiveGasPrice`, sender native balance deltas (minus `value` and known other deltas), `SponsorRegistry` locked balance deltas, `SponsorshipAuthorized`/`SponsorshipRejected` logs, and verified settlement records. Returns `INCONCLUSIVE` / `UNKNOWN` if vault deltas lack independent corroboration or suffer same-block multi-tx interference.
- `client.ts`: `LighthouseClient` (exported also as `GasKeyClient`) supporting `READ_ONLY` (default), `SPONSORED` (requires `explicitBroadcastAuthorization`, passing preflight, and `acknowledgeSenderPaymentRisk`), and `BOUNDARY_TEST` (requires `explicitBroadcastAuthorization` and `explicitBoundaryOptIn`). Never silently falls back from `0x53` to `0x02`.
- `evidence.ts`: Challenge `5A`, `5B`, and `5C` evidence builders (`orderConfirmedReceipts` sorting strictly by `(blockNumber, transactionIndex)`), secret redaction (`serializeEvidenceReport`).

---

## Conservative Quota Accounting Caveat

Pinned EIP `64682a4369f17d061ebabb3bc8e3eddc4a39bb46` exposes **no post-execution refund/settlement callback** and **no EVM-level separator** between native `0x53` `willPay` invocations and direct self-paid EOA `willPay` calls (`msg.sender == tx.origin == ctx.sender`). Therefore:
- `LighthouseSponsor` reserves worst-case `gasLimit * maxFeePerGas` upon acceptance. Unused gas (`reserved - gasUsed * effectiveGasPrice`) is NOT automatically restored on-chain.
- Direct non-`0x53` calls to `willPay` consume the caller's own conservative policy quota (`txUsed`, `gasReservedWei`) without debiting the `SponsorRegistry` vault, classified by the SDK as `DIRECT_SELF_PAID_WILLPAY`.

---

## Developer CLI (Strictly Read-Only)

Build once before invoking CLI wrappers if `packages/sdk/dist` is absent:

```powershell
pnpm build:sdk
```

Available workspace commands (`--json` supported on all commands; never broadcasts or logs private keys):

```powershell
# Decode & recover sender/EOA payer from a raw 0x53 transaction locally
pnpm gaskey:decode --raw 0x53... --json

# Monitor official challenge sponsors + optional LighthouseSponsor vault on demand
pnpm gaskey:pool-monitor --json
pnpm gaskey:pool-monitor --sponsor 0x... --sponsor-mode LIGHTHOUSE --json

# Inspect wallet balances, active GasKey grant, and sponsor policy/vault state
pnpm gaskey:inspect --wallet 0x... --agent 0x... --gaskey-registry 0x... --sponsor 0x... --json

# Run advisory preflight validation for ERC-20 transfer or approved swap
pnpm gaskey:preflight --wallet 0x... --agent 0x... --sponsor 0x... --gaskey-registry 0x... --token-in 0x... --recipient 0x... --amount 1000000 --json

# Attribute fees and reconcile receipt/logs for a confirmed transaction hash
pnpm gaskey:diagnose --tx-hash 0x... --sponsor 0x... --sender-before 1000000000000000000 --sponsor-locked-before 5000000000000000000 --json
```

---

## Part 06 Preparation (Do Not Run Assigned Accounts Until Approved)

### Required Environment Variables (Set Outside Committed Files in `.env`)
- `PHAROS_RPC_URL` (default `https://atlantic.dplabs-internal.com`)
- `DEPLOYER_PRIVATE_KEY` (independently funded non-assigned deployer/admin account)
- `ACCOUNT_A_PRIVATE_KEY`, `ACCOUNT_B_PRIVATE_KEY`, `ACCOUNT_C_PRIVATE_KEY` (assigned challenge keys; 0 usage until Part 06 final verification)
- Optional custom sponsor deployment addresses after `DeployPart03.s.sol` / `DeployPart04.s.sol`: `LIGHTHOUSE_WALLET_FACTORY_ADDRESS`, `LIGHTHOUSE_GASKEY_REGISTRY_ADDRESS`, `LIGHTHOUSE_SPONSOR_ADDRESS`, `LIGHTHOUSE_POOL_ID`
- Optional official fallback sponsor: `OFFICIAL_TARGETED_SPONSOR_ADDRESS=0x78e4F60a08118F57b63f063bAC296cC38a4adA66`

### Activation Prerequisites Before Part 06 Execution
1. Confirm official challenge registration (`https://forms.gle/7hU3vY5B9r3NMEKi7`) and organizer Quickstart (verify one-time address activation flow, gas limit ceiling `G`, and water level `W`).
2. Deploy `WebAuthnVerifier`, `LighthouseWalletFactory`, `LighthouseGasKeyRegistry`, `MockUSDC`, `DemoSwap`, and `LighthouseSponsor` via `DeployPart03.s.sol` / `DeployPart04.s.sol` using an independently funded `DEPLOYER_PRIVATE_KEY` (or activate official `TargetedSponsor` fallback if custom `W` funding is unavailable).
3. Fund and lock `SponsorRegistry` balance meeting `W` for custom sponsor before approving Account A & B grants.
4. Capture pre-run balances for Account A, Account B, Account C, and Sponsor (`SponsorRegistry.lockedBalanceOf`).

### Part 06 Execution Commands (Implemented in `pnpm verify:boundaries`)
1. **Read-only prerequisite & BYOA check (default, zero broadcasts):** `pnpm verify:boundaries --check`
2. **Deterministic local synthetic dry-run (`SIMULATED`, zero live broadcasts):** `pnpm verify:boundaries --dry-run`
3. **Explicitly authorized live Atlantic sequence (only after BYOA `.env` setup & quota review):**
   - `pnpm verify:boundaries --execute --case 5A --authorize-live --confirm-quota-plan`
   - `pnpm verify:boundaries --execute --case 5B --authorize-live --confirm-quota-plan`
   - `pnpm verify:boundaries --execute --case B --authorize-live --confirm-quota-plan`
   - Optional bonus: `pnpm verify:boundaries --execute --case 5C --authorize-live --confirm-quota-plan`
4. **Post-tx diagnosis per confirmed tx hash:** `pnpm gaskey:diagnose --tx-hash <hash> --sponsor <addr> --sender-before <wei> --sponsor-locked-before <wei> --json`

Expected quota consumption per case: `5A` (A=0, B=0, C=1 fallback/rejected), `5B` (A=2, B=0, C=1), `B` (A=0, B=1 control), `5C` (concurrency pool slots=1). `READ_ONLY` `--check` and `--dry-run` consume `0`.

### Evidence Schemas (`packages/sdk/src/evidence.ts`)
- `Challenge5AIdentityIsolationEvidence` (validates Account C `payerData` spoofing cannot touch Account A budget/tx counter)
- `Challenge5BFeeAttributionEvidence` (interleaved sponsored op, direct self-paid `willPay`, rejected request, reverted app op, and Account B control tx with full `balances` + `entries` + `verifiedSettlementRecord` status)
- `Challenge5CConcurrencyEvidence` (sorts competing txs strictly by `(blockNumber, transactionIndex)` and checks `winningTxHashes.length <= poolMaxSlots`)
