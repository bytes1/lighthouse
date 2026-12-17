import { NextRequest, NextResponse } from "next/server";
import { createHttpJsonRpcTransport } from "@lighthouse/sdk";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import {
  checkRelayerSecurityGates,
  readRelayerEnvSettings,
  validateAndRelayDeployWallet
} from "@/lib/server/relayer";

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const rawBody = await request.text();
  const settings = readRelayerEnvSettings();
  const gate = checkRelayerSecurityGates({
    settings,
    originHeader: request.headers.get("origin"),
    hostHeader: request.headers.get("host"),
    authTokenHeader: request.headers.get("x-relayer-token"),
    bodyBytes: new TextEncoder().encode(rawBody).length,
    clientKey: request.headers.get("x-forwarded-for") ?? "local"
  });

  if (!gate.ok) {
    return NextResponse.json({ error: gate.error, code: gate.code }, { status: gate.status ?? 403 });
  }

  let parsedBody: Record<string, unknown>;
  try {
    parsedBody = JSON.parse(rawBody) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid JSON payload", code: "INVALID_JSON" }, { status: 400 });
  }

  const transport = createHttpJsonRpcTransport(LIGHTHOUSE_WEB_CONFIG.network.rpcUrl, {
    timeoutMs: 10_000
  });
  const result = await validateAndRelayDeployWallet({
    transport,
    settings,
    trustedFactoryAddress: LIGHTHOUSE_WEB_CONFIG.deployments.walletFactory,
    expectedChainId: LIGHTHOUSE_WEB_CONFIG.network.chainId,
    body: parsedBody
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, code: result.code, feePayerStatus: result.feePayerStatus },
      { status: result.status }
    );
  }

  return NextResponse.json({
    txHash: result.txHash,
    uncertain: result.status === 202,
    walletAddress: result.walletAddress,
    feePayerStatus: result.feePayerStatus,
    explorerUrl: `${LIGHTHOUSE_WEB_CONFIG.network.explorerUrl}/tx/${result.txHash}`
  }, { status: result.status });
}
