import { AppShell } from "@/components/layout/AppShell";
import { DashboardView } from "@/components/wallet/DashboardView";

export default function DashboardPage() {
  return (
    <AppShell
      title="Dashboard"
      subtitle="Passkey smart account overview, GasKey quotas, and Atlantic readiness"
    >
      <DashboardView />
    </AppShell>
  );
}
