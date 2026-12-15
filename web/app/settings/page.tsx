import { AppShell } from "@/components/layout/AppShell";
import { SettingsView } from "@/components/security/SettingsView";

export default function SettingsPage() {
  return (
    <AppShell
      title="Settings"
      subtitle="Theme preferences, watched public account, and centralized chain configuration"
    >
      <SettingsView />
    </AppShell>
  );
}
