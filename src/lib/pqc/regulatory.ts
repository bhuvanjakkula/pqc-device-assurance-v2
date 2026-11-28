import type {
  BinaryInspectionResult,
  DeviceFamily,
  FilingImpact,
  LivingState,
  MoscaRiskProfile,
  PqcAlgorithmProfile,
  RegulatoryClause,
  RegulatoryDetermination,
  RegulatoryRegime,
} from "./types";

const REGIME_META: Record<
  RegulatoryRegime,
  {
    label: string;
    prefix: string;
    savingsUsd: number;
    monthsSaved: number;
    clauses: Array<{ standard: string; clauseId: string; requirement: string }>;
  }
> = {
  IEC_62443_4_2: {
    label: "IEC 62443-4-2 (Industrial OT SL-3)",
    prefix: "OT-IEC62443",
    savingsUsd: 145000,
    monthsSaved: 7,
    clauses: [
      {
        standard: "IEC 62443-4-2",
        clauseId: "CR 3.4",
        requirement: "Software and information integrity (cryptographic boot verification)",
      },
      {
        standard: "IEC 62443-4-2",
        clauseId: "CR 4.3",
        requirement: "Use of NIST-approved cryptography for firmware & OTA authenticity",
      },
      {
        standard: "IEC 62443-4-2",
        clauseId: "CR 7.6",
        requirement: "Deterministic boot timing & availability under security controls",
      },
    ],
  },
  FDA_524B: {
    label: "FDA Section 524B / 21 CFR 820 (Medical Cyber Devices)",
    prefix: "MED-FDA524B",
    savingsUsd: 280000,
    monthsSaved: 9,
    clauses: [
      {
        standard: "FDA 524B",
        clauseId: "524B(b)(2)(A)",
        requirement: "Postmarket cryptographic updateability without safety-critical regression",
      },
      {
        standard: "FDA 524B",
        clauseId: "524B(b)(3)",
        requirement: "Machine-readable SBOM & CycloneDX 1.6 CBOM attestation",
      },
      {
        standard: "ISO 14971",
        clauseId: "Clause 7.4",
        requirement: "Residual risk & atomic rollback verification (no field bricking)",
      },
    ],
  },
  UN_R155_ISO_21434: {
    label: "UN R155 CSMS / ISO/SAE 21434 (Automotive)",
    prefix: "AUTO-TARA",
    savingsUsd: 195000,
    monthsSaved: 8,
    clauses: [
      {
        standard: "UN R155",
        clauseId: "7.2.2.2(g)",
        requirement: "Cryptographic agility & secure OTA software update integrity",
      },
      {
        standard: "ISO/SAE 21434",
        clauseId: "RQ-10-08",
        requirement: "Verification of security controls within real-time ECU boot budgets",
      },
      {
        standard: "UN R156",
        clauseId: "7.1.2.4",
        requirement: "SUMS atomic A/B rollback protection during update failure",
      },
    ],
  },
  DO_178C: {
    label: "DO-178C DAL-A / DO-326A (Aerospace Avionics)",
    prefix: "AERO-DAL-A",
    savingsUsd: 420000,
    monthsSaved: 14,
    clauses: [
      {
        standard: "DO-326A",
        clauseId: "Sec 4.2",
        requirement: "Airworthiness security risk assessment for quantum-safe root keys",
      },
      {
        standard: "DO-178C",
        clauseId: "6.3.4",
        requirement: "Deterministic WCET & stack-bound verification under DAL-A limits",
      },
      {
        standard: "CNSA 2.0",
        clauseId: "NSS-2025",
        requirement: "Transition to FIPS 204 / SP 800-208 firmware signing",
      },
    ],
  },
  ANSI_C12_22: {
    label: "ANSI C12.22 / NERC CIP (Smart Grid Metering)",
    prefix: "GRID-C1222",
    savingsUsd: 165000,
    monthsSaved: 6,
    clauses: [
      {
        standard: "ANSI C12.22",
        clauseId: "Sec 5.3",
        requirement: "End-to-end cryptographic authentication over constrained AMI links",
      },
      {
        standard: "NERC CIP-010",
        clauseId: "R1.6",
        requirement: "Verified software integrity prior to field deployment",
      },
      {
        standard: "NIST SP 800-208",
        clauseId: "Sec 6",
        requirement: "Stateful hash-based signature key-state management over meter life",
      },
    ],
  },
  EU_CRA_RED: {
    label: "EU Cyber Resilience Act (CRA) & RED 3.3(d/e)",
    prefix: "EU-CRA",
    savingsUsd: 110000,
    monthsSaved: 5,
    clauses: [
      {
        standard: "EU CRA",
        clauseId: "Annex I (1)(d)",
        requirement: "State-of-the-art cryptography & quantum-safe update readiness",
      },
      {
        standard: "EU CRA",
        clauseId: "Annex I (2)(2)",
        requirement: "Security updates delivered automatically with rollback safety",
      },
      {
        standard: "ETSI EN 303 645",
        clauseId: "5.3-13",
        requirement: "Cryptographic verification of firmware authenticity before install",
      },
    ],
  },
};

export function evaluateRegulatoryDetermination(params: {
  family: DeviceFamily;
  algorithm: PqcAlgorithmProfile;
  binary: BinaryInspectionResult;
  livingState: LivingState;
  appliedControls: string[];
  flashUtilizationPct: number;
  ramUtilizationPct: number;
  bootLatencyMs: number;
}): RegulatoryDetermination {
  const {
    family,
    algorithm,
    binary,
    livingState,
    appliedControls,
    flashUtilizationPct,
    ramUtilizationPct,
    bootLatencyMs,
  } = params;

  const meta = REGIME_META[family.regulatoryRegime];
  const dossierId = `${meta.prefix}-${family.slug.toUpperCase()}-${binary.sha256.slice(0, 6).toUpperCase()}`;

  let filingImpact: FilingImpact = "NO_REOPEN";
  if (livingState === "BLOCKED") {
    filingImpact = "REGULATORY_RECERTIFICATION_REQUIRED";
  } else if (appliedControls.length > 0 && livingState === "CAN_MIGRATE") {
    filingImpact = "LETTER_TO_FILE_COMPENSATED";
  } else if (livingState === "CAN_MIGRATE_WITH_CONSTRAINTS") {
    filingImpact = "LETTER_TO_FILE";
  }

  const clauseStatus: RegulatoryClause["status"] =
    livingState === "BLOCKED"
      ? "NON_COMPLIANT"
      : appliedControls.length > 0 || livingState === "CAN_MIGRATE_WITH_CONSTRAINTS"
        ? "COMPENSATED"
        : "SATISFIED";

  const clauses: RegulatoryClause[] = meta.clauses.map((c, idx) => ({
    ...c,
    status: clauseStatus,
    evidenceRef: `${dossierId}-EV${idx + 1}`,
  }));

  const rationale =
    livingState === "BLOCKED"
      ? `Hardware constraints (e.g. single-bank flash, uncompensated SRAM/WDT overflow, or immutable ROM without SPL) prevent safe in-field PQC migration under ${meta.label}. Hardware redesign or formal recertification filing is required.`
      : livingState === "CAN_MIGRATE" && appliedControls.length === 0
        ? `Firmware (${binary.fileName}) fits cleanly inside the certified ${family.soc} memory, header, and timing boundaries (${flashUtilizationPct}% Flash, ${ramUtilizationPct}% Boot SRAM, ${bootLatencyMs} ms verify). Qualifies for Zero-Reopen / Letter-to-File under ${meta.label}.`
        : `Compensating software controls (${appliedControls.length > 0 ? appliedControls.join(", ") : "pending synthesis"}) preserve safety-critical timing and rollback boundaries under ${meta.label}, supporting a Letter-to-File submission without full re-certification.`;

  const letterToFileMemo = [
    `========================================================================`,
    `REGULATORY COMPLIANCE MEMORANDUM (LETTER-TO-FILE / TECHNICAL DOSSIER)`,
    `========================================================================`,
    `Dossier ID       : ${dossierId}`,
    `Regulatory Regime: ${meta.label}`,
    `Manufacturer     : ${family.vendor}`,
    `Device Family    : ${family.productName} (${family.slug})`,
    `Target Hardware  : ${family.soc}`,
    `Firmware Image   : ${binary.fileName} (${binary.format}, ${binary.sizeKib} KiB)`,
    `Image SHA-256    : ${binary.sha256}`,
    `Target PQC Policy: ${algorithm.name} (${algorithm.standard}, OID ${algorithm.oid})`,
    `Living State     : ${livingState}`,
    `Filing Impact    : ${filingImpact}`,
    `------------------------------------------------------------------------`,
    `1. HARDWARE ENVELOPE VERIFICATION`,
    `   - Staging Slot B Utilization : ${flashUtilizationPct}% (${family.slotBKib} KiB budget)`,
    `   - Peak Boot SRAM Utilization : ${ramUtilizationPct}% (${family.bootRamKib} KiB budget)`,
    `   - Verified Boot Latency      : ${bootLatencyMs} ms (Budget: ${family.bootLatencyBudgetMs} ms, WDT: ${family.wdtTimeoutMs} ms)`,
    `   - Atomic Rollback Protection : ${family.dualBank ? "Dual-Bank A/B Verified" : "ABSENT (Non-Compliant)"}`,
    `   - Applied Compensating Ctrls : ${appliedControls.length > 0 ? appliedControls.join(", ") : "None Required"}`,
    `------------------------------------------------------------------------`,
    `2. DETERMINATION & REGULATORY RATIONALE`,
    `   ${rationale}`,
    `------------------------------------------------------------------------`,
    `3. CLAUSE TRACEABILITY`,
    ...clauses.map(
      (c) => `   [${c.status}] ${c.standard} ${c.clauseId} (${c.evidenceRef}): ${c.requirement}`
    ),
    `========================================================================`,
  ].join("\n");

  return {
    regime: family.regulatoryRegime,
    regimeLabel: meta.label,
    dossierId,
    filingImpact,
    estimatedSavingsUsd: livingState === "BLOCKED" ? 0 : meta.savingsUsd,
    estimatedMonthsSaved: livingState === "BLOCKED" ? 0 : meta.monthsSaved,
    rationale,
    clauses,
    letterToFileMemo,
  };
}

export function buildMoscaRisk(
  family: DeviceFamily,
  quantumHorizonYears = 9
): MoscaRiskProfile {
  const urgencyGapYears = Number(
    (family.dataShelfLifeYears + family.migrationLeadTimeYears - quantumHorizonYears).toFixed(1)
  );

  let riskTier: MoscaRiskProfile["riskTier"] = "MONITOR";
  if (urgencyGapYears >= 8) riskTier = "CRITICAL_HNDL";
  else if (urgencyGapYears >= 3) riskTier = "HIGH_PRIORITY";
  else if (urgencyGapYears >= 0) riskTier = "MODERATE";

  const avoidedTruckRollExposureUsd = family.fleetSize * family.truckRollCostUsd;

  const recommendedAction =
    riskTier === "CRITICAL_HNDL"
      ? `Immediate Hybrid ML-KEM + ML-DSA OTA rollout required; X+Y exceeds CRQC horizon by ${urgencyGapYears} yrs.`
      : riskTier === "HIGH_PRIORITY"
        ? `Lock PQC CI/CD Cliff Gate now and schedule OTA bootloader transition within 12 months.`
        : riskTier === "MODERATE"
          ? `Adopt Hybrid PQC on next scheduled minor firmware release.`
          : `Monitor via continuous CBOM tracking; no immediate hardware intervention.`;

  return {
    familySlug: family.slug,
    productName: family.productName,
    regime: family.regulatoryRegime,
    xDataShelfLifeYears: family.dataShelfLifeYears,
    yMigrationLeadTimeYears: family.migrationLeadTimeYears,
    zQuantumHorizonYears: quantumHorizonYears,
    urgencyGapYears,
    riskTier,
    fleetSize: family.fleetSize,
    avoidedTruckRollExposureUsd,
    recommendedAction,
  };
}
