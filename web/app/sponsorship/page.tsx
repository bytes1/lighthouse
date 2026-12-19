import { AppShell } from "@/components/layout/AppShell";
import { SponsorshipView } from "@/components/sponsorship/SponsorshipView";

import { loadCommittedSecurityLabEvidence } from "@/lib/lighthouse/evidenceLoader";

export const dynamic = "force-dynamic";

export default function SponsorshipPage() {
  return (
    <AppShell
      title="Gas coverage"
    >
      <SponsorshipView history={loadCommittedSecurityLabEvidence().history} />
    </AppShell>
  );
}
