import { AgentsShell } from "@/components/agents/AgentsShell";
import { AppShell } from "@/components/layout/AppShell";

export default function AgentsPage() {
  return (
    <AppShell
      title="Agent access"
    >
      <AgentsShell />
    </AppShell>
  );
}
