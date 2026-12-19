import { AppShell } from "@/components/layout/AppShell";
import { SettingsView } from "@/components/security/SettingsView";

export default function SettingsPage() {
  return (
    <AppShell
      title="Settings"
    >
      <SettingsView />
    </AppShell>
  );
}
