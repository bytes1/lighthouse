# Demo and submission checklist

## Demo script (target ~2–3 minutes, adapt to official rules)
1. Open the real deployed testnet wallet. Create or sign in with a passkey. Show smart wallet address and real balance. Explain owner relayer and native sponsor distinction.
2. Register an independent demo agent's public address; configure asset and gas bounds; approve the grant with passkey. Show sponsor opt-in and actual on-chain state.
3. Run a controlled agent operation without another passkey approval; display actual receipt, native tx type, confirmed payer, asset usage and gas usage.
4. Show preserved Part 06 5A/5B receipts, balances and settlement reconciliation, plus successful Account B control. Show 5C receipt order if verified. Never rerun assigned tests for demo. Distinguish RPC rejection, confirmed revert and sender-paid fallback. Revoke the independent demo agent if authorized; show B isolation from preserved evidence.
5. Show SDK command and public receipts. State whether custom sponsor is actually activated; distinguish local prototype from live official sponsor if applicable.

## Before submitting
- [ ] Original rules and deadline confirmed, track selected appropriately.
- [ ] Real Atlantic deployment and frontend link (if required).
- [ ] Original functionality documented; no transaction farming.
- [ ] Native tx and actual payer evidence; custom activation status disclosed.
- [ ] Required confirmed 5A/5B boundary receipts and B control receipt, reproducible script, balances + receipts + settlement reconciliation; optional 5C clearly labeled.
- [ ] README with setup, exact versions and public contract addresses.
- [ ] Security assumptions, missing recovery, testnet-only limitation, fallback risks.
- [ ] No secrets or fake evidence in repository or video.
- [ ] Demo video and final submission fields prepared; developer submits manually.

## Draft pitch
Lighthouse is a passkey-powered wallet that delegates both scoped asset permissions and sponsored execution budgets to autonomous agents through a single agent key called a GasKey. Humans approve and revoke grants using WebAuthn, while the smart wallet and native sponsorship policy independently enforce their respective permissions. The project combines Pharos P-256 verification and native sponsored transactions with a reusable developer SDK and a transparent security lab. Adjust these claims to match the features actually demonstrated on Atlantic.
