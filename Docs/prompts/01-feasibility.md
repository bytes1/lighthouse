# Part 01 — Initialize and verify Pharos capabilities

Copy the following prompt into Antigravity:

```text
Read AGENTS.md, IMPLEMENTATION.md, ARCHITECTURE.md, SECURITY.md, CHALLENGE.md, PROGRESS.md, HANDOFF.md, DEPLOYMENTS.md and the Part 01 prompt. Inspect the repo and existing progress. Implement Part 01 ONLY. Respect the verified protocol gates and prior decisions. Preserve existing work, use pnpm and Foundry in WSL2, and conserve credits; no required database. Do not invent native Pharos behavior or expose secrets.

TASK:
Inspect repo and initialize minimal project/lockfile, Foundry workspace, SDK skeleton and ignore rules only if absent. Retrieve official challenge brief/starter and pin commit/release; capture exact ABI, encoding, account roles, cutoff, activation/funding process and documented fee-payer evidence. Confirm Atlantic RPC/chain ID; probe P-256 0x100 with positive/negative vectors; sign/submit a minimal native 0x53 operation using independently funded, explicitly authorized non-assigned account and sponsor; confirm actual payer. Investigate direct willPay invocation, fallback semantics, gas reservation and callback parameters without guessing. Verify whether custom sponsor can be activated, or identify organizer prerequisite. Do not generate unnecessary accounts or expose credentials. Use local tests if credentials absent but label blocked. Write a decision record in HANDOFF.md and actual facts in DEPLOYMENTS.md. If custom sponsor unavailable, mark conditional fallback; do not proceed with claims of live custom policy. If no native tx can be verified, record blocker and ask developer to resolve before critical integration.

Never burn assigned A/B/C quotas on debugging, warmups, demos, retries or development probes: they have no resets/top-ups according to the supplied challenge feedback. Preserve the separate concurrency micro-pool too. Use local Foundry and independently funded/self-deployed infrastructure if authorized; use assigned accounts only in the approved final Part 06 verification script. Read-only inspection is allowed. If no independent live sponsor is available, mark live warmup BLOCKED and continue local verification only where safe. No automatic resubmission; on timeout inspect the original hash and nonce. Require explicit developer approval of the exact transaction sequence and quota budget before broadcasting.

ACCEPTANCE:
Actual native sponsored receipt and payer evidence; valid/invalid P-256 results; exact official ABI and activation status recorded, or explicit BLOCKED gate.

EXPECTED OUTPUTS:
Network config, starter revision, source references, minimal probe scripts, receipt evidence.

Run focused tests and relevant regression checks; distinguish actual local/Atlantic results from simulated or skipped tests. If blocked, record the exact prerequisite, error, workaround and next safe step in HANDOFF.md. Update PROGRESS.md and DEPLOYMENTS.md as applicable. Summarize changed files, test results, unresolved limitations and acceptance status. Do not auto-commit or push. Suggested manual commit: chore: initialize Lighthouse and verify Pharos native capabilities. Stop after this part.
```
