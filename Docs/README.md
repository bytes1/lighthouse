# Lighthouse | Antigravity implementation kit

**Project:** Lighthouse — a Pharos-native passkey smart wallet with unified, revocable asset and sponsored-gas permissions for AI agents.

**Naming:** Lighthouse is the project, wallet, repository (`lighthouse`), UI brand, and SDK namespace (`@lighthouse/sdk`). GasKey is the unified delegated agent-key feature, not a separate product.

This ZIP is a planning and agent-instruction kit, not an implemented wallet or a deployed contract. Extract its contents into a new Git project directory (for an existing project, merge these files manually). Open that directory in Antigravity. Start with `START_HERE.md` and paste the prompt there into the agent. Do not ask the agent to implement the entire project at once.

## Workflow
1. Read `AGENTS.md`, `IMPLEMENTATION.md`, `ARCHITECTURE.md`, `SECURITY.md`, and `CHALLENGE.md`.
2. Run Part 01 using `prompts/01-feasibility.md`. Obtain official starter assets and challenge accounts privately before live tests.
3. Inspect the results, `PROGRESS.md`, `HANDOFF.md`, and `DEPLOYMENTS.md`. Review the diff and commit manually if acceptable.
4. For each next part, paste the corresponding prompt from `prompts/`. Use `prompts/RESUME.md` when changing agents or running out of credits.
5. Finish with verified receipts, demo and submission checklist. Never mark simulated features as deployed.

The prompts explicitly instruct Antigravity to read the repository files, so this kit does not depend on a specific Antigravity rule-discovery mechanism. Use the same prompts with Codex if needed.

## Environment
Windows 11 host, WSL2 Ubuntu for Foundry, pnpm for TypeScript, Next.js/shadcn/ui, database-free MVP (optional NeonDB only with explicit approval). Vercel for frontend hosting. Keep Foundry commands in WSL and do not accidentally create duplicate worktrees. Test browser passkeys in a secure context (HTTPS for hosted app, localhost for development). No database credentials or migrations required.

## Scope and blockers
- Primary goal: native sponsored `0x53` transactions, real passkey ownership, single agent key, isolated sponsorship budgets and reproducible boundary evidence.
- The original Notion challenge page was not directly verified in the prior review. The previously reported deadline is Dec 17, 2026; verify the exact cutoff, rules, A/B/C roles and accepted evidence against organizer materials.
- Actual `willPay` ABI, sender/target inputs, fee reservation rules, custom sponsor activation, RPC receipt fields and the live P-256 precompile are **unverified implementation gates**. No live testing has been performed in creating this kit.
- A local policy prototype is not a live native policy. If activation is restricted, demonstrate native sponsorship using the authorized starter sponsor and distinguish wallet-level policy from the local policy prototype. Do not claim Track 1 compliance without proof.
- No production security audit. Use testnet tokens only.

## Revision 2 — evidence first
Parts 01–05 core, Part 06 mandatory 5A/5B + B control (5C optional), Parts 07–11 frontend and AI, Part 12 submission. Assigned quotas are reserved for Part 06; no debugging or demo broadcasts. The supplied Notion details must be checked against the organizer source. See CHALLENGE.md and evidence templates.
