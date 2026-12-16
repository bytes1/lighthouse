<div align="center">
  <img src="web/public/lighthouse-mark.svg" width="84" height="84" alt="Lighthouse Logo" />
  <h1>Lighthouse</h1>
  <p><strong>Secure your assets. Empower your agents.</strong></p>
  <p>
    A passkey wallet, scoped agent permissions (<code>GasKey</code>) and native sponsorship diagnostics for <strong>Pharos Atlantic Testnet</strong>.
  </p>

  <p>
    <img src="https://img.shields.io/badge/Pharos_Atlantic-Chain_ID_688689-0EA5E9?style=flat-square" alt="Pharos Atlantic 688689" />
    <img src="https://img.shields.io/badge/Native_Sponsorship-0x53_willPay-22D3EE?style=flat-square" alt="Native 0x53 Gasless" />
    <img src="https://img.shields.io/badge/Auth-EIP--7951_P--256_Passkeys-1E3A5F?style=flat-square" alt="EIP-7951 P-256 Passkeys" />
    <img src="https://img.shields.io/badge/Database-None_(Database--Free_MVP)-0F172A?style=flat-square" alt="Database-Free MVP" />
    <img src="https://img.shields.io/badge/pnpm-12.26.0-F69220?style=flat-square" alt="pnpm 12.26.0" />
    <img src="https://img.shields.io/badge/Foundry-solc_0.8.27-4B5563?style=flat-square" alt="Foundry solc 0.8.27" />
  </p>

  <p>
    <a href="#what-is-lighthouse">Why Lighthouse</a> &middot;
    <a href="#how-it-works">How It Works</a> &middot;
    <a href="#repository-map">Repo Map</a> &middot;
    <a href="#pharos-atlantic-testnet-deployments">Live Deployments</a> &middot;
    <a href="#quick-start">Quick Start</a> &middot;
    <a href="#verification--evidence-status">Verification Status</a> &middot;
    <a href="#security-architecture--honest-limits">Security</a>
  </p>
</div>

---

**Release status · December 16, 2026** — Four core deployments verified. The local demo uses a deterministic simulation. Live sponsorship, mandatory 5A/5B evidence and Account B control remain **BLOCKED**. Hosting and publication are **NOT RUN**. [Reviewer checklist and video script](SUBMISSION.md)

## What Is Lighthouse?

Most crypto wallets force an uncomfortable trade-off when automating tasks or using AI agents: either you click **"Approve"** manually for every action, or you hand over a private key that can drain your entire account. And even when you delegate, your agent still needs native gas tokens just to pay transaction fees.

**Lighthouse solves both problems with zero seed phrases, zero ERC-4337 bundlers, and zero database lock-in:**

1. **Biometric Passkeys for Humans (No Seed Phrases)**
   Your smart wallet is controlled by a standard **WebAuthn ES256 (P-256) passkey** stored on your device (Face ID, Touch ID, Windows Hello, or a hardware security key). Signatures are verified natively on-chain through Pharos's **EIP-7951 P-256 precompile** (`0x0000000000000000000000000000000000000100`).

2. **Guardrailed AI Agent Permissions (`GasKey`)**
   Instead of giving an AI agent access to your master wallet, you issue a dedicated **secp256k1 `GasKey`** with strict, immutable rules enforced inside the smart contract:
   - Which **token** the agent may touch
   - Which **recipient** (for transfers) or **swap adapter + output token + slippage floor** (for swaps) it may call
   - **Maximum spend per transaction** and **cumulative lifetime cap**
   - **Time window** (`validAfter` to `validUntil`) and permanent **revocation** once confirmed

3. **Native Gasless Execution (`0x53` — Protocol-Level Sponsorship)**
   Pharos supports native sponsored transactions (`type 0x53`) right at the protocol layer via `ISponsor.willPay(PaymentContext)`. A sponsor can fund gas for approved agents **without** ever touching wallet assets, and a wallet owner can **never** spend a third-party sponsor's gas pool without the sponsor's independent on-chain consent.

### Who Controls What?

| Actor | Key / Identity | What They Can Do | What They Cannot Do |
|---|---|---|---|
| **Human Owner** | Device Passkey (WebAuthn P-256) | Deploy deterministic `CREATE2` wallet, transfer assets, issue/update/revoke `GasKey` grants | Cannot self-approve another sponsor's funds or forge a sponsor's opt-in |
| **AI Agent** | Dedicated `GasKey` (secp256k1 EOA) | Sign native `0x53` transactions for scoped transfers or `DemoSwap` refills | Cannot see the human passkey, call arbitrary contracts, `delegatecall`, or exceed caps |
| **Gas Sponsor** | Sponsor Admin (`LighthouseSponsor`) | Independently approve/revoke gas budgets, per-tx gas ceilings, and tx quotas | Cannot move wallet tokens, impersonate the owner, or alter asset caps |
| **Owner Relayer** | Optional Server Key (disabled by default) | Broadcasts owner operations that already carry a valid EIP-712 passkey signature | Cannot alter operation fields, bypass nonces/deadlines, or act as wallet owner |

---

## How It Works

### High-Level Architecture

Two clean execution paths meet at `LighthouseWallet` and `LighthouseGasKeyRegistry`—one for the human owner and one for the autonomous agent:

```mermaid
flowchart TD
    H["Human Owner (WebAuthn P-256 Passkey)"] -->|"EIP-712 Signed OwnerOperation"| R["Bounded Owner Relayer (Optional Transport)"]
    R -->|"executeWithPasskey"| W["LighthouseWallet (EIP-1167 Clone)"]
    W -->|"Verify WebAuthn + Low-s"| V["WebAuthnVerifier (EIP-7951 0x100)"]

    A["AI Agent (secp256k1 GasKey)"] -->|"Native 0x53 Transaction"| P["Pharos Protocol (0x53 Envelope)"]
    P -->|"willPay(PaymentContext)"| S["LighthouseSponsor (ISponsor)"]
    S -->|"Check Locked Vault"| SR["Pharos SponsorRegistry"]
    S -->|"Check Gas Budget & Tx Quota"| G["LighthouseGasKeyRegistry"]

    P -->|"executeWithGasKey"| W
    W -->|"Verify Agent + Asset Caps"| G
    W -->|"Scoped Transfer / Swap"| D["ERC-20 Token or DemoSwap"]
```

### The 4-Step Unified `GasKey` Lifecycle

```mermaid
sequenceDiagram
    actor Owner as Human Owner (Passkey)
    participant Wallet as LighthouseWallet
    participant Registry as LighthouseGasKeyRegistry
    actor Sponsor as Gas Sponsor
    actor Agent as AI Agent (GasKey)

    Note over Owner,Wallet: 1. Create deterministic CREATE2 wallet from P-256 (qx, qy) + salt
    Owner->>Wallet: 2. authorizeGasKey(config, passkeyProof)
    Wallet->>Registry: Register asset caps (sponsorStatus = PENDING)
    Note over Registry,Sponsor: Owner cannot self-approve sponsor funds
    Sponsor->>Registry: 3. Approve through LighthouseSponsor.approveGasKeySponsorship
    Agent->>Wallet: 4. Native 0x53 tx calls executeWithGasKey(AgentOperation)
    Note over Sponsor,Wallet: Sponsor pays gas when willPay succeeds and Wallet enforces asset caps on-chain
    Owner-->>Wallet: revokeGasKey(grantId) permanently disables both asset and gas rights
```

1. **Create Passkey Wallet:** Your wallet address is deterministically computed via `CREATE2` from your device's P-256 public key `(qx, qy)` and salt—so you can receive assets even before deploying.
2. **Issue a `GasKey`:** With one passkey signature, you authorize an agent's secp256k1 address and asset bounds. Any requested gas sponsorship starts strictly as `PENDING`.
3. **Sponsor Independently Opts In:** The sponsor admin explicitly commits a gas budget, per-tx gas ceiling, and tx quota backed by locked `PHRS` in `SponsorRegistry`.
4. **Request sponsorship.** The local agent signs a native `0x53` request within the grant. Sponsor denial can leave the sender paying. Inspect the receipt and settlement evidence before reporting any action as gasless.

---

## Repository Map

Lighthouse is structured as a single **pnpm monorepo** plus a **Foundry** Solidity workspace:

```text
lighthouse/
├── contracts/                 # Solidity 0.8.27 smart contracts & Foundry tests (52/52 LOCAL PASS)
│   ├── src/                   # WebAuthnVerifier, LighthouseWallet, Factory, GasKeyRegistry, Sponsor
│   ├── src/demo/              # MockUSDC & DemoSwap test adapters
│   └── test/                  # Unit, fuzz, and local 5A/5B/5C boundary tests
├── packages/sdk/              # @lighthouse/sdk — 0x53 codec, WebAuthn, preflight, fee attribution, evidence
├── web/                       # @lighthouse/web — Database-free Next.js 15 App Router wallet & dashboard
├── agents/                    # @lighthouse/agent — Autonomous DemoSwap reserve-refill agent
├── scripts/                   # Read-only diagnostics, boundary verification & WebAuthn browser harness
├── evidence/                  # Network probes, dry-run reports, and offline agent demo logs
├── Docs/                      # Architecture, security model, challenge spec, deployments & progress ledgers
├── .env.example               # Safe environment variable template (never commit .env)
├── package.json               # Root workspace scripts & OpenZeppelin v5.6.1 contract dependency
└── pnpm-workspace.yaml        # Workspace packages (packages/*, agents, web)
```

| Workspace / Folder | Purpose | Key Docs |
|---|---|---|
| `contracts/` | Passkey verification (`0x100`), EIP-1167 wallet clones, `GasKey` registry, and `ISponsor` policy | [`contracts/foundry.toml`](contracts/foundry.toml) |
| `packages/sdk/` | TypeScript SDK (`0x53` RLP, EIP-2 low-`s`, advisory preflight, fee reconciliation, read-only CLI) | [`packages/sdk/README.md`](packages/sdk/README.md) |
| `web/` | 8-route Next.js 15 UI with Light/Dark themes, browser WebAuthn ceremonies, and gated relayer | [`web/README.md`](web/README.md) |
| `agents/` | Autonomous reserve-refill trading agent (deterministic by default, optional `--ai` via Vercel AI Gateway) | [`agents/README.md`](agents/README.md) |
| `scripts/` | `gaskey-cli.mjs`, `verify-network.mjs`, `verify-boundaries.mjs`, and `webauthn-harness/` | [`packages/sdk/README.md`](packages/sdk/README.md) |
| `Docs/` | Complete technical design, security rules, deployment ledger, and phase-by-phase handoff notes | [`Docs/ARCHITECTURE.md`](Docs/ARCHITECTURE.md) |

---

## Pharos Atlantic Testnet Deployments

- **Network:** Pharos Atlantic Testnet
- **Chain ID:** `688689` (`0xa8231`)
- **RPC / Explorer:** `https://atlantic.dplabs-internal.com` · [atlantic.pharosscan.xyz](https://atlantic.pharosscan.xyz/)

### Core Lighthouse Contracts (`ATLANTIC CONFIRMED`)

Deployed on `2026-12-16` by deployer `0xC176c1c6cDf68C852A8b4B80DDBcB9AacCf44E27` (all 4 `CREATE` receipts returned `status: 1`, bytecode verified on-chain):

| Contract | Deployed Address | Block | Deployment Tx |
|---|---|---|---|
| `WebAuthnVerifier` | [`0x4e6a49b021f01fbbA71408de556aA41aC491A426`](https://atlantic.pharosscan.xyz/address/0x4e6a49b021f01fbbA71408de556aA41aC491A426) | `34774398` | [`0x71908a...0709f5`](https://atlantic.pharosscan.xyz/tx/0x71908a598ab84eaeb0639e0422a570eccbf34814cdff4edcc3a8c1d2ea0709f5) |
| `LighthouseGasKeyRegistry` | [`0xb3A7ab7be5116737b05B7682aCaC62e7D54B1477`](https://atlantic.pharosscan.xyz/address/0xb3A7ab7be5116737b05B7682aCaC62e7D54B1477) | `34774407` | [`0x02f2b0...46b6016`](https://atlantic.pharosscan.xyz/tx/0x02f2b0d2ab4f8d89f3a003fa81c1d6170c4a2a3ade894b1df4dcdf2e046b6016) |
| `LighthouseWalletFactory` | [`0x3118372cAc92B14d2C733bA625739f1A31084701`](https://atlantic.pharosscan.xyz/address/0x3118372cAc92B14d2C733bA625739f1A31084701) | `34774415` | [`0x8fa7e9...2b7fe69`](https://atlantic.pharosscan.xyz/tx/0x8fa7e9dab9982e34ff3a99e1701476e3118c7beeda706801547881dc52b7fe69) |
| `LighthouseSponsor` | [`0xc6b9400170389ba5938c6d271b76496cb6aba501`](https://atlantic.pharosscan.xyz/address/0xc6b9400170389ba5938c6d271b76496cb6aba501) | `34774423` | [`0x89dd43...10536a6`](https://atlantic.pharosscan.xyz/tx/0x89dd43bdf3cc0f5ecdf058e55c077a5379a4c62cf7765a918bc2f0e4210536a6) |

- Factory-created `LighthouseWallet` implementation: [`0x5Edbdd9b39F503E400A728cdBE98463f87A92813`](https://atlantic.pharosscan.xyz/address/0x5Edbdd9b39F503E400A728cdBE98463f87A92813)

### Verified Pharos Atlantic Protocol Contracts (`ATLANTIC CONFIRMED — read-only`)

| Protocol Contract | Address | Notes |
|---|---|---|
| EIP-7951 P-256 Precompile | `0x0000000000000000000000000000000000000100` | Verified with positive + 3 negative vectors (`~39,911` est. gas) |
| `SponsorRegistry` (Proxy) | [`0x6971878d08a820dcd2ac83a879752788ade4f6c5`](https://atlantic.pharosscan.xyz/address/0x6971878d08a820dcd2ac83a879752788ade4f6c5) | Unpaused; `sponsor.enabled = "true"` |
| `FaucetSponsor` (Official Warmup) | [`0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356`](https://atlantic.pharosscan.xyz/address/0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356) | Official Pharos challenge warmup pool |
| `TargetedSponsor` (Official Core) | [`0x78e4F60a08118F57b63f063bAC296cC38a4adA66`](https://atlantic.pharosscan.xyz/address/0x78e4F60a08118F57b63f063bAC296cC38a4adA66) | Official Pharos challenge targeted pool |

### Atlantic mock swap

[Deployment receipt](https://atlantic.pharosscan.xyz/tx/0x86ca3609bcf1ee643a91d328a64dbadd19b150ff9aa00355339ac5756743f4d3) · block 34785327. The [fixed test pair](contracts/src/demo/LighthouseDemoPair.sol) quotes 2 mLHT for 1 mUSDC. No live swap was submitted. On **Agents → Approved swap**, choose **Fill testnet DemoSwap addresses** to load these contracts.

| Contract | Address |
|---|---|
| LighthouseDemoPair | `0xF17B736E053581E3E104cEC20c80D5d5c6C93099` |
| mUSDC (6 decimals) | `0x8118DaE718cd039231B18b9EbD086B50312af919` |
| mLHT (18 decimals) | `0xca39c24A1f85202C712312a911429bEa77a4D82A` |
| DemoSwap | `0xc8Ce90aa2ACf131610c18726447c58776cE109ff` |

Sponsor activation and Part 06 boundary evidence remain BLOCKED. See [deployment history](Docs/DEPLOYMENTS.md).

---

## Quick Start

### Prerequisites

- **Node.js `>= 22.15`** (required by `@lighthouse/agent`; root workspace requires `>= 20`)
- **`pnpm@12.26.0`** (pinned in [`package.json`](package.json))
- **Optional — Foundry (`forge`, `cast`)** via WSL2 Ubuntu if you want to run Solidity contract tests

> [!TIP]
> **Windows `pnpm` tip:** If your global `pnpm` is an older version (like v10) and throws an error about `.tools\pnpm\12.26.0`, upgrade globally first:
> ```cmd
> npm install -g pnpm@12.26.0
> ```
> If PowerShell blocks `pnpm.ps1` due to execution policy, use `pnpm.cmd` in PowerShell, use Command Prompt (`cmd`), or run `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

### 1. Install All Workspace & Contract Dependencies

From the repository root:

```powershell
pnpm install --frozen-lockfile
```

This installs dependencies for `@lighthouse/sdk`, `@lighthouse/web`, `@lighthouse/agent`, **and** `@openzeppelin/contracts@5.6.1` for Solidity (no separate `forge install` required).

### 2. Build & Test the SDK

```powershell
pnpm build:sdk
pnpm test:sdk
pnpm --dir agents run build
pnpm --dir agents test
pnpm test:web
pnpm build:web
```

### 3. Launch the Web Dashboard

```powershell
pnpm dev:web
```

Open **`http://localhost:3000`** to explore all 8 database-free pages:
- `/` — Passkey Wallet Onboarding, Sign-In & Metadata Import
- `/dashboard` — Smart Account Overview, Balances & Receive QR
- `/wallet` — `CREATE2` Status, Pure-`bigint` Transfers, EIP-712 Review & Passkey Approval
- `/agents` — Unified `GasKey` Directory, Authorization & Revocation
- `/sponsorship` — Live Atlantic `SponsorRegistry` & Official Pool Monitor
- `/activity` — Transaction History & Independent Fee Payer Attribution
- `/security-lab` — Truthful Evidence Ledger & Boundary Proofs
- `/settings` — Light/Dark Theme, Session Lock, Metadata Export/Import & Disclosed MVP Limits

### 4. Run the Offline Autonomous Agent Demo (No Keys Needed)

```powershell
pnpm run agent demo
```

This runs the deterministic non-AI `SIMULATED` DemoSwap refill check. Each job writes a separate ignored file under `evidence/private/agent/`. Compare the [saved sample](evidence/part11/demo.jsonl). See [agent setup](agents/README.md) for the optional AI mode.

### 5. Run Read-Only Diagnostics Against Pharos Atlantic (Zero Gas / Zero Quota)

```powershell
# Compare the four deployment pins locally, then verify receipts and code via public RPC
pnpm exec node packages/sdk/examples/verify-deployments.mjs
pnpm exec node --use-system-ca packages/sdk/examples/verify-deployments.mjs --rpc

# The following diagnostics can regenerate local reports. Use a fresh checkout.
# Verify chain ID, EIP-7951 precompile (0x100), and SponsorRegistry state
pnpm verify:network

# Inspect official Pharos challenge sponsor vaults live
pnpm gaskey:pool-monitor --json

# Check Part 06 prerequisites without spending any quota
pnpm verify:boundaries --check

# Run the deterministic local boundary dry-run simulation
pnpm verify:boundaries --dry-run
```

### 6. Run Smart Contract Tests (Foundry)

From `contracts/` (using WSL2 on Windows):

```bash
cd contracts
forge test --hardfork osaka -vv
```

> `--hardfork osaka` enables native revm execution of the EIP-7951 `0x100` P-256 precompile during local tests.

### Environment Configuration

Start without secrets. Use [the template](.env.example) to identify configuration names. Preserve existing local files. See [web configuration](web/README.md) for server settings and [agent configuration](agents/README.md) for the isolated signer.

> [!IMPORTANT]
> - **Never commit `.env`** or paste private keys into logs, prompts, or UI bundles.
> - **Never prefix any private key with `NEXT_PUBLIC_`.**
> - **Assigned `A/B/C` challenge keys and concurrency micro-pool slots** must never be used for debugging or warmups—they have no resets and are reserved strictly for explicitly authorized Part 06 verification (`--authorize-live --confirm-quota-plan`).

---

## Security Architecture & Honest Limits

Lighthouse enforces strict cryptographic and protocol boundaries across every layer:

- **Independent Consent Separation:** `LighthouseWallet` manages asset rules (`authorizeGasKey`, `updateGasKey`, `revokeGasKey`); `LighthouseSponsor` + `LighthouseGasKeyRegistry` enforce gas sponsorship separately (`approveGasKeySponsorship`). Neither side can forge or spend the other's commitment.
- **Typed Agent Execution Only:** `executeWithGasKey` strictly validates `msg.sender == grant.agent`, `validAfter <= block.timestamp <= validUntil`, `!revoked`, `maxSpendPerTx`, cumulative lifetime `maxAssetSpend`, exact `allowedToken`, and exact `allowedRecipient` / `allowedAdapter` + `minAmountOut`. Arbitrary calls, general ERC-20 approvals, and `delegatecall` are blocked, adapter allowances are cleared back to `0`, and pre/post token balances are verified under `ReentrancyGuard`.
- **Untrusted `payerData` Protection (5A):** `LighthouseSponsor.willPay(PaymentContext)` authenticates the agent strictly from `msg.sender == ctx.sender` and `tx.origin == ctx.sender`—never from caller-supplied `ctx.payerData`.
- **AI Safety Boundary:** In `@lighthouse/agent`, the AI model (`--ai`) only sees numeric balance reads, quotes, and simulation outputs—never private keys—and deterministic local checks re-run before signing.
- **No Silent Fee Fallback:** `@lighthouse/sdk` requires explicit broadcast authorization (`READ_ONLY` by default), never silently downgrades a `0x53` transaction to a `0x02` tx, and never auto-retries `AMBIGUOUS_SUBMISSION` (`retrySafe: false`).
- **Database-Free Browser Storage:** Browser `localStorage` holds only non-secret public passkey coordinates (`qx`, `qy`), credential IDs, salt, and public activity logs.

### Disclosed MVP Limitations

- **Exposed test admin.** The original deployer credential was disclosed. Treat that signer as compromised. Replace the sponsor admin and verify control before funding. Rotate any shared RPC credentials. Keep the independent owner relayer disabled for public previews.

- **Testnet-Only MVP (No Recovery):** Lost device passkeys cannot be recovered or rotated in this MVP. Exporting wallet metadata backs up public wallet coordinates only—**not** the hardware/OS passkey private key.
- **Conservative Gas Reservation:** Pinned EIP `0x53` (`64682a4369f17d061ebabb3bc8e3eddc4a39bb46`) provides no post-execution gas refund callback, so `LighthouseSponsor` conservatively reserves worst-case `gasLimit * maxFeePerGas`.
- **Relayer Guardrails:** The Next.js owner relayer (`web/lib/server/relayer.ts`) is disabled by default (`RELAYER_ENABLED=false`), validates operations + `eth_call` before broadcasting, and uses per-instance in-memory rate limits (not a durable multi-instance safeguard on serverless hosts).

---

## Verification & Evidence Status

Every claim in this repository uses strict evidence labels: `LOCAL PASS`, `ATLANTIC CONFIRMED`, `SIMULATED`, `BLOCKED`, or `NOT RUN`.

| Component | Status | Verified Results & Notes |
|---|---|---|
| **Smart Contracts** (`contracts/`) | LOCAL PASS + ATLANTIC CONFIRMED | 52/52 Foundry tests passed. Four core contracts and the mock pair deployed. Sponsor funding BLOCKED. |
| **TypeScript SDK & CLI** (`packages/sdk/`) | `LOCAL PASS` + Read-Only `ATLANTIC CONFIRMED` | `37/37` Vitest tests pass; `gaskey:decode` (`LOCAL PASS`) & `gaskey:pool-monitor` (`ATLANTIC CONFIRMED`); live `0x53` broadcast `BLOCKED` |
| **Boundary Verification** (`Part 06`) | `LOCAL PASS` / `SIMULATED` + `--check` `ATLANTIC CONFIRMED` | `verify:boundaries --check` & `--dry-run` pass (`evidence/part06/`); live assigned `A/B/C` execution `BLOCKED` (`0` assigned quota spent) |
| **Web Frontend** (`web/`) | `LOCAL PASS` + Read-Only `ATLANTIC CONFIRMED` | `22/22` Vitest tests, `tsc --noEmit`, `next build`, and Virtual WebAuthn Chrome E2E pass; live owner/agent writes & hosting `BLOCKED` / `NOT RUN` |
| **Autonomous Agent** (`agents/`) | `LOCAL PASS` / `SIMULATED` | 26/26 Vitest tests passed. [Offline example](evidence/part11/demo.jsonl). Live sponsored execution BLOCKED. |

### Deep-Dive Documentation

- [Architecture & Protocol Boundaries](Docs/ARCHITECTURE.md)
- [Security & Acceptance Criteria](Docs/SECURITY.md)
- [Deployments & Verified Network Facts](Docs/DEPLOYMENTS.md)
- [Progress Ledger](Docs/PROGRESS.md)
- [Challenge Rules & Boundary Spec](Docs/CHALLENGE.md)
- [SDK & CLI Reference](packages/sdk/README.md) · [Web App Reference](web/README.md) · [Agent Runner Reference](agents/README.md)
