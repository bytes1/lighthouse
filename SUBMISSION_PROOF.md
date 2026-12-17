# Lighthouse GasKey SDK — Atlantic verification

**Track 2 · ATLANTIC CONFIRMED · 17 December 2026**

Lighthouse checks agent permissions separately from gas sponsorship. Its SDK constructed and signed three native type `0x53` transactions on chain 688689 using the independent verification route the organizer supplied to Lighthouse. Each called `ReferenceApp.run(1)` at `0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983` from `0xc176c1c6cdf68c852a8b4b80ddbcb9aaccf44e27`. All sent zero value with empty payer data, a 100,000 gas limit, 10 gwei fee cap and zero priority fee cap.

| Nonce | Transaction | Block | Status | Gas used | Fee paid by | Fee in wei |
|---|---|---:|---|---:|---|---:|
| 16 | [FaucetSponsor](https://atlantic.pharosscan.xyz/tx/0x0b91eb9afe97c68bf62adf90235e47a2bc99fc35275031276ca2980120e11b04) | 34844314 | Success | 59,255 | FaucetSponsor | 59,255,000,000,000 |
| 17 | [TargetedSponsor](https://atlantic.pharosscan.xyz/tx/0xfa63a5422c2d4bd992db9a2be48c5428d26e16885b10a85ebc2ffecc24de7395) | 34844356 | Success | 36,575 | TargetedSponsor | 36,575,000,000,000 |
| 18 | [ChallengeSponsor](https://atlantic.pharosscan.xyz/tx/0x7403d95d9454d1f3d6bd85a7bf2141c739112649d8fcda602c7913c50de52e10) | 34844403 | Expected rejection | 28,612 | Sender | 28,612,000,000,000 |

## Boundary 1 — zero budget and sender liability

The [preflight for nonce 18](evidence/part06/step2-intent-18.json) returned decision 9 (InsufficientBudget) and willPay returned false. The [receipt](evidence/part06/step2-receipt-18.json) has status 0x0 and no policy logs. The named payer field still contains ChallengeSponsor. The sender lost exactly gas used times the effective price of 1 gwei. ChallengeSponsor's locked balance stayed constant and the user's budget stayed zero across blocks 34844402 and 34844403.

The same calldata succeeded under [FaucetSponsor](evidence/part06/step2-receipt-16.json) and [TargetedSponsor](evidence/part06/step2-receipt-17.json). Each emitted its approval event. Sender balances stayed flat and each registry balance fell by exactly the corresponding fee. The faucet allowance decreased by 100,000,000,000,000 wei. The observed allowance change and actual fee are distinct. Attribution uses the envelope, policy events, receipt and adjacent block snapshots together. Block deltas alone can include unrelated transactions.

## Boundary 2 — LighthouseSponsor call restrictions

[Read-only Atlantic evidence at block 34843461](evidence/part06/step2-preview-34843461.json) records the exact inputs to preflightWillPay. ReferenceApp has code but run(1) fails the wallet calldata length check (INVALID_CALLDATA_LEN). A no-code recipient fails INVALID_TARGET and an empty list fails INVALID_CALL_COUNT. These are policy previews. No live LighthouseSponsor payment, assigned B control, A/B/C quota exercise or concurrency run is claimed.

## Reproduce without sending transactions

With pnpm dependencies installed, run from the repository root using Node 25.2.1. Historical state requires an RPC retaining the listed blocks.

```sh
pnpm build:sdk
pnpm test:sdk
pnpm verify:step2
node packages/sdk/scripts/step2-receipt.mjs --inspect 16
node packages/sdk/scripts/step2-receipt.mjs --inspect 17
node packages/sdk/scripts/step2-receipt.mjs --inspect 18
```

The preview uses current state. The inspect commands compare mined records against saved evidence. Use Node's --use-system-ca option if required by local certificate trust. SDK tests passed 41/41. From contracts in WSL, `forge test --offline --hardfork osaka` passed 52/52. [Pinned starter reference](https://github.com/code-tsao/pharos-sponsored-tx-challenge-starter-kit/tree/9e5d8d65ab04525ca082cc3f1d99bc3fba689e9d) supplies the decision codes and policy event topics.
