import { PHAROS_ATLANTIC, PINNED_SOURCES } from "@lighthouse/sdk";

export interface PublicDeploymentConfig {
  webAuthnVerifier: `0x${string}` | null;
  walletFactory: `0x${string}` | null;
  gasKeyRegistry: `0x${string}` | null;
  lighthouseSponsor: `0x${string}` | null;
  mockUsdc: `0x${string}` | null;
  demoSwap: `0x${string}` | null;
}

function optionalPublicAddress(raw: string | undefined): `0x${string}` | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  return /^0x[a-fA-F0-9]{40}$/.test(trimmed) ? (trimmed as `0x${string}`) : null;
}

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
    webAuthnVerifier: optionalPublicAddress(process.env.NEXT_PUBLIC_LIGHTHOUSE_WEBAUTHN_VERIFIER),
    walletFactory: optionalPublicAddress(process.env.NEXT_PUBLIC_LIGHTHOUSE_WALLET_FACTORY),
    gasKeyRegistry: optionalPublicAddress(process.env.NEXT_PUBLIC_LIGHTHOUSE_GASKEY_REGISTRY),
    lighthouseSponsor: optionalPublicAddress(process.env.NEXT_PUBLIC_LIGHTHOUSE_SPONSOR),
    mockUsdc: optionalPublicAddress(process.env.NEXT_PUBLIC_LIGHTHOUSE_MOCK_USDC),
    demoSwap: optionalPublicAddress(process.env.NEXT_PUBLIC_LIGHTHOUSE_DEMO_SWAP)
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
