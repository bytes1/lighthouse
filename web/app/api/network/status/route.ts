import { decodeFunctionResult, encodeFunctionData } from "viem";
import { NextRequest, NextResponse } from "next/server";
import {
  SPONSOR_REGISTRY_ABI,
  callReadOnly,
  createHttpJsonRpcTransport,
  getBalance,
  getCode,
  getRpcChainId,
  readSponsorRegistryAccount,
  readSponsorVaultStatus
} from "@lighthouse/sdk";
import { LIGHTHOUSE_WEB_CONFIG, hasCustomLighthouseDeployment } from "@/config/lighthouse";
import type { NetworkStatusPayload, SponsorVaultSummary } from "@/lib/lighthouse/types";
import { validateAddressInput } from "@/lib/utils";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const walletParam = request.nextUrl.searchParams.get("wallet");
  let watchedAddress: `0x${string}` | null = null;

  if (walletParam) {
    const check = validateAddressInput(walletParam);
    if (!check.valid || !check.normalized) {
      return NextResponse.json(
        { error: check.error ?? "Invalid wallet query parameter" },
        { status: 400 }
      );
    }
    watchedAddress = check.normalized;
  }

  const rpcUrl = LIGHTHOUSE_WEB_CONFIG.network.rpcUrl;
  const transport = createHttpJsonRpcTransport(rpcUrl, { timeoutMs: 6000 });
  const registryAddr = LIGHTHOUSE_WEB_CONFIG.protocol.sponsorRegistry;

  try {
    const [chainId, blockHex] = await Promise.all([
      getRpcChainId(transport),
      transport.request<`0x${string}`>("eth_blockNumber")
    ]);

    if (Number(chainId) !== LIGHTHOUSE_WEB_CONFIG.network.chainId) {
      throw new Error("RPC returned a different chain than Pharos Atlantic");
    }
    const blockNumber = BigInt(blockHex).toString();
    // The navigation badge needs only chain identity and a current block.
    // Dashboard details are optional and must never decide RPC reachability.
    const view = request.nextUrl.searchParams.get("view");
    if (view === "connection" || view === "dashboard") {
      const connection = { rpcReachable: true, chainId: Number(chainId), blockNumber };
      if (view === "connection") return NextResponse.json(connection);
      const factory = LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory;
      const optional = createHttpJsonRpcTransport(rpcUrl, { timeoutMs: 2500 });
      const pausedCall = { abi: SPONSOR_REGISTRY_ABI, functionName: "paused" } as const;
      const [paused, walletFactory, balance, deployed] = await Promise.all([
        callReadOnly(optional, registryAddr, encodeFunctionData(pausedCall), undefined, blockHex)
          .then(data => decodeFunctionResult({ ...pausedCall, data })).catch(() => null),
        factory ? getCode(optional, factory, blockHex).then(code => code.length > 2).catch(() => null) : null,
        watchedAddress ? getBalance(optional, watchedAddress, blockHex).catch(() => null) : null,
        watchedAddress ? getCode(optional, watchedAddress, blockHex).then(code => code.length > 2).catch(() => null) : null
      ]);
      return NextResponse.json({
        ...connection, sponsorRegistry: { paused }, contractCode: { walletFactory },
        watchedWallet: { nativeBalanceWei: balance?.toString() ?? null, deployed }
      });
    }
    const registryCode = await getCode(transport, registryAddr).catch(() => null);
    const registryDeployed = !!registryCode && registryCode.length > 2;
    let paused: boolean | null = null;
    let cfgAddress: string | null = null;

    if (registryDeployed) {
      const regAccount = await readSponsorRegistryAccount(
        transport,
        registryAddr,
        LIGHTHOUSE_WEB_CONFIG.protocol.targetedSponsor
      ).catch(() => null);
      if (regAccount) {
        paused = regAccount.registryPaused;
        cfgAddress = regAccount.cfgAddress ?? null;
      }
    }

    const { webAuthnVerifier, walletFactory, gasKeyRegistry, lighthouseSponsor } =
      LIGHTHOUSE_WEB_CONFIG.deployments;
    const checkCode = async (address: `0x${string}` | null) =>
      address ? getCode(transport, address).then(code => code.length > 2).catch(() => null) : null;
    const [verifierCode, factoryCode, gasKeyCode, sponsorCode, faucet, targeted] = await Promise.all([
      checkCode(webAuthnVerifier),
      checkCode(walletFactory),
      checkCode(gasKeyRegistry),
      checkCode(lighthouseSponsor),
      readSponsorVaultStatus(transport, {
        sponsorAddress: LIGHTHOUSE_WEB_CONFIG.protocol.faucetSponsor,
        registryAddress: registryAddr,
        mode: "OFFICIAL_CHALLENGE"
      }).catch(() => null),
      readSponsorVaultStatus(transport, {
        sponsorAddress: LIGHTHOUSE_WEB_CONFIG.protocol.targetedSponsor,
        registryAddress: registryAddr,
        mode: "OFFICIAL_CHALLENGE"
      }).catch(() => null)
    ]);

    const officialSponsors: SponsorVaultSummary[] = [
      {
        label: "Official FaucetSponsor",
        address: LIGHTHOUSE_WEB_CONFIG.protocol.faucetSponsor,
        deployed: Boolean(faucet?.deployed),
        lockedBalanceWei: faucet?.lockedBalanceWei?.toString() ?? null,
        pendingWithdrawalWei: faucet?.pendingWithdrawalWei?.toString() ?? null,
        registryPaused: faucet?.registryPaused ?? paused,
        status: faucet?.deployed ? "ATLANTIC CONFIRMED — read-only" : "BLOCKED",
        note: "Warmup sponsorship pool inspected via read-only SponsorRegistry query."
      },
      {
        label: "Official TargetedSponsor",
        address: LIGHTHOUSE_WEB_CONFIG.protocol.targetedSponsor,
        deployed: Boolean(targeted?.deployed),
        lockedBalanceWei: targeted?.lockedBalanceWei?.toString() ?? null,
        pendingWithdrawalWei: targeted?.pendingWithdrawalWei?.toString() ?? null,
        registryPaused: targeted?.registryPaused ?? paused,
        status: targeted?.deployed ? "ATLANTIC CONFIRMED — read-only" : "BLOCKED",
        note: "Core challenge sponsor inspected via read-only SponsorRegistry query."
      }
    ];

    let nativeBalanceWei: string | null = null;
    let walletDeployed: boolean | null = null;
    if (watchedAddress) {
      const [bal, code] = await Promise.all([
        getBalance(transport, watchedAddress, "latest").catch(() => null),
        getCode(transport, watchedAddress).catch(() => null)
      ]);
      nativeBalanceWei = bal?.toString() ?? null;
      walletDeployed = code === null ? null : code.length > 2;
    }

    const payload: NetworkStatusPayload = {
      fetchedAt: new Date().toISOString(),
      rpcReachable: true,
      rpcUrl,
      chainId: Number(chainId),
      expectedChainId: LIGHTHOUSE_WEB_CONFIG.network.chainId,
      blockNumber,
      sponsorRegistry: {
        address: registryAddr,
        deployed: registryDeployed,
        paused,
        cfgAddress
      },
      officialSponsors,
      contractCode: {
        webAuthnVerifier: verifierCode,
        walletFactory: factoryCode,
        gasKeyRegistry: gasKeyCode,
        lighthouseSponsor: sponsorCode
      },
      customDeploymentsConfigured: hasCustomLighthouseDeployment(),
      watchedWallet: {
        address: watchedAddress,
        nativeBalanceWei,
        deployed: walletDeployed
      }
    };

    return NextResponse.json(payload);
  } catch (err) {
    const fallback: NetworkStatusPayload = {
      fetchedAt: new Date().toISOString(),
      rpcReachable: false,
      rpcUrl,
      chainId: null,
      expectedChainId: LIGHTHOUSE_WEB_CONFIG.network.chainId,
      blockNumber: null,
      error: err instanceof Error ? err.message : "Atlantic RPC unreachable",
      sponsorRegistry: {
        address: registryAddr,
        deployed: false,
        paused: null,
        cfgAddress: null
      },
      officialSponsors: [],
      contractCode: null,
      customDeploymentsConfigured: hasCustomLighthouseDeployment(),
      watchedWallet: {
        address: watchedAddress,
        nativeBalanceWei: null,
        deployed: null
      }
    };
    return NextResponse.json(fallback, { status: 200 });
  }
}
