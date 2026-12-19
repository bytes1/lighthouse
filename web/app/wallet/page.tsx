import { AppShell } from "@/components/layout/AppShell";
import { WalletView } from "@/components/wallet/WalletView";

export default function WalletPage() {
  return (
    <AppShell
      title="Your wallet"
    >
      <WalletView />
    </AppShell>
  );
}
