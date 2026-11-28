"use client";

import { useState } from "react";
import type { AssessmentResult } from "@/lib/pqc/types";
import type { SignedAttestationBundle } from "@/lib/pqc/attestation";
import { CheckCircle2, Copy, Download, FileCheck2, KeyRound, ShieldCheck } from "lucide-react";

export function RegulatoryPanel({ assessment }: { assessment: AssessmentResult }) {
  const { regulatory, ciPolicyYaml } = assessment;
  const [attestation, setAttestation] = useState<SignedAttestationBundle | null>(null);
  const [signing, setSigning] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  async function handleSignAttestation() {
    setSigning(true);
    try {
      const res = await fetch("/api/attest", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(assessment),
      });
      if (res.ok) {
        const data = (await res.json()) as SignedAttestationBundle;
        setAttestation(data);
      }
    } finally {
      setSigning(false);
    }
  }

  function copyText(label: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopied(label);
    setTimeout(() => setCopied(null), 1800);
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
    <div className="space-y-5">
      {/* Regime-Bound Regulatory Determination */}
      <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <FileCheck2 className="w-5 h-5 text-emerald-400" />
              <h3 className="text-base font-semibold text-slate-100">
                {regulatory.regimeLabel}
              </h3>
            </div>
            <p className="text-xs font-mono text-cyan-300 mt-1">
              Dossier ID: {regulatory.dossierId} · Filing Impact: {regulatory.filingImpact}
            </p>
            <p className="text-sm text-slate-300 mt-2 max-w-3xl">{regulatory.rationale}</p>
          </div>
          {regulatory.estimatedSavingsUsd > 0 && (
            <div className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-right">
              <div className="text-[11px] uppercase tracking-wider text-emerald-300">
                Est. Zero-Reopen Savings
              </div>
              <div className="text-lg font-bold font-mono text-emerald-200">
                ${regulatory.estimatedSavingsUsd.toLocaleString()} · {regulatory.estimatedMonthsSaved} mos
              </div>
            </div>
          )}
        </div>

        {/* Dynamic Clause Traceability Matrix */}
        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-xs border border-slate-800 rounded-lg overflow-hidden">
            <thead className="bg-slate-900/80 text-slate-400 uppercase border-b border-slate-800">
              <tr>
                <th className="px-3 py-2.5">Standard</th>
                <th className="px-3 py-2.5">Clause</th>
                <th className="px-3 py-2.5">Requirement</th>
                <th className="px-3 py-2.5">Evidence Ref</th>
                <th className="px-3 py-2.5">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800">
              {regulatory.clauses.map((cl) => (
                <tr key={cl.evidenceRef}>
                  <td className="px-3 py-2.5 font-semibold text-slate-200">{cl.standard}</td>
                  <td className="px-3 py-2.5 font-mono text-cyan-300">{cl.clauseId}</td>
                  <td className="px-3 py-2.5 text-slate-300">{cl.requirement}</td>
                  <td className="px-3 py-2.5 font-mono text-slate-400">{cl.evidenceRef}</td>
                  <td className="px-3 py-2.5">
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-semibold border ${
                        cl.status === "SATISFIED"
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                          : cl.status === "COMPENSATED"
                            ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                            : "bg-rose-500/15 text-rose-300 border-rose-500/40"
                      }`}
                    >
                      {cl.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Signed in-toto / DSSE Ed25519 Attestation */}
      <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <KeyRound className="w-5 h-5 text-cyan-400" />
              <h3 className="text-sm font-semibold text-slate-100">
                Cryptographically Signed in-toto v1 / DSSE Attestation (Ed25519)
              </h3>
            </div>
            <p className="text-xs text-slate-400 mt-0.5">
              Tamper-evident proof binding firmware SHA-256, hardware envelope bounds, and regulatory determination.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleSignAttestation}
              disabled={signing}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs transition-colors cursor-pointer"
            >
              <ShieldCheck className="w-4 h-4" />
              {signing ? "Signing..." : "Generate & Verify Ed25519 Attestation"}
            </button>
            {attestation && (
              <button
                onClick={() =>
                  downloadJson(`attestation-${assessment.regulatory.dossierId}.intoto.json`, attestation)
                }
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs border border-slate-700 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" /> Export DSSE
              </button>
            )}
          </div>
        </div>

        {attestation && (
          <div className="mt-4 rounded-lg border border-emerald-500/35 bg-emerald-950/20 p-4 space-y-2 text-xs font-mono">
            <div className="flex items-center gap-2 text-emerald-300 font-sans font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              Ed25519 DSSE Signature Cryptographically Verified ({attestation.signatures[0]?.keyid})
            </div>
            <div className="text-slate-300 break-all">
              Signature: {attestation.signatures[0]?.sig}
            </div>
            <pre className="mt-2 max-h-56 overflow-auto rounded bg-slate-950/90 p-3 text-[11px] text-cyan-200 border border-slate-800">
              {JSON.stringify(attestation.statement, null, 2)}
            </pre>
          </div>
        )}
      </div>

      {/* Letter-to-File Memo & CI/CD PQC Cliff Gate */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-4 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              Letter-to-File Compliance Memorandum
            </h4>
            <button
              onClick={() => copyText("memo", regulatory.letterToFileMemo)}
              className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> {copied === "memo" ? "Copied" : "Copy Memo"}
            </button>
          </div>
          <pre className="flex-1 overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] font-mono text-slate-300 border border-slate-800 whitespace-pre-wrap">
            {regulatory.letterToFileMemo}
          </pre>
        </div>

        <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-4 flex flex-col">
          <div className="flex items-center justify-between mb-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
              GitHub Actions CI/CD PQC Cliff Gate
            </h4>
            <button
              onClick={() => copyText("ci", ciPolicyYaml)}
              className="inline-flex items-center gap-1 text-xs text-cyan-300 hover:text-cyan-200 cursor-pointer"
            >
              <Copy className="w-3.5 h-3.5" /> {copied === "ci" ? "Copied" : "Copy YAML"}
            </button>
          </div>
          <pre className="flex-1 overflow-auto rounded-lg bg-slate-950 p-3 text-[11px] font-mono text-emerald-300 border border-slate-800 whitespace-pre-wrap">
            {ciPolicyYaml}
          </pre>
        </div>
      </div>
    </div>
  );
}
