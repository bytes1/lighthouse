import type { Address, Hex } from "viem";

export interface PharosNetworkConfig {
  readonly name: string;
  readonly chainId: number;
  readonly chainIdHex: Hex;
  readonly rpcUrl: string;
  readonly wssUrl: string;
  readonly explorerUrl: string;
  readonly nativeSymbol: string;
  readonly p256Precompile: Address;
  readonly chainConfig: Address;
  readonly sponsorRegistry: Address;
  readonly faucetSponsor: Address;
  readonly targetedSponsor: Address;
  readonly txTypeSponsored: number;
  readonly payerAuthMagic: number;
  readonly willPaySelector: Hex;
}

export const PHAROS_ATLANTIC: PharosNetworkConfig = {
  name: "Pharos Atlantic Testnet",
  chainId: 688689,
  chainIdHex: "0xa8231",
  rpcUrl: "https://atlantic.dplabs-internal.com",
  wssUrl: "wss://atlantic.dplabs-internal.com",
  explorerUrl: "https://atlantic.pharosscan.xyz",
  nativeSymbol: "PHRS",
  p256Precompile: "0x0000000000000000000000000000000000000100",
  chainConfig: "0x3100000000000000000000000000000000000000",
  sponsorRegistry: "0x6971878d08a820dcd2ac83a879752788ade4f6c5",
  faucetSponsor: "0x0873E89858D3B08da1B7Bd63a8846a12FfdB1356",
  targetedSponsor: "0x78e4F60a08118F57b63f063bAC296cC38a4adA66",
  txTypeSponsored: 0x53,
  payerAuthMagic: 0x00,
  willPaySelector: "0x1e0cf379"
} as const;

export const PINNED_SOURCES = {
  pharosProposal: {
    url: "https://github.com/PharosNetwork/pharos-proposal/blob/main/proposals/sponsored_transaction.md",
    commit: "64682a4369f17d061ebabb3bc8e3eddc4a39bb46",
    date: "2026-10-27T05:38:10Z"
  },
  examples: {
    url: "https://github.com/PharosNetwork/examples",
    commit: "f08e921b7643f3ecfa5f388b8508778daa93b97a",
    date: "2026-07-31T08:06:39Z"
  },
  atlanticVersion: {
    url: "https://github.com/PharosNetwork/resources/blob/main/atlantic.version",
    tag: "Pharos-Atlantic-261202",
    version: 19,
    epoch: 19577,
    commit: "28d7a6b52"
  },
  notionBrief: {
    url: "https://daffy-helicona-72b.notion.site/Build-Gasless-on-Pharos-Developer-Challenge-42be6346f1e880538bc4d1da4389ca72",
    campaignDates: "07/12/26 to 17/12/26",
    baseline: "v18.0"
  },
  eip7951: {
    url: "https://eips.ethereum.org/EIPS/eip-7951"
  }
} as const;
