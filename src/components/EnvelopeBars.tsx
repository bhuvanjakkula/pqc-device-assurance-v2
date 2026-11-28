"use client";

import type { AssessmentResult } from "@/lib/pqc/types";

export function EnvelopeBars({ assessment }: { assessment: AssessmentResult }) {
  const { family, envelope } = assessment;

  const flashPct = Math.min(100, envelope.flashUtilizationPct);
  const ramPct = Math.min(100, envelope.ramUtilizationPct);
  const latPct = Math.min(100, (envelope.bootLatencyMs / envelope.bootLatencyBudgetMs) * 100);
  const hdrPct = Math.min(100, (envelope.headerConsumedBytes / envelope.headerBudgetBytes) * 100);

  const bootPct = Math.max(4, (family.bootloaderKib / family.totalFlashKib) * 100);
  const slotAPct = (family.slotAKib / family.totalFlashKib) * 100;
  const slotBPct = family.dualBank ? (family.slotBKib / family.totalFlashKib) * 100 : 0;
  const scratchPct = Math.max(0, 100 - bootPct - slotAPct - slotBPct);

  return (
    <div className="space-y-5">
      {/* Dynamic Flash Partition Geometry (always reflects the active family!) */}
      <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              Hardware Flash Partition Map ({family.totalFlashKib.toLocaleString()} KiB Total)
            </h3>
            <p className="text-xs text-slate-400">
              {family.soc} · {family.bootloaderName} ·{" "}
              {family.dualBank ? "Dual-Bank A/B Swap" : "Single-Bank (No Atomic Rollback)"}
            </p>
          </div>
          <span className="text-xs font-mono px-2.5 py-1 rounded bg-slate-900 border border-slate-700 text-cyan-300">
            Slot B Budget: {family.slotBKib.toLocaleString()} KiB
          </span>
        </div>

        <div className="h-9 w-full rounded-lg overflow-hidden flex border border-slate-700/80 text-[11px] font-mono">
          <div
            style={{ width: `${bootPct}%` }}
            className="bg-indigo-600/80 flex items-center justify-center px-1 truncate border-r border-slate-950"
            title={`Bootloader: ${family.bootloaderKib} KiB`}
          >
            Boot {family.bootloaderKib}K
          </div>
          <div
            style={{ width: `${slotAPct}%` }}
            className="bg-cyan-700/70 flex items-center justify-center px-2 truncate border-r border-slate-950"
            title={`Slot A: ${family.slotAKib} KiB`}
          >
            Slot A ({family.slotAKib}K)
          </div>
          {family.dualBank && (
            <div
              style={{ width: `${slotBPct}%` }}
              className={`flex items-center justify-center px-2 truncate border-r border-slate-950 ${
                envelope.flashOverflowKib > 0 ? "bg-rose-600/75" : "bg-emerald-700/70"
              }`}
              title={`Slot B: ${family.slotBKib} KiB`}
            >
              Slot B ({family.slotBKib}K)
            </div>
          )}
          {scratchPct > 1 && (
            <div
              style={{ width: `${scratchPct}%` }}
              className="bg-slate-700/80 flex items-center justify-center px-1 truncate"
              title={`Scratch / NVS: ${family.scratchKib} KiB`}
            >
              {family.scratchKib}K
            </div>
          )}
        </div>
      </div>

      {/* 4 Core Envelope Gauges */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <MetricCard
          title="Staging Slot B (Flash)"
          value={`${envelope.effectiveImageKib} / ${envelope.slotBKib} KiB`}
          sub={`Base ${envelope.baseImageKib} KiB + PQC ${envelope.pqcCodeDeltaKib} KiB (${envelope.flashUtilizationPct}%)`}
          pct={flashPct}
          status={
            envelope.flashOverflowKib > 0
              ? "fail"
              : envelope.flashUtilizationPct > 90
                ? "warn"
                : "pass"
          }
        />
        <MetricCard
          title={`Peak Boot SRAM (${envelope.ramMode})`}
          value={`${envelope.peakBootRamKib} / ${envelope.bootRamBudgetKib} KiB`}
          sub={`Utilization: ${envelope.ramUtilizationPct}% of boot scratchpad`}
          pct={ramPct}
          status={
            envelope.peakBootRamKib > envelope.bootRamBudgetKib
              ? "fail"
              : envelope.ramUtilizationPct > 85
                ? "warn"
                : "pass"
          }
        />
        <MetricCard
          title="Verify Latency vs Boot / WDT Budget"
          value={`${envelope.bootLatencyMs} ms`}
          sub={`Boot Budget: ${envelope.bootLatencyBudgetMs} ms · Watchdog Ceiling: ${envelope.wdtTimeoutMs} ms`}
          pct={latPct}
          status={
            envelope.bootLatencyMs > envelope.wdtTimeoutMs
              ? "fail"
              : envelope.latencyExceeded
                ? "warn"
                : "pass"
          }
        />
        <MetricCard
          title="MCUboot Header & Signature TLV"
          value={`${envelope.headerConsumedBytes.toLocaleString()} / ${envelope.headerBudgetBytes.toLocaleString()} B`}
          sub={`OTA Link: ${envelope.otaFragments} MTU frames (~${envelope.otaAirtimeSec}s airtime)`}
          pct={hdrPct}
          status={envelope.headerExceeded ? "fail" : "pass"}
        />
      </div>
    </div>
  );
}

function MetricCard({
  title,
  value,
  sub,
  pct,
  status,
}: {
  title: string;
  value: string;
  sub: string;
  pct: number;
  status: "pass" | "warn" | "fail";
}) {
  const barColor =
    status === "fail"
      ? "bg-rose-500"
      : status === "warn"
        ? "bg-amber-400"
        : "bg-emerald-400";
  const badgeColor =
    status === "fail"
      ? "text-rose-300 bg-rose-500/15 border-rose-500/40"
      : status === "warn"
        ? "text-amber-300 bg-amber-500/15 border-amber-500/40"
        : "text-emerald-300 bg-emerald-500/15 border-emerald-500/40";

  return (
    <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-4">
      <div className="flex items-center justify-between gap-2 mb-1">
        <span className="text-xs font-medium text-slate-400">{title}</span>
        <span className={`text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${badgeColor}`}>
          {status}
        </span>
      </div>
      <div className="text-lg font-bold font-mono text-slate-100">{value}</div>
      <div className="text-xs text-slate-400 mt-0.5 mb-3">{sub}</div>
      <div className="h-2 w-full rounded-full bg-slate-800 overflow-hidden">
        <div className={`h-full ${barColor} transition-all duration-300`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}
