# Lighthouse Repository Agent Instructions

All coding agents operating in this repository MUST read and follow [docs/AGENTS.md](docs/AGENTS.md) and the implementation kit located under `docs/`:
- [docs/IMPLEMENTATION.md](docs/IMPLEMENTATION.md)
- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- [docs/SECURITY.md](docs/SECURITY.md)
- [docs/CHALLENGE.md](docs/CHALLENGE.md)
- [docs/ENVIRONMENT.md](docs/ENVIRONMENT.md)
- [docs/PROGRESS.md](docs/PROGRESS.md)
- [docs/HANDOFF.md](docs/HANDOFF.md)
- [docs/DEPLOYMENTS.md](docs/DEPLOYMENTS.md)
- [docs/prompts/](docs/prompts/)

## Critical Placement & Execution Rules
1. **Resolve doc references inside `docs/`, place code in root:** All documentation and part prompts live in `docs/`. Create and modify application code, contracts, SDK packages, scripts, and evidence in the repository root (`contracts/`, `packages/`, `scripts/`, `evidence/`, `web/`, `agents/`), never inside `docs/`. Only update `docs/PROGRESS.md`, `docs/HANDOFF.md`, and `docs/DEPLOYMENTS.md` for ledger/handoff tracking.
2. **Part-by-part discipline:** Implement ONLY the explicitly requested numbered part and stop. Do not commit or push automatically.
3. **Toolchain:** Use `pnpm` on Windows for TypeScript/JavaScript packages and Foundry (`forge`, `cast`) inside WSL2 Ubuntu (`/home/Gijo/.foundry/bin/`) for Solidity contracts. Database-free MVP; do not overwrite `.env`.
4. **Quota & Secret Safety:** NEVER consume assigned A/B/C quotas or concurrency micro-pool resources during development, debugging, warmups, or demos — they are reserved strictly for the explicitly approved Part 06 final verification run. Never log, commit, or expose private keys, seed phrases, or credentials.
5. **Truthful Evidence Labels:** Distinguish `NOT RUN`, `LOCAL PASS`, `ATLANTIC CONFIRMED`, `BLOCKED`, `FAILED`, and `SIMULATED`. Never fabricate receipts or protocol behavior.
