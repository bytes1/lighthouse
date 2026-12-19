import { type GasKeyCreateParams, type GasKeyGrantView, OP_ERC20_TRANSFER, OP_APPROVED_SWAP, ZERO_ADDRESS } from "@lighthouse/sdk";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import { formatEther, formatUnits } from "viem";
import { Badge } from "@/components/ui/badge";
import { grantStatus } from "@/lib/lighthouse/gasKeys";

export function Detail({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-border/50 py-2 text-xs">
      <span className="text-muted-foreground">{label}</span>
      <span className="break-all font-mono">{value}</span>
    </div>
  );
}

function date(seconds: bigint) {
  return seconds <= 8640000000000n ? new Date(Number(seconds) * 1000).toISOString() : `${seconds} Unix seconds`;
}

export function Policy({ policy: p, tokenDecimals }: { policy: GasKeyCreateParams; tokenDecimals?: number }) {
  return (
    <div>
      <Detail label="Agent" value={p.agent} />
      <Detail label="Token" value={p.allowedToken} />
      {Boolean(p.allowedOpsMask & OP_ERC20_TRANSFER) && <Detail label="Transfer to" value={p.allowedRecipient} />}
      {Boolean(p.allowedOpsMask & OP_APPROVED_SWAP) && (
        <>
          <Detail label="Swap through" value={p.allowedAdapter} />
          <Detail label="Output to wallet" value={p.allowedOutputToken} />
        </>
      )}
      {tokenDecimals != null && LIGHTHOUSE_WEB_CONFIG.deployments.mockUsdc?.toLowerCase() === p.allowedToken.toLowerCase() && (
        <Detail label="Test USDC · total / per call" value={formatUnits(p.maxAssetSpend, tokenDecimals) + " / " + formatUnits(p.maxSpendPerTx, tokenDecimals)} />
      )}
      <Detail label="Total / per call · base units" value={`${p.maxAssetSpend} / ${p.maxSpendPerTx}`} />
      <Detail label="Starts" value={date(p.validAfter)} />
      <Detail label="Expires" value={date(p.validUntil)} />
      {p.sponsor === ZERO_ADDRESS ? <Detail label="Sponsorship" value="None requested" /> : (
        <>
          <Detail label="Sponsor" value={p.sponsor} />
          <Detail label="Requested budget" value={`${formatEther(p.requestedGasBudget)} PHRS`} />
          <Detail label="Gas per call / transactions requested" value={`${p.requestedMaxGasPerTx} / ${p.requestedTxQuota}`} />
        </>
      )}
    </div>
  );
}

export type Snapshot = { grant: GasKeyGrantView; timestamp: bigint; block: string };

export function GrantDetails({ snapshot }: { snapshot: Snapshot }) {
  const { grant: g, timestamp, block } = snapshot;
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Badge variant={g.revoked ? "danger" : "secondary"}>{grantStatus(g, timestamp)}</Badge>
        <span className="text-xs text-muted-foreground">Atlantic block {block}</span>
      </div>
      <div>
        <Detail label={`Grant ID · version ${g.authVersion}`} value={g.grantId} />
        <Detail label="Assets spent / cap · base units" value={`${g.assetSpent} / ${g.maxAssetSpend}`} />
        <Detail label="Asset executions" value={String(g.assetExecutions)} />
        <Detail label="Sponsor approval" value={g.sponsorStatusLabel} />
        <Detail label="Gas budget used / approved · PHRS" value={`${formatEther(g.gasSpentWei)} / ${formatEther(g.approvedGasBudget)}`} />
        <p className="mt-1 text-xs text-muted-foreground">LighthouseSponsor records maximum fee reservations here. Check receipts for actual charges.</p>
        <Detail label="Sponsored calls / approved" value={`${g.gasTxUsed} / ${g.approvedTxQuota}`} />
        <Detail label="Approved gas per call" value={String(g.approvedMaxGasPerTx)} />
      </div>
      <details>
        <summary className="cursor-pointer text-sm text-primary">Permission details</summary>
        <Policy policy={g} />
      </details>
    </div>
  );
}
