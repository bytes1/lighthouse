# Architecture and protocol boundaries

## Product decision
Lighthouse is the wallet and project; GasKey is its delegated agent authorization feature. Human: one WebAuthn ES256/P-256 master passkey. Agent: one secp256k1 EOA key per agent, called a GasKey. The GasKey is not an NFT or a second gas key; it identifies one record with separate asset and gas authorization. User's passkey may authorize a proposed combined grant once. The sponsor independently opts in to its part. Revocation of the common grant disables both prospective permissions, subject to finality and native policy semantics.

```mermaid
flowchart TD
 H[Human WebAuthn passkey] --> R[Bounded owner relayer]
 A[Agent secp256k1 signer] --> S[Native 0x53 transaction adapter]
 R --> T[Pharos outer transaction]
 S --> T
 T --> P[Activated native sponsor / willPay]
 T --> W[Passkey smart wallet]
 P --> G[Grant registry and gas accounting]
 W --> G
 W --> D[Typed application adapter / token]
```

The diagram is logical; protocol ordering is to be verified. The agent remains the outer sender, the wallet is the caller of downstream applications. The owner relayer submits signed operations and pays fees unless it has an approved sponsor. Factory deployment may also use a bounded funded relayer. No bundler, EntryPoint or paymaster needed for this design.

## Suggested repository layout (create progressively)
```
contracts/{src,script,test}/
  src/{LighthouseWallet.sol,LighthouseWalletFactory.sol,WebAuthnVerifier.sol,LighthouseGasKeyRegistry.sol,LighthouseSponsor.sol}
  src/demo/{MockUSDC.sol,DemoSwap.sol}
packages/sdk/{src,test}/
web/{app,components,hooks,lib}/
  app/{wallet,agents,sponsorship,activity,playground,settings,api}/
  lib/{chain,relayer}/
agents/trading-agent/
scripts/
evidence/receipts/
docs/
```

## Wallet and grant model
The following names are **proposed application interfaces**, not native Pharos APIs. Adapt after Part 01.
- `executeWithPasskey(operation, proof)`: sign exact wallet operation, chain, nonce, validity, payload and applicable fee/relayer constraints. Consume nonce atomically; no relayer privileges.
- `authorizeGasKey(config, proof)`: owner authorizes the exact combined grant. Register only with a separate sponsor-controlled approval or previously authorized funding allocation. No grant self-approval of third-party funds.
- `executeWithGasKey(operation)`: identify agent by `msg.sender` and match an active grant; validate typed action, spend and recipient before external interaction. No arbitrary calls, approvals or delegatecall for agents.
- `revokeGasKey(grantId, proof)`: permanent revocation; new grants use new IDs/epochs, not counter resets. A sponsor can separately disable its funding without giving itself wallet rights.

Suggested immutable grant fields: wallet, agent, sponsor, nonce/epoch, asset token, asset limit in smallest units, permission commitment or typed permission fields, gas budget in native smallest units, per-transaction gas ceiling, transaction quota, validAfter, validUntil. Separate mutable state for asset usage, sponsor reservations/consumption and revocation. Bind sponsor scope and grant identifier to the effective native transaction context. If `willPay` cannot see target or grant ID, enforce a single active sponsor grant per sender or another demonstrated safe disambiguation scheme. Do not pretend the policy can inspect nested wallet calls.

## Sponsor funding
MVP prioritizes one authorized testnet sponsor. Platform-funded and self-funded budgets are supported only when the chain's registration and funding mechanisms make them real. A normal payable contract is not automatically a native sponsor. Track committed vs available resources; reserve isolated A/B budgets. If no custom activation, use permitted official sponsor for its supported operations and local policy simulation separately. No automatic sender-paid fallback. If denial triggers fallback by protocol, SDK preflight cannot guarantee prevention; communicate this and account for race conditions.

## Data and keys
Database-free MVP: on-chain state and public receipt evidence are canonical; browser stores only non-sensitive public credential identifiers/preferences; use local agent runtime logs and chain reads. No mandatory server sessions or database; if needed use short-lived signed challenge tokens with origin binding and on-chain nonce checks. Stateless tokens alone do not provide atomic one-time consumption. NeonDB is optional only with explicit approval. On-chain data is authoritative. Private keys are never stored in plaintext DB or exposed to browser bundles / logs. Test agent signs locally or in a restricted runtime using injected secret. AI sees typed tools and public state, not signer. WebAuthn private key remains authenticator-managed. No recovery in MVP unless explicitly implemented; warn users about lost passkeys and testnet-only scope.

## SDK
`getPermissions`, `preflight`, `execute`, `getReceipt`, `getSponsorStatus`, `getActualPayer` (only if supported by evidence). Native serialization comes from pinned official starter; use bigint for units. Preflight is advisory. Distinguish RPC rejection, pending, on-chain revert, sponsored success, sender-paid execution and unknown fee attribution. Never infer payer solely from receipt success.

## Evidence gate
Part 06 completes required 5A/5B and B control before Part 07 UI. Part 10 Security Lab consumes preserved public reports; it never replays assigned tests. 5C is optional.
