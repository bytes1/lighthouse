# Part 09 — GasKey creation and revocation UI

Copy the following prompt into Antigravity:

```text
Read AGENTS.md, IMPLEMENTATION.md, ARCHITECTURE.md, SECURITY.md, CHALLENGE.md, PROGRESS.md, HANDOFF.md, DEPLOYMENTS.md and the Part 09 prompt. Inspect the repo and existing progress. Implement Part 09 ONLY. Respect the verified protocol gates and prior decisions. Preserve existing work, use pnpm and Foundry in WSL2, and conserve credits; no required database. Do not invent native Pharos behavior or expose secrets.

TASK:
Build form for agent public address, allowed typed operation, token, cumulative asset limit, gas budget, max gas/tx, tx quota, sponsor, expiration. Show combined permission preview and exact passkey approval; separate sponsor approval state. Show pending/confirmed/expired/revoked and actual on-chain usage. Implement revoke with passkey, grant ID and confirmation; no unsafe automatic renewals. Agent key generated in agent runtime, only public address in UI. Tests for invalid configuration, revoked access, sponsor not approved, pending transactions and replays.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

ACCEPTANCE:
User can authorize and revoke a single agent GasKey with real on-chain state and visible independent permissions.

EXPECTED OUTPUTS:
Agent pages, config validation, authorization/revoke flow and tests.

Run focused tests and relevant regression checks; distinguish actual local/Atlantic results from simulated or skipped tests. If blocked, record the exact prerequisite, error, workaround and next safe step in HANDOFF.md. Update PROGRESS.md and DEPLOYMENTS.md as applicable. Summarize changed files, test results, unresolved limitations and acceptance status. Do not auto-commit or push. Suggested manual commit: feat: add passkey-authorized GasKey management dashboard. Stop after this part.
```
