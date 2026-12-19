# Lighthouse | Build Gasless on Pharos

**Track 3 · Minimal Gasless App or Agent**

Pharos Atlantic testnet · 19 December 2026

**[Watch the demo on YouTube](https://youtu.be/p7HX6DdKjxk)** · [Live transaction evidence](SUBMISSION_PROOF.md) · [Try the wallet](README.md#try-it-yourself) · [Developer toolkit](packages/sdk/README.md) · [Deployed contracts](Docs/DEPLOYMENTS.md)

## What we built

Lighthouse is a passkey wallet for Pharos Atlantic. Once the wallet is active, the owner can send test tokens without holding PHRS for fees when a sponsor covers the payment. The owner can also give an agent a **GasKey** that limits who it can pay, how much it can spend and when access ends.

## How the wallet works

1. **Set up once.** Create a passkey or open an existing wallet. Lighthouse checks whether the wallet is active on Atlantic and shows an activation step if needed.
2. **Choose who sends.** Use **Send** to review a payment yourself, or open **Agents** to set a recipient, spending limit and expiry. Approving an agent requires a passkey.
3. **Check the fee.** For a sponsored action, Lighthouse checks coverage before sending. If the allowance is too low or the sponsor declines the preview, the app stops. The user can refresh the status and try later.
4. **Review or revoke.** Activity shows the result and who paid. The owner can check how much an agent spent and revoke its permission with a passkey.

## What happened on Atlantic

| User action | Confirmed result | Evidence |
| --- | --- | --- |
| Activate the demo wallet | The test deployer paid the one-time setup fee of 0.0019206 PHRS. | [Activation](https://atlantic.pharosscan.xyz/tx/0xfac0f534d3d732cf6e47781b8758807a441d9269ad9b940b71f26ba4dfd09bf8) |
| Send 0.30 mUSDC with a passkey | FaucetSponsor covered the full 0.000451478 PHRS fee. | [Sponsored wallet transfer](https://atlantic.pharosscan.xyz/tx/0xe3423b01e42d5120db7338a6a94ba00a2680f65c78dea45ba7e0edeeeef4699a) |
| Give an agent permission to send up to 0.10 mUSDC to one recipient | The owner approved the limit with a passkey. FaucetSponsor paid for approval. | [Create GasKey](https://atlantic.pharosscan.xyz/tx/0x7ab932b17961d5602f27c816f639a38c8fcd47abbc3a31393b71623103bdcaab) |
| Let the agent send the payment | The recipient received 0.10 mUSDC. The agent paid 0.0003049 PHRS and used its entire allowance. | [Agent payment](https://atlantic.pharosscan.xyz/tx/0x5db86e43de58caced8a076af51921c2effcb024b4b76988a88dc26b04ab6f385) |
| Cancel a separate agent’s permission | Revocation succeeded with zero tokens spent. A read-only replay showed the wallet would reject further use. | [Revoke GasKey](https://atlantic.pharosscan.xyz/tx/0x070819233bf511a10c29e8767614638e70c02fa36cb263f8f8a072c90024b715) |
| Request coverage in the challenge sample app with zero allowance | The request failed. The sender still paid the network fee. | [Rejected request](https://atlantic.pharosscan.xyz/tx/0x7403d95d9454d1f3d6bd85a7bf2141c739112649d8fcda602c7913c50de52e10) |

The wallet paid **0 PHRS** for both transfers. The owner sent the first payment in the browser. A separate agent program sent the second payment using its own fee balance.

## How to review in a few minutes

1. **Open the agent payment receipt** above. Find the token transfer from the wallet ending in `C887` to the recipient ending in `4E27`. The agent ending in `4Bad` submitted it.
2. **Inspect the spending limit.** Follow the [read-only wallet guide](README.md#try-it-yourself). Select **Watch an address**, then look up the completed GasKey under **Agents**. The record shows one execution and 100000 of 100000 units spent. That equals 0.10 test USDC.
3. **Compare who paid.** Open the [sponsor results](SUBMISSION_PROOF.md#public-sponsor-checks). Two sponsors covered the same sample action. A third declined it. The linked receipts show why naming a sponsor alone cannot establish payment.
4. **Repeat the checks** using the [read-only commands](SUBMISSION_PROOF.md#repeat-the-checks). No private key, deposit or new transaction is needed.

The [offline demo](evidence/part11/demo.jsonl) simulates a token swap. The confirmed live example above is a transfer.

## Challenge coverage

[Wallet evidence](SUBMISSION_PROOF.md#wallet-activation-and-sponsored-transfer) includes the live activation and sponsored transfer. We tested the low-allowance stop locally. Sponsored activation and running a live sponsor allowance down to zero during a session remain unverified. The agent exhausted its token spending limit, which is separate from a sponsor’s fee allowance.


We used the independent test route suggested by the organizer. **No Account B was assigned to us.** We have no Account B control transaction or assigned-account test results. Acceptance of the independent evidence in place of those requirements remains unconfirmed. The [proof report](SUBMISSION_PROOF.md) separates confirmed payments, read-only checks and simulations.

## Submission form text

**Project** — Lighthouse — Passkey Wallet and GasKey Agents

**Repository** — [bytes1/lighthouse](https://github.com/bytes1/lighthouse)

**What did you build?**

> Lighthouse is a passkey wallet that lets people send tokens and give an agent limited spending permission. On Pharos Atlantic, FaucetSponsor covered a 0.30 test USDC payment and the setup of a GasKey. The agent then paid its own network fee to send 0.10 test USDC to the approved recipient, using the full spending limit.

**On-chain proof**

> We followed the organizer’s independent verification route. No Account B was assigned, so we have no Account B control transaction. The report includes a sponsored wallet transfer, two sponsored sample transactions, a zero-allowance rejection, GasKey creation and revocation, and a completed agent payment with a fee breakdown.
>
> [Open SUBMISSION_PROOF.md](https://github.com/bytes1/lighthouse/blob/main/SUBMISSION_PROOF.md)
