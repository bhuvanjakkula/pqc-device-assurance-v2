import { NextRequest, NextResponse } from "next/server";
import {
  analyzeFirmwareBuffer,
  buildSyntheticFirmwareArtifact,
} from "@/lib/pqc/binary-analyzer";
import { getAlgorithmById, getFamilyBySlug } from "@/lib/pqc/catalog";
import { evaluatePqcAssurance } from "@/lib/pqc/envelope-engine";
import type { DeviceFamily } from "@/lib/pqc/types";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const contentType = request.headers.get("content-type") ?? "";
    let family: DeviceFamily;
    let algorithmId = "hybrid-mldsa65-ecdsa";
    let appliedControls: string[] = [];
    let quantumHorizonYears = 9;
    let buffer: Buffer;
    let fileName: string;

    if (contentType.includes("multipart/form-data")) {
      const formData = await request.formData();
      const familySlug = String(formData.get("familySlug") ?? "controller-x7");
      const customFamilyJson = formData.get("customFamily");
      family = customFamilyJson
        ? (JSON.parse(String(customFamilyJson)) as DeviceFamily)
        : getFamilyBySlug(familySlug);
      algorithmId = String(formData.get("algorithmId") ?? "hybrid-mldsa65-ecdsa");
      const controlsRaw = formData.get("appliedControls");
      if (controlsRaw) {
        appliedControls = JSON.parse(String(controlsRaw)) as string[];
      }
      const horizonRaw = Number(formData.get("quantumHorizonYears") ?? "9");
      if (Number.isFinite(horizonRaw)) quantumHorizonYears = horizonRaw;

      const uploaded = formData.get("file");
      if (uploaded && uploaded instanceof File && uploaded.size > 0) {
        const arrayBuf = await uploaded.arrayBuffer();
        buffer = Buffer.from(arrayBuf);
        fileName = uploaded.name;
      } else {
        const synth = buildSyntheticFirmwareArtifact(family);
        buffer = synth.buffer;
        fileName = synth.fileName;
      }
    } else {
      const body = (await request.json()) as {
        familySlug?: string;
        customFamily?: DeviceFamily;
        algorithmId?: string;
        firmwareSizeKib?: number;
        fileName?: string;
        appliedControls?: string[];
        quantumHorizonYears?: number;
      };

      family = body.customFamily ?? getFamilyBySlug(body.familySlug ?? "controller-x7");
      algorithmId = body.algorithmId ?? "hybrid-mldsa65-ecdsa";
      appliedControls = Array.isArray(body.appliedControls) ? body.appliedControls : [];
      if (typeof body.quantumHorizonYears === "number") {
        quantumHorizonYears = body.quantumHorizonYears;
      }

      const synth = buildSyntheticFirmwareArtifact(
        family,
        body.firmwareSizeKib,
        body.fileName
      );
      buffer = synth.buffer;
      fileName = synth.fileName;
    }

    const algorithm = getAlgorithmById(algorithmId);
    const binary = analyzeFirmwareBuffer(buffer, fileName, family.romCurrentAlg);
    const result = evaluatePqcAssurance({
      family,
      algorithm,
      binary,
      appliedControls,
      quantumHorizonYears,
    });

    return NextResponse.json(result, { status: 200 });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Failed to evaluate PQC assurance";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
