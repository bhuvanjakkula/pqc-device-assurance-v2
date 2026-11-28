"use client";

import { useState } from "react";
import {
  Calculator,
  Check,
  Crown,
  ExternalLink,
  Mail,
  Sparkles,
  Zap,
} from "lucide-react";

interface PlanTier {
  id: string;
  name: string;
  badge?: string;
  target: string;
  familiesLimit: string;
  monthlyPrice: number;
  annualMonthlyPrice: number;
  stripeUrl?: string;
  ctaLabel: string;
  highlight?: boolean;
  features: string[];
}

const SUPPORT_EMAIL = "contact@apolloaiglobalcompany.com";

const PLANS: PlanTier[] = [
  {
    id: "developer",
    name: "Developer (PLG)",
    badge: "Self-Serve Entry",
    target: "Individual Firmware & Security Engineers",
    familiesLimit: "1 device family",
    monthlyPrice: 0,
    annualMonthlyPrice: 0,
    ctaLabel: "Start Free Sandbox",
    features: [
      "Real .elf / .bin / .hex / MCUboot binary parser",
      "6-Dimension hardware envelope check (Flash, SRAM, WDT, TLV)",
      "Live LMS-WOTS+ Merkle & ML-DSA Ring R_q execution lab",
      "1 CycloneDX 1.6 CBOM export / month",
      "Support via contact@apolloaiglobalcompany.com",
    ],
  },
  {
    id: "team",
    name: "Team (CI/CD)",
    target: "Embedded DevSecOps & Firmware Teams",
    familiesLimit: "Up to 5 device families",
    monthlyPrice: 1250,
    annualMonthlyPrice: 1060,
    stripeUrl: "https://buy.stripe.com/bJe9ALdBQ25D2iHdEG2oE1f",
    ctaLabel: "Subscribe",
    features: [
      "Everything in Developer (PLG)",
      "9-Scheme NIST/IETF Multi-Objective Pareto Optimizer",
      "PQC Cliff Drift Trajectory Forecaster (12 releases)",
      "GitHub Actions + SARIF 2.1.0 + OPA/Rego CI gates",
      "Auto-synthesized pm_static.yml, mcuboot_config.h & pqc_agility_hal.h",
      "PQC TLS 1.3 / mTLS & IETF Merkle-Tree Certs (MTC) Simulator",
    ],
  },
  {
    id: "regulated-oem",
    name: "Regulated OEM",
    badge: "Most Popular",
    target: "Medical, Automotive & Industrial OT OEMs",
    familiesLimit: "Up to 15 device families",
    monthlyPrice: 4500,
    annualMonthlyPrice: 3825,
    stripeUrl: "https://buy.stripe.com/8x2dR10P4bGd5uT1VY2oE1e",
    ctaLabel: "Subscribe",
    highlight: true,
    features: [
      "Everything in Team (CI/CD)",
      "SCA/FI DPA Masking Overhead & Boot Fault-Injection Simulator",
      "Regime-bound Letter-to-File Dossiers (FDA 524B, UN R155, IEC 62443, EU CRA)",
      "Ed25519-Signed in-toto v1 / DSSE Tamper-Evident Attestations",
      "Fleet-Wide Mosca's Theorem (X + Y > Z) HNDL Risk Matrix",
      "4-hour engineering SLA & priority remediation support",
    ],
  },
  {
    id: "enterprise-sovereign",
    name: "Enterprise / Sovereign",
    badge: "Air-Gapped & IP-Safe",
    target: "Aerospace, Defense & Global Tier-1 OEMs",
    familiesLimit: "Unlimited device families",
    monthlyPrice: 15000,
    annualMonthlyPrice: 15000,
    stripeUrl: "https://buy.stripe.com/bJe6oz55kdOl1eD7gi2oE1d",
    ctaLabel: "Subscribe Enterprise",
    features: [
      "Everything in Regulated OEM",
      "Selective-Disclosure Salted-Merkle Audit Proofs (Redacts OEM IP)",
      "Air-Gapped On-Premises Runner & Private HSM LMS State Integration",
      "DO-178C DAL-A deterministic WCET & custom ASIC/FPGA envelope modeling",
      "Legal defense compliance packs & dedicated 24/7 PQC engineering pod",
    ],
  },
];

export function PricingPanel({ onStartFree }: { onStartFree?: () => void }) {
  const [annual, setAnnual] = useState(false);

  // Interactive ROI Calculator state
  const [roiFamilies, setRoiFamilies] = useState(6);
  const [roiFleetUnits, setRoiFleetUnits] = useState(50000);
  const [roiRecertCost, setRoiRecertCost] = useState(195000);

  const recommendedTier =
    roiFamilies <= 1
      ? PLANS[0]
      : roiFamilies <= 5
        ? PLANS[1]
        : roiFamilies <= 15
          ? PLANS[2]
          : PLANS[3];

  const tierAnnualCost =
    (annual ? recommendedTier.annualMonthlyPrice : recommendedTier.monthlyPrice) * 12;
  const avoidedRecertSavings = Math.round(roiRecertCost * Math.max(1, Math.ceil(roiFamilies * 0.4)));
  const avoidedBrickExposure = Math.round(roiFleetUnits * 0.02 * 450);
  const totalEstimatedValue = avoidedRecertSavings + avoidedBrickExposure;
  const roiMultiple =
    tierAnnualCost > 0 ? (totalEstimatedValue / tierAnnualCost).toFixed(1) : "∞";

  return (
    <div className="space-y-6">
      {/* Header & Synced Billing Toggle */}
      <section className="rounded-xl border border-slate-800 bg-[#0e1525] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Crown className="w-5 h-5 text-cyan-400" />
              <h2 className="text-lg font-bold text-slate-100">
                Technology-Aligned Licensing &amp; Fleet Assurance Plans (USD)
              </h2>
            </div>
            <p className="text-xs text-slate-400 mt-1 max-w-2xl">
              Secure Stripe Checkout in USD. Start free with real ELF/MCUboot binary analysis &amp; the live LMS-WOTS+ lab, or activate instant monthly licensing for Team, Regulated OEM, and Enterprise fleets.
            </p>
          </div>

          <div className="flex items-center gap-3 rounded-xl bg-slate-900 border border-slate-800 p-1.5 text-xs">
            <button
              onClick={() => setAnnual(false)}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                !annual ? "bg-cyan-500 text-slate-950" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Monthly (Stripe USD)
            </button>
            <button
              onClick={() => setAnnual(true)}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors flex items-center gap-1.5 cursor-pointer ${
                annual ? "bg-cyan-500 text-slate-950" : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Annual <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-950/20 font-bold">Save 15%</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4-Tier Pricing Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {PLANS.map((plan) => {
          const activePrice = annual ? plan.annualMonthlyPrice : plan.monthlyPrice;
          const isEnterprise = plan.id === "enterprise-sovereign";
          const isFree = activePrice === 0;

          const syncedCtaText = isFree
            ? plan.ctaLabel
            : `${plan.ctaLabel} · $${activePrice.toLocaleString()} USD/mo`;

          return (
            <div
              key={plan.id}
              className={`rounded-xl border p-5 flex flex-col justify-between gap-5 ${
                plan.highlight
                  ? "border-cyan-400/70 bg-gradient-to-b from-cyan-950/35 to-[#0e1525] shadow-lg shadow-cyan-950/30"
                  : "border-slate-800 bg-[#0e1525]"
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-sm font-bold text-slate-100">{plan.name}</h3>
                  {plan.badge && (
                    <span
                      className={`text-[10px] font-semibold px-2 py-0.5 rounded-full border ${
                        plan.highlight
                          ? "bg-cyan-500/20 text-cyan-300 border-cyan-500/40"
                          : "bg-slate-800 text-slate-300 border-slate-700"
                      }`}
                    >
                      {plan.badge}
                    </span>
                  )}
                </div>

                <div>
                  <div className="flex items-baseline gap-1">
                    <span className="text-2xl font-black font-mono text-slate-100">
                      ${activePrice.toLocaleString()}
                    </span>
                    <span className="text-xs text-slate-400">USD / mo</span>
                  </div>
                  <div className="text-[11px] text-cyan-300 font-mono mt-0.5">
                    {plan.familiesLimit} ·{" "}
                    {isFree
                      ? "Forever free"
                      : annual && !isEnterprise
                        ? "Annual invoice (-15%)"
                        : "Monthly Stripe subscription"}
                  </div>
                  <p className="text-xs text-slate-400 mt-1">{plan.target}</p>
                </div>

                <ul className="space-y-2 pt-2 border-t border-slate-800/80 text-xs text-slate-300">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2">
                      <Check className="w-3.5 h-3.5 text-emerald-400 shrink-0 mt-0.5" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {plan.stripeUrl ? (
                <a
                  href={plan.stripeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`w-full py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors inline-flex items-center justify-center gap-1.5 ${
                    plan.highlight
                      ? "bg-cyan-500 hover:bg-cyan-400 text-slate-950"
                      : "bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700"
                  }`}
                >
                  {syncedCtaText}
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              ) : (
                <button
                  onClick={onStartFree}
                  className="w-full py-2.5 px-3 rounded-lg text-xs font-semibold transition-colors bg-slate-800 hover:bg-slate-700 text-slate-100 border border-slate-700 cursor-pointer"
                >
                  {syncedCtaText}
                </button>
              )}
            </div>
          );
        })}
      </section>

      {/* Hybrid On-Demand Regulatory Dossier Add-On & Customer Support */}
      <section className="rounded-xl border border-indigo-500/35 bg-indigo-950/20 p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <Sparkles className="w-5 h-5 text-indigo-400 shrink-0 mt-0.5" />
          <div>
            <h3 className="text-sm font-semibold text-slate-100">
              On-Demand Regulatory Dossier Add-On —{" "}
              <span className="font-mono text-indigo-300">$2,500 USD / submission</span>
            </h3>
            <p className="text-xs text-slate-300 mt-0.5 max-w-2xl">
              Need a one-off FDA 524B, UN R155, or IEC 62443 Letter-to-File dossier + Ed25519 attestation, or custom annual invoicing? Reach our customer support &amp; licensing desk directly.
            </p>
          </div>
        </div>
        <a
          href={`mailto:${SUPPORT_EMAIL}?subject=PQC%20Device%20Assurance%20Support%20%26%20Licensing`}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-slate-950 font-semibold text-xs"
        >
          <Mail className="w-3.5 h-3.5" /> {SUPPORT_EMAIL}
        </a>
      </section>

      {/* Interactive Zero-Reopen & Fleet Truck-Roll ROI Calculator */}
      <section className="rounded-xl border border-slate-800 bg-[#0e1525] p-5 space-y-5">
        <div className="flex items-center gap-2">
          <Calculator className="w-5 h-5 text-amber-400" />
          <h3 className="text-base font-semibold text-slate-100">
            Live Fleet ROI &amp; Zero-Reopen Savings Calculator
          </h3>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
          <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3.5 space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-400">Device Families (SKUs)</span>
              <strong className="font-mono text-cyan-300">{roiFamilies} families</strong>
            </div>
            <input
              type="range"
              min={1}
              max={30}
              value={roiFamilies}
              onChange={(e) => setRoiFamilies(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3.5 space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-400">Deployed Fleet Size</span>
              <strong className="font-mono text-cyan-300">{roiFleetUnits.toLocaleString()} units</strong>
            </div>
            <input
              type="range"
              min={5000}
              max={500000}
              step={5000}
              value={roiFleetUnits}
              onChange={(e) => setRoiFleetUnits(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>

          <div className="rounded-lg bg-slate-900/70 border border-slate-800 p-3.5 space-y-2">
            <div className="flex justify-between">
              <span className="text-slate-400">Avg Recertification Cost</span>
              <strong className="font-mono text-cyan-300">${roiRecertCost.toLocaleString()}</strong>
            </div>
            <input
              type="range"
              min={75000}
              max={450000}
              step={15000}
              value={roiRecertCost}
              onChange={(e) => setRoiRecertCost(Number(e.target.value))}
              className="w-full accent-cyan-400 cursor-pointer"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 font-mono">
          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] font-sans text-slate-400">Recommended Tier</div>
            <div className="text-sm font-bold text-cyan-300 mt-1">{recommendedTier.name}</div>
            <div className="text-[11px] text-slate-500">
              ${tierAnnualCost.toLocaleString()} USD / yr
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] font-sans text-slate-400">Avoided Recertifications</div>
            <div className="text-lg font-bold text-emerald-400 mt-0.5">
              ${avoidedRecertSavings.toLocaleString()}
            </div>
          </div>

          <div className="rounded-lg border border-slate-800 bg-slate-950/70 p-3.5">
            <div className="text-[11px] font-sans text-slate-400">Avoided Field Brick Exposure</div>
            <div className="text-lg font-bold text-amber-300 mt-0.5">
              ${avoidedBrickExposure.toLocaleString()}
            </div>
          </div>

          <div className="rounded-lg border border-emerald-500/40 bg-emerald-950/25 p-3.5">
            <div className="text-[11px] font-sans text-emerald-300 flex items-center gap-1">
              <Zap className="w-3.5 h-3.5" /> Projected Net ROI
            </div>
            <div className="text-xl font-black text-emerald-300 mt-0.5">{roiMultiple}x</div>
          </div>
        </div>
      </section>
    </div>
  );
}
