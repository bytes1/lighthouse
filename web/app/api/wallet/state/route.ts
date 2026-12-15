import { NextRequest, NextResponse } from "next/server";
import { createHttpJsonRpcTransport } from "@lighthouse/sdk";
import { getAddress, isAddress, isHex, size } from "viem";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import {
  getRelayerPublicStatus,
  inspectWalletOnChain,
  readRelayerEnvSettings
} from "@/lib/server/relayer";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const qx = sp.get("qx");
  const qy = sp.get("qy");
  const rpIdHash = sp.get("rpIdHash");
  const allowedOrigin = sp.get("allowedOrigin");
  const userSalt = sp.get("userSalt");
  const wallet = sp.get("wallet");

  const rpcUrl = LIGHTHOUSE_WEB_CONFIG.network.rpcUrl;
  const transport = createHttpJsonRpcTransport(rpcUrl, { timeoutMs: 6000 });
  const settings = readRelayerEnvSettings();

  try {
    const validIdentity =
      qx &&
      qy &&
      rpIdHash &&
      allowedOrigin &&
      userSalt &&
      isHex(qx) &&
      size(qx) === 32 &&
      isHex(qy) &&
      size(qy) === 32 &&
      isHex(rpIdHash) &&
      size(rpIdHash) === 32 &&
      isHex(userSalt) &&
      size(userSalt) === 32;

    const explicitWallet =
      wallet && isAddress(wallet, { strict: false }) ? getAddress(wallet) : null;

    const [inspection, relayer] = await Promise.all([
      inspectWalletOnChain(
        transport,
        validIdentity
          ? {
              ownerPubKeyX: qx as `0x${string}`,
              ownerPubKeyY: qy as `0x${string}`,
              rpIdHash: rpIdHash as `0x${string}`,
              allowedOrigin,
              userSalt: userSalt as `0x${string}`,
              explicitWallet
            }
          : { explicitWallet }
      ),
      getRelayerPublicStatus(transport, settings)
    ]);

    return NextResponse.json({
      checkedAt: new Date().toISOString(),
      rpcReachable: inspection.rpcReachable,
      chainId: inspection.chainId,
      blockNumber: inspection.blockNumber,
      factory: {
        configured: inspection.factoryConfigured,
        address: inspection.factoryAddress,
        implementationAddress: inspection.implementationAddress
      },
      wallet: {
        address: inspection.walletAddress,
        predictedMatchesFactory: inspection.predictedMatchesFactory,
        deployed: inspection.deployed,
        ownerVerifiedOnChain: inspection.ownerVerifiedOnChain,
        nonce: inspection.nonce,
        nativeBalanceWei: inspection.nativeBalanceWei,
        erc20: {
          configured: inspection.erc20Configured,
          address: inspection.erc20Address,
          symbol: inspection.erc20Symbol,
          decimals: inspection.erc20Decimals,
          balanceRaw: inspection.erc20BalanceRaw
        }
      },
      relayer
    });
  } catch {
    const relayer = await getRelayerPublicStatus(null, settings);
    return NextResponse.json({
      checkedAt: new Date().toISOString(),
      rpcReachable: false,
      chainId: null,
      blockNumber: null,
      factory: {
        configured: Boolean(LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory),
        address: LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory,
        implementationAddress: null
      },
      wallet: {
        address: wallet && isAddress(wallet, { strict: false }) ? getAddress(wallet) : null,
        predictedMatchesFactory: null,
        deployed: false,
        ownerVerifiedOnChain: null,
        nonce: null,
        nativeBalanceWei: null,
        erc20: {
          configured: Boolean(LIGHTHOUSE_WEB_CONFIG.deployments.mockUsdc),
          address: LIGHTHOUSE_WEB_CONFIG.deployments.mockUsdc,
          symbol: "MockUSDC",
          decimals: 6,
          balanceRaw: null
        }
      },
      relayer
    });
  }
}
