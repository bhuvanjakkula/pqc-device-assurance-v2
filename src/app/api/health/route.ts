import { NextResponse } from "next/server";
import { DEVICE_FAMILIES, PQC_ALGORITHMS } from "@/lib/pqc/catalog";

export const runtime = "nodejs";

export async function GET() {
  return NextResponse.json({
    status: "ok",
    engine: "PQC Device Assurance Engine",
    version: "2.0.0",
    environment: process.env.VERCEL ? "vercel-serverless" : "local-node",
    region: process.env.VERCEL_REGION ?? "local",
    nodeVersion: process.version,
    familiesLoaded: DEVICE_FAMILIES.length,
    algorithmsLoaded: PQC_ALGORITHMS.length,
    timestamp: new Date().toISOString(),
  });
}
