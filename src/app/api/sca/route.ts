import { NextRequest, NextResponse } from "next/server";
import {
  simulateSecureBootChain,
  type BootFaultScenario,
} from "@/lib/pqc/boot-simulator";
import { getAlgorithmById, getFamilyBySlug } from "@/lib/pqc/catalog";
import { analyzeSideChannelAndFaultResilience } from "@/lib/pqc/sca-analyzer";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as {
      familySlug?: string;
      algorithmId?: string;
      baseLatencyMs?: number;
      baseRamKib?: number;
      faultScenario?: BootFaultScenario;
    };

    const family = getFamilyBySlug(body.familySlug ?? "controller-x7");
    const algorithm = getAlgorithmById(body.algorithmId ?? "hybrid-mldsa65-ecdsa");
    const baseLatencyMs = body.baseLatencyMs ?? 12.5;
    const baseRamKib = body.baseRamKib ?? algorithm.bootRamStreamingKib;

    const sca = analyzeSideChannelAndFaultResilience({
      family,
      algorithm,
      baseLatencyMs,
      baseRamKib,
    });

    const bootSim = simulateSecureBootChain({
      family,
      algorithm,
      verifyLatencyMs: baseLatencyMs,
      scenario: body.faultScenario ?? "NOMINAL",
    });

    return NextResponse.json({ sca, bootSim });
  } catch (err) {
    const message = err instanceof Error ? err.message : "SCA/Boot simulation failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
