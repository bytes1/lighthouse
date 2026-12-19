import { AppShell } from "@/components/layout/AppShell";
import { ActivityView } from "@/components/wallet/ActivityView";

export default function ActivityPage() {
  return (
    <AppShell
      title="Activity"
    >
      <ActivityView />
    </AppShell>
  );
}
