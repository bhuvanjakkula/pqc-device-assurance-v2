import { NextRequest, NextResponse } from "next/server";
import {
  compileCryptoAgilityHalHeader,
  compileOpaRegoPolicy,
  compileSarif210Report,
} from "@/lib/pqc/policy-compiler";
import type { AssessmentResult } from "@/lib/pqc/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const assessment = (await request.json()) as AssessmentResult;
    if (!assessment?.family || !assessment?.algorithm) {
      return NextResponse.json({ error: "Valid AssessmentResult required" }, { status: 400 });
    }
    return NextResponse.json({
      sarif: compileSarif210Report(assessment),
      opaRego: compileOpaRegoPolicy(assessment),
      cryptoAgilityHal: compileCryptoAgilityHalHeader(assessment),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Policy compilation failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
