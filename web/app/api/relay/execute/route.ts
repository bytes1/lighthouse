import { NextRequest, NextResponse } from "next/server";
import { createHttpJsonRpcTransport } from "@lighthouse/sdk";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import {
  checkRelayerSecurityGates,
  readRelayerEnvSettings,
  relayGasKey,
  validateAndRelayOwnerOperation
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
  if (parsedBody?.gasKeyCalldata !== undefined) {
    if (!request.headers.get("origin") || !request.headers.get("host")) {
      return NextResponse.json({ error: "Origin required." }, { status: 403 });
    }
    try {
      const result = await relayGasKey(transport, settings, parsedBody);
      if (!result.txHash) {
        return NextResponse.json({ error: result.error ?? "Relay rejected. Check sponsorship and transaction limits." }, { status: 502 });
      }
      return NextResponse.json({
        txHash: result.txHash, grantId: result.grantId, feePayerStatus: result.feePayerStatus, uncertain: !result.ok
      }, { status: result.ok ? 200 : 202 });
    } catch {
      return NextResponse.json({ error: "GasKey validation or simulation failed. Refresh the wallet and grant before reviewing again." }, { status: 400 });
    }
  }
  const result = await validateAndRelayOwnerOperation({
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
    feePayerStatus: result.feePayerStatus,
    explorerUrl: `${LIGHTHOUSE_WEB_CONFIG.network.explorerUrl}/tx/${result.txHash}`
  }, { status: result.status });
}
