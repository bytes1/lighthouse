# Lighthouse — first prompt for Antigravity

Copy everything in the text block below after extracting the ZIP into the workspace.

```text
Build the Lighthouse project (GasKey is the agent authorization feature). Read AGENTS.md, IMPLEMENTATION.md, ARCHITECTURE.md, SECURITY.md, CHALLENGE.md, PROGRESS.md, HANDOFF.md, DEPLOYMENTS.md and prompts/01-feasibility.md. Implement Part 01 ONLY. Inspect existing files before creating anything. Use pnpm on Windows, Foundry in WSL2, and preserve existing .env and code. First obtain and inspect the official Pharos gasless challenge starter assets and network documentation; do not guess any protocol ABI, transaction encoding, account roles, addresses or RPC methods. Check access to organizer-provided accounts without exposing their secrets. Run targeted local tests and independently funded Atlantic verification only with explicit authorization. Never consume assigned A/B/C quotas or the concurrency pool before Part 06. No required database. Verify supplied 5A/5B/5C against official rules. If a gate is blocked, record the exact missing prerequisite, evidence and next safe step rather than claiming success or fabricating a result. Keep changes small and conserve AI credits. Update PROGRESS.md, HANDOFF.md and DEPLOYMENTS.md, provide a concise summary with test results and the proposed commit message. Do not commit or push. Stop after Part 01.
```

If Antigravity needs an unavailable secret, supply it locally via an ignored environment file, not in the chat. Do not send secret values to any model. If you have an existing project, review before copying over any instruction file.
