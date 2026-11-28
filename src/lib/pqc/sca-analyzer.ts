import type { DeviceFamily, PqcAlgorithmProfile } from "./types";

export interface ScaThreatVector {
  id: string;
  vector: string;
  category: "POWER_EM_SCA" | "TIMING_SCA" | "FAULT_INJECTION" | "STATE_GLITCH";
  severity: "CRITICAL" | "HIGH" | "MEDIUM" | "LOW";
  appliesTo: string;
  description: string;
  mitigation: string;
  hardeningSnippet: string;
}

export interface MaskingOverheadEstimate {
  maskingOrder: 0 | 1 | 2;
  label: string;
  cycleMultiplier: number;
  ramMultiplier: number;
  projectedLatencyMs: number;
  projectedRamKib: number;
  fitsWdt: boolean;
  fitsRam: boolean;
}

export interface ScaAnalysisResult {
  familySlug: string;
  soc: string;
  algorithmId: string;
  overallHardeningScore: number;
  threats: ScaThreatVector[];
  maskingProfiles: MaskingOverheadEstimate[];
}

export function analyzeSideChannelAndFaultResilience(params: {
  family: DeviceFamily;
  algorithm: PqcAlgorithmProfile;
  baseLatencyMs: number;
  baseRamKib: number;
}): ScaAnalysisResult {
  const { family, algorithm, baseLatencyMs, baseRamKib } = params;
  const isLattice = algorithm.hashFamily === "SHAKE256";
  const isStateful = algorithm.stateful;
  const isAurixOrM33 =
    family.architecture === "TRICORE_AURIX" || family.architecture === "ARM_CORTEX_M33";

  const threats: ScaThreatVector[] = [];

  if (isLattice) {
    threats.push({
      id: "SCA-NTT-CPA",
      vector: "NTT Butterfly & Polynomial Multiply Power/EM Leakage",
      category: "POWER_EM_SCA",
      severity: isAurixOrM33 ? "MEDIUM" : "CRITICAL",
      appliesTo: `${algorithm.shortName} on ${family.soc}`,
      description:
        "Single-trace template & correlation power analysis (CPA) against unmasked NTT modular reductions leaks secret/ephemeral coefficients.",
      mitigation:
        "Deploy 1st-order arithmetic masking + random permutation of NTT butterfly indices and blinded Montgomery reduction.",
      hardeningSnippet: `/* Masked NTT Butterfly with Random Delay & Blinding */\nint32_t ct_montgomery_reduce_masked(int64_t a, uint32_t mask_r) {\n    int32_t t = (int32_t)a * QINV;\n    return (int32_t)((a - (int64_t)t * MLDSA_Q) >> 32) ^ (int32_t)mask_r;\n}`,
    });

    threats.push({
      id: "FI-NORM-BYPASS",
      vector: "Voltage / Clock Glitch Skipping ML-DSA Norm-Bound Check",
      category: "FAULT_INJECTION",
      severity: "CRITICAL",
      appliesTo: `${algorithm.shortName} Verify & Sign`,
      description:
        "A single voltage glitch skipping the ||z||_inf < gamma1 - beta branch allows forged signatures to pass secure boot verification.",
      mitigation:
        "Implement dual-redundant FI-hardened branch comparison using Hamming-distance-separated magic constants (0x5A3C96E1).",
      hardeningSnippet: `/* Fault-Resistant Redundant Verify Check */\nvolatile uint32_t fi_guard = 0x5A3C96E1u;\nif (mldsa_verify_core(sig, msg) == 0 && norm_ok == 0xA5C3691Eu) {\n    fi_guard ^= 0xFFFFFFFFu;\n}\nif (fi_guard != 0xA5C3691Eu) { hal_secure_halt(); }`,
    });
  }

  if (isStateful) {
    threats.push({
      id: "FI-LMS-STATE-ROLLBACK",
      vector: "Power-Glitch State Reuse on Stateful Hash Tree (LMS/XMSS)",
      category: "STATE_GLITCH",
      severity: "CRITICAL",
      appliesTo: `${algorithm.shortName} HSM / Signing Server`,
      description:
        "Reusing a single WOTS+ leaf index q due to NVM write interruption or VM snapshot rollback completely breaks signature unforgeability.",
      mitigation:
        "Advance and fsync monotonic NV counter (q = q + 1) BEFORE generating the WOTS+ signature; reserve leaf blocks in HSM hardware.",
      hardeningSnippet: `/* Monotonic Pre-Increment Guard (SP 800-208) */\nuint32_t q = hsm_nv_fetch_and_commit_increment(LMS_KEY_SLOT_0);\nif (q >= LMS_MAX_LEAVES) { return ERR_TREE_EXHAUSTED; }\nreturn lms_sign_with_committed_index(q, digest);`,
    });
  }

  threats.push({
    id: "SCA-TIMING-CT",
    vector: "Data-Dependent Branch / Cache Timing in Hash & Compare",
    category: "TIMING_SCA",
    severity: family.architecture === "ARM_CORTEX_M7" ? "HIGH" : "MEDIUM",
    appliesTo: `${family.soc} (${family.architecture})`,
    description:
      "Data cache lines and early-exit memcmp() leak signature comparison progress and rejection-sampling abort counts.",
    mitigation:
      "Enforce constant-time byte-wise XOR accumulation (`ct_memcmp`) and disable branch prediction hints around crypto loops.",
    hardeningSnippet: `/* Constant-Time Digest Compare */\nuint32_t ct_memcmp(const uint8_t *a, const uint8_t *b, size_t len) {\n    uint32_t diff = 0;\n    for (size_t i = 0; i < len; i++) { diff |= (uint32_t)(a[i] ^ b[i]); }\n    return diff;\n}`,
  });

  const maskingProfiles: MaskingOverheadEstimate[] = (
    [
      { order: 0 as const, label: "Unmasked (Baseline)", cyc: 1.0, ram: 1.0 },
      { order: 1 as const, label: "1st-Order DPA Masking", cyc: isLattice ? 2.6 : 1.7, ram: isLattice ? 1.45 : 1.2 },
      { order: 2 as const, label: "2nd-Order High-Assurance Masking", cyc: isLattice ? 5.2 : 2.9, ram: isLattice ? 2.1 : 1.5 },
    ]
  ).map((m) => {
    const projectedLatencyMs = Number((baseLatencyMs * m.cyc).toFixed(2));
    const projectedRamKib = Number((baseRamKib * m.ram).toFixed(1));
    return {
      maskingOrder: m.order,
      label: m.label,
      cycleMultiplier: m.cyc,
      ramMultiplier: m.ram,
      projectedLatencyMs,
      projectedRamKib,
      fitsWdt: projectedLatencyMs <= family.wdtTimeoutMs,
      fitsRam: projectedRamKib <= family.bootRamKib,
    };
  });

  const criticalCount = threats.filter((t) => t.severity === "CRITICAL").length;
  const firstOrderFits = maskingProfiles[1].fitsWdt && maskingProfiles[1].fitsRam;
  const overallHardeningScore = Math.max(
    25,
    Math.min(96, 82 - criticalCount * 14 + (isAurixOrM33 ? 12 : 0) + (firstOrderFits ? 10 : -12))
  );

  return {
    familySlug: family.slug,
    soc: family.soc,
    algorithmId: algorithm.id,
    overallHardeningScore,
    threats,
    maskingProfiles,
  };
}
