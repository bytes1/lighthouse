# Evidence directory

Empty of live evidence at initialization. Use `receipts/` for sanitized actual RPC receipt JSON; remove any sensitive request data or secrets. Record raw confirmed transaction hash, source RPC/explorer, chain ID, type, sender, verified payer and method, receipt status, gas limit/used/effective fee where available, quota before/after and grant state. If payer is unknown, say unknown. Use `boundary-report.template.json` as a schema example, not a result. Never substitute a fabricated receipt. Preserve RPC rejections as separate records with null transaction hash when no tx was mined.

Use Part 06 report template for 5A, 5B, B control and optional 5C. Preserve pre/post balances and quota snapshots at documented blocks, raw receipts and native settlement records; reconcile in smallest units, not vault balance alone. For concurrent results record block number and transaction index. Never publish secrets or replay final runs.
