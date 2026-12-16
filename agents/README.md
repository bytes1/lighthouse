# Lighthouse reserve refill agent

One job checks a wallet's mock output balance and requests at most one fixed-input DemoSwap if the balance is below the configured threshold. The existing swap GasKey authorizes the agent. The runner never invokes a passkey or owner relay.

From the repository root with pnpm and Node 22.15+ after workspace installation:

```powershell
pnpm build:sdk
pnpm --dir agents test
pnpm run agent demo
```

The offline demo is **SIMULATED, deterministic non-AI**. It needs no credentials. See [recorded output](../evidence/part11/demo.jsonl). The runtime pin tests use existing Foundry artifacts when available.

## Independent Atlantic setup

1. Use a dedicated zero-PHRS test agent. With operator approval, `pnpm run agent init` creates a fresh key in ignored `agents/.env` only if absent and prints the public address. Restrict local file access. Never reuse deployment, owner or assigned challenge credentials. Optional HTTPS RPC override uses PHAROS_RPC_URL.
2. Supply a deployed Lighthouse passkey wallet with mock input and a liquid DemoSwap pair. Both tokens must use the repository MockUSDC runtime. The runtime hashes in src/atlantic.ts pin the local Foundry build except for immutable slots. Review any build changes before changing pins.
3. The owner must authorize the exact swap scope. The independent LighthouseSponsor must be activated, funded and approve this grant with no pool. Never use assigned quotas. Verify activation separately before any live run.
4. Copy job.example.json to ignored job.json beside it. Replace all placeholders and review every amount. Values use integer token base units and wei. The example assumes 6 input and 18 output decimals. Minimum output is the greater of the configured floor and the rounded-up quote after slippage (maximum 100 bps). Gas limit times maximum fee per gas must fit the reservation ceiling and remaining policy budget.
5. Run `pnpm run agent check check-001` for read-only RPC checks and simulation. Use unique lowercase job IDs. Each ID is consumed on first use, even on denial.

## Authorized execution only

After separate approval for the exact transaction and budget, the command form is `pnpm run agent execute refill-001 --authorize-live --accept-sender-risk`. This is deterministic non-AI by default. Add `--ai` with AGENT_MODEL and AI_GATEWAY_API_KEY configured to request one Vercel AI Gateway decision. Only numeric read, quote and simulation results are sent to the model. Missing credentials, invalid calls or refusal stop the AI job. Local checks run again before signing. No automatic fallback or retry. Native sponsor denial can expose the sender to payment risk even after successful preflight.

## Recovery and evidence

Jobs have a 120-second deadline and local JSONL history in ignored evidence/private/agent. Keep a single host and durable directory per signer. After a timeout use `pnpm run agent status refill-001` to inspect the original hash and nonce. Never replay a job. A crash can leave an account lock. A submission marker reserves each attempted nonce across jobs. Reconcile the original hash, latest and pending nonce before any operator intervention. No hash means no locally recorded submission to query.

Inclusion and payer attribution are separate. Check receipt outcome, fee, deltas, reservation and settlement verification. Balance changes may include unrelated activity. Treat missing or ambiguous payer evidence as unverified. Private history contains public identifiers and should be reviewed before sharing.
