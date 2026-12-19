# Lighthouse | Transaction evidence

**Track 3 · Minimal Gasless App or Agent · Pharos Atlantic testnet · Network 688689**

**[Watch the demo on YouTube](https://youtu.be/p7HX6DdKjxk)**

## Organizer guidance and Account B

**Code Cao recommended testing the challenge’s ReferenceApp with public sponsors on Pharos Atlantic.** He explained why Lighthouse could not be added to the TargetedSponsor allowlist.

- **The request deadline had passed.** The [Step 2 schedule](https://gist.github.com/code-tsao/92d422995552b995c03150009f3c9249) closed requests for allowlisting, Track 1 funding and BYO grants on 16 December at 23:59 UTC+8.
- **The public pool requires strict limits.** TargetedSponsor covers every caller to an approved contract without a per-wallet quota. Each contract must limit how often it can be used and enforce daily caps. Lighthouse allows unlimited wallet creation through `createWallet`, and `executeWithPasskey` can call many different contracts.

**Following his guidance, we included [three live Atlantic receipts](#public-sponsor-checks) for ReferenceApp.** FaucetSponsor and TargetedSponsor each covered a transaction. ChallengeSponsor rejected the third request because the sender had no allowance. We also included the [Foundry test results](#repeat-the-checks) (52 of 52 passed) and [read-only checks of LighthouseSponsor’s limits](#custom-sponsor-checks).

> **No Account B was assigned to us.** We used an independent test wallet and have no Account B control receipt. We did not run the assigned identity, fee or concurrency tests. Code Cao has not confirmed whether this evidence can replace the Account B requirements.

## Lighthouse results

Receipts checked on 19 December 2026

[Submission overview](SUBMISSION.md) · [Wallet payment](#wallet-activation-and-sponsored-transfer) · [Agent payment](#live-agent-payment) · [Revocation](#revoking-a-separate-gaskey) · [Sponsor results](#public-sponsor-checks) · [Verification commands](#repeat-the-checks)

**Live results** · The owner sent 0.30 mUSDC using a passkey. An agent later sent 0.10 mUSDC under a separate spending limit. The wallet paid **0 PHRS** in network fees for both payments.

## Wallet activation and sponsored transfer

**ATLANTIC CONFIRMED** · [Demo wallet](https://atlantic.pharosscan.xyz/address/0x48e53cAa70C94Ab4AeC6C091589F90F207dAC887)

| Step and receipt | Block | Fee payer | Fee in test PHRS |
| --- | ---: | --- | ---: |
| [Activate the wallet](https://atlantic.pharosscan.xyz/tx/0xfac0f534d3d732cf6e47781b8758807a441d9269ad9b940b71f26ba4dfd09bf8) | 34785805 | Test deployer | 0.0019206 |
| [Send 0.30 mUSDC with a passkey](https://atlantic.pharosscan.xyz/tx/0xe3423b01e42d5120db7338a6a94ba00a2680f65c78dea45ba7e0edeeeef4699a) | 34868694 | FaucetSponsor | 0.000451478 |

The token record shows 300,000 units moved from the wallet ending in C887 to the recipient ending in 4E27. The sponsored transaction (`0x53`) recorded FaucetSponsor’s approval. The submitting account’s PHRS balance stayed unchanged between blocks 34868693 and 34868694.

**When coverage runs out** · [Local tests](web/test/faucet.test.ts) check that the wallet stops before sending when the sponsor declines or funds are insufficient. The [zero-allowance rejection](#public-sponsor-checks) below used the challenge sample app. Sponsored wallet activation and live exhaustion of a sponsor allowance during a wallet session remain unverified.

## Live agent payment

**ATLANTIC CONFIRMED** · 18 December 2026

The owner allowed transfers of test USDC to one recipient, with a limit of 0.10 mUSDC per payment and 0.10 mUSDC in total. One payment consumed the entire limit before the permission expired at 18:05 UTC on 18 December.

| Step and transaction receipt | Block | Who paid the fee | Fee in test PHRS |
| --- | ---: | --- | ---: |
| [Fund the agent with 0.003 PHRS](https://atlantic.pharosscan.xyz/tx/0x259592de0f7e920aa5c7121083cd7a14a7bafe65a6723bbc0cef3fa71bedb10e) | 34965146 | Test account ending in 4E27 | 0.000042 |
| [Approve the GasKey with a passkey](https://atlantic.pharosscan.xyz/tx/0x7ab932b17961d5602f27c816f639a38c8fcd47abbc3a31393b71623103bdcaab) | 34965310 | FaucetSponsor | 0.000876406 |
| [Send 0.10 mUSDC through the agent](https://atlantic.pharosscan.xyz/tx/0x5db86e43de58caced8a076af51921c2effcb024b4b76988a88dc26b04ab6f385) | 34965359 | Agent | 0.0003049 |

### Where the tokens went

We compared the balances at the block before the transfer and the block containing it. The [test USDC contract](https://atlantic.pharosscan.xyz/address/0x8118DaE718cd039231B18b9EbD086B50312af919) recorded a transfer of 100,000 units. One mUSDC equals 1,000,000 units.

| Account | Before · 34965358 | After · 34965359 | Change |
| --- | ---: | ---: | ---: |
| [Owner’s wallet](https://atlantic.pharosscan.xyz/address/0x48e53cAa70C94Ab4AeC6C091589F90F207dAC887) | 0.70 mUSDC | 0.60 mUSDC | −0.10 mUSDC |
| [Approved recipient](https://atlantic.pharosscan.xyz/address/0xC176c1c6cDf68C852A8b4B80DDBcB9AacCf44E27) | 99.30 mUSDC | 99.40 mUSDC | +0.10 mUSDC |
| [Agent](https://atlantic.pharosscan.xyz/address/0x07Ef3b9f6C3a33Fb0A1e3BcA21990F87A9964Bad) | 0.003 PHRS | 0.0026951 PHRS | −0.0003049 PHRS |

The agent’s fee matches the receipt exactly. It used 152,450 gas units at 0.000000002 PHRS each. The [GasKey registry](https://atlantic.pharosscan.xyz/address/0xb3A7ab7be5116737b05B7682aCaC62e7D54B1477) showed **one execution and zero remaining spend**. This grant reached its limit. The revocation below belongs to a different grant.

Use this GasKey ID in the [read-only wallet walkthrough](README.md#try-it-yourself).

```text
0xaf6342d71148b85d6d4df4c652e20874590b4348e4cd4d3d8e4df79377e8592b
```

## Revoking a separate GasKey

**ATLANTIC CONFIRMED** · 18 December 2026

The same owner granted and then revoked a different agent’s permission. This test used agent [0x19EF…1a29](https://atlantic.pharosscan.xyz/address/0x19EFd07ebACB809B76f23790cE19C76d7a1e1a29). It spent zero tokens.

| Transaction receipt | Block | Fee paid by FaucetSponsor |
| --- | ---: | ---: |
| [Create permission](https://atlantic.pharosscan.xyz/tx/0xb789c47f026baeeeec6052c0b90cc45ed75886684271d2e0cef1e4fd8a48e263) | 34964495 | 0.0009099 PHRS |
| [Revoke permission](https://atlantic.pharosscan.xyz/tx/0x070819233bf511a10c29e8767614638e70c02fa36cb263f8f8a072c90024b715) | 34964787 | 0.000411728 PHRS |

**Unconfirmed attempt.** The first agent’s [transfer attempt](https://atlantic.pharosscan.xyz/tx/0x84165f125daac9d7757b68c898e8996b1652055b747a6ea98893d3ff5753ecc3) passed its deadline without a receipt. The follow-up check at block 35053361 still found no receipt. We exclude it from confirmed payments and fees.

**SIMULATED.** We checked the same payment against historical wallet records. It was allowed at block 34964786 and rejected with `InactiveGasKey()` at block 34964787. This check used `eth_call` and sent no second transaction. [Test record](Docs/PROGRESS.md#brave-gaskey-live-test--2026-12-18)

Revoked GasKey ID

```text
0xf2819d440e3dcb9f7520667c986408d2fd7c93a18292fd3a41bec72a591ff646
```

### How we verified the fees

Both GasKey creations and the revocation used Pharos sponsored transactions (`0x53`). Each receipt contained FaucetSponsor’s approval, and the submitting account’s PHRS balance stayed unchanged across the relevant block. The successful agent transfer used an ordinary agent-paid transaction (`0x02`). We checked the fee against the agent’s balance change.

## Public sponsor checks

**ATLANTIC CONFIRMED** · 17 December 2026

The Lighthouse toolkit sent the same request, `ReferenceApp.run(1)`, through three public sponsor policies. These checks used the [challenge sample app](https://atlantic.pharosscan.xyz/address/0x8C8bd92385A2945b1C9Dc3e6E33b4b24E09c0983) and the [independent test sender](https://atlantic.pharosscan.xyz/address/0xc176c1c6cdf68c852a8b4b80ddbcb9aaccf44e27). TargetedSponsor covered the sample app only.

Each transaction used type `0x53`, zero value, empty payer data, a 100,000 gas limit, a 10 gwei fee cap and no priority fee. The nonce is the sender’s transaction number. One PHRS equals 10¹⁸ wei.

| Nonce | Transaction | Block | Status | Gas used | Fee paid by | Fee in wei |
|---|---|---:|---|---:|---|---:|
| 16 | [FaucetSponsor](https://atlantic.pharosscan.xyz/tx/0x0b91eb9afe97c68bf62adf90235e47a2bc99fc35275031276ca2980120e11b04) | 34844314 | Success | 59,255 | FaucetSponsor | 59,255,000,000,000 |
| 17 | [TargetedSponsor](https://atlantic.pharosscan.xyz/tx/0xfa63a5422c2d4bd992db9a2be48c5428d26e16885b10a85ebc2ffecc24de7395) | 34844356 | Success | 36,575 | TargetedSponsor | 36,575,000,000,000 |
| 18 | [ChallengeSponsor](https://atlantic.pharosscan.xyz/tx/0x7403d95d9454d1f3d6bd85a7bf2141c739112649d8fcda602c7913c50de52e10) | 34844403 | Expected rejection | 28,612 | Sender | 28,612,000,000,000 |

**When coverage was approved**, [FaucetSponsor](evidence/part06/step2-receipt-16.json) and [TargetedSponsor](evidence/part06/step2-receipt-17.json) each recorded approval. The sender’s balance stayed unchanged. Each sponsor’s locked balance fell by the fee shown above. The faucet allowance fell by 100,000,000,000,000 wei, more than the actual fee. An allowance change alone cannot tell us the cost.

**When the allowance was zero**, the [advance check](evidence/part06/step2-intent-18.json) returned `InsufficientBudget`. The [confirmed rejection](evidence/part06/step2-receipt-18.json) still named ChallengeSponsor, but it recorded no approval. Across blocks 34844402 and 34844403, the sponsor’s locked balance stayed unchanged and the sender lost exactly 0.000028612 PHRS. A rejected request can still cost the sender money.

## Custom sponsor checks

**Read-only checks on Atlantic** · The [starting balances, allowances and policy results](evidence/part06/step2-preview-34843461.json) at block 34843461 show three cases where LighthouseSponsor declined a request.

| Input | Reason |
| --- | --- |
| The sample app’s `run(1)` call | The request lacked the expected wallet instructions (`INVALID_CALLDATA_LEN`). |
| An address with no contract | The target could not run the requested action (`INVALID_TARGET`). |
| An empty action list | There was nothing to approve (`INVALID_CALL_COUNT`). |

These previews produced no payment receipts. We have no confirmed payment from LighthouseSponsor. See the [local test report](evidence/part04-local-boundary-report.json) for separate contract checks.

## Repeat the checks

Use a fresh checkout with Node.js 25.2.1 and pnpm 12.26.0. Run from the repository root. No signing key or new payment is required.

```sh
pnpm install --frozen-lockfile
pnpm build:sdk
pnpm test:sdk
pnpm verify:step2
node --use-system-ca packages/sdk/scripts/step2-receipt.mjs --inspect 16
node --use-system-ca packages/sdk/scripts/step2-receipt.mjs --inspect 17
node --use-system-ca packages/sdk/scripts/step2-receipt.mjs --inspect 18
```

The preview checks current conditions, which can change. The three inspection commands compare historical records with the saved public sponsor receipts. All three returned `verified: true` on 19 December, including the expected rejection. If the network cannot return historical balances, retry the read-only check or inspect the linked records.

For the separate GasKey payments, use the explorer links above and compare the wallet’s spending record using the two GasKey IDs. The numbered inspection commands cover only the sample app.

Recorded local results include 41 passing developer toolkit tests, 41 passing web tests and 52 passing wallet and contract tests. [Test history](Docs/PROGRESS.md)

[Automated test instructions](README.md#run-the-automated-tests) · [Contract deployments](Docs/DEPLOYMENTS.md) · [Challenge starter version](https://github.com/code-tsao/pharos-sponsored-tx-challenge-starter-kit/tree/9e5d8d65ab04525ca082cc3f1d99bc3fba689e9d)
