import { NextRequest, NextResponse } from "next/server";
import { createSignedAttestation } from "@/lib/pqc/attestation";
import type { AssessmentResult } from "@/lib/pqc/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const assessment = (await request.json()) as AssessmentResult;
    if (!assessment?.assessmentId || !assessment?.binary?.sha256) {
      return NextResponse.json(
        { error: "Valid AssessmentResult payload required for signing" },
        { status: 400 }
      );
    }
    const bundle = createSignedAttestation(assessment);
    return NextResponse.json(bundle, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to sign attestation";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
