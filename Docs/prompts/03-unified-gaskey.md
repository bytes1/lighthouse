# Part 03 — Unified agent permissions

Copy the following prompt into Antigravity:

```text
Read AGENTS.md, IMPLEMENTATION.md, ARCHITECTURE.md, SECURITY.md, CHALLENGE.md, PROGRESS.md, HANDOFF.md, DEPLOYMENTS.md and the Part 03 prompt. Inspect the repo and existing progress. Implement Part 03 ONLY. Respect the verified protocol gates and prior decisions. Preserve existing work, use pnpm and Foundry in WSL2, and conserve credits; no required database. Do not invent native Pharos behavior or expose secrets.

TASK:
Implement LighthouseGasKeyRegistry and owner-authorized combined grant with agent address, sponsor, asset/gas limits, scopes, expiry, unique grant ID and revocation. Sponsor permission is separate consent; an owner grant alone must not activate third-party spending. Agent executes via msg.sender; implement typed token transfer or controlled demo swap adapter with wallet-only proceeds, bounded amount, minOut, deadline and safe approvals. Restrict general calls, ownership updates and delegatecall. Cumulative lifetime limits for MVP; no daily reset. Test A vs B, incorrect caller, amount overrun, token/recipient substitution, expiry, replay, revocation, malicious calldata and reentrancy. Record gas fields that remain provisional until Part 04.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

ACCEPTANCE:
Authorized agent executes allowed action and forbidden/over-budget action is rejected by wallet, independent of sponsorship.

EXPECTED OUTPUTS:
Registry, wallet adapter, MockUSDC/DemoSwap if needed, contract tests.

Run focused tests and relevant regression checks; distinguish actual local/Atlantic results from simulated or skipped tests. If blocked, record the exact prerequisite, error, workaround and next safe step in HANDOFF.md. Update PROGRESS.md and DEPLOYMENTS.md as applicable. Summarize changed files, test results, unresolved limitations and acceptance status. Do not auto-commit or push. Suggested manual commit: feat: add unified agent GasKeys and scoped wallet execution. Stop after this part.
```
