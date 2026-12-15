# Challenge mapping and evidence

## Sources to retrieve and pin in Part 01
- Original brief: https://daffy-helicona-72b.notion.site/Build-Gasless-on-Pharos-Developer-Challenge-42be6346f1e880538bc4d1da4389ca72
- Official docs: https://docs.pharos.xyz/
- Official examples: https://github.com/PharosNetwork/examples
- EIP-7951 specification: https://eips.ethereum.org/EIPS/eip-7951
- Organizer-provided starter repo, RPC, sponsor activation guide and A/B/C credentials (obtain from registration; never publish secrets).

Prior discussion reports three tracks (custom policy, developer tooling, gasless application), Atlantic deployment, at least two confirmed boundary cases, a reproducible script, and successful Account B control transaction. Treat this as a working checklist pending original rules verification. Previously reported deadline Dec 17, 2026; exact cutoff and track selection rules unknown until verified. Do not invent official roles for A/B/C; mapping below is a proposed test setup to reconcile with the starter.

| Criterion | Implementation | Evidence |
|---|---|---|
| Native sponsorship | SDK signs real 0x53 and submits to Atlantic | Type, hash, receipt, verified payer |
| Custom policy | Activated willPay policy (conditional) | Activation evidence, deployed ABI, receipts |
| Quota isolation | Account A cap and independent B allocation | Before/after quotas, A boundary, B control |
| Unauthorized access | Account C or permitted negative case | Real result and payer proof |
| Developer tooling | Reusable SDK and diagnostics | Reproducible script, tests, README |
| Gasless application | Passkey wallet and agent action | Owner passkey authorization and sponsored agent tx |
| Original work | Combined asset/gas grants with revocation | Code and live demo |

## Live boundary matrix
Use assigned accounts only in the approved final Part 06 script. Before attempting negative tests, read exact challenge rules and confirm safe sender-paid fallback handling with limited test funds. Obtain at least the required count of **confirmed** on-chain cases; a rejected RPC call is not a receipt. If rules define different cases, follow them.

| Case | Expected | Evidence |
|---|---|---|
| A within allowance | Sponsored and valid wallet execution | receipt + payer + asset/gas state |
| A exhausts quota | No further sponsorship; actual tx outcome may vary | final allowed and first over-limit outcome |
| C unauthorized | No sponsor charge, actual outcome documented | receipt if mined, else RPC rejection |
| A oversized gas | Policy refusal if supported | actual payer and reservation state |
| A revoked/expired | No wallet authority; sponsor denied when active custom policy supports it | grant state and outcome |
| A over asset cap | Wallet rejects; gas may still be paid | revert receipt + accounting |
| B independent control after A boundaries | B executes with verified sponsorship | receipt and B before/after state |

Add tests for forged/replayed passkey, wrong recipient, direct willPay call, reverted application call, pending concurrent transactions, no-fallback race and funding isolation. Prefer local tests for unsafe or unsupported live conditions. No transaction farming or unnecessary account creation.

## Fallback truthfulness
If custom sponsor activation is organizer-gated, use provided sponsor only according to its authorization. Demonstrate application and SDK live, custom policy locally; do not claim native custom policy or guaranteed quota isolation unless supported by actual evidence. If the rules require live custom policy for Track 1, mark Track 1 blocked and check Track 2/3 eligibility. A local model cannot replace required receipts.

## Exact cases supplied in developer feedback (verify against original Notion)
Implement the mandatory evidence gate BEFORE frontend work. Reconcile the exact original Notion rules and organizer starter revision; the 5A/5B/5C details below were supplied by the developer and are not independently verified by this kit. If discrepancies exist, record them and follow the verified official rules.
- 5A (mandatory): using only assigned authorized test accounts in the final run, Account C supplies payerData claiming Account A's identity. Assert the effective sender is authenticated independently of payerData; capture the actual payer, outcome and A quota before/after. Preserve confirmed receipt and proof of no unauthorized sponsor debit; distinguish sender-paid fallback from refusal/revert.
- 5B (mandatory): interleave legitimate sponsored calls, direct self-paid willPay calls and rejected calls exactly as the official sequence specifies. Capture per-step sender/sponsor/vault balances, grant and quota state, confirmed receipts (or separate RPC rejection), and protocol settlement records. Reconcile all charges, reservations, refunds and state changes in smallest units using documented semantics. Vault balance alone is insufficient. Prove that direct/rejected calls cannot drain another account's quota; finish with the successful independently sponsored Account B control transaction.
- 5C (bonus only): use the separate authorized concurrency micro-pool with exactly one remaining slot. Prepare two concurrent native 0x53 requests using the official sender/nonce setup; broadcast concurrently once, capture both outcomes, reconstruct actual in-block execution order using confirmed block number and transaction index (not submission time), and reconcile settlement/quota. If mined in different blocks or a request has no receipt, report actual outcome and mark bonus unproven if the official conditions are not met. Do not consume additional slots to force a result. Never let bonus failure block mandatory submission.
- Build pnpm verify:boundaries with a default non-broadcast/read-only or local mode and an explicit live mode requiring developer approval. Produce a dry-run transaction plan and expected cost/quota budget; validate all cases locally before any assigned-account broadcast. Confirm account roles, initial quotas, exact ABI and settlement source before live execution. If mandatory evidence is unavailable mark BLOCKED; do not substitute mocks.
- Collect actual native transaction type, hash, sender, payer and source of payer evidence, block and transaction index, receipt status, gas fields, balances, settlement record IDs/raw redacted records, quota snapshots and reconciliation differences. Require at least two confirmed boundary receipts and a successful Account B control as specified by the challenge. RPC rejection is not a receipt. Separate application revert from sponsorship denial. Save raw public evidence and a machine-readable report; no UI in this phase.
- Never burn assigned A/B/C quotas on debugging, warmups, demos, retries or development probes: they have no resets/top-ups according to the supplied challenge feedback. Preserve the separate concurrency micro-pool too. Use local Foundry and independently funded/self-deployed infrastructure if authorized; use assigned accounts only in the approved final Part 06 verification script. Read-only inspection is allowed. If no independent live sponsor is available, mark live warmup BLOCKED and continue local verification only where safe. No automatic resubmission; on timeout inspect the original hash and nonce. Require explicit developer approval of the exact transaction sequence and quota budget before broadcasting.

Additional local tests may be performed without spending assigned quotas.

## Part 06 Tooling & Verification Status (Bring Your Own Addresses)
- **CLI & Safety Gate Implemented (`LOCAL PASS`):** `pnpm verify:boundaries` (`scripts/verify-boundaries.mjs` + `packages/sdk/src/boundaries.ts`) supports `--check` (default read-only), `--dry-run` (synthetic simulation under `evidence/part06/dry-run/`), and `--execute` (requires both `--authorize-live` and `--confirm-quota-plan`), duplicate-case blocking via `evidence/part06/manifest.json`, resume reconciliation of pending/ambiguous hashes without retry, anomaly circuit breakers, and "Bring your own addresses" (`ACCOUNT_{A,B,C}_ADDRESS` + optional `ACCOUNT_{A,B,C}_PRIVATE_KEY` auto-derivation).
- **Live Atlantic Verification Status (`BLOCKED` — 0 Assigned Quota Consumed):** Read-only `pnpm verify:boundaries --check` confirmed Atlantic `chainId 688689` (block `34711811`), `SponsorRegistry` active, and official `FaucetSponsor`/`TargetedSponsor` vaults funded, while live 5A/5B/B-control/5C execution remains `BLOCKED` pending configured BYOA A/B/C credentials, activation/quota confirmation, independent deployer funding (for optional custom sponsor `W`), and explicit live execution authorization.
