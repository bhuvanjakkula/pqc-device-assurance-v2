"use client";

import type { MoscaRiskProfile } from "@/lib/pqc/types";
import { Flame, Radar } from "lucide-react";

export function MoscaFleetPanel({
  fleetMosca,
  quantumHorizonYears,
  onHorizonChange,
  onSelectFamily,
}: {
  fleetMosca: MoscaRiskProfile[];
  quantumHorizonYears: number;
  onHorizonChange: (years: number) => void;
  onSelectFamily: (slug: string) => void;
}) {
  const totalExposure = fleetMosca.reduce((acc, f) => acc + f.avoidedTruckRollExposureUsd, 0);
  const criticalCount = fleetMosca.filter((f) => f.riskTier === "CRITICAL_HNDL").length;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Radar className="w-5 h-5 text-amber-400" />
              <h3 className="text-base font-semibold text-slate-100">
                Fleet-Wide Mosca&apos;s Theorem (X + Y &gt; Z) HNDL Risk Prioritizer
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Ranks device families by Data Shelf-Life (X) + Fleet Migration Lead Time (Y) vs. Cryptographically Relevant Quantum Computer Horizon (Z).
            </p>
          </div>
          <div className="flex items-center gap-4">
            <div className="text-right">
              <div className="text-[11px] text-slate-400">CRQC Horizon (Z)</div>
              <div className="text-lg font-mono font-bold text-cyan-300">{quantumHorizonYears} yrs</div>
            </div>
            <input
              type="range"
              min={5}
              max={18}
              value={quantumHorizonYears}
              onChange={(e) => onHorizonChange(Number(e.target.value))}
              className="w-36 accent-cyan-400 cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 mt-4">
          <div className="rounded-lg border border-rose-500/30 bg-rose-950/20 p-3.5">
            <div className="text-xs text-rose-300">Critical HNDL Fleets</div>
            <div className="text-2xl font-bold font-mono text-rose-200 mt-0.5">{criticalCount}</div>
          </div>
          <div className="rounded-lg border border-slate-800 bg-slate-900/60 p-3.5">
            <div className="text-xs text-slate-400">Tracked Deployed Units</div>
            <div className="text-2xl font-bold font-mono text-slate-100 mt-0.5">
              {fleetMosca.reduce((a, b) => a + b.fleetSize, 0).toLocaleString()}
            </div>
          </div>
          <div className="rounded-lg border border-amber-500/30 bg-amber-950/20 p-3.5">
            <div className="text-xs text-amber-300">Field Truck-Roll Exposure (If Unmigrated)</div>
            <div className="text-2xl font-bold font-mono text-amber-200 mt-0.5">
              ${(totalExposure / 1_000_000).toFixed(1)}M
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {fleetMosca.map((item) => {
          const tierStyle =
            item.riskTier === "CRITICAL_HNDL"
              ? "border-rose-500/40 bg-rose-500/15 text-rose-300"
              : item.riskTier === "HIGH_PRIORITY"
                ? "border-amber-500/40 bg-amber-500/15 text-amber-300"
                : item.riskTier === "MODERATE"
                  ? "border-cyan-500/40 bg-cyan-500/15 text-cyan-300"
                  : "border-emerald-500/40 bg-emerald-500/15 text-emerald-300";

          return (
            <div
              key={item.familySlug}
              className="rounded-xl border border-slate-800 bg-[#0e1525] p-4 flex flex-col justify-between gap-3"
            >
              <div>
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h4 className="text-sm font-semibold text-slate-100">{item.productName}</h4>
                    <div className="text-xs text-slate-400 font-mono">
                      {item.familySlug} · {item.fleetSize.toLocaleString()} units
                    </div>
                  </div>
                  <span
                    className={`inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded border ${tierStyle}`}
                  >
                    {item.riskTier === "CRITICAL_HNDL" && <Flame className="w-3 h-3" />}
                    {item.riskTier}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-2 mt-3 text-xs font-mono">
                  <div className="rounded bg-slate-900 p-2 border border-slate-800">
                    <span className="text-slate-500 block text-[10px]">Shelf-Life (X)</span>
                    {item.xDataShelfLifeYears} yrs
                  </div>
                  <div className="rounded bg-slate-900 p-2 border border-slate-800">
                    <span className="text-slate-500 block text-[10px]">Migration (Y)</span>
                    {item.yMigrationLeadTimeYears} yrs
                  </div>
                  <div className="rounded bg-slate-900 p-2 border border-slate-800">
                    <span className="text-slate-500 block text-[10px]">Urgency Gap</span>
                    <span className={item.urgencyGapYears > 0 ? "text-rose-400" : "text-emerald-400"}>
                      {item.urgencyGapYears > 0 ? `+${item.urgencyGapYears}` : item.urgencyGapYears} yrs
                    </span>
                  </div>
                </div>

                <p className="text-xs text-slate-300 mt-3">{item.recommendedAction}</p>
              </div>

              <div className="flex items-center justify-between pt-2 border-t border-slate-800 text-xs">
                <span className="text-slate-400">
                  Truck-roll risk:{" "}
                  <strong className="text-slate-200 font-mono">
                    ${(item.avoidedTruckRollExposureUsd / 1_000_000).toFixed(2)}M
                  </strong>
                </span>
                <button
                  onClick={() => onSelectFamily(item.familySlug)}
                  className="text-cyan-400 hover:text-cyan-300 font-semibold cursor-pointer"
                >
                  Inspect Envelope →
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
