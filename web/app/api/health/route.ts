import { NextResponse } from "next/server";
import { LIGHTHOUSE_WEB_CONFIG, hasCustomLighthouseDeployment } from "@/config/lighthouse";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    service: "lighthouse-web",
    database: "none",
    chainId: LIGHTHOUSE_WEB_CONFIG.network.chainId,
    network: LIGHTHOUSE_WEB_CONFIG.network.name,
    lighthouseDeployed: hasCustomLighthouseDeployment(),
    timestamp: new Date().toISOString()
  });
}
