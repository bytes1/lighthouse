# Lighthouse · Pharos Atlantic testnet

**Draft, December 16, 2026 · Submission BLOCKED**

Proposed track 2 — Preflight Guard, Diagnostics, or Pool Monitor. The [challenge brief](https://daffy-helicona-72b.notion.site/Build-Gasless-on-Pharos-Developer-Challenge-42be6346f1e880538bc4d1da4389ca72) requires boundary receipts and a successful B control across tracks. Confirm the exact cutoff with the organizer. The supplied dates end December 17, 2026.

## Form copy

**Title** — Lighthouse GasKey SDK for Pharos native sponsorship

**Description** — Lighthouse helps developers check whether an agent has permission to move tokens and whether a sponsor has agreed to pay for gas. Its TypeScript SDK checks grant scope, nonce, fee limits and remaining quota before signing a native 0x53 transaction. The CLI and wallet dashboard help operators investigate a denial, a revert or an uncertain broadcast. The evidence viewer keeps simulated results separate from confirmed receipts. We verified four contract deployments on Atlantic. Native payer attribution and the required isolation tests still await live evidence.

**Original contribution** — A single agent identity connects two independently enforced permissions. A passkey owner selects the asset, recipient or swap pair, amount limits and expiry. The sponsor controls its own budget and transaction count. A developer can reuse the preflight, receipt analysis and pool monitor independently of the wallet UI.

## Reviewer path

Use the [quick start](README.md#quick-start) from a fresh checkout. Tested with Node 25.2.1, pnpm 12.26.0, Next.js 15.5.29, AI SDK 6.0.347, Forge 1.9.0, solc 0.8.27 and OpenZeppelin 5.6.1. Dependency resolution is pinned by [pnpm-lock.yaml](pnpm-lock.yaml). Protocol references are the [sponsorship proposal](https://github.com/PharosNetwork/pharos-proposal/blob/64682a4369f17d061ebabb3bc8e3eddc4a39bb46/proposals/sponsored_transaction.md) and [recorded network baseline](Docs/DEPLOYMENTS.md). A challenge starter revision was unavailable.

1. Run `pnpm install --frozen-lockfile` and `pnpm build:sdk`. Run `pnpm exec node packages/sdk/examples/verify-deployments.mjs` for the local consistency check. Add `--rpc` after the filename to verify chain ID, CREATE receipts and runtime presence via public RPC.
2. From the contracts directory in WSL run `forge test --hardfork osaka` to produce the artifacts for both agent bytecode checks. Back at the root in PowerShell run `pnpm test:sdk`, `pnpm --dir agents test` and `pnpm test:web`.
3. Run `pnpm dev:web` and open [the local dashboard](http://localhost:3000/dashboard). Inspect [sponsorship](http://localhost:3000/sponsorship) and [Security Lab](http://localhost:3000/security-lab). No hosted URL has been published.
4. In another terminal run `pnpm run agent demo` for the simulated reserve refill. For boundary planning use `pnpm verify:boundaries --dry-run` in a fresh checkout. This synthetic report cannot establish the payer. The [Part 06 runbook](packages/sdk/README.md#part-06-execution-commands-implemented-in-pnpm-verifyboundaries) separates read-only checks from explicitly authorized broadcasts. Preserve original reports and never rerun assigned transactions for a demo.

## Compliance and evidence

| Requirement | Status | Evidence or missing item |
|---|---|---|
| Reusable code, instructions and verification | LOCAL PASS | [SDK](packages/sdk/src), [CLI](scripts/gaskey-cli.mjs), [verification script](scripts/verify-boundaries.mjs), [README](README.md) |
| Atlantic deployment | ATLANTIC CONFIRMED | [Four addresses and exact receipt links](README.md#pharos-atlantic-testnet-deployments), rechecked at block 34784907 |
| Initial role balances and quota snapshots | BLOCKED | [Historical registry snapshot](evidence/part06/summary.md) lacks independent A, B and C baselines |
| 5A identity isolation | NOT RUN | [Case file](evidence/part06/5a-identity-isolation.json). Need C claiming A, verified payer, A quota before and after |
| 5B fee attribution | NOT RUN | [Case file](evidence/part06/5b-fee-reconciliation.json). Need interleaved sponsored, direct and rejected outcomes with settlement reconciliation |
| B independent control | NOT RUN | [Case file](evidence/part06/account-b-control.json). Need successful sponsored B receipt and preserved B allowance before control |
| 5C optional concurrency | NOT RUN | [Case file](evidence/part06/5c-concurrency.json). No micro-pool use |
| Live custom sponsor and agent | BLOCKED | Custom locked balance was zero at block 34785208. [Mock pair deployment](https://atlantic.pharosscan.xyz/tx/0x86ca3609bcf1ee643a91d328a64dbadd19b150ff9aa00355339ac5756743f4d3) confirmed. Activation and approved swap grant unverified. [Offline agent](evidence/part11/demo.jsonl) is SIMULATED, non-AI |

### Fee attribution

The four deployment transactions used 9,950,744 gas at 10 gwei, totaling 0.09950744 PHRS. They establish deployment only. The [manifest](evidence/part06/manifest.json) has no boundary transaction hashes. Actual boundary fees, settlement and payer remain **UNKNOWN**.

For each mined step record the transaction type, hash, block, index, sender, requested sponsor and receipt status. Calculate the execution fee in wei as `gasUsed × effectiveGasPrice`. Compare sender and locked sponsor balances before and after, accounting for value transfers and unrelated transactions. Match the protocol settlement record, quota delta and any refund to the transaction. Report differences explicitly. A shared vault delta alone cannot identify the payer. Keep the policy's maximum reservation separate from the execution fee. A revert can still cost gas. RPC rejection provides no mined receipt. Inspect the original hash and nonce after an ambiguous send.

### Security and funding

The optional relayer pays for validated owner operations and cannot grant itself authority. It is disabled by default. A sponsor separately locks test PHRS and approves gas use. The protocol can fall back to sender payment. Use an independent zero-balance test agent and require explicit authorization. The original test admin credential was exposed. Replace it and verify control before funding. Keep keys separate, protect the relayer endpoint and use a stable HTTPS origin for hosted passkeys. Wallet metadata alone cannot recover a lost passkey. This prototype has no recovery flow or production audit.

## Video walkthrough · 2 minutes 20 seconds

| Time | Screen and narration |
|---|---|
| 0:00–0:20 | Dashboard. “Lighthouse separates permission to move tokens from permission to spend a sponsor’s gas budget. This is the local app on Atlantic testnet.” |
| 0:20–0:45 | Open the SDK example and run the read-only receipt check. Follow the factory explorer link. “These four receipts confirm deployment. Each report below tracks a separate challenge case.” |
| 0:45–1:05 | Show the GasKey form and sponsorship page without submitting. “The owner sets asset bounds. The sponsor independently approves gas. Our custom sponsor has no verified activation.” |
| 1:05–1:30 | Run the offline agent. Zoom in on the floor, reservation and final broadcast flag. “This is a deterministic simulation. It made no model call and sent no transaction.” |
| 1:30–2:00 | Open Security Lab and the manifest. “We need A’s quota before and after C's request, settlement evidence for the interleaved calls and a successful B control. These rows still say NOT RUN.” |
| 2:00–2:20 | Show the SDK commands and fee calculation. “The SDK keeps inclusion, payer and quota consumption separate. Reviewers can repeat deployment checks without a signer.” |

## Before manual submission

- [x] Verify local builds, focused tests and public deployment links.
- [ ] Confirm the selected track, exact deadline and fresh reviewer setup with the organizer.
- [ ] Obtain authorized roles and quota baselines, settlement source and approval for the exact Part 06 sequence. Keep bonus resources separate.
- [ ] Attach two confirmed boundary cases and the successful B control with explorer links, balances, settlement records and reconciled differences. Review each result before proceeding.
- [ ] Update the draft and walkthrough with real results. Record a redacted video, provide a shareable repository revision and include a hosted demo URL only if deployed.
- [ ] Review public files and footage for secrets, then submit manually through the [organizer form](https://forms.gle/MZh3wVj4VYKg8qb36) after approval.
