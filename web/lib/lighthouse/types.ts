export type TruthfulStatusLabel =
  | "LOCAL PASS"
  | "ATLANTIC CONFIRMED — read-only"
  | "SIMULATED"
  | "BLOCKED"
  | "NOT RUN"
  | "READY"
  | "UNKNOWN";

export interface SponsorVaultSummary {
  label: string;
  address: `0x${string}`;
  deployed: boolean;
  lockedBalanceWei: string | null;
  pendingWithdrawalWei: string | null;
  registryPaused: boolean | null;
  status: TruthfulStatusLabel;
  note: string;
}

export interface NetworkStatusPayload {
  fetchedAt: string;
  rpcReachable: boolean;
  rpcUrl: string;
  chainId: number | null;
  expectedChainId: number;
  blockNumber: string | null;
  error?: string;
  sponsorRegistry: {
    address: `0x${string}`;
    deployed: boolean;
    paused: boolean | null;
    cfgAddress: string | null;
  };
  officialSponsors: SponsorVaultSummary[];
  customDeploymentsConfigured: boolean;
  contractCode: Record<keyof typeof import("@/config/lighthouse").ATLANTIC_CORE, boolean | null> | null;
  watchedWallet: {
    address: `0x${string}` | null;
    nativeBalanceWei: string | null;
    deployed: boolean | null;
  };
}

export interface EvidenceSectionCard {
  id: string;
  title: string;
  status: TruthfulStatusLabel;
  provenance: string;
  summary: string;
  details: string[];
  sourceFile: string;
}

export interface PrerequisiteRowView {
  id: string;
  title: string;
  status: TruthfulStatusLabel;
  detail: string;
}

export interface SecurityLabEvidencePayload {
  loadedAt: string;
  assignedQuotasConsumed: number;
  concurrencyPoolConsumed: number;
  part01P256: EvidenceSectionCard;
  localSimulation: {
    foundry50Tests: EvidenceSectionCard;
    sdk37Tests: EvidenceSectionCard;
    syntheticDryRun: EvidenceSectionCard;
  };
  challengeCases: {
    case5A: EvidenceSectionCard;
    case5B: EvidenceSectionCard;
    caseBControl: EvidenceSectionCard;
    case5C: EvidenceSectionCard;
  };
  prerequisites: {
    status: TruthfulStatusLabel;
    blockNumber: string | null;
    checkedAt: string | null;
    items: PrerequisiteRowView[];
    missingPrerequisites: string[];
  };
}

export interface GasKeyViewModel {
  grantId: string;
  agentName: string;
  agentAddress: `0x${string}`;
  assetPermissions: string;
  spendingBudget: string;
  gasBudget: string;
  txQuota: string;
  expiration: string;
  sponsorApproval: "PENDING" | "APPROVED" | "REVOKED" | "NONE";
  lifecycleStatus: "ACTIVE" | "PENDING" | "EXPIRED" | "REVOKED";
}
