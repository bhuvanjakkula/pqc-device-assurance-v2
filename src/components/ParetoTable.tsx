"use client";

import type { ParetoCandidate } from "@/lib/pqc/types";
import { CheckCircle2, Sparkles, AlertTriangle, XCircle } from "lucide-react";

export function ParetoTable({
  candidates,
  activeAlgorithmId,
  onSelectAlgorithm,
}: {
  candidates: ParetoCandidate[];
  activeAlgorithmId: string;
  onSelectAlgorithm: (algorithmId: string) => void;
}) {
  return (
    <div className="rounded-xl border border-slate-800 bg-[#0e1525] overflow-hidden">
      <div className="p-4 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-slate-100">
            Multi-Objective PQC Pareto Substitution Matrix (9 NIST / IETF Schemes)
          </h3>
          <p className="text-xs text-slate-400">
            Evaluated live across Flash Slot B, Peak Boot SRAM (Streaming/Buffered), CPU Verify Latency, Header TLV, and OTA MTU.
          </p>
        </div>
        <span className="inline-flex items-center gap-1.5 text-xs px-2.5 py-1 rounded-full bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
          <Sparkles className="w-3.5 h-3.5" /> Pareto Frontier Highlighted
        </span>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-900/70 text-slate-400 uppercase tracking-wider border-b border-slate-800">
            <tr>
              <th className="px-4 py-3">Algorithm</th>
              <th className="px-3 py-3">Standard</th>
              <th className="px-3 py-3">Flash Fit</th>
              <th className="px-3 py-3">Boot SRAM</th>
              <th className="px-3 py-3">Verify Latency</th>
              <th className="px-3 py-3">Header TLV</th>
              <th className="px-3 py-3">Status</th>
              <th className="px-3 py-3">Score</th>
              <th className="px-4 py-3 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-800/80">
            {candidates.map((c) => {
              const isSelected = c.algorithmId === activeAlgorithmId;
              return (
                <tr
                  key={c.algorithmId}
                  className={`transition-colors ${
                    isSelected ? "bg-cyan-950/35" : "hover:bg-slate-900/50"
                  }`}
                >
                  <td className="px-4 py-3 font-medium text-slate-100">
                    <div className="flex items-center gap-2">
                      <span>{c.name}</span>
                      {c.paretoOptimal && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 font-semibold">
                          PARETO
                        </span>
                      )}
                      {c.stateful && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300 border border-purple-500/40">
                          STATEFUL
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-3 py-3 text-slate-400 font-mono">{c.standard}</td>
                  <td className="px-3 py-3 font-mono">
                    <span className={c.flashFitPct > 100 ? "text-rose-400" : "text-slate-200"}>
                      {c.totalImageKib} KiB ({c.flashFitPct}%)
                    </span>
                  </td>
                  <td className="px-3 py-3 font-mono">
                    <span className={c.ramFitPct > 100 ? "text-rose-400" : "text-slate-200"}>
                      {c.peakRamKib} KiB
                    </span>
                    <span className="block text-[10px] text-slate-500">{c.ramMode}</span>
                  </td>
                  <td className="px-3 py-3 font-mono">
                    <span className={c.latencyFitPct > 100 ? "text-amber-400" : "text-slate-200"}>
                      {c.bootLatencyMs} ms
                    </span>
                  </td>
                  <td className="px-3 py-3 font-mono">
                    <span className={!c.headerFits ? "text-rose-400" : "text-slate-200"}>
                      {c.headerConsumedBytes} B
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    {c.feasible ? (
                      <span className="inline-flex items-center gap-1 text-emerald-400 font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Clean Fit
                      </span>
                    ) : c.feasibleWithControls ? (
                      <span className="inline-flex items-center gap-1 text-amber-400 font-medium">
                        <AlertTriangle className="w-3.5 h-3.5" /> Compensable
                      </span>
                    ) : (
                      <span
                        className="inline-flex items-center gap-1 text-rose-400 font-medium"
                        title={c.blockingReasons.join(", ")}
                      >
                        <XCircle className="w-3.5 h-3.5" /> Blocked
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-3 font-mono font-bold text-slate-100">
                    {c.compositeScore}/100
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      onClick={() => onSelectAlgorithm(c.algorithmId)}
                      disabled={isSelected}
                      className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 cursor-default"
                          : "bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700"
                      }`}
                    >
                      {isSelected ? "Active" : "Adopt"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
