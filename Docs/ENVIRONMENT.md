# Environment setup conventions

Use one repository. From Windows, run pnpm commands in PowerShell or CMD; use WSL for Foundry (`wsl` then `cd /mnt/<drive>/...`). Verify installed `node --version`, `pnpm --version`, `forge --version`, `cast --version`, `git --version` before installing anything. Pin actual compatible versions in project files. Do not assume every command exists; record workaround in HANDOFF.md. If existing root .env exists, preserve it; create/update a safe `.env.example` after verified names are known.

Suggested configuration names (application conventions, not official RPC names):
```
PHAROS_RPC_URL=
PHAROS_CHAIN_ID=
PHAROS_EXPLORER_URL=
WEBAUTHN_RP_ID=
WEBAUTHN_ORIGIN=
RELAYER_PRIVATE_KEY=
AGENT_PRIVATE_KEY=
SPONSOR_ADMIN_PRIVATE_KEY=
AI_PROVIDER_API_KEY=
```
Use only needed values and match official starter configuration. Prefer separate test keys and signer processes; inject secrets via local ignored environment files or secure runtime. Do not prefix any private key with NEXT_PUBLIC. Never log env values. Use `.gitignore` for `.env`, `.env.*` (except `.env.example`), keys, sensitive evidence and build artifacts. Before commits inspect `git status` and diff for secrets. No database required. Add DATABASE_URL only if optional NeonDB is explicitly approved.

Suggested post-implementation commands (create scripts progressively, do not assume they already exist): `pnpm verify:network`, `pnpm verify:boundaries`, `pnpm test`, `pnpm --filter web build`. Foundry: `forge test` in contracts via WSL. Provide actual working commands in README after implementation.

Assigned A/B/C secrets are kept separate from independent development signers; do not load them in routine scripts. Only the reviewed Part 06 live runner may use them after explicit approval.
