import { AppShell } from "@/components/layout/AppShell";
import { WalletView } from "@/components/wallet/WalletView";

export default function WalletPage() {
  return (
    <AppShell
      title="Wallet & Assets"
      subtitle="Deployment checks, native PHRS / ERC-20 balances, and Part 08 operation preview"
    >
      <WalletView />
    </AppShell>
  );
}
