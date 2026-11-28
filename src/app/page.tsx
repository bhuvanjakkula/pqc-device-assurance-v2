"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type {
  AssessmentResult,
  DeviceFamily,
  MoscaRiskProfile,
  PqcAlgorithmProfile,
} from "@/lib/pqc/types";
import { EnvelopeBars } from "@/components/EnvelopeBars";
import { ParetoTable } from "@/components/ParetoTable";
import { BinaryInspector } from "@/components/BinaryInspector";
import { RegulatoryPanel } from "@/components/RegulatoryPanel";
import { MoscaFleetPanel } from "@/components/MoscaFleetPanel";
import { FrontierLabPanel } from "@/components/FrontierLabPanel";
import { ProtocolSupplyChainPanel } from "@/components/ProtocolSupplyChainPanel";
import { PricingPanel } from "@/components/PricingPanel";
import { AuthModal, type AuthUser } from "@/components/AuthModal";
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Cpu,
  CreditCard,
  FileCheck2,
  FileCode2,
  FlaskConical,
  GlobeLock,
  LogIn,
  LogOut,
  Mail,
  Radar,
  RefreshCw,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wrench,
  XCircle,
} from "lucide-react";

type TabId = "workbench" | "pareto" | "binary" | "frontier" | "protocol" | "regulatory" | "fleet" | "pricing";

interface HealthPayload {
  status: string;
  version: string;
  environment: string;
  region: string;
}

export default function HomePage() {
  const [health, setHealth] = useState<HealthPayload | null>(null);
  const [families, setFamilies] = useState<DeviceFamily[]>([]);
  const [algorithms, setAlgorithms] = useState<PqcAlgorithmProfile[]>([]);
  const [fleetMosca, setFleetMosca] = useState<MoscaRiskProfile[]>([]);

  const [selectedFamilySlug, setSelectedFamilySlug] = useState("controller-x7");
  const [selectedAlgorithmId, setSelectedAlgorithmId] = useState("hybrid-mldsa65-ecdsa");
  const [appliedControls, setAppliedControls] = useState<string[]>([]);
  const [quantumHorizonYears, setQuantumHorizonYears] = useState(9);
  const [overrideSizeKib, setOverrideSizeKib] = useState<number | null>(null);
  const [uploadedFile, setUploadedFile] = useState<File | null>(null);

  const [assessment, setAssessment] = useState<AssessmentResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState<TabId>("workbench");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Load health & catalog
  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d: HealthPayload) => setHealth(d))
      .catch(() => setHealth(null));
  }, []);

  useEffect(() => {
    fetch(`/api/catalog?quantumHorizonYears=${quantumHorizonYears}`)
      .then((r) => r.json())
      .then((d: { families: DeviceFamily[]; algorithms: PqcAlgorithmProfile[]; fleetMosca: MoscaRiskProfile[] }) => {
        setFamilies(d.families);
        setAlgorithms(d.algorithms);
        setFleetMosca(d.fleetMosca);
      })
      .catch(() => setErrorMsg("Failed to load PQC catalog API"));
  }, [quantumHorizonYears]);

  const runAssessment = useCallback(
    async (opts: {
      familySlug: string;
      algorithmId: string;
      controls: string[];
      sizeKib: number | null;
      file: File | null;
      horizon: number;
    }) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        let res: Response;
        if (opts.file) {
          const fd = new FormData();
          fd.append("familySlug", opts.familySlug);
          fd.append("algorithmId", opts.algorithmId);
          fd.append("appliedControls", JSON.stringify(opts.controls));
          fd.append("quantumHorizonYears", String(opts.horizon));
          fd.append("file", opts.file);
          res = await fetch("/api/assess", { method: "POST", body: fd });
        } else {
          res = await fetch("/api/assess", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              familySlug: opts.familySlug,
              algorithmId: opts.algorithmId,
              appliedControls: opts.controls,
              firmwareSizeKib: opts.sizeKib ?? undefined,
              quantumHorizonYears: opts.horizon,
            }),
          });
        }
        if (!res.ok) {
          const err = (await res.json()) as { error?: string };
          throw new Error(err.error ?? `HTTP ${res.status}`);
        }
        const data = (await res.json()) as AssessmentResult;
        setAssessment(data);
      } catch (e) {
        setErrorMsg(e instanceof Error ? e.message : "Assessment failed");
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    runAssessment({
      familySlug: selectedFamilySlug,
      algorithmId: selectedAlgorithmId,
      controls: appliedControls,
      sizeKib: overrideSizeKib,
      file: uploadedFile,
      horizon: quantumHorizonYears,
    });
  }, [
    selectedFamilySlug,
    selectedAlgorithmId,
    appliedControls,
    overrideSizeKib,
    uploadedFile,
    quantumHorizonYears,
    runAssessment,
  ]);

  // Reset per-family state cleanly when switching device families (fixes cross-family state leak!)
  function handleFamilyChange(slug: string) {
    setSelectedFamilySlug(slug);
    setAppliedControls([]);
    setOverrideSizeKib(null);
    setUploadedFile(null);
  }

  function toggleControl(controlId: string) {
    setAppliedControls((prev) =>
      prev.includes(controlId) ? prev.filter((id) => id !== controlId) : [...prev, controlId]
    );
  }

  async function handleDownloadCbom() {
    if (!assessment) return;
    const res = await fetch("/api/cbom", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(assessment),
    });
    if (!res.ok) return;
    const data = await res.json();
    const blob = new Blob([JSON.stringify(data, null, 2)], {
      type: "application/vnd.cyclonedx+json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `cbom-${assessment.family.slug}-${assessment.algorithm.id}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const activeFamily = families.find((f) => f.slug === selectedFamilySlug);
  const sliderValue = overrideSizeKib ?? activeFamily?.baselineFirmwareKib ?? 400;
  const sliderMax = activeFamily ? Math.round(activeFamily.slotBKib * 1.25) : 1024;
  const sliderMin = activeFamily ? Math.max(16, Math.round(activeFamily.slotBKib * 0.25)) : 32;

  return (
    <div className="min-h-screen flex flex-col">
      {/* Top Navigation */}
      <header className="sticky top-0 z-30 border-b border-slate-800/90 bg-[#070b14]/95 backdrop-blur">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-cyan-400 to-indigo-500 flex items-center justify-center text-slate-950 font-black">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-sm sm:text-base font-bold tracking-tight text-slate-100">
                  PQC Device Assurance
                </h1>
                <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/15 text-cyan-300 border border-cyan-500/30">
                  v2.0 DEEP-TECH
                </span>
              </div>
              <p className="text-[11px] text-slate-400">
                Real ELF/MCUboot Binary Analysis · 6D Hardware Envelope · Pareto Optimizer · Ed25519 Attestations
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2.5 text-xs">
            <a
              href="mailto:contact@apolloaiglobalcompany.com"
              className="hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-900 border border-slate-700 text-slate-300 hover:text-cyan-300 font-mono"
            >
              <Mail className="w-3.5 h-3.5 text-cyan-400" />
              Support
            </a>
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 font-mono">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              {health ? `API Live · ${health.environment}` : "Connecting API..."}
            </span>
            {currentUser ? (
              <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full bg-cyan-500/15 border border-cyan-500/30 text-cyan-200">
                <span className="font-mono text-[11px]">{currentUser.email}</span>
                <button
                  onClick={() => setCurrentUser(null)}
                  className="text-slate-400 hover:text-rose-300 cursor-pointer"
                  title="Sign out"
                >
                  <LogOut className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : (
              <button
                onClick={() => setAuthModalOpen(true)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold cursor-pointer"
              >
                <LogIn className="w-3.5 h-3.5" /> Sign In
              </button>
            )}
          </div>
        </div>

        {/* Workspace Navigation Tabs */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center gap-1 overflow-x-auto border-t border-slate-800/60">
          {(
            [
              { id: "workbench", label: "Assurance Workbench", icon: Cpu },
              { id: "pareto", label: "Pareto Optimizer (9 Schemes)", icon: Sparkles },
              { id: "binary", label: "Binary & CBOM 1.6", icon: FileCode2 },
              { id: "frontier", label: "Frontier Lab (LMS / Drift / SCA)", icon: FlaskConical },
              { id: "protocol", label: "TLS-MTC / OPA / ZK Audit", icon: GlobeLock },
              { id: "regulatory", label: "Regulatory & Ed25519 Attestation", icon: FileCheck2 },
              { id: "fleet", label: "Fleet Mosca HNDL Matrix", icon: Radar },
              { id: "pricing", label: "Pricing & ROI", icon: CreditCard },
            ] as const
          ).map((tab) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? "border-cyan-400 text-cyan-300"
                    : "border-transparent text-slate-400 hover:text-slate-200"
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {tab.label}
              </button>
            );
          })}
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        {/* Global Control Bar (Family, Policy, Real File Upload & Size Override) */}
        <section className="rounded-xl border border-slate-800 bg-[#0e1525] p-4 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-4">
              <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                Device Family &amp; Hardware Envelope
              </label>
              <select
                value={selectedFamilySlug}
                onChange={(e) => handleFamilyChange(e.target.value)}
                className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
              >
                {families.map((f) => (
                  <option key={f.slug} value={f.slug}>
                    {f.productName} ({f.slug}) — {f.defaultScenarioTag}
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4">
              <label className="block text-[11px] uppercase tracking-wider text-slate-400 mb-1">
                Target PQC Cryptographic Policy
              </label>
              <select
                value={selectedAlgorithmId}
                onChange={(e) => {
                  setSelectedAlgorithmId(e.target.value);
                  setAppliedControls([]);
                }}
                className="w-full rounded-lg bg-slate-900 border border-slate-700 px-3 py-2 text-xs text-slate-100 focus:outline-none focus:border-cyan-400"
              >
                {algorithms.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name} ({a.standard})
                  </option>
                ))}
              </select>
            </div>

            <div className="md:col-span-4 flex items-center gap-2">
              <input
                ref={fileInputRef}
                type="file"
                accept=".elf,.bin,.hex,.axf"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0] ?? null;
                  setUploadedFile(f);
                  setOverrideSizeKib(null);
                }}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-medium text-slate-200 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5 text-cyan-400" />
                {uploadedFile ? uploadedFile.name : "Upload Real .elf / .bin / .hex"}
              </button>
              {uploadedFile && (
                <button
                  onClick={() => setUploadedFile(null)}
                  className="px-2.5 py-2 rounded-lg bg-rose-500/15 text-rose-300 border border-rose-500/30 text-xs cursor-pointer"
                  title="Clear uploaded binary"
                >
                  ×
                </button>
              )}
              <button
                onClick={() =>
                  runAssessment({
                    familySlug: selectedFamilySlug,
                    algorithmId: selectedAlgorithmId,
                    controls: appliedControls,
                    sizeKib: overrideSizeKib,
                    file: uploadedFile,
                    horizon: quantumHorizonYears,
                  })
                }
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-cyan-500 hover:bg-cyan-400 text-slate-950 font-semibold text-xs cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                Evaluate
              </button>
            </div>
          </div>

          {/* PQC Cliff Drift Simulator Slider */}
          {!uploadedFile && activeFamily && (
            <div className="pt-2 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex items-center gap-2 text-slate-400">
                <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
                <span>PQC Cliff Drift Simulator (Base Firmware Size):</span>
                <strong className="font-mono text-slate-100">{sliderValue} KiB</strong>
                <span className="text-slate-500">(Slot B max: {activeFamily.slotBKib} KiB)</span>
              </div>
              <input
                type="range"
                min={sliderMin}
                max={sliderMax}
                value={sliderValue}
                onChange={(e) => setOverrideSizeKib(Number(e.target.value))}
                className="w-full sm:w-64 accent-cyan-400 cursor-pointer"
              />
            </div>
          )}
        </section>

        {errorMsg && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-950/30 p-4 text-xs text-rose-200">
            API Error: {errorMsg}
          </div>
        )}

        {/* Living State Hero Banner */}
        {assessment && (
          <section
            className={`rounded-xl border p-5 flex flex-wrap items-center justify-between gap-4 ${
              assessment.livingState === "CAN_MIGRATE"
                ? "border-emerald-500/40 bg-emerald-950/20"
                : assessment.livingState === "CAN_MIGRATE_WITH_CONSTRAINTS"
                  ? "border-amber-500/40 bg-amber-950/20"
                  : "border-rose-500/40 bg-rose-950/25"
            }`}
          >
            <div className="flex items-start gap-3.5">
              {assessment.livingState === "CAN_MIGRATE" ? (
                <CheckCircle2 className="w-7 h-7 text-emerald-400 shrink-0 mt-0.5" />
              ) : assessment.livingState === "CAN_MIGRATE_WITH_CONSTRAINTS" ? (
                <AlertTriangle className="w-7 h-7 text-amber-400 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-7 h-7 text-rose-400 shrink-0 mt-0.5" />
              )}
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-lg font-bold tracking-tight text-slate-100">
                    {assessment.livingState}
                  </span>
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-900/90 border border-slate-700 text-cyan-300">
                    {assessment.regulatory.filingImpact}
                  </span>
                  {assessment.appliedControls.length > 0 && (
                    <span className="text-xs font-mono px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-500/40 text-emerald-300">
                      {assessment.appliedControls.length} Compensating Control(s) Active
                    </span>
                  )}
                </div>
                <p className="text-xs text-slate-300 mt-1">
                  {assessment.family.productName} · {assessment.algorithm.name} ·{" "}
                  {assessment.constraints.length} active constraint(s) · Assessment{" "}
                  <span className="font-mono">{assessment.assessmentId}</span>
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs">
              <button
                onClick={() => setActiveTab("pareto")}
                className="px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-slate-200 cursor-pointer"
              >
                Compare 9 PQC Schemes →
              </button>
              <button
                onClick={() => setActiveTab("regulatory")}
                className="px-3 py-1.5 rounded-lg bg-slate-900/90 hover:bg-slate-800 border border-slate-700 text-cyan-300 cursor-pointer"
              >
                Sign Ed25519 Attestation →
              </button>
            </div>
          </section>
        )}

        {/* Active Tab Content */}
        {assessment && activeTab === "workbench" && (
          <div className="space-y-6">
            <EnvelopeBars assessment={assessment} />

            {/* Constraints & Self-Healing Patch Synthesizer */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              {/* Active Constraints */}
              <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-4 space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                    <Activity className="w-4 h-4 text-rose-400" />
                    Active Migration Constraints ({assessment.constraints.length})
                  </h3>
                </div>
                {assessment.constraints.length === 0 ? (
                  <div className="rounded-lg border border-emerald-500/30 bg-emerald-950/20 p-4 text-xs text-emerald-200">
                    All 6 hardware envelope dimensions pass within certified limits. Ready for Zero-Reopen PQC deployment.
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {assessment.constraints.map((c) => (
                      <div
                        key={c.id}
                        className="rounded-lg border border-slate-800 bg-slate-900/70 p-3.5 space-y-1.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-slate-100">{c.title}</span>
                          <span
                            className={`text-[10px] font-bold px-2 py-0.5 rounded ${
                              c.severity === "CRITICAL"
                                ? "bg-rose-500/20 text-rose-300"
                                : c.severity === "HIGH"
                                  ? "bg-amber-500/20 text-amber-300"
                                  : "bg-cyan-500/20 text-cyan-300"
                            }`}
                          >
                            {c.severity} · {c.dimension}
                          </span>
                        </div>
                        <p className="text-xs text-slate-400">{c.summary}</p>
                        <div className="flex flex-wrap gap-3 text-[11px] font-mono text-slate-300 pt-1">
                          <span>Measured: {c.measured}</span>
                          <span>Budget: {c.budget}</span>
                          <span className="text-rose-400">Margin: {c.margin}</span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Synthesized Remediation Patches */}
              <div className="rounded-xl border border-slate-800 bg-[#0e1525] p-4 space-y-3">
                <h3 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
                  <Wrench className="w-4 h-4 text-cyan-400" />
                  Synthesized Remediation Patches ({assessment.remediations.length})
                </h3>
                {assessment.remediations.length === 0 ? (
                  <div className="rounded-lg border border-slate-800 bg-slate-900/50 p-4 text-xs text-slate-400">
                    No compensating patches required for this hardware + algorithm combination.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {assessment.remediations.map((patch) => {
                      const isActive = appliedControls.includes(patch.id);
                      return (
                        <div
                          key={patch.id}
                          className={`rounded-lg border p-3.5 space-y-2 ${
                            isActive
                              ? "border-emerald-500/40 bg-emerald-950/20"
                              : "border-slate-800 bg-slate-900/70"
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="text-xs font-semibold text-slate-100">
                                {patch.title}
                              </div>
                              <div className="text-[11px] font-mono text-cyan-400">
                                {patch.filePath}
                              </div>
                            </div>
                            <button
                              onClick={() => toggleControl(patch.id)}
                              className={`px-2.5 py-1 rounded text-[11px] font-semibold cursor-pointer ${
                                isActive
                                  ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500/40"
                                  : "bg-cyan-500 hover:bg-cyan-400 text-slate-950"
                              }`}
                            >
                              {isActive ? "Revert Control" : "Apply Control"}
                            </button>
                          </div>
                          <p className="text-xs text-slate-300">{patch.impactSummary}</p>
                          <pre className="rounded bg-slate-950 p-2.5 text-[10px] font-mono text-slate-300 overflow-x-auto border border-slate-800">
                            {patch.patchContent}
                          </pre>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>

            {/* Technical Verification Proof Table */}
            <div className="rounded-xl border border-slate-800 bg-[#0e1525] overflow-hidden">
              <div className="p-4 border-b border-slate-800">
                <h3 className="text-sm font-semibold text-slate-100">
                  Deterministic Technical Verification Proof (6 Layers)
                </h3>
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-900/70 text-slate-400 uppercase border-b border-slate-800">
                    <tr>
                      <th className="px-4 py-2.5">Layer</th>
                      <th className="px-3 py-2.5">Check</th>
                      <th className="px-3 py-2.5">Measured</th>
                      <th className="px-3 py-2.5">Certified Limit</th>
                      <th className="px-3 py-2.5">Status</th>
                      <th className="px-4 py-2.5">Evidence Detail</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800/80">
                    {assessment.checks.map((chk) => (
                      <tr key={chk.id}>
                        <td className="px-4 py-2.5 font-mono text-cyan-300">{chk.layer}</td>
                        <td className="px-3 py-2.5 font-medium text-slate-100">{chk.name}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-200">{chk.measured}</td>
                        <td className="px-3 py-2.5 font-mono text-slate-400">{chk.limit}</td>
                        <td className="px-3 py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded text-[10px] font-bold border ${
                              chk.status === "PASS"
                                ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                                : chk.status === "WARN"
                                  ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                                  : "bg-rose-500/15 text-rose-300 border-rose-500/40"
                            }`}
                          >
                            {chk.status}
                          </span>
                        </td>
                        <td className="px-4 py-2.5 text-slate-400">{chk.detail}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {assessment && activeTab === "pareto" && (
          <ParetoTable
            candidates={assessment.paretoMatrix}
            activeAlgorithmId={selectedAlgorithmId}
            onSelectAlgorithm={(id) => {
              setSelectedAlgorithmId(id);
              setAppliedControls([]);
              setActiveTab("workbench");
            }}
          />
        )}

        {assessment && activeTab === "binary" && (
          <BinaryInspector assessment={assessment} onDownloadCbom={handleDownloadCbom} />
        )}

        {assessment && activeTab === "frontier" && (
          <FrontierLabPanel assessment={assessment} />
        )}

        {assessment && activeTab === "protocol" && (
          <ProtocolSupplyChainPanel assessment={assessment} />
        )}

        {assessment && activeTab === "regulatory" && (
          <RegulatoryPanel assessment={assessment} />
        )}

        {activeTab === "fleet" && (
          <MoscaFleetPanel
            fleetMosca={fleetMosca}
            quantumHorizonYears={quantumHorizonYears}
            onHorizonChange={setQuantumHorizonYears}
            onSelectFamily={(slug) => {
              handleFamilyChange(slug);
              setActiveTab("workbench");
            }}
          />
        )}

        {activeTab === "pricing" && (
          <PricingPanel onStartFree={() => setActiveTab("workbench")} />
        )}
      </main>

      <footer className="border-t border-slate-800/80 bg-[#070b14] py-4 px-4 sm:px-6 text-xs text-slate-400">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-2">
          <span>PQC Device Assurance v2.0 · Apollo AI Global Company</span>
          <div className="flex items-center gap-4">
            <a
              href="mailto:contact@apolloaiglobalcompany.com"
              className="text-cyan-400 hover:text-cyan-300 font-mono"
            >
              Customer Support: contact@apolloaiglobalcompany.com
            </a>
            <button
              onClick={() => setAuthModalOpen(true)}
              className="text-slate-300 hover:text-cyan-300 cursor-pointer"
            >
              Account / Reset Password
            </button>
          </div>
        </div>
      </footer>

      <AuthModal
        open={authModalOpen}
        onClose={() => setAuthModalOpen(false)}
        onAuthenticated={(user) => setCurrentUser(user)}
      />
    </div>
  );
}
