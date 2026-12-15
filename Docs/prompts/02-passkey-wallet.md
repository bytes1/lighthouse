# Part 02 — P-256 passkey smart wallet and factory

Copy the following prompt into Antigravity:

```text
Read AGENTS.md, IMPLEMENTATION.md, ARCHITECTURE.md, SECURITY.md, CHALLENGE.md, PROGRESS.md, HANDOFF.md, DEPLOYMENTS.md and the Part 02 prompt. Inspect the repo and existing progress. Implement Part 02 ONLY. Respect the verified protocol gates and prior decisions. Preserve existing work, use pnpm and Foundry in WSL2, and conserve credits; no required database. Do not invent native Pharos behavior or expose secrets.

TASK:
Implement WebAuthnVerifier, LighthouseWallet and CREATE2 factory with atomic init. Use vetted WebAuthn parsing and exact origin/RP hash, UP/UV, signed operation domain, chain/wallet/nonce/expiry binding. Owner can send native and ERC-20 assets through signed operations, no relayer privilege. Provide a minimal secure-context browser harness or test fixture with real WebAuthn assertion verification; do not confuse a synthetic signature with a browser passkey. Test wrong challenge, origin, RP, chain, wallet, replay, expiry, invalid signature, initializer takeover and reentrancy. Deploy and demonstrate owner authorization on Atlantic if Part 01 gates and credentials allow. Keep UI minimal until Part 07.

Do not consume assigned A/B/C or concurrency pool quotas; reuse Part 06 evidence for demos and use independent authorized test infrastructure for new live actions.

ACCEPTANCE:
Local contract tests pass; real WebAuthn owner operation on Atlantic where possible; distinguish harness/mock from real browser verification.

EXPECTED OUTPUTS:
Wallet/factory/verifier, tests, harness, deployment facts and receipt.

Run focused tests and relevant regression checks; distinguish actual local/Atlantic results from simulated or skipped tests. If blocked, record the exact prerequisite, error, workaround and next safe step in HANDOFF.md. Update PROGRESS.md and DEPLOYMENTS.md as applicable. Summarize changed files, test results, unresolved limitations and acceptance status. Do not auto-commit or push. Suggested manual commit: feat: implement P-256 passkey smart wallet and factory. Stop after this part.
```
