# Part 04 — Native sponsor policy and accounting

Copy the following prompt into Antigravity:

```text
Read AGENTS.md, IMPLEMENTATION.md, ARCHITECTURE.md, SECURITY.md, CHALLENGE.md, PROGRESS.md, HANDOFF.md, DEPLOYMENTS.md and the Part 04 prompt. Inspect the repo and existing progress. Implement Part 04 ONLY. Respect the verified protocol gates and prior decisions. Preserve existing work, use pnpm and Foundry in WSL2, and conserve credits; no required database. Do not invent native Pharos behavior or expose secrets.

TASK:
Implement actual pinned willPay interface only after Part 01. Enforce sponsor opt-in, sender binding, isolated reservations, expiry/revoke, gas ceiling, quota, verifiable maximum fee accounting and callback authenticity. Use supported inputs only; if native API lacks target/calldata, constrain sender mapping and enforce nested calls in wallet. Test direct callback calls, failed/reverted actions, over-quota, concurrent use, insufficient funds, withdrawal isolation. Activate/fund custom sponsor only if authorized by organizer and protocol. Run local isolation proof now; assigned accounts reserved for Part 06. If activation blocked, implement local policy tests and retain live official sponsor path for supported operations; mark limitations and do not imply custom native enforcement.

Locally reproduce 5A (C claims A via payerData; never trust caller-supplied identity), 5B (interleaved sponsored, direct self-paid willPay and rejected calls; reconcile balances, receipts and settlement records or faithfully labeled local equivalents), and bonus 5C (two concurrent requests competing for one slot; enforce atomic quota reservation). Use verified protocol caller/sender semantics. Do not claim native settlement behavior from mocks. Never burn assigned A/B/C quotas on debugging, warmups, demos, retries or development probes: they have no resets/top-ups according to the supplied challenge feedback. Preserve the separate concurrency micro-pool too. Use local Foundry and independently funded/self-deployed infrastructure if authorized; use assigned accounts only in the approved final Part 06 verification script. Read-only inspection is allowed. If no independent live sponsor is available, mark live warmup BLOCKED and continue local verification only where safe. No automatic resubmission; on timeout inspect the original hash and nonce. Require explicit developer approval of the exact transaction sequence and quota budget before broadcasting.

ACCEPTANCE:
Local policy proof and independent live proof if activated and independently funded, otherwise explicitly BLOCKED native activation with local evidence and separate official sponsor path.

EXPECTED OUTPUTS:
Sponsor implementation, tests, activation evidence and early boundary report.

Run focused tests and relevant regression checks; distinguish actual local/Atlantic results from simulated or skipped tests. If blocked, record the exact prerequisite, error, workaround and next safe step in HANDOFF.md. Update PROGRESS.md and DEPLOYMENTS.md as applicable. Summarize changed files, test results, unresolved limitations and acceptance status. Do not auto-commit or push. Suggested manual commit: feat: implement native sponsorship policy and isolated gas budgets. Stop after this part.
```
