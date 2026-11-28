import { NextRequest, NextResponse } from "next/server";
import {
  analyzeFirmwareBuffer,
  buildSyntheticFirmwareArtifact,
} from "@/lib/pqc/binary-analyzer";
import { getAlgorithmById, getFamilyBySlug } from "@/lib/pqc/catalog";
import { generateCycloneDxCbom } from "@/lib/pqc/cbom";
import { evaluatePqcAssurance } from "@/lib/pqc/envelope-engine";
import type { AssessmentResult } from "@/lib/pqc/types";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const familySlug = request.nextUrl.searchParams.get("familySlug") ?? "controller-x7";
  const algorithmId = request.nextUrl.searchParams.get("algorithmId") ?? "hybrid-mldsa65-ecdsa";
  const sizeParam = request.nextUrl.searchParams.get("firmwareSizeKib");
  const sizeKib = sizeParam ? Number(sizeParam) : undefined;

  const family = getFamilyBySlug(familySlug);
  const algorithm = getAlgorithmById(algorithmId);
  const { buffer, fileName } = buildSyntheticFirmwareArtifact(family, sizeKib);
  const binary = analyzeFirmwareBuffer(buffer, fileName, family.romCurrentAlg);
  const assessment = evaluatePqcAssurance({ family, algorithm, binary });
  const cbom = generateCycloneDxCbom(assessment);

  return new NextResponse(JSON.stringify(cbom, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/vnd.cyclonedx+json; charset=utf-8",
      "Content-Disposition": `attachment; filename="cbom-${family.slug}-${algorithm.id}.json"`,
    },
  });
}

export async function POST(request: NextRequest) {
  try {
    const assessment = (await request.json()) as AssessmentResult;
    const cbom = generateCycloneDxCbom(assessment);
    return NextResponse.json(cbom, {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.cyclonedx+json; charset=utf-8",
      },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Invalid assessment payload";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
