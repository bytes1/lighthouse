# Part 11 — One autonomous gasless AI agent

Copy the following prompt into Antigravity:

```text
Read AGENTS.md, IMPLEMENTATION.md, ARCHITECTURE.md, SECURITY.md, CHALLENGE.md, PROGRESS.md, HANDOFF.md, DEPLOYMENTS.md and the Part 11 prompt. Inspect the repo and existing progress. Implement Part 11 ONLY. Respect the verified protocol gates and prior decisions. Preserve existing work, use pnpm and Foundry in WSL2, and conserve credits; no required database. Do not invent native Pharos behavior or expose secrets.

TASK:
Implement one useful testnet agent with typed read/quote/simulate/execute/status tools via Vercel AI SDK. Use deterministic guard checks before local signer; model never sees secret or arbitrary transaction execution. Use controlled DemoSwap and mock tokens; no real-money trading. Budgeted runs, idempotent jobs, timeouts, stop on denial, retries only if safe; show logs and payer evidence. If model API unavailable, add deterministic demo runner and label it non-AI. Demonstrate a real sponsored agent action without new passkey prompt. Keep one agent integration, avoid additional orchestration frameworks.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

ACCEPTANCE:
Real agent action with verified sponsorship and on-chain asset/gas limits; AI vs deterministic fallback clearly distinguished.

EXPECTED OUTPUTS:
Agent runtime, typed tools, execution history, tests and evidence.

Run focused tests and relevant regression checks; distinguish actual local/Atlantic results from simulated or skipped tests. If blocked, record the exact prerequisite, error, workaround and next safe step in HANDOFF.md. Update PROGRESS.md and DEPLOYMENTS.md as applicable. Summarize changed files, test results, unresolved limitations and acceptance status. Do not auto-commit or push. Suggested manual commit: feat: integrate autonomous gasless trading agent. Stop after this part.
```
