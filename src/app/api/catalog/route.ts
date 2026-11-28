import { NextRequest, NextResponse } from "next/server";
import { DEVICE_FAMILIES, PQC_ALGORITHMS } from "@/lib/pqc/catalog";
import { buildMoscaRisk } from "@/lib/pqc/regulatory";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const horizonParam = Number(request.nextUrl.searchParams.get("quantumHorizonYears") ?? "9");
  const quantumHorizonYears = Number.isFinite(horizonParam)
    ? Math.max(3, Math.min(25, horizonParam))
    : 9;

  const fleetMosca = DEVICE_FAMILIES.map((family) =>
    buildMoscaRisk(family, quantumHorizonYears)
  ).sort((a, b) => b.urgencyGapYears - a.urgencyGapYears);

  return NextResponse.json({
    families: DEVICE_FAMILIES,
    algorithms: PQC_ALGORITHMS,
    fleetMosca,
    quantumHorizonYears,
  });
}
