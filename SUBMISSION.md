# Lighthouse | Build Gasless on Pharos

**Track 2 · Preflight Guard / Monitor (SDK or CLI)**

Pharos Atlantic testnet · 19 December 2026

[Live transaction evidence](SUBMISSION_PROOF.md) · [Try the wallet](README.md#try-it-yourself) · [Developer toolkit](packages/sdk/README.md) · [Deployed contracts](Docs/DEPLOYMENTS.md)

## What we built

Lighthouse helps developers check two things before a payment goes out. **Can this program spend the user’s tokens? Who will pay the network fee?** The wallet owner sets the spending rules. The sponsor decides whether to cover the fee. After the payment, Lighthouse checks the receipt and balance changes to show who actually paid.

The toolkit works independently of the wallet interface. Developers can [check a proposed payment](packages/sdk/src/preflight.ts), [monitor sponsor funds](scripts/gaskey-cli.mjs) and [verify a past transaction](packages/sdk/scripts/step2-receipt.mjs).

## What happened on Atlantic

| User action | Confirmed result | Evidence |
| --- | --- | --- |
| Give an agent permission to send up to 0.10 mUSDC to one recipient | The owner approved the limit with a passkey. FaucetSponsor paid for approval. | [Create GasKey](https://atlantic.pharosscan.xyz/tx/0x7ab932b17961d5602f27c816f639a38c8fcd47abbc3a31393b71623103bdcaab) |
| Let the agent send the payment | The recipient received 0.10 mUSDC. The agent paid 0.0003049 PHRS and used its entire allowance. | [Agent payment](https://atlantic.pharosscan.xyz/tx/0x5db86e43de58caced8a076af51921c2effcb024b4b76988a88dc26b04ab6f385) |
| Cancel a separate agent’s permission | Revocation succeeded with zero tokens spent. A read-only replay showed the wallet would reject further use. | [Revoke GasKey](https://atlantic.pharosscan.xyz/tx/0x070819233bf511a10c29e8767614638e70c02fa36cb263f8f8a072c90024b715) |
| Request coverage with no sponsor allowance | The request failed. The sender still paid the network fee. | [Rejected request](https://atlantic.pharosscan.xyz/tx/0x7403d95d9454d1f3d6bd85a7bf2141c739112649d8fcda602c7913c50de52e10) |

The wallet owner paid **0 PHRS** for the approval and payment. The agent used its own test funds for the payment. The two actions have different fee payers.

## How to review in a few minutes

1. **Open the payment receipt** above. Find the token transfer from the wallet ending in `C887` to the recipient ending in `4E27`. The agent ending in `4Bad` submitted it.
2. **Inspect the spending limit.** Follow the [read-only wallet guide](README.md#try-it-yourself). Select **Watch an address**, then look up the completed GasKey under **Agents**. The record shows one execution and 100000 of 100000 units spent. That equals 0.10 test USDC.
3. **Compare who paid.** Open the [sponsor results](SUBMISSION_PROOF.md#public-sponsor-checks). Two sponsors covered the same sample action. A third declined it. The linked receipts show why naming a sponsor alone cannot establish payment.
4. **Repeat the checks** using the [read-only commands](SUBMISSION_PROOF.md#repeat-the-checks). No private key, deposit or new transaction is needed.

The [offline demo](evidence/part11/demo.jsonl) simulates a token swap. The confirmed live example above is a transfer.

## Challenge coverage

We used the independent test route suggested by the organizer. **No Account B was assigned to us.** We have no Account B control transaction or assigned-account test results. Acceptance of the independent evidence in place of those requirements remains unconfirmed. The [proof report](SUBMISSION_PROOF.md) separates confirmed payments, read-only checks and simulations.

## Submission form text

**Project** — Lighthouse GasKey SDK

**Repository** — [bytes1/lighthouse](https://github.com/bytes1/lighthouse)

**What did you build?**

> Lighthouse lets developers check whether an agent has permission to send a payment and whether a sponsor will cover the network fee. On Pharos Atlantic, a wallet owner approved a 0.10 test USDC limit with a passkey, and the agent sent the payment without a second signature from the owner. Our toolkit verified that the sponsor paid for approval and the agent paid for the transfer.

**On-chain proof**

> We followed the organizer’s independent verification route. No Account B was assigned, so we have no Account B control transaction. The report includes two sponsored sample transactions, a zero-allowance rejection, GasKey creation and revocation, and a completed agent payment with a fee breakdown.
>
> [Open SUBMISSION_PROOF.md](https://github.com/bytes1/lighthouse/blob/main/SUBMISSION_PROOF.md)
