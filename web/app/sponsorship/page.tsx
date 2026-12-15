import { AppShell } from "@/components/layout/AppShell";
import { SponsorshipView } from "@/components/sponsorship/SponsorshipView";

export default function SponsorshipPage() {
  return (
    <AppShell
      title="Gas Sponsorship"
      subtitle="Live Atlantic SponsorRegistry vaults, conservative reservations, and agent quotas"
    >
      <SponsorshipView />
    </AppShell>
  );
}
