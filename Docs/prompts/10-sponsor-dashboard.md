# Part 10 — Sponsorship dashboard and Security Lab

Copy the following prompt into Antigravity:

```text
Read AGENTS.md, IMPLEMENTATION.md, ARCHITECTURE.md, SECURITY.md, CHALLENGE.md, PROGRESS.md, HANDOFF.md, DEPLOYMENTS.md and the Part 10 prompt. Inspect the repo and existing progress. Implement Part 10 ONLY. Respect the verified protocol gates and prior decisions. Preserve existing work, use pnpm and Foundry in WSL2, and conserve credits; no required database. Do not invent native Pharos behavior or expose secrets.

TASK:
Build real sponsor status and funding/remaining allocation dashboard using verified native interface. Platform-funded first; self-funded deposit/allocation/deallocation/withdraw only if truly supported and safe. Distinguish actual fee spend, declared reservation and estimated cost; do not show invented balances. Display sponsor approval, independent A/B budgets and receipt links. Restrict admin actions and prevent withdrawals of committed funds. If using assigned sponsor, show supported read-only status and no fake deposit controls.

Build Security Lab from preserved Part 06 evidence: show 5A spoofing, 5B reconciliation, B control and optional 5C in actual execution order. Default read-only; no replay of assigned-account broadcasts. Label independent local simulations clearly.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

ACCEPTANCE:
On-chain sponsor facts and quota isolation visible; unsupported operations disabled with explanation.

EXPECTED OUTPUTS:
Sponsor page, read models, tests, optional verified funding flow.

Run focused tests and relevant regression checks; distinguish actual local/Atlantic results from simulated or skipped tests. If blocked, record the exact prerequisite, error, workaround and next safe step in HANDOFF.md. Update PROGRESS.md and DEPLOYMENTS.md as applicable. Summarize changed files, test results, unresolved limitations and acceptance status. Do not auto-commit or push. Suggested manual commit: feat: add sponsor funding and quota monitoring dashboard. Stop after this part.
```
