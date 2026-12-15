# @lighthouse/web

Lighthouse frontend foundation (**Part 07**) built with Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui primitives, Lucide icons, `next-themes`, and `@lighthouse/sdk`.

**Tagline:** *Secure your assets. Empower your agents.*

## Architecture Highlights
- **Database-free MVP:** No NeonDB, Prisma, Drizzle, or server-side sessions. Public wallet preferences and theme state stay locally in browser `localStorage` (`lighthouse-theme`, `lighthouse.watchedWallet`).
- **Centralized Read-Only Config:** `config/lighthouse.ts` pulls Pharos Atlantic constants from `@lighthouse/sdk` and strictly keeps undeployed custom contracts as `null` until configured via `NEXT_PUBLIC_LIGHTHOUSE_*`.
- **Server-Isolated Evidence & Health APIs:**
  - `GET /api/health` — readiness & stateless status (`database: "none"`)
  - `GET /api/network/status` — live read-only Atlantic RPC & `SponsorRegistry` check (plus optional `?wallet=0x...` read-only balance/code lookup)
  - `GET /api/evidence` — sanitized committed evidence from `../evidence/` (`redactForReport` applied server-side; synthetic dry-runs separated from Atlantic receipts)

## Routes
- `/` — Passkey Onboarding Entry & Browser Capability Shell (Part 08 executes passkey create/sign-in)
- `/dashboard` — Wallet Overview (balances, GasKey summary, activity empty state, Atlantic status)
- `/wallet` — Assets & Wallet Operation Preview (Part 08 owner relay gated)
- `/agents` — Unified GasKey Management Directory & Draft Scope Validation (Part 09 signing gated)
- `/sponsorship` — Live Atlantic `SponsorRegistry` & Official Pools (`ATLANTIC CONFIRMED — read-only`)
- `/activity` — Reconciled Activity Filter Shell
- `/security-lab` — Truthful Evidence Ledger (`LOCAL PASS`, `ATLANTIC CONFIRMED — read-only`, `SIMULATED`, `BLOCKED`, `NOT RUN`)
- `/settings` — Theme Switcher (`Dark`, `Light`, `System`), Watched Public Account, Config Registry

## Scripts & Environment
Run from repository root:
```powershell
pnpm dev:web
pnpm typecheck:web
pnpm test:web
pnpm build:web
```

Optional public environment variables (never store private keys in `NEXT_PUBLIC_*`):
- `NEXT_PUBLIC_PHAROS_RPC_URL`
- `NEXT_PUBLIC_PHAROS_EXPLORER_URL`
- `NEXT_PUBLIC_LIGHTHOUSE_WEBAUTHN_VERIFIER`
- `NEXT_PUBLIC_LIGHTHOUSE_WALLET_FACTORY`
- `NEXT_PUBLIC_LIGHTHOUSE_GASKEY_REGISTRY`
- `NEXT_PUBLIC_LIGHTHOUSE_SPONSOR`
- `NEXT_PUBLIC_LIGHTHOUSE_MOCK_USDC`
- `NEXT_PUBLIC_LIGHTHOUSE_DEMO_SWAP`
