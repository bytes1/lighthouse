import { AppShell } from "@/components/layout/AppShell";
import { DashboardView } from "@/components/wallet/DashboardView";

export default function DashboardPage() {
  return (
    <AppShell
      title="Overview"
    >
      <DashboardView />
    </AppShell>
  );
}
