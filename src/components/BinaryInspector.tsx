"use client";

import type { AssessmentResult } from "@/lib/pqc/types";
import { Download, FileCode2, ShieldAlert, ShieldCheck } from "lucide-react";

export function BinaryInspector({
  assessment,
  onDownloadCbom,
}: {
  assessment: AssessmentResult;
  onDownloadCbom: () => void;
}) {
  const { binary } = assessment;

  return (
    <div className="space-y-5">
      <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <FileCode2 className="w-5 h-5 text-cyan-400" />
              <h3 className="text-base font-semibold text-slate-100">
                Real Binary &amp; Cryptographic Surface Inspection
              </h3>
              <span className="text-xs font-mono px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                {binary.format}
              </span>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              {binary.fileName} · {binary.architectureHint} · {binary.sizeBytes.toLocaleString()} bytes ({binary.sizeKib} KiB) · Entropy {binary.entropyEstimate} bits/byte
            </p>
            <p className="text-[11px] font-mono text-slate-500 mt-1 break-all">
              SHA-256: {binary.sha256}
            </p>
          </div>
          <button
            onClick={onDownloadCbom}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors cursor-pointer"
          >
            <Download className="w-4 h-4" /> Export CycloneDX 1.6 CBOM (.json)
          </button>
        </div>

        {/* MCUboot Header Summary if present */}
        {binary.mcuboot && (
          <div className="mt-4 rounded-lg border border-indigo-500/30 bg-indigo-950/25 p-3.5 text-xs">
            <div className="font-semibold text-indigo-300 mb-1">
              MCUboot Image Header Verified (Magic 0x96f3b83d · v{binary.mcuboot.version})
            </div>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2 text-slate-300 font-mono">
              <div>Header: {binary.mcuboot.headerSizeBytes} B</div>
              <div>Payload: {binary.mcuboot.imageSizeBytes.toLocaleString()} B</div>
              <div>Protected TLV: {binary.mcuboot.protectedTlvBytes} B</div>
              <div>TLVs: {binary.mcuboot.detectedTlvs.join(", ") || "None"}</div>
            </div>
          </div>
        )}

        {/* ELF / Binary Sections */}
        {binary.sections.length > 0 && (
          <div className="mt-5">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              Parsed Binary Sections
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-2.5">
              {binary.sections.map((sec) => (
                <div
                  key={`${sec.name}-${sec.addrHex}`}
                  className="rounded-lg border border-slate-800 bg-slate-900/70 p-3 font-mono"
                >
                  <div className="text-xs font-semibold text-cyan-300">{sec.name}</div>
                  <div className="text-sm font-bold text-slate-100 mt-0.5">
                    {(sec.sizeBytes / 1024).toFixed(1)} KiB
                  </div>
                  <div className="text-[10px] text-slate-500 mt-0.5">
                    {sec.addrHex} · {sec.type}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Detected Cryptographic Assets (CBOM Feed) */}
      <div className="rounded-xl border border-slate-800 bg-[#0e1525] overflow-hidden">
        <div className="p-4 border-b border-slate-800">
          <h3 className="text-sm font-semibold text-slate-100">
            Detected Cryptographic Assets ({binary.detectedCrypto.length} Assets ·{" "}
            {binary.vulnerableAssetCount} Quantum-Vulnerable)
          </h3>
          <p className="text-xs text-slate-400">
            Extracted via DER OID scanning, symbol fingerprinting, and MCUboot TLV inspection.
          </p>
        </div>
        <div className="divide-y divide-slate-800/80">
          {binary.detectedCrypto.map((asset) => (
            <div
              key={asset.id}
              className="p-4 flex flex-wrap items-center justify-between gap-3 hover:bg-slate-900/40"
            >
              <div className="flex items-start gap-3">
                {asset.quantumVulnerable ? (
                  <ShieldAlert className="w-5 h-5 text-rose-400 shrink-0 mt-0.5" />
                ) : (
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-semibold text-slate-100">{asset.name}</span>
                    <span className="text-[11px] font-mono text-slate-400">OID {asset.oid}</span>
                  </div>
                  <div className="text-xs text-slate-400 mt-0.5">
                    Evidence: <span className="font-mono text-cyan-300">{asset.evidenceSource}</span>{" "}
                    (<span className="font-mono">{asset.matchedToken}</span>
                    {asset.offsetHex ? ` @ ${asset.offsetHex}` : ""})
                  </div>
                </div>
              </div>
              <div className="text-right">
                <span
                  className={`inline-block text-[10px] font-semibold uppercase px-2 py-0.5 rounded border ${
                    asset.quantumVulnerable
                      ? "bg-rose-500/15 text-rose-300 border-rose-500/40"
                      : "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                  }`}
                >
                  {asset.quantumVulnerable ? "Quantum-Vulnerable" : "Quantum-Safe"}
                </span>
                <div className="text-xs text-slate-400 mt-1">{asset.recommendedReplacement}</div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
