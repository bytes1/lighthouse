# Part 05 — Native transaction SDK and diagnostics

Copy the following prompt into Antigravity:

```text
Read AGENTS.md, IMPLEMENTATION.md, ARCHITECTURE.md, SECURITY.md, CHALLENGE.md, PROGRESS.md, HANDOFF.md, DEPLOYMENTS.md and the Part 05 prompt. Inspect the repo and existing progress. Implement Part 05 ONLY. Respect the verified protocol gates and prior decisions. Preserve existing work, use pnpm and Foundry in WSL2, and conserve credits; no required database. Do not invent native Pharos behavior or expose secrets.

TASK:
Extract reusable TS adapter from verified official native encoding. Implement bigint unit handling, wallet/permission reads, transaction building/signing, preflight, submission, receipt polling, actual payer evidence and structured diagnostic codes. Do not silently send standard fallback transactions; document native fallback risk and race. Ensure signer stays outside AI model; no raw keys in logs. Pin test vectors comparing official starter, test malformed tx, RPC rejection, pending, revert, unknown payer and concurrent nonce handling. Implement a minimal CLI script that performs an authorized independently funded native testnet agent transaction and reports actual fee payer. Avoid npm publication until final phase.

Never burn assigned A/B/C quotas on debugging, warmups, demos, retries or development probes: they have no resets/top-ups according to the supplied challenge feedback. Preserve the separate concurrency micro-pool too. Use local Foundry and independently funded/self-deployed infrastructure if authorized; use assigned accounts only in the approved final Part 06 verification script. Read-only inspection is allowed. If no independent live sponsor is available, mark live warmup BLOCKED and continue local verification only where safe. No automatic resubmission; on timeout inspect the original hash and nonce. Require explicit developer approval of the exact transaction sequence and quota budget before broadcasting.

ACCEPTANCE:
External SDK script executes a real agent operation with verified sponsorship when independent credentials available; otherwise live smoke test BLOCKED; local encoding/diagnostic tests pass.

EXPECTED OUTPUTS:
SDK package, tests, minimal CLI and payer evidence.

Run focused tests and relevant regression checks; distinguish actual local/Atlantic results from simulated or skipped tests. If blocked, record the exact prerequisite, error, workaround and next safe step in HANDOFF.md. Update PROGRESS.md and DEPLOYMENTS.md as applicable. Summarize changed files, test results, unresolved limitations and acceptance status. Do not auto-commit or push. Suggested manual commit: feat: add native Pharos Lighthouse SDK and transaction diagnostics. Stop after this part.
```
