import { AppShell } from "@/components/layout/AppShell";
import { SecurityLabView } from "@/components/security/SecurityLabView";
import { loadCommittedSecurityLabEvidence } from "@/lib/lighthouse/evidenceLoader";

export const dynamic = "force-dynamic";

export default function SecurityLabPage() {
  const initialEvidence = loadCommittedSecurityLabEvidence();

  return (
    <AppShell
      title="Security Lab"
      subtitle="Challenge boundary verification (5A/5B/B/5C) and truthful evidence provenance"
    >
      <SecurityLabView initial={initialEvidence} />
    </AppShell>
  );
}
