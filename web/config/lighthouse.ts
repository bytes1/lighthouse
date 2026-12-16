import { PHAROS_ATLANTIC, PINNED_SOURCES } from "@lighthouse/sdk";

export interface PublicDeploymentConfig {
  webAuthnVerifier: `0x${string}` | null;
  walletFactory: `0x${string}` | null;
  gasKeyRegistry: `0x${string}` | null;
  lighthouseSponsor: `0x${string}` | null;
  mockUsdc: `0x${string}` | null;
  mockCredit: `0x${string}` | null;
  demoSwap: `0x${string}` | null;
}

function optionalPublicAddress(raw: string | undefined): `0x${string}` | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return /^0x[a-fA-F0-9]{40}$/.test(trimmed) ? (trimmed as `0x${string}`) : null;
}

// Atlantic deployment receipts are recorded in docs/DEPLOYMENTS.md.
export const ATLANTIC_CORE = {
  webAuthnVerifier: "0x4e6a49b021f01fbbA71408de556aA41aC491A426",
  walletFactory: "0x3118372cAc92B14d2C733bA625739f1A31084701",
  gasKeyRegistry: "0xb3A7ab7be5116737b05B7682aCaC62e7D54B1477",
  lighthouseSponsor: "0xc6b9400170389ba5938c6d271b76496cb6aba501"
} as const;

// Avoid mixing a customized stack with unrelated default contracts.
const overrides = {
  webAuthnVerifier: process.env.NEXT_PUBLIC_LIGHTHOUSE_WEBAUTHN_VERIFIER,
  walletFactory: process.env.NEXT_PUBLIC_LIGHTHOUSE_WALLET_FACTORY,
  gasKeyRegistry: process.env.NEXT_PUBLIC_LIGHTHOUSE_GASKEY_REGISTRY,
  lighthouseSponsor: process.env.NEXT_PUBLIC_LIGHTHOUSE_SPONSOR
};
const core = Object.values(overrides).some(value => value?.trim()) ? overrides : ATLANTIC_CORE;
const customPair = {
  mockUsdc: process.env.NEXT_PUBLIC_LIGHTHOUSE_MOCK_USDC,
  mockCredit: process.env.NEXT_PUBLIC_LIGHTHOUSE_MOCK_CREDIT,
  demoSwap: process.env.NEXT_PUBLIC_LIGHTHOUSE_DEMO_SWAP
};
const pair = core !== ATLANTIC_CORE || Object.values(customPair).some(value => value?.trim())
  ? customPair : {
    mockUsdc: "0x8118DaE718cd039231B18b9EbD086B50312af919",
    mockCredit: "0xca39c24A1f85202C712312a911429bEa77a4D82A",
    demoSwap: "0xc8Ce90aa2ACf131610c18726447c58776cE109ff"
  };

export const LIGHTHOUSE_WEB_CONFIG = {
  appName: "Lighthouse",
  tagline: "Secure your assets. Empower your agents.",
  network: {
    name: PHAROS_ATLANTIC.name,
    chainId: PHAROS_ATLANTIC.chainId,
    chainIdHex: PHAROS_ATLANTIC.chainIdHex,
    nativeSymbol: PHAROS_ATLANTIC.nativeSymbol,
    rpcUrl: process.env.NEXT_PUBLIC_PHAROS_RPC_URL?.trim() || PHAROS_ATLANTIC.rpcUrl,
    explorerUrl:
      process.env.NEXT_PUBLIC_PHAROS_EXPLORER_URL?.trim() || PHAROS_ATLANTIC.explorerUrl
  },
  protocol: {
    p256Precompile: PHAROS_ATLANTIC.p256Precompile,
    chainConfig: PHAROS_ATLANTIC.chainConfig,
    sponsorRegistry: PHAROS_ATLANTIC.sponsorRegistry,
    faucetSponsor: PHAROS_ATLANTIC.faucetSponsor,
    targetedSponsor: PHAROS_ATLANTIC.targetedSponsor,
    sponsoredTxType: "0x53",
    willPaySelector: PHAROS_ATLANTIC.willPaySelector,
    pinnedProposalCommit: PINNED_SOURCES.pharosProposal.commit
  },
  deployments: {
    webAuthnVerifier: optionalPublicAddress(core.webAuthnVerifier),
    walletFactory: optionalPublicAddress(core.walletFactory),
    gasKeyRegistry: optionalPublicAddress(core.gasKeyRegistry),
    lighthouseSponsor: optionalPublicAddress(core.lighthouseSponsor),
    mockUsdc: optionalPublicAddress(pair.mockUsdc),
    mockCredit: optionalPublicAddress(pair.mockCredit),
    demoSwap: optionalPublicAddress(pair.demoSwap)
  } satisfies PublicDeploymentConfig
};

export function hasCustomLighthouseDeployment(
  deployments: PublicDeploymentConfig = LIGHTHOUSE_WEB_CONFIG.deployments
): boolean {
  return Boolean(
    deployments.webAuthnVerifier &&
      deployments.walletFactory &&
      deployments.gasKeyRegistry &&
      deployments.lighthouseSponsor
  );
}
