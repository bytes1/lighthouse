# Implementation roadmap

## Definition of done
A passkey-owned smart wallet can grant one secp256k1 GasKey to an agent, enforce scoped asset use, and (with an authorized native sponsor) execute real Pharos sponsored transactions. One grant contains separate asset and sponsor-approved gas permissions. A and B quotas must remain independent where the live policy supports it. Show real receipts and report actual payer. A local mock is not a live policy.

## Execution order
Follow Parts 01–12 in order. Commit manually. Parts 01–06 are the evidence-first critical path; never start UI/AI polish before mandatory Part 06 is confirmed or an explicit developer decision acknowledges the blocker. Part 06 bonus 5C is optional. Part 12 submission must not be delayed by optional polish. Verify exact reported Dec 17 cutoff.

| Part | Deliverable | Suggested commit |
|---|---|---|
| 01 | Initialize and verify Pharos capabilities | `chore: initialize Lighthouse and verify Pharos native capabilities` |
| 02 | P-256 passkey smart wallet and factory | `feat: implement P-256 passkey smart wallet and factory` |
| 03 | Unified agent permissions | `feat: add unified agent GasKeys and scoped wallet execution` |
| 04 | Native sponsor policy and accounting | `feat: implement native sponsorship policy and isolated gas budgets` |
| 05 | Native transaction SDK and diagnostics | `feat: add native Pharos Lighthouse SDK and transaction diagnostics` |
| 06 | Mandatory boundary verification (5A/5B; bonus 5C) | `test: verify native sponsorship boundaries and account isolation` |
| 07 | Database-free frontend shell | `feat: initialize database-free wallet frontend` |
| 08 | Passkey wallet user experience | `feat: implement passkey onboarding and wallet operations` |
| 09 | GasKey creation and revocation UI | `feat: add passkey-authorized GasKey management dashboard` |
| 10 | Sponsorship dashboard and Security Lab | `feat: add sponsor funding and quota monitoring dashboard` |
| 11 | One autonomous gasless AI agent | `feat: integrate autonomous gasless trading agent` |
| 12 | Deployment and final submission | `docs: finalize Lighthouse deployment and challenge evidence` |

## Phase specifications

### Part 01 — Initialize and verify Pharos capabilities

Inspect repo and initialize minimal project/lockfile, Foundry workspace, SDK skeleton and ignore rules only if absent. Retrieve official challenge brief/starter and pin commit/release; capture exact ABI, encoding, account roles, cutoff, activation/funding process and documented fee-payer evidence. Confirm Atlantic RPC/chain ID; probe P-256 0x100 with positive/negative vectors; sign/submit a minimal native 0x53 operation using independently funded, explicitly authorized non-assigned account and sponsor; confirm actual payer. Investigate direct willPay invocation, fallback semantics, gas reservation and callback parameters without guessing. Verify whether custom sponsor can be activated, or identify organizer prerequisite. Do not generate unnecessary accounts or expose credentials. Use local tests if credentials absent but label blocked. Write a decision record in HANDOFF.md and actual facts in DEPLOYMENTS.md. If custom sponsor unavailable, mark conditional fallback; do not proceed with claims of live custom policy. If no native tx can be verified, record blocker and ask developer to resolve before critical integration.

Never burn assigned A/B/C quotas on debugging, warmups, demos, retries or development probes: they have no resets/top-ups according to the supplied challenge feedback. Preserve the separate concurrency micro-pool too. Use local Foundry and independently funded/self-deployed infrastructure if authorized; use assigned accounts only in the approved final Part 06 verification script. Read-only inspection is allowed. If no independent live sponsor is available, mark live warmup BLOCKED and continue local verification only where safe. No automatic resubmission; on timeout inspect the original hash and nonce. Require explicit developer approval of the exact transaction sequence and quota budget before broadcasting.

**Acceptance:** Actual native sponsored receipt and payer evidence; valid/invalid P-256 results; exact official ABI and activation status recorded, or explicit BLOCKED gate.

**Outputs:** Network config, starter revision, source references, minimal probe scripts, receipt evidence.


### Part 02 — P-256 passkey smart wallet and factory

Implement WebAuthnVerifier, LighthouseWallet and CREATE2 factory with atomic init. Use vetted WebAuthn parsing and exact origin/RP hash, UP/UV, signed operation domain, chain/wallet/nonce/expiry binding. Owner can send native and ERC-20 assets through signed operations, no relayer privilege. Provide a minimal secure-context browser harness or test fixture with real WebAuthn assertion verification; do not confuse a synthetic signature with a browser passkey. Test wrong challenge, origin, RP, chain, wallet, replay, expiry, invalid signature, initializer takeover and reentrancy. Deploy and demonstrate owner authorization on Atlantic if Part 01 gates and credentials allow. Keep UI minimal until Part 07.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

**Acceptance:** Local contract tests pass; real WebAuthn owner operation on Atlantic where possible; distinguish harness/mock from real browser verification.

**Outputs:** Wallet/factory/verifier, tests, harness, deployment facts and receipt.


### Part 03 — Unified agent permissions

Implement LighthouseGasKeyRegistry and owner-authorized combined grant with agent address, sponsor, asset/gas limits, scopes, expiry, unique grant ID and revocation. Sponsor permission is separate consent; an owner grant alone must not activate third-party spending. Agent executes via msg.sender; implement typed token transfer or controlled demo swap adapter with wallet-only proceeds, bounded amount, minOut, deadline and safe approvals. Restrict general calls, ownership updates and delegatecall. Cumulative lifetime limits for MVP; no daily reset. Test A vs B, incorrect caller, amount overrun, token/recipient substitution, expiry, replay, revocation, malicious calldata and reentrancy. Record gas fields that remain provisional until Part 04.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

**Acceptance:** Authorized agent executes allowed action and forbidden/over-budget action is rejected by wallet, independent of sponsorship.

**Outputs:** Registry, wallet adapter, MockUSDC/DemoSwap if needed, contract tests.


### Part 04 — Native sponsor policy and accounting

Implement actual pinned willPay interface only after Part 01. Enforce sponsor opt-in, sender binding, isolated reservations, expiry/revoke, gas ceiling, quota, verifiable maximum fee accounting and callback authenticity. Use supported inputs only; if native API lacks target/calldata, constrain sender mapping and enforce nested calls in wallet. Test direct callback calls, failed/reverted actions, over-quota, concurrent use, insufficient funds, withdrawal isolation. Activate/fund custom sponsor only if authorized by organizer and protocol. Run local isolation proof now; assigned accounts reserved for Part 06. If activation blocked, implement local policy tests and retain live official sponsor path for supported operations; mark limitations and do not imply custom native enforcement.

Locally reproduce 5A (C claims A via payerData; never trust caller-supplied identity), 5B (interleaved sponsored, direct self-paid willPay and rejected calls; reconcile balances, receipts and settlement records or faithfully labeled local equivalents), and bonus 5C (two concurrent requests competing for one slot; enforce atomic quota reservation). Use verified protocol caller/sender semantics. Do not claim native settlement behavior from mocks. Never burn assigned A/B/C quotas on debugging, warmups, demos, retries or development probes: they have no resets/top-ups according to the supplied challenge feedback. Preserve the separate concurrency micro-pool too. Use local Foundry and independently funded/self-deployed infrastructure if authorized; use assigned accounts only in the approved final Part 06 verification script. Read-only inspection is allowed. If no independent live sponsor is available, mark live warmup BLOCKED and continue local verification only where safe. No automatic resubmission; on timeout inspect the original hash and nonce. Require explicit developer approval of the exact transaction sequence and quota budget before broadcasting.

**Acceptance:** Local policy proof and independent live proof if activated and independently funded, otherwise explicitly BLOCKED native activation with local evidence and separate official sponsor path.

**Outputs:** Sponsor implementation, tests, activation evidence and early boundary report.


### Part 05 — Native transaction SDK and diagnostics

Extract reusable TS adapter from verified official native encoding. Implement bigint unit handling, wallet/permission reads, transaction building/signing, preflight, submission, receipt polling, actual payer evidence and structured diagnostic codes. Do not silently send standard fallback transactions; document native fallback risk and race. Ensure signer stays outside AI model; no raw keys in logs. Pin test vectors comparing official starter, test malformed tx, RPC rejection, pending, revert, unknown payer and concurrent nonce handling. Implement a minimal CLI script that performs an authorized independently funded native testnet agent transaction and reports actual fee payer. Avoid npm publication until final phase.

Never burn assigned A/B/C quotas on debugging, warmups, demos, retries or development probes: they have no resets/top-ups according to the supplied challenge feedback. Preserve the separate concurrency micro-pool too. Use local Foundry and independently funded/self-deployed infrastructure if authorized; use assigned accounts only in the approved final Part 06 verification script. Read-only inspection is allowed. If no independent live sponsor is available, mark live warmup BLOCKED and continue local verification only where safe. No automatic resubmission; on timeout inspect the original hash and nonce. Require explicit developer approval of the exact transaction sequence and quota budget before broadcasting.

**Acceptance:** External SDK script executes a real agent operation with verified sponsorship when independent credentials available; otherwise live smoke test BLOCKED; local encoding/diagnostic tests pass.

**Outputs:** SDK package, tests, minimal CLI and payer evidence.


### Part 06 — Mandatory boundary verification (5A/5B; bonus 5C)

Implement the mandatory evidence gate BEFORE frontend work. Reconcile the exact original Notion rules and organizer starter revision; the 5A/5B/5C details below were supplied by the developer and are not independently verified by this kit. If discrepancies exist, record them and follow the verified official rules.
- 5A (mandatory): using only assigned authorized test accounts in the final run, Account C supplies payerData claiming Account A's identity. Assert the effective sender is authenticated independently of payerData; capture the actual payer, outcome and A quota before/after. Preserve confirmed receipt and proof of no unauthorized sponsor debit; distinguish sender-paid fallback from refusal/revert.
- 5B (mandatory): interleave legitimate sponsored calls, direct self-paid willPay calls and rejected calls exactly as the official sequence specifies. Capture per-step sender/sponsor/vault balances, grant and quota state, confirmed receipts (or separate RPC rejection), and protocol settlement records. Reconcile all charges, reservations, refunds and state changes in smallest units using documented semantics. Vault balance alone is insufficient. Prove that direct/rejected calls cannot drain another account's quota; finish with the successful independently sponsored Account B control transaction.
- 5C (bonus only): use the separate authorized concurrency micro-pool with exactly one remaining slot. Prepare two concurrent native 0x53 requests using the official sender/nonce setup; broadcast concurrently once, capture both outcomes, reconstruct actual in-block execution order using confirmed block number and transaction index (not submission time), and reconcile settlement/quota. If mined in different blocks or a request has no receipt, report actual outcome and mark bonus unproven if the official conditions are not met. Do not consume additional slots to force a result. Never let bonus failure block mandatory submission.
- Build pnpm verify:boundaries with a default non-broadcast/read-only or local mode and an explicit live mode requiring developer approval. Produce a dry-run transaction plan and expected cost/quota budget; validate all cases locally before any assigned-account broadcast. Confirm account roles, initial quotas, exact ABI and settlement source before live execution. If mandatory evidence is unavailable mark BLOCKED; do not substitute mocks.
- Collect actual native transaction type, hash, sender, payer and source of payer evidence, block and transaction index, receipt status, gas fields, balances, settlement record IDs/raw redacted records, quota snapshots and reconciliation differences. Require at least two confirmed boundary receipts and a successful Account B control as specified by the challenge. RPC rejection is not a receipt. Separate application revert from sponsorship denial. Save raw public evidence and a machine-readable report; no UI in this phase.
- Never burn assigned A/B/C quotas on debugging, warmups, demos, retries or development probes: they have no resets/top-ups according to the supplied challenge feedback. Preserve the separate concurrency micro-pool too. Use local Foundry and independently funded/self-deployed infrastructure if authorized; use assigned accounts only in the approved final Part 06 verification script. Read-only inspection is allowed. If no independent live sponsor is available, mark live warmup BLOCKED and continue local verification only where safe. No automatic resubmission; on timeout inspect the original hash and nonce. Require explicit developer approval of the exact transaction sequence and quota budget before broadcasting.

**Acceptance:** Reproducible command; required actual confirmed boundary receipts and successful sponsored B control, or explicit missing criteria.

**Outputs:** Scripts, dry-run plan, evidence/boundary-report.json, public receipts, settlement records and reconciliation. No frontend.


### Part 07 — Database-free frontend shell

Initialize Next.js + pnpm + shadcn/ui in web; responsive desktop/mobile layout, persistent dark/light/system themes. Routes overview, wallet, agents, sponsorship, activity, security lab and settings; distinguish placeholders. Database-free MVP: read canonical chain state directly, use committed public evidence for the Security Lab, and keep non-sensitive preferences/public credential identifiers in browser storage as needed. No ORM, migrations, database provisioning or mandatory DATABASE_URL. NeonDB is optional only after explicit developer approval of a demonstrated need. Preserve root env, add health check, input validation, focused browser tests and production build. Never invent balances or success status.

**Acceptance:** Responsive app builds and live RPC checks pass or missing RPC explicitly skipped; no DB required.

**Outputs:** Web shell, public chain read models, responsive/theme tests and env example.


### Part 08 — Passkey wallet user experience

Implement create wallet, browser WebAuthn registration/assertion, deterministic deployment via restricted relayer, sign-in, receive address/QR, balances, send native/ERC-20, confirmation and actual transaction history. Secure context, RP/origin, origin/CSRF checks, short-lived signed stateless challenge tokens if needed, on-chain operation nonces, no mandatory login database; do not claim one-time off-chain token consumption without atomic storage and bounded idempotent relay. Relay signed payload only; cannot become owner. Explain fee payer and no recovery if unsupported. Add targeted integration tests; real-device browser test and deployed owner transfer. No WalletConnect, multi-chain or recovery expansion in MVP.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

**Acceptance:** New user creates and deploys passkey wallet and executes a real owner-approved transfer; testnet-only and recovery limits displayed.

**Outputs:** Owner UI, auth/relay routes, tests, receipt evidence.


### Part 09 — GasKey creation and revocation UI

Build form for agent public address, allowed typed operation, token, cumulative asset limit, gas budget, max gas/tx, tx quota, sponsor, expiration. Show combined permission preview and exact passkey approval; separate sponsor approval state. Show pending/confirmed/expired/revoked and actual on-chain usage. Implement revoke with passkey, grant ID and confirmation; no unsafe automatic renewals. Agent key generated in agent runtime, only public address in UI. Tests for invalid configuration, revoked access, sponsor not approved, pending transactions and replays.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

**Acceptance:** User can authorize and revoke a single agent GasKey with real on-chain state and visible independent permissions.

**Outputs:** Agent pages, config validation, authorization/revoke flow and tests.


### Part 10 — Sponsorship dashboard and Security Lab

Build real sponsor status and funding/remaining allocation dashboard using verified native interface. Platform-funded first; self-funded deposit/allocation/deallocation/withdraw only if truly supported and safe. Distinguish actual fee spend, declared reservation and estimated cost; do not show invented balances. Display sponsor approval, independent A/B budgets and receipt links. Restrict admin actions and prevent withdrawals of committed funds. If using assigned sponsor, show supported read-only status and no fake deposit controls.

Build Security Lab from preserved Part 06 evidence: show 5A spoofing, 5B reconciliation, B control and optional 5C in actual execution order. Default read-only; no replay of assigned-account broadcasts. Label independent local simulations clearly.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

**Acceptance:** On-chain sponsor facts and quota isolation visible; unsupported operations disabled with explanation.

**Outputs:** Sponsor page, read models, tests, optional verified funding flow.


### Part 11 — One autonomous gasless AI agent

Implement one useful testnet agent with typed read/quote/simulate/execute/status tools via Vercel AI SDK. Use deterministic guard checks before local signer; model never sees secret or arbitrary transaction execution. Use controlled DemoSwap and mock tokens; no real-money trading. Budgeted runs, idempotent jobs, timeouts, stop on denial, retries only if safe; show logs and payer evidence. If model API unavailable, add deterministic demo runner and label it non-AI. Demonstrate a real sponsored agent action without new passkey prompt. Keep one agent integration, avoid additional orchestration frameworks.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

**Acceptance:** Real agent action with verified sponsorship and on-chain asset/gas limits; AI vs deterministic fallback clearly distinguished.

**Outputs:** Agent runtime, typed tools, execution history, tests and evidence.


### Part 12 — Deployment and final submission

Verify previous parts, run appropriate final tests/build, deploy final contracts/frontend only with authorization; pin addresses and versions. Update README quickstart, SDK examples, architecture/security docs, challenge compliance table, exact public receipt links, known limitations and demo script. Use testnet-only messaging, explain funding model, relayer and fallback. Review Git diff for secrets and fake evidence. Prepare submission copy and video walkthrough; no submission or publication without user instruction. If live custom policy missing, clearly state it; do not mark failed requirement complete. Prioritize evidence over optional features.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

**Acceptance:** Working demo URL (if deployed), reproducible setup and exact receipts, honest compliance report and ready submission materials.

**Outputs:** Deployment record, README, security and compliance docs, demo script, submission checklist.


## Scope cuts
Do not implement ERC-4337, WalletConnect, multi-chain, browser extension, NFT features, gas marketplace, ERC-20 reimbursement, complex hierarchy, multi-agent economy or recovery by default. Self-funded sponsor UI is conditional on verified activation. Minimal demo: owner passkey, agent grant/revoke, real native sponsored action, negative boundary cases, successful B control, verified payer and reproducible script. If an AI model is unavailable, a deterministic agent runner may demonstrate execution but must not be called AI.

Database-free MVP; optional NeonDB requires explicit approval. Never repeat assigned live runs for a demo.
