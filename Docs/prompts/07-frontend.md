# Part 07 — Database-free frontend shell

Copy the following prompt into Antigravity:

```text
Read AGENTS.md, IMPLEMENTATION.md, ARCHITECTURE.md, SECURITY.md, CHALLENGE.md, PROGRESS.md, HANDOFF.md, DEPLOYMENTS.md and the Part 07 prompt. Inspect the repo and existing progress. Implement Part 07 ONLY. Respect the verified protocol gates and prior decisions. Preserve existing work, use pnpm and Foundry in WSL2, and conserve credits; no required database. Do not invent native Pharos behavior or expose secrets.

TASK:
Initialize Next.js + pnpm + shadcn/ui in web; responsive desktop/mobile layout, persistent dark/light/system themes. Routes overview, wallet, agents, sponsorship, activity, security lab and settings; distinguish placeholders. Database-free MVP: read canonical chain state directly, use committed public evidence for the Security Lab, and keep non-sensitive preferences/public credential identifiers in browser storage as needed. No ORM, migrations, database provisioning or mandatory DATABASE_URL. NeonDB is optional only after explicit developer approval of a demonstrated need. Preserve root env, add health check, input validation, focused browser tests and production build. Never invent balances or success status.

ACCEPTANCE:
Responsive app builds and live RPC checks pass or missing RPC explicitly skipped; no DB required.

EXPECTED OUTPUTS:
Web shell, public chain read models, responsive/theme tests and env example.

Run focused tests and relevant regression checks; distinguish actual local/Atlantic results from simulated or skipped tests. If blocked, record the exact prerequisite, error, workaround and next safe step in HANDOFF.md. Update PROGRESS.md and DEPLOYMENTS.md as applicable. Summarize changed files, test results, unresolved limitations and acceptance status. Do not auto-commit or push. Suggested manual commit: feat: initialize database-free wallet frontend. Stop after this part.
```
