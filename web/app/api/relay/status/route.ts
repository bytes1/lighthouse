import { NextRequest, NextResponse } from "next/server";
import {
  createHttpJsonRpcTransport,
  getTransactionByHash,
  getTransactionReceipt
} from "@lighthouse/sdk";
import { type Hex, isHex, size } from "viem";
import { LIGHTHOUSE_WEB_CONFIG } from "@/config/lighthouse";
import type { FeePayerStatus } from "@/lib/lighthouse/activityStore";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  const txHash = request.nextUrl.searchParams.get("txHash");
  if (!txHash || !isHex(txHash) || size(txHash) !== 32) {
    return NextResponse.json({ error: "Valid 32-byte txHash is required." }, { status: 400 });
  }

  const transport = createHttpJsonRpcTransport(LIGHTHOUSE_WEB_CONFIG.network.rpcUrl, {
    timeoutMs: 6000
  });

  try {
    const [rpcTx, receipt] = await Promise.all([
      getTransactionByHash(transport, txHash as Hex),
      getTransactionReceipt(transport, txHash as Hex)
    ]);

    if (!receipt) {
      return NextResponse.json({
        txHash,
        status: "PENDING",
        inMempool: rpcTx !== null,
        blockNumber: null,
        actualFeeWei: null,
        feePayerStatus: "FEE_ATTRIBUTION_INCONCLUSIVE" satisfies FeePayerStatus,
        explorerUrl: `${LIGHTHOUSE_WEB_CONFIG.network.explorerUrl}/tx/${txHash}`
      });
    }

    const actualFeeWei = (receipt.gasUsed * receipt.effectiveGasPrice).toString();
    const is0x53 = rpcTx?.type?.toLowerCase() === "0x53" || receipt.type?.toLowerCase() === "0x53";
    // Receipts on Pharos 0x53 omit a payer field; avoid claiming native sponsorship confirmation without settlement reconciliation.
    const feePayerStatus: FeePayerStatus = is0x53
      ? "FEE_ATTRIBUTION_INCONCLUSIVE"
      : "RELAYER_FUNDED";

    return NextResponse.json({
      txHash,
      status: receipt.succeeded ? "CONFIRMED" : "REVERTED",
      txType: rpcTx?.type ?? receipt.type ?? "unknown",
      blockNumber: receipt.blockNumber.toString(),
      gasUsed: receipt.gasUsed.toString(),
      effectiveGasPriceWei: receipt.effectiveGasPrice.toString(),
      actualFeeWei,
      feePayerStatus,
      explorerUrl: `${LIGHTHOUSE_WEB_CONFIG.network.explorerUrl}/tx/${txHash}`
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: err instanceof Error ? err.message : "Failed querying transaction status"
      },
      { status: 502 }
    );
  }
}
