import { NextRequest, NextResponse } from "next/server";
import { getFamilyBySlug } from "@/lib/pqc/catalog";
import { simulateTlsAndPkiChains } from "@/lib/pqc/tls-pki-simulator";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  try {
    const body = (await request.json()) as { familySlug?: string };
    const family = getFamilyBySlug(body.familySlug ?? "controller-x7");
    const result = simulateTlsAndPkiChains(family);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "TLS/PKI simulation failed";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
