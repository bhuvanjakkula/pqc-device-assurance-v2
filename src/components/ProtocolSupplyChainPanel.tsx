"use client";

import { useEffect, useState } from "react";
import type { AssessmentResult } from "@/lib/pqc/types";
import type { TlsPkiSimulationResult } from "@/lib/pqc/tls-pki-simulator";
import type { SelectiveDisclosureProofBundle } from "@/lib/pqc/zk-audit-proof";
import {
  CheckCircle2,
  Code2,
  Copy,
  Download,
  Eye,
  EyeOff,
  GlobeLock,
  ShieldCheck,
} from "lucide-react";

const DEFAULT_DISCLOSED = [
  "living_state",
  "regulatory_regime",
  "flash_fits",
  "ram_fits",
  "wdt_fits",
  "dual_bank_verified",
];

export function ProtocolSupplyChainPanel({ assessment }: { assessment: AssessmentResult }) {
  const [tlsSim, setTlsSim] = useState<TlsPkiSimulationResult | null>(null);
  const [policyArtifacts, setPolicyArtifacts] = useState<{
    sarif: Record<string, unknown>;
    opaRego: string;
    cryptoAgilityHal: string;
  } | null>(null);
  const [discloseKeys, setDiscloseKeys] = useState<string[]>(DEFAULT_DISCLOSED);
  const [zkProof, setZkProof] = useState<SelectiveDisclosureProofBundle | null>(null);
  const [copied, setCopied] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/tls-pki", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ familySlug: assessment.family.slug }),
    })
      .then((r) => r.json())
      .then((d: TlsPkiSimulationResult) => setTlsSim(d))
      .catch(() => null);

    fetch("/api/policy-export", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(assessment),
    })
      .then((r) => r.json())
      .then(setPolicyArtifacts)
      .catch(() => null);
  }, [assessment]);

  useEffect(() => {
    fetch("/api/zk-audit", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ assessment, discloseKeys }),
    })
      .then((r) => r.json())
      .then((d: SelectiveDisclosureProofBundle) => setZkProof(d))
      .catch(() => null);
  }, [assessment, discloseKeys]);

  function toggleClaim(key: string) {
    setDiscloseKeys((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key]
    );
  }

  function copy(label: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 1600);
  }

  function downloadJson(filename: string, obj: unknown) {
    const blob = new Blob([JSON.stringify(obj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* 1. TLS 1.3 / X.509 vs IETF Merkle-Tree Certificates (MTC) & KEMTLS Simulator */}
      {tlsSim && (
        <section className="rounded-xl border border-slate-800 bg-[#0e1525] p-5 space-y-4">
          <div>
            <div className="flex items-center gap-2">
              <GlobeLock className="w-5 h-5 text-cyan-400" />
              <h3 className="text-base font-semibold text-slate-100">
                PQC TLS 1.3 / mTLS &amp; IETF Merkle-Tree Certificate (MTC) Simulator
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-1">
              Compares 3-cert X.509 PQC chain bloat against frontier IETF Merkle-Tree Certificates (MTC) &amp; KEMTLS on {tlsSim.soc} ({tlsSim.otaTransport}).
            </p>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border border-slate-800 rounded-lg overflow-hidden">
              <thead className="bg-slate-900/80 text-slate-400 uppercase border-b border-slate-800">
                <tr>
                  <th className="px-3 py-2.5">TLS 1.3 / PKI Profile</th>
                  <th className="px-3 py-2.5">Cert Chain</th>
                  <th className="px-3 py-2.5">Total Handshake</th>
                  <th className="px-3 py-2.5">16K Records</th>
                  <th className="px-3 py-2.5">mbedTLS Heap</th>
                  <th className="px-3 py-2.5">Est. Time</th>
                  <th className="px-3 py-2.5">MCU Fit</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800">
                {tlsSim.profiles.map((p) => (
                  <tr
                    key={p.id}
                    className={p.recommended ? "bg-cyan-950/30" : "hover:bg-slate-900/40"}
                  >
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-slate-100 flex items-center gap-1.5">
                        {p.name}
                        {p.recommended && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-300 border border-cyan-500/40">
                            IETF MTC
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400">{p.notes}</div>
                    </td>
                    <td className="px-3 py-2.5 font-mono">{(p.certChainBytes / 1024).toFixed(1)} KiB</td>
                    <td className="px-3 py-2.5 font-mono font-bold text-slate-100">
                      {(p.handshakeTotalBytes / 1024).toFixed(1)} KiB
                    </td>
                    <td className="px-3 py-2.5 font-mono">
                      <span className={p.exceeds16kRecordLimit ? "text-amber-400" : "text-emerald-400"}>
                        {p.tls13Records} rec
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-mono">{p.mbedtlsHeapPeakKib} KiB</td>
                    <td className="px-3 py-2.5 font-mono">{p.estimatedHandshakeMs} ms</td>
                    <td className="px-3 py-2.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                          p.fitsDeviceRam
                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                            : "bg-rose-500/15 text-rose-300 border-rose-500/40"
                        }`}
                      >
                        {p.fitsDeviceRam ? "FITS HEAP" : "OOM RISK"}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <pre className="rounded-lg bg-slate-950 p-3 text-[11px] font-mono text-cyan-200 border border-slate-800 overflow-x-auto">
            {tlsSim.mbedtlsConfigPatch}
          </pre>
        </section>
      )}

      {/* 2. Selective-Disclosure Privacy-Preserving Merkle Audit Proof */}
      {zkProof && (
        <section className="rounded-xl border border-slate-800 bg-[#0e1525] p-5 space-y-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-5 h-5 text-emerald-400" />
                <h3 className="text-base font-semibold text-slate-100">
                  Selective-Disclosure Privacy-Preserving Audit Proof (Salted Merkle Commitment)
                </h3>
              </div>
              <p className="text-xs text-slate-400 mt-1">
                Prove PQC regulatory compliance to external auditors while redacting proprietary binary sizes, memory maps, and SoC internals.
              </p>
              <p className="text-[11px] font-mono text-cyan-300 mt-1 break-all">
                Commitment Root: {zkProof.commitmentRootHex}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="inline-flex items-center gap-1 text-xs font-mono px-2.5 py-1 rounded bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
                <CheckCircle2 className="w-3.5 h-3.5" />
                {zkProof.allDisclosedProofsValid ? "MERKLE PROOFS VERIFIED" : "INVALID"}
              </span>
              <button
                onClick={() =>
                  downloadJson(`redacted-audit-proof-${assessment.assessmentId}.json`, zkProof)
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export Redacted Proof
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {zkProof.claims.map((claim) => (
              <div
                key={claim.key}
                className={`rounded-lg border p-3 flex items-center justify-between gap-3 text-xs ${
                  claim.disclosed
                    ? "border-slate-700 bg-slate-900/70"
                    : "border-purple-500/30 bg-purple-950/20"
                }`}
              >
                <div className="min-w-0">
                  <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                    {claim.label}
                    {claim.sensitive && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-500/20 text-purple-300">
                        OEM IP
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-slate-400 truncate mt-0.5">
                    {claim.value}
                  </div>
                </div>
                <button
                  onClick={() => toggleClaim(claim.key)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] shrink-0 cursor-pointer"
                >
                  {claim.disclosed ? (
                    <>
                      <EyeOff className="w-3 h-3 text-purple-300" /> Redact
                    </>
                  ) : (
                    <>
                      <Eye className="w-3 h-3 text-cyan-300" /> Disclose
                    </>
                  )}
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* 3. OPA/Rego Policy, SARIF 2.1.0 & Crypto-Agility C HAL Compiler */}
      {policyArtifacts && (
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                <Code2 className="w-4 h-4 text-cyan-400" /> Compiled OPA / Rego Admission Policy
              </h4>
              <div className="flex items-center gap-2">
                <button
                  onClick={() =>
                    downloadJson(`pqc-findings-${assessment.family.slug}.sarif.json`, policyArtifacts.sarif)
                  }
                  className="text-xs text-emerald-300 hover:text-emerald-200 cursor-pointer"
                >
                  Download SARIF 2.1.0
                </button>
                <button
                  onClick={() => copy("opa", policyArtifacts.opaRego)}
                  className="inline-flex items-center gap-1 text-xs text-cyan-300 cursor-pointer"
                >
                  <Copy className="w-3.5 h-3.5" /> {copied === "opa" ? "Copied" : "Copy"}
                </button>
              </div>
            </div>
            <pre className="rounded-lg bg-slate-950 p-3 text-[11px] font-mono text-emerald-300 border border-slate-800 overflow-x-auto max-h-72">
              {policyArtifacts.opaRego}
            </pre>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-4 space-y-2">
            <div className="flex items-center justify-between">
              <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-200 flex items-center gap-1.5">
                <Code2 className="w-4 h-4 text-indigo-400" /> Crypto-Agility C HAL (`pqc_agility_hal.h`)
              </h4>
              <button
                onClick={() => copy("hal", policyArtifacts.cryptoAgilityHal)}
                className="inline-flex items-center gap-1 text-xs text-cyan-300 cursor-pointer"
              >
                <Copy className="w-3.5 h-3.5" /> {copied === "hal" ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="rounded-lg bg-slate-950 p-3 text-[11px] font-mono text-cyan-200 border border-slate-800 overflow-x-auto max-h-72">
              {policyArtifacts.cryptoAgilityHal}
            </pre>
          </div>
        </section>
      )}
    </div>
  );
}
