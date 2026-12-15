import { AgentsShell } from "@/components/agents/AgentsShell";
import { AppShell } from "@/components/layout/AppShell";

export default function AgentsPage() {
  return (
    <AppShell
      title="Agent GasKeys"
      subtitle="Unified secp256k1 agent keys binding asset budgets and sponsor gas policies"
    >
      <AgentsShell />
    </AppShell>
  );
}
