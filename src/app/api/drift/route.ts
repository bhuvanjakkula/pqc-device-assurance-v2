import { NextRequest, NextResponse } from "next/server";
import { getAlgorithmById, getFamilyBySlug } from "@/lib/pqc/catalog";
import { forecastPqcCliffDrift } from "@/lib/pqc/drift-forecaster";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      familySlug?: string;
      algorithmId?: string;
      currentBaseKib?: number;
      growthKibPerRelease?: number;
      horizonReleases?: number;
    };

    const family = getFamilyBySlug(body.familySlug ?? "controller-x7");
    const algorithm = getAlgorithmById(body.algorithmId ?? "hybrid-mldsa65-ecdsa");
    const forecast = forecastPqcCliffDrift({
      family,
      algorithm,
      currentBaseKib: body.currentBaseKib ?? family.baselineFirmwareKib,
      growthKibPerRelease: body.growthKibPerRelease,
      horizonReleases: body.horizonReleases ?? 12,
    });

    return NextResponse.json(forecast);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Drift forecast failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
