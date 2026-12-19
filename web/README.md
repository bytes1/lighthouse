# @lighthouse/web

Lighthouse Passkey Smart Wallet frontend (**Parts 07–10**) built with Next.js App Router, TypeScript, Tailwind CSS, shadcn/ui primitives, Lucide icons, `next-themes`, `qrcode`, and `@lighthouse/sdk`.

**Tagline:** *Secure your assets. Empower your agents.*

## Architecture Highlights
- **Database-free MVP:** No NeonDB, Prisma, Drizzle, or server-side sessions. Public wallet metadata (`lighthouse.passkeyWallet.v1`), UI session lock TTL (`sessionStorage`), tx activity (`lighthouse.txActivity.v1`), and theme (`lighthouse-theme`) live locally in browser storage. Exporting wallet metadata preserves public coordinates/salt ONLY and does NOT back up the passkey private key.
- **Browser WebAuthn (ES256 P-256):** Real `navigator.credentials.create()` and `navigator.credentials.get()` ceremonies in secure context, extracting SPKI P-256 `(qx, qy)` coordinates and encoding low-`s` assertions matching `WebAuthnVerifier.sol` / Pharos EIP-7951 (`0x100`).
- **Restricted Server-Side Relayer (`lib/server/relayer.ts`):** Disabled by default (`RELAYER_ENABLED=false`). When enabled with server-only `RELAYER_PRIVATE_KEY`, validates chain ID, trusted factory, deployed wallet state, `NATIVE_TRANSFER`/`ERC20_TRANSFER` bounds, nonce, deadline, `allowedRelayer`, on-chain EIP-712 digest parity, `eth_call` simulation, CSRF origin, payload limits, and per-instance rate limiting (note: in-memory rate limits are NOT durable multi-instance safeguards on serverless hosts).
- **Stateless APIs:**
  - `GET /api/health` — readiness & `database: "none"`
  - `GET /api/network/status` — live read-only Atlantic RPC & `SponsorRegistry` check
  - `GET /api/evidence` — sanitized committed `evidence/` payload
  - `GET /api/wallet/state` — factory prediction verification, bytecode/owner checks, native PHRS & ERC-20 `bigint` balances, and relayer public status
  - `POST /api/relay/deploy`, `POST /api/relay/execute`, `GET /api/relay/status` — gated relayer endpoints

## Routes
- `/` — New users can create a passkey directly, import a wallet file with its matching passkey, or watch a public address. Returning users see Unlock with passkey or Open wallet. Creation saves the wallet in the browser and opens the dashboard. On-chain deployment is separate. Public key details are under Settings → Passkey details.
- `/dashboard` — Smart Account Overview, Balances (`bigint`), Receive QR & Activity
- `/wallet` — Deterministic CREATE2 Status, Receive QR, Pure-BigInt Send, EIP-712 Review & Passkey Approval
- `/agents` — Review a single ERC-20 transfer or approved swap scope, authorize with a wallet passkey, read a grant by public agent address or ID and revoke by ID and version. Token limits use integer base units. Enter only the agent's public address. Signing requires a deployed, unlocked owner wallet and an enabled, funded relayer. The local owner relay requests FaucetSponsor for authorization and revocation. Agent gas requests need separate sponsor approval. The browser remembers the last submitted hash and grant ID per wallet and registry for receipt checks. No automatic renewal or rebroadcast.
- `/sponsorship` — Read-only vault snapshots. Supply distinct public A/B addresses for TargetedSponsor allowances or a public Lighthouse grant ID for approval and budget details. The optional GET parameters for `/api/sponsorship` are `a`, `b` and `grant`. Contract reads share a block tag. The separate gas price quote is current at refresh. Unavailable reads never imply zero. This UI cannot move funds.
- `/activity` — Submitted Lighthouse Transaction History & Fee Payer Attribution
- `/security-lab` — Reads saved Part 06 case reports and joins confirmed manifest steps to `evidence/receipts/<hash>.json`. The timeline sorts by block and transaction index. Preserve both directories when hosting. Local simulations are separate. No challenge requests are submitted or replayed.
- `/settings` — Theme Switcher, Passkey Session Lock/Unlock, Metadata Export/Import, Forget Wallet & Disclosed MVP Limits

## Scripts & Environment
With the root `.env` set to `RELAYER_ENABLED=true` and the approved Atlantic test signer in `RELAYER_PRIVATE_KEY`, `pnpm dev:web` starts the development frontend and FaucetSponsor relay together on localhost. Any Lighthouse passkey wallet created at `http://localhost:3000` can request coverage. The launcher exits on a missing or mismatched signer when enabled. If disabled, development starts read-only. Use `pnpm --dir web run dev:readonly` to force read-only mode without changing the file. Restart after changing environment settings.

Run from repository root:
```powershell
pnpm dev:web
pnpm typecheck:web
pnpm test:web
pnpm build:web
pnpm --dir web exec node scripts/e2e-gaskey.mjs  # Local Chrome, virtual passkey, simulated relay and registry
pnpm --filter @lighthouse/web test:e2e   # Requires running server on http://localhost:3000 + local Chrome
```

Server-only environment variables (never expose in `NEXT_PUBLIC_*` or client code):
- `RELAYER_ENABLED=false` (set `"true"` only for authorized runs)
- `RELAYER_PRIVATE_KEY=`
- `RELAYER_AUTH_TOKEN=` (optional shared `x-relayer-token` header)
- `RELAYER_SPONSOR_ADDRESS=` (optional native `0x53` sponsor target)

### Optional production build on localhost

The isolated test launcher uses the existing exposed Atlantic deployer. Only run it on this trusted test machine. Stop the existing preview first. The launcher serves the frontend and relay together on both localhost loopback addresses. Do not start a second dev server or rebuild while it runs because both use `.next`. From the repository root after installing dependencies, run:

```powershell
pnpm build:sdk
pnpm build:web
pnpm run relay:local --use-test-deployer
```

Open [the wallet](http://localhost:3000/wallet) in the browser that registered the passkey. The launcher reads the root test signer at runtime and starts Next.js on loopback. It never writes web environment files. Keep this launcher out of public hosting. Use Ctrl+C to stop it and start the ordinary preview without relay settings to return to read-only mode.

The launcher uses the official Atlantic FaucetSponsor. Confirm activation with your passkey within five minutes. The relay checks the signature against the exact factory call and relayer. Transfers, GasKey creation and revocation require separate passkey approvals. Each approval can submit immediately.

Each wallet can submit three times per rolling minute and reserve up to 0.03 test PHRS per UTC day. All wallets share a 0.10 test PHRS daily limit and a six-request per minute gate per route instance. These limits do not increase the faucet allowance. Before signing, the relay reserves the maximum estimated fee including headroom, even if the faucet ultimately pays or submission is uncertain. The local ledger in `web/.relay-data/` survives restarts. Run one server on a trusted machine with writable persistent storage. The exposed test key can still be used outside these controls.

The server simulates the operation, estimates sponsored gas with 20% headroom and checks registry limits, shared relay allowance, willPay and pending nonce. Failed previews stop submission. The relay never retries with an ordinary transaction. A late sponsor refusal can still charge the sender. At 10 gwei the maximum relay exposure is 0.0055 PROS per deployment, 0.0045 per transfer or revocation and 0.0095 per grant. Check Activity or the GasKey receipt for payment evidence. The faucet policy event and unchanged sender balance are required for confirmation.

Outside the launcher, set the server-only RELAYER_SPONSOR_ADDRESS to 0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356 for faucet mode. An enabled relay without any sponsor configured uses sender funding. Its key also controls the existing sponsor. Replace it before funding the sponsor or using a public relayer. Never use it for an agent.

The web app defaults to the four Atlantic addresses recorded in [the deployment ledger](../docs/DEPLOYMENTS.md). The factory supplies the implementation address at runtime. Settings links to the explorer. Contract code checks do not establish sponsor activation or enable the relayer. On Windows, the Next.js server includes system certificate authorities alongside Node's defaults when the runtime supports it.

Public client variables are optional. Setting any core address replaces the default set, so supply all four together for a different deployment. MockUSDC and DemoSwap remain optional. Only use public, credential-free RPC URLs here.
- `NEXT_PUBLIC_PHAROS_RPC_URL`, `NEXT_PUBLIC_PHAROS_EXPLORER_URL`
- `NEXT_PUBLIC_LIGHTHOUSE_WEBAUTHN_VERIFIER`, `NEXT_PUBLIC_LIGHTHOUSE_WALLET_FACTORY`
- `NEXT_PUBLIC_LIGHTHOUSE_GASKEY_REGISTRY`, `NEXT_PUBLIC_LIGHTHOUSE_SPONSOR`
- `NEXT_PUBLIC_LIGHTHOUSE_MOCK_USDC`, `NEXT_PUBLIC_LIGHTHOUSE_DEMO_SWAP`
