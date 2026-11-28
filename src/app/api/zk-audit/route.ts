import { NextRequest, NextResponse } from "next/server";
import { buildSelectiveDisclosureAuditProof } from "@/lib/pqc/zk-audit-proof";
import type { AssessmentResult } from "@/lib/pqc/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      assessment: AssessmentResult;
      discloseKeys?: string[];
    };
    if (!body?.assessment?.assessmentId) {
      return NextResponse.json({ error: "Valid AssessmentResult required" }, { status: 400 });
    }
    const bundle = buildSelectiveDisclosureAuditProof(body.assessment, body.discloseKeys);
    return NextResponse.json(bundle);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Selective-disclosure proof failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
