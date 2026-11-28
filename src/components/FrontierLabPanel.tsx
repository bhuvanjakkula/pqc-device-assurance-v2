"use client";

import { useCallback, useEffect, useState } from "react";
import type { AssessmentResult } from "@/lib/pqc/types";
import type { LmsLabProof, LatticeMathBenchmark } from "@/lib/pqc/pqc-crypto-lab";
import type { DriftForecastResult } from "@/lib/pqc/drift-forecaster";
import type { ScaAnalysisResult } from "@/lib/pqc/sca-analyzer";
import type { BootFaultScenario, BootSimulationResult } from "@/lib/pqc/boot-simulator";
import {
  AlertTriangle,
  CheckCircle2,
  Cpu,
  FlaskConical,
  Lock,
  Play,
  ShieldAlert,
  TrendingUp,
  Zap,
} from "lucide-react";

export function FrontierLabPanel({ assessment }: { assessment: AssessmentResult }) {
  // 1. Real PQC Crypto Lab state
  const [treeHeight, setTreeHeight] = useState(4);
  const [leafIndex, setLeafIndex] = useState(0);
  const [labData, setLabData] = useState<{
    lmsProof: LmsLabProof;
    latticeBench: LatticeMathBenchmark;
  } | null>(null);
  const [labLoading, setLabLoading] = useState(false);

  // 2. Cliff Drift Forecaster state
  const [growthRate, setGrowthRate] = useState(
    Math.max(2, Math.round(assessment.family.slotBKib * 0.015))
  );
  const [drift, setDrift] = useState<DriftForecastResult | null>(null);

  // 3. SCA/FI & Boot Fault Simulator state
  const [faultScenario, setFaultScenario] = useState<BootFaultScenario>("NOMINAL");
  const [scaData, setScaData] = useState<{
    sca: ScaAnalysisResult;
    bootSim: BootSimulationResult;
  } | null>(null);

  const runCryptoLab = useCallback(
    async (h: number, q: number) => {
      setLabLoading(true);
      try {
        const res = await fetch("/api/pqc-lab", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            firmwareSha256: assessment.binary.sha256,
            treeHeight: h,
            leafIndex: q,
            nttIterations: 12,
          }),
        });
        if (res.ok) setLabData(await res.json());
      } finally {
        setLabLoading(false);
      }
    },
    [assessment.binary.sha256]
  );

  useEffect(() => {
    runCryptoLab(treeHeight, leafIndex);
  }, [runCryptoLab, treeHeight, leafIndex]);

  useEffect(() => {
    fetch("/api/drift", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        familySlug: assessment.family.slug,
        algorithmId: assessment.algorithm.id,
        currentBaseKib: assessment.binary.sizeKib,
        growthKibPerRelease: growthRate,
        horizonReleases: 12,
      }),
    })
      .then((r) => r.json())
      .then((d: DriftForecastResult) => setDrift(d))
      .catch(() => null);
  }, [assessment.family.slug, assessment.algorithm.id, assessment.binary.sizeKib, growthRate]);

  useEffect(() => {
    fetch("/api/sca", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        familySlug: assessment.family.slug,
        algorithmId: assessment.algorithm.id,
        baseLatencyMs: assessment.envelope.bootLatencyMs,
        baseRamKib: assessment.envelope.peakBootRamKib,
        faultScenario,
      }),
    })
      .then((r) => r.json())
      .then((d: { sca: ScaAnalysisResult; bootSim: BootSimulationResult }) => setScaData(d))
      .catch(() => null);
  }, [
    assessment.family.slug,
    assessment.algorithm.id,
    assessment.envelope.bootLatencyMs,
    assessment.envelope.peakBootRamKib,
    faultScenario,
  ]);

  return (
    <div className="space-y-6">
      {/* SECTION 1: LIVE POST-QUANTUM CRYPTO LAB (REAL LMS-WOTS+ MERKLE + ML-DSA RING R_q) */}
      <section className="rounded-xl border border-slate-800 bg-[#0e1525] p-5 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <FlaskConical className="w-5 h-5 text-cyan-400" />
              <h3 className="text-base font-semibold text-slate-100">
                Live Post-Quantum Cryptographic Execution Lab
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Executes genuine SP 800-208 Merkle-WOTS+ stateful signing &amp; verification over this firmware&apos;s SHA-256 plus real FIPS 204 Ring R_q polynomial arithmetic (q = 8,380,417).
            </p>
          </div>
          <div className="flex items-center gap-2">
            <select
              value={treeHeight}
              onChange={(e) => {
                setTreeHeight(Number(e.target.value));
                setLeafIndex(0);
              }}
              className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
            >
              <option value={3}>Merkle H=3 (8 leaves)</option>
              <option value={4}>Merkle H=4 (16 leaves)</option>
              <option value={5}>Merkle H=5 (32 leaves)</option>
            </select>
            <button
              onClick={() =>
                setLeafIndex((prev) => (prev + 1 < (1 << treeHeight) ? prev + 1 : 0))
              }
              disabled={labLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              Sign Next OTA Leaf (q={leafIndex + 1 < (1 << treeHeight) ? leafIndex + 1 : 0})
            </button>
          </div>
        </div>

        {labData && (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Hybrid Ed25519 + LMS-WOTS+ Card */}
            <div className="rounded-lg border border-emerald-500/30 bg-slate-950/70 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-emerald-300 flex items-center gap-1.5">
                  <Lock className="w-4 h-4" /> {labData.lmsProof.scheme}
                </span>
                <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-mono font-bold">
                  {labData.lmsProof.hybridDualVerified ? "DUAL VERIFIED" : "FAILED"}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                <div className="rounded bg-slate-900 p-2 border border-slate-800">
                  <span className="text-slate-500 block">Leaf State q</span>
                  {labData.lmsProof.leafIndexUsed} / {labData.lmsProof.maxLeaves - 1}
                </div>
                <div className="rounded bg-slate-900 p-2 border border-slate-800">
                  <span className="text-slate-500 block">Remaining Keys</span>
                  <span className={labData.lmsProof.remainingSignatures < 4 ? "text-rose-400" : "text-cyan-300"}>
                    {labData.lmsProof.remainingSignatures} left
                  </span>
                </div>
                <div className="rounded bg-slate-900 p-2 border border-slate-800">
                  <span className="text-slate-500 block">Sign / Verify</span>
                  {labData.lmsProof.signMs}ms / {labData.lmsProof.verifyMs}ms
                </div>
              </div>
              <div className="font-mono text-[11px] space-y-1 text-slate-400 break-all">
                <div>
                  <span className="text-slate-500">Merkle Root:</span>{" "}
                  <span className="text-cyan-300">{labData.lmsProof.merkleRootHex}</span>
                </div>
                <div>
                  <span className="text-slate-500">Auth Path ({labData.lmsProof.treeHeight} nodes):</span>{" "}
                  {labData.lmsProof.authPathNodes.join(" → ")}
                </div>
                <div>
                  <span className="text-slate-500">WOTS+ Sig ({labData.lmsProof.wotsSignatureBytes} B):</span>{" "}
                  {labData.lmsProof.signaturePreviewHex}
                </div>
              </div>
            </div>

            {/* Real ML-DSA Ring R_q Arithmetic Benchmark */}
            <div className="rounded-lg border border-indigo-500/30 bg-slate-950/70 p-4 space-y-2.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-indigo-300 flex items-center gap-1.5">
                  <Cpu className="w-4 h-4" /> FIPS 204 ML-DSA Ring Arithmetic ({labData.latticeBench.ring})
                </span>
                <span className="px-2 py-0.5 rounded bg-indigo-500/20 text-indigo-200 font-mono">
                  q = {labData.latticeBench.modulusQ.toLocaleString()}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-2 font-mono text-[11px]">
                <div className="rounded bg-slate-900 p-2 border border-slate-800">
                  <span className="text-slate-500 block">Throughput</span>
                  {labData.latticeBench.opsPerSec.toLocaleString()} mul/s
                </div>
                <div className="rounded bg-slate-900 p-2 border border-slate-800">
                  <span className="text-slate-500 block">||z||_∞ Sample</span>
                  {labData.latticeBench.infinityNormSample.toLocaleString()}
                </div>
                <div className="rounded bg-slate-900 p-2 border border-slate-800">
                  <span className="text-slate-500 block">γ₁ Bound Check</span>
                  <span className="text-emerald-400">
                    {labData.latticeBench.normCheckPassed ? "PASS (< γ₁)" : "REJECT"}
                  </span>
                </div>
              </div>
              <div className="font-mono text-[11px] text-slate-400">
                <span className="text-slate-500">Sample Negacyclic Product Coeffs mod q:</span>
                <div className="mt-1 p-2 rounded bg-slate-900 border border-slate-800 text-cyan-200 overflow-x-auto">
                  [{labData.latticeBench.sampleCoeffPreview.join(", ")}]
                </div>
              </div>
            </div>
          </div>
        )}
      </section>

      {/* SECTION 2: PQC CLIFF DRIFT TRAJECTORY FORECASTER + SVG CHART */}
      {drift && (
        <section className="rounded-xl border border-slate-800 bg-[#0e1525] p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <TrendingUp className="w-5 h-5 text-amber-400" />
                <h3 className="text-base font-semibold text-slate-100">
                  PQC Cliff Drift Trajectory Forecaster (12 Upcoming Releases)
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">{drift.recommendation}</p>
            </div>
            <div className="flex items-center gap-3 text-xs">
              <span className="text-slate-400">
                Sprint Growth: <strong className="font-mono text-cyan-300">+{growthRate} KiB/rel</strong>
              </span>
              <input
                type="range"
                min={1}
                max={24}
                value={growthRate}
                onChange={(e) => setGrowthRate(Number(e.target.value))}
                className="w-32 accent-amber-400 cursor-pointer"
              />
            </div>
          </div>

          <DriftSvgChart drift={drift} />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs font-mono">
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-3">
              <span className="text-slate-500 block">Current Headroom</span>
              <span className={drift.currentHeadroomKib < 0 ? "text-rose-400 text-base font-bold" : "text-emerald-400 text-base font-bold"}>
                {drift.currentHeadroomKib > 0 ? `+${drift.currentHeadroomKib}` : drift.currentHeadroomKib} KiB
              </span>
            </div>
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-3">
              <span className="text-slate-500 block">Projected Cliff Crossing</span>
              <span className="text-amber-300 text-base font-bold">
                {drift.cliffCrossingRelease ?? "None (>12 releases)"}
              </span>
            </div>
            <div className="rounded-lg bg-slate-900/80 border border-slate-800 p-3">
              <span className="text-slate-500 block">Recommended CI PR Budget</span>
              <span className="text-cyan-300 text-base font-bold">
                ≤ {drift.maxSafePrDeltaBytes.toLocaleString()} B / PR
              </span>
            </div>
          </div>
        </section>
      )}

      {/* SECTION 3: SIDE-CHANNEL / FAULT INJECTION & BOOT FAULT SIMULATOR */}
      {scaData && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* SCA & Masking Overhead */}
          <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 text-rose-400" />
                Side-Channel (DPA/CPA) &amp; Fault-Injection Hardening
              </h3>
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-900 border border-slate-700 text-cyan-300">
                Score: {scaData.sca.overallHardeningScore}/100
              </span>
            </div>

            {/* Masking Order Impact Table */}
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[11px] font-mono border border-slate-800 rounded-lg overflow-hidden">
                <thead className="bg-slate-900 text-slate-400 uppercase">
                  <tr>
                    <th className="px-2.5 py-2">Masking Order</th>
                    <th className="px-2.5 py-2">Verify ms</th>
                    <th className="px-2.5 py-2">Peak RAM</th>
                    <th className="px-2.5 py-2">WDT / RAM Fit</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800">
                  {scaData.sca.maskingProfiles.map((m) => (
                    <tr key={m.maskingOrder}>
                      <td className="px-2.5 py-2 font-sans text-slate-200">{m.label}</td>
                      <td className="px-2.5 py-2">{m.projectedLatencyMs} ms</td>
                      <td className="px-2.5 py-2">{m.projectedRamKib} KiB</td>
                      <td className="px-2.5 py-2">
                        {m.fitsWdt && m.fitsRam ? (
                          <span className="text-emerald-400">FITS</span>
                        ) : (
                          <span className="text-rose-400">
                            {!m.fitsWdt ? "WDT EXCEEDED " : ""}
                            {!m.fitsRam ? "RAM EXCEEDED" : ""}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Threat Vectors & C Hardening Snippets */}
            <div className="space-y-2.5">
              {scaData.sca.threats.map((t) => (
                <div key={t.id} className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-100">{t.vector}</span>
                    <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300">
                      {t.severity}
                    </span>
                  </div>
                  <p className="text-xs text-slate-400">{t.mitigation}</p>
                  <pre className="rounded bg-slate-950 p-2 text-[10px] font-mono text-emerald-300 overflow-x-auto border border-slate-800">
                    {t.hardeningSnippet}
                  </pre>
                </div>
              ))}
            </div>
          </div>

          {/* Multi-Stage Boot & Fault-Injection Simulator */}
          <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                <Zap className="w-4 h-4 text-amber-400" />
                Secure Boot &amp; Fault-Injection Trace Simulator
              </h3>
              <select
                value={faultScenario}
                onChange={(e) => setFaultScenario(e.target.value as BootFaultScenario)}
                className="rounded-lg bg-slate-900 border border-slate-700 px-2.5 py-1.5 text-xs text-slate-200"
              >
                <option value="NOMINAL">Nominal PQC Secure Boot</option>
                <option value="POWER_LOSS_MID_FLASH">Inject: Power Loss Mid-Flash (62%)</option>
                <option value="TAMPERED_SIGNATURE">Inject: 1-Bit Signature Flip</option>
                <option value="ROLLBACK_DOWNGRADE">Inject: Classical Rollback Replay</option>
                <option value="WDT_STARVATION">Inject: 1st-Order Masked WDT Stress</option>
              </select>
            </div>

            <div
              className={`rounded-lg border p-3 text-xs flex items-center gap-2.5 ${
                scaData.bootSim.outcome === "FIELD_BRICKED"
                  ? "border-rose-500/40 bg-rose-950/30 text-rose-200"
                  : scaData.bootSim.outcome === "BOOT_VERIFIED"
                    ? "border-emerald-500/40 bg-emerald-950/20 text-emerald-200"
                    : "border-amber-500/40 bg-amber-950/20 text-amber-200"
              }`}
            >
              {scaData.bootSim.outcome === "FIELD_BRICKED" ? (
                <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
              ) : (
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
              )}
              <div>
                <div className="font-mono font-bold">{scaData.bootSim.outcome}</div>
                <div>{scaData.bootSim.summary}</div>
              </div>
            </div>

            <div className="space-y-2 font-mono text-[11px]">
              {scaData.bootSim.steps.map((s, idx) => (
                <div
                  key={idx}
                  className="rounded-lg border border-slate-800 bg-slate-950/80 p-2.5 flex items-start gap-3"
                >
                  <span className="text-cyan-400 shrink-0 w-16 text-right">
                    {s.timestampMs.toFixed(2)} ms
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 text-[10px] shrink-0">
                    {s.stage}
                  </span>
                  <span
                    className={
                      s.status === "BRICKED" || s.status === "FAULT"
                        ? "text-rose-300"
                        : s.status === "RECOVERED"
                          ? "text-amber-300"
                          : "text-slate-300"
                    }
                  >
                    {s.action}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}
    </div>
  );
}

function DriftSvgChart({ drift }: { drift: DriftForecastResult }) {
  const width = 760;
  const height = 210;
  const padL = 52;
  const padR = 20;
  const padT = 18;
  const padB = 30;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const maxY = Math.max(
    drift.points[drift.points.length - 1]?.projectedWithPqcKib ?? 500,
    drift.points[0]?.compensatedCeilingKib ?? 500
  ) * 1.08;
  const minY = Math.max(0, (drift.points[0]?.projectedBaseKib ?? 0) * 0.75);
  const rangeY = Math.max(10, maxY - minY);

  const xPos = (idx: number) =>
    padL + (idx / Math.max(1, drift.points.length - 1)) * plotW;
  const yPos = (val: number) =>
    padT + plotH - ((val - minY) / rangeY) * plotH;

  const pqcLine = drift.points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xPos(i).toFixed(1)} ${yPos(p.projectedWithPqcKib).toFixed(1)}`)
    .join(" ");
  const baseLine = drift.points
    .map((p, i) => `${i === 0 ? "M" : "L"} ${xPos(i).toFixed(1)} ${yPos(p.projectedBaseKib).toFixed(1)}`)
    .join(" ");

  const slotBY = yPos(drift.points[0].slotBCeilingKib);
  const compY = yPos(drift.points[0].compensatedCeilingKib);

  return (
    <div className="w-full overflow-x-auto rounded-lg bg-slate-950/90 border border-slate-800 p-3">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full min-w-[540px] h-52">
        {/* Slot B Hard Ceiling */}
        <line x1={padL} y1={slotBY} x2={width - padR} y2={slotBY} stroke="#f43f5e" strokeDasharray="5 4" strokeWidth={1.5} />
        <text x={width - padR - 4} y={slotBY - 5} textAnchor="end" fill="#fda4af" fontSize={10} fontFamily="monospace">
          Slot B PQC Cliff ({drift.points[0].slotBCeilingKib} KiB)
        </text>

        {/* Compensated Ceiling */}
        <line x1={padL} y1={compY} x2={width - padR} y2={compY} stroke="#f59e0b" strokeDasharray="3 4" strokeWidth={1.2} />
        <text x={width - padR - 4} y={compY - 5} textAnchor="end" fill="#fcd34d" fontSize={10} fontFamily="monospace">
          LZ4 Compensated Ceiling ({drift.points[0].compensatedCeilingKib} KiB)
        </text>

        {/* Base Firmware Curve */}
        <path d={baseLine} fill="none" stroke="#64748b" strokeWidth={1.8} />
        {/* Firmware + PQC Curve */}
        <path d={pqcLine} fill="none" stroke="#22d3ee" strokeWidth={2.5} />

        {drift.points.map((p, i) => (
          <g key={p.releaseIndex}>
            <circle
              cx={xPos(i)}
              cy={yPos(p.projectedWithPqcKib)}
              r={3.5}
              fill={p.projectedWithPqcKib > p.slotBCeilingKib ? "#f43f5e" : "#22d3ee"}
            />
            {i % 2 === 0 && (
              <text
                x={xPos(i)}
                y={height - 8}
                textAnchor="middle"
                fill="#94a3b8"
                fontSize={10}
                fontFamily="monospace"
              >
                N+{i}
              </text>
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
