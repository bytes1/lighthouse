import { NextResponse } from "next/server";
import { loadCommittedSecurityLabEvidence } from "@/lib/lighthouse/evidenceLoader";

export const dynamic = "force-dynamic";

export async function GET() {
  const payload = loadCommittedSecurityLabEvidence();
  return NextResponse.json(payload);
}
