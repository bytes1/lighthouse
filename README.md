<div align="center">
  <img src="web/public/lighthouse-mark.svg" width="72" height="72" alt="" />
  <h1>Lighthouse</h1>
  <p><strong>Secure your assets. Empower your agents.</strong></p>
  <p>A passkey wallet for sponsored payments and limited agent access on Pharos Atlantic.</p>
  <p><strong><a href="https://youtu.be/p7HX6DdKjxk">Watch the demo on YouTube</a></strong> · <a href="#see-a-real-transfer">See a real transfer</a> · <a href="#try-it-yourself">Try it yourself</a> · <a href="#check-the-results">Check the results</a></p>
</div>

Lighthouse lets you send test tokens with your fingerprint, face or device PIN. You can also give a program permission to pay one recipient, set a spending limit and cancel access later.

[Build Gasless on Pharos · Track 3 · Minimal Gasless App or Agent](SUBMISSION.md)

Imagine you want a program to send **0.10 mUSDC** to one address. You approve the recipient, spending limit and expiry with your device’s passkey. Lighthouse calls this permission a **GasKey**. The program, called an **agent**, can make the payment without asking you to sign again. You can revoke access at any time.

The wallet checks who can receive a payment and how much the agent can spend. A separate service, called a **sponsor**, decides whether to cover the network fee. Developers can use the [Lighthouse toolkit](packages/sdk/README.md) to check both decisions before sending and verify who actually paid afterward.

## See a real transfer

The demo wallet started with a [one-time activation](https://atlantic.pharosscan.xyz/tx/0xfac0f534d3d732cf6e47781b8758807a441d9269ad9b940b71f26ba4dfd09bf8) paid for by the test deployer. After activation, the owner [sent 0.30 mUSDC](https://atlantic.pharosscan.xyz/tx/0xe3423b01e42d5120db7338a6a94ba00a2680f65c78dea45ba7e0edeeeef4699a) with a passkey. FaucetSponsor paid the full network fee. The owner needed only the test tokens they wanted to send.

### Let an agent make the next payment

We tested this with [a passkey wallet on Atlantic](https://atlantic.pharosscan.xyz/address/0x48e53cAa70C94Ab4AeC6C091589F90F207dAC887). The owner allowed one recipient and set a total limit of 0.10 mUSDC. Here’s what happened.

| Step | What happened | Who paid the network fee |
| --- | --- | --- |
| [Owner approved the GasKey](https://atlantic.pharosscan.xyz/tx/0x7ab932b17961d5602f27c816f639a38c8fcd47abbc3a31393b71623103bdcaab) | The owner used a passkey. No tokens moved. | FaucetSponsor paid 0.000876406 PHRS. |
| [Agent sent the payment](https://atlantic.pharosscan.xyz/tx/0x5db86e43de58caced8a076af51921c2effcb024b4b76988a88dc26b04ab6f385) | The recipient received 0.10 mUSDC. The agent used its entire allowance. | The agent paid 0.0003049 PHRS from its [test funds](https://atlantic.pharosscan.xyz/tx/0x259592de0f7e920aa5c7121083cd7a14a7bafe65a6723bbc0cef3fa71bedb10e). |

**The wallet balance went from 0.70 to 0.60 mUSDC. The wallet paid 0 PHRS in fees.** The owner approved the spending limit in the browser. The agent then made the transfer on its own.

### What if the owner changes their mind?

In a separate test, the owner [created a GasKey](https://atlantic.pharosscan.xyz/tx/0xb789c47f026baeeeec6052c0b90cc45ed75886684271d2e0cef1e4fd8a48e263) and [revoked it](https://atlantic.pharosscan.xyz/tx/0x070819233bf511a10c29e8767614638e70c02fa36cb263f8f8a072c90024b715). The agent’s attempted payment never confirmed. No tokens moved.

We simulated the same payment using the network’s records immediately before and after revocation. The wallet allowed it before revocation and refused it afterward. [See the test record](Docs/PROGRESS.md#brave-gaskey-live-test--2026-12-18).

### When fee coverage runs out

Before a sponsored payment, Lighthouse checks the available allowance. If coverage is unavailable, the wallet stops and lets you refresh the status. It will never retry automatically using your funds. A request that reaches the network can still incur a fee if the sponsor declines it there.

## Try it yourself

You can explore the demo without a private key, a funded account or an `.env` file. Use Node.js 25.2.1 and pnpm 12.26.0 to match the tested setup.

```sh
git clone https://github.com/bytes1/lighthouse.git
cd lighthouse
pnpm install --frozen-lockfile
pnpm build:sdk
pnpm --dir web run dev:readonly
```

1. Open [localhost:3000](http://localhost:3000) and choose **Watch an address**.
2. Paste the demo wallet address below and select **View balance**.
3. Choose **Agents**. Under **Check or revoke access**, paste the GasKey ID below and select the search button.
4. Look for **1** under **Asset executions** and **100000 / 100000** under **Assets spent / cap**. That means the agent spent the full 0.10 mUSDC. The permission may now show **Expired**.

**Demo wallet**

```text
0x48e53cAa70C94Ab4AeC6C091589F90F207dAC887
```

**GasKey ID for the completed payment**

```text
0xaf6342d71148b85d6d4df4c652e20874590b4348e4cd4d3d8e4df79377e8592b
```

**Activity** shows recent agent actions and transactions saved in your browser. Older payments may fall outside the first page. Use **Load older agent activity** or follow the direct links above.

This preview can read the network but cannot send payments. To try the agent logic offline, run the following command from the repository root in another terminal.

```sh
pnpm run agent demo
```

The offline demo simulates swapping test tokens when a balance is low. Look for `SIMULATED` and `"broadcast":false` in the [sample output](evidence/part11/demo.jsonl).

## Check the results

### Who pays when a sponsor says no?

We used the same action in the challenge’s sample app, ReferenceApp, with three different sponsors. Each link opens a confirmed Atlantic transaction.

| Sponsor | Result | Fee payer |
| --- | --- | --- |
| [FaucetSponsor](https://atlantic.pharosscan.xyz/tx/0x0b91eb9afe97c68bf62adf90235e47a2bc99fc35275031276ca2980120e11b04) | Accepted | FaucetSponsor |
| [TargetedSponsor](https://atlantic.pharosscan.xyz/tx/0xfa63a5422c2d4bd992db9a2be48c5428d26e16885b10a85ebc2ffecc24de7395) | Accepted for ReferenceApp | TargetedSponsor |
| [ChallengeSponsor](https://atlantic.pharosscan.xyz/tx/0x7403d95d9454d1f3d6bd85a7bf2141c739112649d8fcda602c7913c50de52e10) | Rejected because the sender had no allowance | The sender paid 0.000028612 PHRS. |

The rejected transaction still cost the sender a fee. That’s why Lighthouse checks the receipt, the sponsor’s approval and the balance changes before saying a fee was covered.

[Read the verification report](SUBMISSION_PROOF.md) · [View starting balances and allowances](evidence/part06/step2-preview-34843461.json) · [Browse the saved receipts](evidence/part06/)

**Challenge scope.** We followed the organizer’s suggested independent test route. We did not receive an assigned Account B, so there is no Account B control transaction. The public sponsor tests above are independent results. We also tested our own LighthouseSponsor rules locally and through read-only checks on Atlantic. We have no confirmed payment from that custom sponsor.

### Repeat the checks without sending transactions

From the repository root, after installing dependencies and building the developer toolkit, run these commands. The first checks what sponsors would allow today. The other three compare the saved transactions with historical network records.

```sh
pnpm verify:step2
node --use-system-ca packages/sdk/scripts/step2-receipt.mjs --inspect 16
node --use-system-ca packages/sdk/scripts/step2-receipt.mjs --inspect 17
node --use-system-ca packages/sdk/scripts/step2-receipt.mjs --inspect 18
```

If a network lookup times out, retry that read-only check or open the saved receipts above. Current allowances can change. The preview lists any reasons a new request would be blocked. Each historical check needs access to the original blocks. Look for `verified: true`, including for the expected rejection in check 18.

### Run the automated tests

```sh
pnpm test:sdk
pnpm test:web
pnpm --dir agents test
```

For the wallet and spending rules, install Foundry and run the following from the repository root. On Windows, use Ubuntu in WSL for this step.

```sh
cd contracts
forge test --hardfork osaka
```

## Explore the code

| If you want to… | Start here |
| --- | --- |
| Check fee coverage or verify payments in your own app | [Developer toolkit and command guide](packages/sdk/README.md) |
| Explore passkey sign-in, balances and activity | [Wallet interface](web/) |
| Understand how the wallet enforces spending limits | [Wallet and permission contracts](contracts/src/) |
| Run the sample agent | [Agent guide](agents/README.md) |
| Find deployed addresses and network details | [Atlantic deployments](Docs/DEPLOYMENTS.md) |
| Review security decisions and limitations | [Security notes](Docs/SECURITY.md) |

**Test use only.** Keep your passkey available. An exported wallet file alone cannot restore access. Never use real funds or share private keys, seed phrases or environment files.
