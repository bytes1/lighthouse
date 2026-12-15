import { AppShell } from "@/components/layout/AppShell";
import { ActivityView } from "@/components/wallet/ActivityView";

export default function ActivityPage() {
  return (
    <AppShell
      title="Activity"
      subtitle="Owner passkey, GasKey agent, and 0x53 sponsorship transaction ledger"
    >
      <ActivityView />
    </AppShell>
  );
}
