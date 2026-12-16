import { ExternalLink } from "lucide-react";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import type { BoundaryHistory } from "@/lib/lighthouse/boundaryHistory";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export function ReceiptHistory({ history }: { history: BoundaryHistory }) {
  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle>Atlantic execution order</CardTitle>
        <CardDescription>
          Saved receipts sorted by block and transaction index. A reverted call can still incur fees.
          The payer comes from the attribution report, never from the pool balance alone.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!history.receipts.length && (
          <p className="rounded-xl border border-dashed p-5 text-center text-sm text-muted-foreground">
            No confirmed Part 06 receipts are available. Actual fees and payer attribution are unknown.
          </p>
        )}
        {history.receipts.map(row => (
          <article className="space-y-3 rounded-xl border bg-muted/25 p-4 text-xs" key={row.hash}>
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono">#{row.block} · index {row.index}</span>
              <strong>{row.step}</strong>
              <Badge variant={row.succeeded ? "success" : "danger"}>{row.succeeded ? "Success" : "Reverted"}</Badge>
              <a className="flex items-center gap-1 text-primary hover:underline" target="_blank" rel="noreferrer"
                href={`${LIGHTHOUSE_WEB_CONFIG.network.explorerUrl}/tx/${row.hash}`}>
                {row.hash.slice(0, 10)}…{row.hash.slice(-6)} <ExternalLink size={13} />
              </a>
            </div>
            <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["Attribution", row.category], ["Payer", row.payer],
                ["Actual fee · wei", row.fee], ["Maximum reservation · wei", row.reserved],
                ["Sender balance change · wei", row.senderDelta], ["Settlement charge · wei", row.settlement],
                ["Refund · wei", row.refunded]
              ].map(([label, value]) => (
                <div key={label}><dt className="text-muted-foreground">{label}</dt>
                  <dd className="mt-1 break-all font-mono">{value ?? "Unavailable"}</dd></div>
              ))}
            </dl>
          </article>
        ))}
        {history.unconfirmed.length > 0 && (
          <div className="space-y-1 text-xs text-muted-foreground">
            <p className="font-medium text-foreground">Outside the confirmed sequence</p>
            {history.unconfirmed.map((note, i) => <p key={i}>{note}</p>)}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
