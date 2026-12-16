import { AgentsShell } from "@/components/agents/AgentsShell";
import { AppShell } from "@/components/layout/AppShell";

export default function AgentsPage() {
  return (
    <AppShell
      title="Agent GasKeys"
      subtitle="Set spending limits, inspect on-chain usage and revoke access with your passkey."
    >
      <AgentsShell />
    </AppShell>
  );
}
