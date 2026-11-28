import { NextRequest, NextResponse } from "next/server";
import {
  runMlDsaRingBenchmark,
  runRealHybridLmsSignAndVerify,
} from "@/lib/pqc/pqc-crypto-lab";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      firmwareSha256?: string;
      treeHeight?: number;
      leafIndex?: number;
      nttIterations?: number;
    };

    const firmwareSha256 =
      body.firmwareSha256 && body.firmwareSha256.length >= 16
        ? body.firmwareSha256
        : "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855";

    const lmsProof = runRealHybridLmsSignAndVerify({
      firmwareSha256,
      treeHeight: body.treeHeight ?? 4,
      leafIndex: body.leafIndex ?? 0,
    });

    const latticeBench = runMlDsaRingBenchmark(
      Math.max(4, Math.min(32, body.nttIterations ?? 12))
    );

    return NextResponse.json({
      lmsProof,
      latticeBench,
      executedAt: new Date().toISOString(),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "PQC Crypto Lab execution failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
