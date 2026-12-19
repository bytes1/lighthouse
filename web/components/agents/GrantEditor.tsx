import { useState } from "react";
import { ArrowRight, Fuel, ShieldCheck } from "lucide-react";
import { parseTokenAmountToBigInt } from "@/lib/lighthouse/amounts";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import type { GrantForm } from "@/lib/lighthouse/gasKeys";

export function GrantEditor({ review, disabled, tokenDecimals }: { tokenDecimals?: number; review: (form: GrantForm) => void; disabled: boolean }) {
  const [form, setForm] = useState<GrantForm>({
    agent: "", operation: "transfer", token: LIGHTHOUSE_WEB_CONFIG.deployments.mockUsdc ?? "", recipient: "", adapter: "", output: "",
    total: "", perCall: "", sponsor: LIGHTHOUSE_WEB_CONFIG.deployments.lighthouseSponsor ?? "",
    budget: "", maxGas: "", quota: "", expires: ""
  });
  const [requestGas, setRequestGas] = useState(false);
  const { mockUsdc, mockCredit, demoSwap } = LIGHTHOUSE_WEB_CONFIG.deployments;

  const [custom, setCustom] = useState(false);
  const [amountError, setAmountError] = useState("");
  const useTestToken = !custom && mockUsdc && tokenDecimals != null;

  function changeToken(nextCustom: boolean) {
    setCustom(nextCustom);
    setAmountError("");
    setForm({ ...form, token: nextCustom ? "" : mockUsdc ?? "", total: "", perCall: "" });
  }
  function input(field: keyof GrantForm, label: string, placeholder = "0x…", type = "text") {
    return (
      <label className="block min-w-0 space-y-1.5 text-xs font-medium">
        <span>{label}</span>
        <Input required autoComplete="off" type={type} placeholder={placeholder}
          className="min-w-0 font-mono text-xs" value={form[field]}
          onChange={e => {
            setAmountError("");
            if (field === "token" || !useTestToken && (field === "total" || field === "perCall")) setCustom(true);
            setForm({ ...form, [field]: e.target.value });
          }} />
      </label>
    );
  }

  return (
    <Card className="min-w-0">
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><ShieldCheck className="h-5 w-5 text-primary" />Authorize an agent</CardTitle>
        <p className="text-xs text-muted-foreground">A GasKey lets an agent do one task within limits you set. Enter its public address only. You can revoke access anytime.</p>
      </CardHeader>
      <CardContent>
        <form className="space-y-5" onSubmit={e => {
          e.preventDefault();
          const request = { ...form, sponsor: requestGas ? form.sponsor : "" };
          if (useTestToken) {
            const total = parseTokenAmountToBigInt(form.total, tokenDecimals);
            const perCall = parseTokenAmountToBigInt(form.perCall, tokenDecimals);
            if (!total.value || !perCall.value) {
              setAmountError(total.error || perCall.error || "Check both limits.");
              return;
            }
            request.total = total.value.toString();
            request.perCall = perCall.value.toString();
          }
          review(request);
        }}>
          {input("agent", "Agent address")}
          <fieldset className="space-y-2">
            <legend className="text-xs font-medium">Allowed operation</legend>
            <div className="grid grid-cols-2 gap-2">
              {(["transfer", "swap"] as const).map(operation => (
                <Button key={operation} type="button" variant={form.operation === operation ? "default" : "outline"}
                  aria-pressed={form.operation === operation} className="px-1 text-xs"
                  onClick={() => setForm({ ...form, operation })}>
                  {operation === "transfer" ? "Transfer tokens" : "Swap tokens"}
                </Button>
              ))}
            </div>
          </fieldset>
          {form.operation === "swap" && mockUsdc && mockCredit && demoSwap && (
            <Button type="button" variant="outline" className="w-full text-xs"
              onClick={() => {
                setCustom(false);
                setForm({ ...form, token: mockUsdc, output: mockCredit, adapter: demoSwap, total: "", perCall: "" });
              }}>
              Fill testnet DemoSwap addresses
            </Button>
          )}
          <div className="space-y-2">
            {useTestToken ? (
              <div className="flex items-center justify-between rounded-xl bg-muted/50 px-3 py-2 text-sm">
                Test USDC
                <Button type="button" size="sm" variant="outline" onClick={() => changeToken(true)}>Change token</Button>
              </div>
            ) : (
              <>
                {input("token", "Input token contract")}
                {mockUsdc && tokenDecimals != null && <Button type="button" size="sm" variant="outline" onClick={() => changeToken(false)}>Use test USDC</Button>}
              </>
            )}
          </div>
          {form.operation === "transfer" ? input("recipient", "Only permitted recipient") : (
            <>
              {input("adapter", "Trusted swap adapter")}
              {input("output", "Output token contract")}
              <p className="text-xs text-muted-foreground">Swap proceeds return to your wallet. Only authorize an adapter you trust.</p>
            </>
          )}
          <div className="space-y-2">
            <div className="grid grid-cols-2 gap-3">
              {input("total", "Total token limit", useTestToken ? "1.00" : "1000000")}
              {input("perCall", "Limit per call", useTestToken ? "0.25" : "250000")}
            </div>
            <p className="text-sm text-muted-foreground">
              {useTestToken ? "Enter amounts in test USDC. Each transfer or swap counts toward the total." : "Enter whole base units. For a 6-decimal token, 1,000,000 units equal one token."}
            </p>
            {amountError && <p role="alert" className="text-sm text-destructive">{amountError}</p>}
          </div>
          {input("expires", "Expires at (local time)", "", "datetime-local")}
          <div className="space-y-3 rounded-xl border bg-muted/30 p-4">
            <label className="flex items-center gap-2 text-sm font-medium">
              <Fuel className="h-4 w-4 text-primary" /> Request sponsorship for future agent transactions
              <input className="ml-auto size-4 accent-cyan-500" type="checkbox" checked={requestGas}
                onChange={e => setRequestGas(e.target.checked)} />
            </label>
            <p className="text-xs leading-relaxed text-muted-foreground">
              Optional. The agent can pay its own fees. Sponsoring this setup doesn’t cover future transactions.
            </p>
            {requestGas && (
              <>
                {input("sponsor", "Sponsor address")}
                {input("budget", "Requested budget (PHRS)", "0.05")}
                <div className="grid grid-cols-2 gap-3">
                  {input("maxGas", "Gas units per call", "300000")}
                  {input("quota", "Transaction quota", "5")}
                </div>
                <p className="text-xs text-muted-foreground">The sponsor must approve separately. Funding and activation are unverified.</p>
              </>
            )}
          </div>
          <Button className="w-full" disabled={disabled}>Review permissions <ArrowRight className="size-4" /></Button>
        </form>
      </CardContent>
    </Card>
  );
}
