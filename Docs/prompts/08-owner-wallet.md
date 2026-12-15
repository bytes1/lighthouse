# Part 08 — Passkey wallet user experience

Copy the following prompt into Antigravity:

```text
Read AGENTS.md, IMPLEMENTATION.md, ARCHITECTURE.md, SECURITY.md, CHALLENGE.md, PROGRESS.md, HANDOFF.md, DEPLOYMENTS.md and the Part 08 prompt. Inspect the repo and existing progress. Implement Part 08 ONLY. Respect the verified protocol gates and prior decisions. Preserve existing work, use pnpm and Foundry in WSL2, and conserve credits; no required database. Do not invent native Pharos behavior or expose secrets.

TASK:
Implement create wallet, browser WebAuthn registration/assertion, deterministic deployment via restricted relayer, sign-in, receive address/QR, balances, send native/ERC-20, confirmation and actual transaction history. Secure context, RP/origin, origin/CSRF checks, short-lived signed stateless challenge tokens if needed, on-chain operation nonces, no mandatory login database; do not claim one-time off-chain token consumption without atomic storage and bounded idempotent relay. Relay signed payload only; cannot become owner. Explain fee payer and no recovery if unsupported. Add targeted integration tests; real-device browser test and deployed owner transfer. No WalletConnect, multi-chain or recovery expansion in MVP.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

ACCEPTANCE:
New user creates and deploys passkey wallet and executes a real owner-approved transfer; testnet-only and recovery limits displayed.

EXPECTED OUTPUTS:
Owner UI, auth/relay routes, tests, receipt evidence.

Run focused tests and relevant regression checks; distinguish actual local/Atlantic results from simulated or skipped tests. If blocked, record the exact prerequisite, error, workaround and next safe step in HANDOFF.md. Update PROGRESS.md and DEPLOYMENTS.md as applicable. Summarize changed files, test results, unresolved limitations and acceptance status. Do not auto-commit or push. Suggested manual commit: feat: implement passkey onboarding and wallet operations. Stop after this part.
```
