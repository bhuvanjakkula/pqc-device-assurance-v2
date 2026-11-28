import crypto from "node:crypto";
import { PQC_ALGORITHMS } from "./catalog";
import { buildMoscaRisk, evaluateRegulatoryDetermination } from "./regulatory";
import type {
  AssessmentResult,
  BinaryInspectionResult,
  ConstraintFinding,
  DeviceFamily,
  LivingState,
  OtaTransport,
  ParetoCandidate,
  PqcAlgorithmProfile,
  RemediationPatch,
  TechnicalCheck,
} from "./types";

const ARCH_IPC_FACTOR: Record<DeviceFamily["architecture"], number> = {
  ARM_CORTEX_M0P: 1.55,
  ARM_CORTEX_M4F: 1.0,
  ARM_CORTEX_M33: 0.92,
  ARM_CORTEX_M7: 0.65,
  RISCV_RV32IMAC: 1.08,
  TRICORE_AURIX: 0.58,
};

const OTA_PROFILE: Record<OtaTransport, { mtuBytes: number; effectiveBps: number; label: string }> = {
  ETHERNET_TLS: { mtuBytes: 1460, effectiveBps: 1_250_000, label: "Ethernet / TLS 1.3" },
  CAN_FD: { mtuBytes: 64, effectiveBps: 250_000, label: "Automotive CAN-FD (64 B)" },
  BLE_5: { mtuBytes: 244, effectiveBps: 95_000, label: "BLE 5.0 2M PHY" },
  NB_IOT: { mtuBytes: 128, effectiveBps: 3_200, label: "NB-IoT Cat-NB1" },
  LORAWAN: { mtuBytes: 51, effectiveBps: 120, label: "LoRaWAN DR3 (51 B MTU)" },
};

function computeVerifyLatencyMs(family: DeviceFamily, alg: PqcAlgorithmProfile): number {
  const hasMatchingHwHash =
    (alg.hashFamily === "SHA256" && family.hwSha256) ||
    (alg.hashFamily === "SHAKE256" && family.hwSha3);
  const baseCycles = hasMatchingHwHash ? alg.verifyCyclesHwHash : alg.verifyCyclesSw;
  const effectiveCycles = baseCycles * ARCH_IPC_FACTOR[family.architecture];
  const ms = effectiveCycles / (family.clockMhz * 1000);
  return Number(ms.toFixed(2));
}

function computeOtaMetrics(family: DeviceFamily, alg: PqcAlgorithmProfile) {
  const link = OTA_PROFILE[family.otaTransport];
  const sigPayloadBytes = alg.tlvOverheadBytes;
  const otaFragments = Math.ceil(sigPayloadBytes / link.mtuBytes);
  const otaAirtimeSec = Number((sigPayloadBytes / link.effectiveBps).toFixed(2));
  return { otaFragments, otaAirtimeSec, link };
}

function buildParetoMatrix(
  family: DeviceFamily,
  baseImageKib: number
): ParetoCandidate[] {
  const candidates: ParetoCandidate[] = PQC_ALGORITHMS.map((alg) => {
    const totalImageKib = Number((baseImageKib + alg.codeDeltaKib).toFixed(1));
    const flashFitPct = Number(((totalImageKib / family.slotBKib) * 100).toFixed(1));

    const useStreaming = alg.bootRamBufferedKib > family.bootRamKib;
    const peakRamKib = useStreaming ? alg.bootRamStreamingKib : alg.bootRamBufferedKib;
    const ramMode: "STREAMING" | "BUFFERED" = useStreaming ? "STREAMING" : "BUFFERED";
    const ramFitPct = Number(((peakRamKib / family.bootRamKib) * 100).toFixed(1));

    const bootLatencyMs = computeVerifyLatencyMs(family, alg);
    const latencyFitPct = Number(
      ((bootLatencyMs / family.bootLatencyBudgetMs) * 100).toFixed(1)
    );
    const headerConsumedBytes = alg.tlvOverheadBytes;
    const headerFits = headerConsumedBytes <= family.headerBudgetBytes;
    const { otaFragments, otaAirtimeSec } = computeOtaMetrics(family, alg);

    const blockingReasons: string[] = [];
    if (totalImageKib > family.slotBKib) blockingReasons.push("Flash Slot B Overflow");
    if (peakRamKib > family.bootRamKib) blockingReasons.push("Boot SRAM Exceeded");
    if (bootLatencyMs > family.bootLatencyBudgetMs) blockingReasons.push("Boot Latency / WDT");
    if (!headerFits) blockingReasons.push("Header TLV Budget");
    if (family.romLocked) blockingReasons.push("ROM-Locked RoT");
    if (!family.dualBank) blockingReasons.push("Single-Bank Brick Hazard");

    const feasible = blockingReasons.length === 0;
    const flashOverflow = Math.max(0, totalImageKib - family.slotBKib);
    const feasibleWithControls =
      !feasible &&
      peakRamKib <= family.bootRamKib + 4 &&
      bootLatencyMs <= family.wdtTimeoutMs &&
      flashOverflow <= Math.max(48, family.scratchKib + 32) &&
      family.dualBank;

    // Higher score = better fit across flash, RAM, latency, and NIST security level
    const flashScore = Math.max(0, 100 - Math.max(0, flashFitPct - 40) * 1.1);
    const ramScore = Math.max(0, 100 - Math.max(0, ramFitPct - 35) * 1.15);
    const latScore = Math.max(0, 100 - Math.max(0, latencyFitPct - 20) * 1.2);
    const secBonus = alg.nistLevel * 6 + (alg.stateful ? -4 : 4);
    const penalty = blockingReasons.length * 14;
    const compositeScore = Math.max(
      5,
      Math.min(99, Math.round(flashScore * 0.35 + ramScore * 0.3 + latScore * 0.25 + secBonus - penalty))
    );

    return {
      algorithmId: alg.id,
      name: alg.shortName,
      standard: alg.standard,
      nistLevel: alg.nistLevel,
      stateful: alg.stateful,
      totalImageKib,
      flashFitPct,
      ramMode,
      peakRamKib,
      ramFitPct,
      bootLatencyMs,
      latencyFitPct,
      headerConsumedBytes,
      headerFits,
      otaAirtimeSec,
      otaFragments,
      feasible,
      feasibleWithControls,
      paretoOptimal: false,
      compositeScore,
      blockingReasons,
    };
  });

  // Compute Pareto-optimal frontier among feasible (or best-fit) candidates:
  // A dominates B if A is <= on flash, RAM, latency and >= on NIST level, with at least one strict improvement.
  const pool = candidates.some((c) => c.feasible)
    ? candidates.filter((c) => c.feasible)
    : candidates;

  for (const cand of pool) {
    const dominated = pool.some(
      (other) =>
        other.algorithmId !== cand.algorithmId &&
        other.totalImageKib <= cand.totalImageKib &&
        other.peakRamKib <= cand.peakRamKib &&
        other.bootLatencyMs <= cand.bootLatencyMs &&
        other.nistLevel >= cand.nistLevel &&
        (other.totalImageKib < cand.totalImageKib ||
          other.peakRamKib < cand.peakRamKib ||
          other.bootLatencyMs < cand.bootLatencyMs ||
          other.nistLevel > cand.nistLevel)
    );
    cand.paretoOptimal = !dominated;
  }

  return candidates.sort((a, b) => b.compositeScore - a.compositeScore);
}

function synthesizeRemediations(
  family: DeviceFamily,
  alg: PqcAlgorithmProfile,
  flashOverflowKib: number,
  ramOverflowKib: number,
  headerExceeded: boolean,
  latencyExceeded: boolean
): RemediationPatch[] {
  const patches: RemediationPatch[] = [];

  if (flashOverflowKib > 0) {
    const reclaimKib = Math.min(Math.max(24, Math.ceil(flashOverflowKib + 12)), 64);
    patches.push({
      id: "REMED-FLASH-LZ4",
      title: "Partition Re-allocation & LZ4 Firmware Compression",
      dimension: "FLASH",
      impactSummary: `Reclaims +${reclaimKib} KiB via Slot B partition tuning & MCUboot LZ4 image compression.`,
      flashSavedKib: reclaimKib,
      ramSavedKib: 0,
      latencySavedMs: 0,
      resolvesHeaderBudget: false,
      resolvesRomLock: false,
      filePath: `boards/${family.slug}/pm_static.yml`,
      language: "yaml",
      patchContent: `# Auto-synthesized Partition Manager Overlay for ${family.productName}
mcuboot:
  address: 0x08000000
  size: 0x${(family.bootloaderKib * 1024).toString(16)}
mcuboot_primary:
  address: 0x08010000
  size: 0x${((family.slotAKib + Math.floor(reclaimKib / 2)) * 1024).toString(16)}
mcuboot_secondary:
  size: 0x${((family.slotBKib + Math.floor(reclaimKib / 2)) * 1024).toString(16)}
# Enable CONFIG_BOOT_SIGNATURE_TYPE_PQC=y & CONFIG_MCUBOOT_COMPRESSION_LZ4=y`,
    });
  }

  if (headerExceeded) {
    const neededHeader = Math.ceil((alg.tlvOverheadBytes + 512) / 1024) * 1024;
    patches.push({
      id: "REMED-HDR-TLV",
      title: "Expand MCUboot Protected TLV & Header Alignment",
      dimension: "HEADER_TLV",
      impactSummary: `Raises header/TLV trailer budget from ${family.headerBudgetBytes} B to ${neededHeader} B for ${alg.shortName}.`,
      flashSavedKib: 0,
      ramSavedKib: 0,
      latencySavedMs: 0,
      resolvesHeaderBudget: true,
      resolvesRomLock: false,
      filePath: `bootloader/mcuboot/mcuboot_config.h`,
      language: "c",
      patchContent: `/* Auto-synthesized MCUboot PQC TLV Budget Patch for ${family.slug} */
#define MCUBOOT_SIGN_PQC_ALG          "${alg.id}"
#define MCUBOOT_MAX_IMG_SECTORS       128
#define MCUBOOT_HEADER_SIZE           0x400
#define MCUBOOT_MAX_TLV_TRAILER_BYTES ${neededHeader} /* Covers ${alg.tlvOverheadBytes} B ${alg.shortName} TLV */`,
    });
  }

  if (ramOverflowKib > 0 || alg.bootRamBufferedKib > family.bootRamKib * 0.8) {
    const savedRam = Number(
      Math.max(4, alg.bootRamBufferedKib - alg.bootRamStreamingKib).toFixed(1)
    );
    patches.push({
      id: "REMED-RAM-STREAM",
      title: "Enable Streaming SHAKE256 / Row-Wise Lattice Verify",
      dimension: "BOOT_RAM",
      impactSummary: `Cuts peak Boot SRAM working set by ${savedRam} KiB using streaming matrix expansion (no full A-matrix in SRAM).`,
      flashSavedKib: 0,
      ramSavedKib: savedRam,
      latencySavedMs: 0,
      resolvesHeaderBudget: false,
      resolvesRomLock: false,
      filePath: `bootloader/prj.conf`,
      language: "diff",
      patchContent: `--- a/bootloader/prj.conf
+++ b/bootloader/prj.conf
@@ -12,3 +12,6 @@
 CONFIG_BOOT_SIGNATURE_KEY_FILE="certs/${alg.id}.pem"
+CONFIG_PQC_STREAMING_VERIFY=y
+CONFIG_PQC_STACK_SCRATCHPAD_LIMIT_KB=${Math.max(8, family.bootRamKib - 6)}
+CONFIG_MBEDTLS_HEAP_SIZE=0`,
    });
  }

  if (family.romLocked) {
    patches.push({
      id: "REMED-ROT-SPL",
      title: "Two-Stage Hybrid Root-of-Trust (SPL Chaining)",
      dimension: "BOOTLOADER_ROT",
      impactSummary: `Keeps OTP ${family.romCurrentAlg} ROM intact to verify an anti-rollback Stage-1 SPL that enforces ${alg.shortName} on Slot A/B.`,
      flashSavedKib: 0,
      ramSavedKib: 0,
      latencySavedMs: 0,
      resolvesHeaderBudget: false,
      resolvesRomLock: true,
      filePath: `boards/${family.slug}/spl_pqc_chain.dts`,
      language: "dts",
      patchContent: `/* Two-Stage Hybrid RoT Overlay for ROM-Locked ${family.soc} */
&flash0 {
  partitions {
    spl_stage1: partition@10000 {
      label = "pqc-spl-verifier";
      reg = <0x00010000 0x00008000>; /* 32 KiB ROM-signed SPL with monotonic counter */
      pqc,verify-algorithm = "${alg.id}";
      pqc,anti-rollback-nv-counter = <1>;
    };
  };
};`,
    });
  }

  if (latencyExceeded) {
    patches.push({
      id: "REMED-WDT-KICK",
      title: "Pre-Verify Watchdog Prescaler & Hash DMA Offload",
      dimension: "WDT_LATENCY",
      impactSummary: `Extends boot WDT window and enables DMA hash pipelining to prevent verification resets.`,
      flashSavedKib: 0,
      ramSavedKib: 0,
      latencySavedMs: Number((computeVerifyLatencyMs(family, alg) * 0.35).toFixed(1)),
      resolvesHeaderBudget: false,
      resolvesRomLock: false,
      filePath: `bootloader/src/wdt_pqc_guard.c`,
      language: "c",
      patchContent: `/* Safe WDT Refresh Hook during PQC Verification (${family.soc}) */
void pqc_verify_progress_cb(uint32_t block_idx) {
    if ((block_idx & 0x07u) == 0u) {
        hal_wdt_feed(); /* Prevent reset under ${family.wdtTimeoutMs} ms WDT ceiling */
    }
}`,
    });
  }

  return patches;
}

function buildCiPolicyYaml(
  family: DeviceFamily,
  alg: PqcAlgorithmProfile,
  baseImageKib: number
): string {
  const maxAllowedBaseKib = Math.max(16, family.slotBKib - alg.codeDeltaKib);
  return `# .github/workflows/pqc-cliff-gate.yml
# Auto-generated by PQC Device Assurance Engine v2.0
name: PQC Migration Cliff Gate (${family.slug})
on: [pull_request]
jobs:
  pqc-assurance:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - name: Evaluate Firmware PQC Envelope
        run: |
          curl -fsS -X POST "$PQC_ASSURANCE_URL/api/assess" \\
            -H "Content-Type: application/json" \\
            -d '{
              "familySlug": "${family.slug}",
              "algorithmId": "${alg.id}",
              "firmwareSizeKib": ${baseImageKib}
            }' | jq -e '.livingState != "BLOCKED" and .envelope.effectiveImageKib <= ${family.slotBKib}'
      # Hard PQC Cliff Threshold: base firmware must stay <= ${maxAllowedBaseKib} KiB for ${alg.shortName}`;
}

export function evaluatePqcAssurance(params: {
  family: DeviceFamily;
  algorithm: PqcAlgorithmProfile;
  binary: BinaryInspectionResult;
  appliedControls?: string[];
  quantumHorizonYears?: number;
}): AssessmentResult {
  const { family, algorithm, binary, quantumHorizonYears = 9 } = params;
  const appliedControls = params.appliedControls ?? [];

  const baseImageKib = binary.sizeKib;
  const pqcCodeDeltaKib = algorithm.codeDeltaKib;

  // Initial raw metrics before compensating controls
  const rawEffectiveImageKib = Number((baseImageKib + pqcCodeDeltaKib).toFixed(1));
  const rawFlashOverflow = Math.max(0, Number((rawEffectiveImageKib - family.slotBKib).toFixed(1)));
  const rawRamBuffered = algorithm.bootRamBufferedKib;
  const rawRamStreaming = algorithm.bootRamStreamingKib;
  const rawLatencyMs = computeVerifyLatencyMs(family, algorithm);
  const rawHeaderExceeded = algorithm.tlvOverheadBytes > family.headerBudgetBytes;

  // Synthesize all applicable remediations based on raw state
  const remediations = synthesizeRemediations(
    family,
    algorithm,
    rawFlashOverflow,
    Math.max(0, rawRamStreaming - family.bootRamKib),
    rawHeaderExceeded,
    rawLatencyMs > family.bootLatencyBudgetMs
  );

  // Apply only the explicitly selected compensating controls for this evaluation
  const activePatches = remediations.filter((r) => appliedControls.includes(r.id));
  const flashSaved = activePatches.reduce((acc, p) => acc + p.flashSavedKib, 0);
  const ramSaved = activePatches.reduce((acc, p) => acc + p.ramSavedKib, 0);
  const latencySaved = activePatches.reduce((acc, p) => acc + p.latencySavedMs, 0);
  const headerResolved = activePatches.some((p) => p.resolvesHeaderBudget);
  const romResolved = activePatches.some((p) => p.resolvesRomLock);

  const effectiveImageKib = Number(Math.max(8, rawEffectiveImageKib - flashSaved).toFixed(1));
  const flashOverflowKib = Math.max(0, Number((effectiveImageKib - family.slotBKib).toFixed(1)));
  const flashUtilizationPct = Number(((effectiveImageKib / family.slotBKib) * 100).toFixed(1));

  const headerConsumedBytes = algorithm.tlvOverheadBytes;
  const effectiveHeaderBudget = headerResolved
    ? Math.ceil((headerConsumedBytes + 512) / 1024) * 1024
    : family.headerBudgetBytes;
  const headerExceeded = headerConsumedBytes > effectiveHeaderBudget;

  const useStreaming =
    appliedControls.includes("REMED-RAM-STREAM") || rawRamBuffered > family.bootRamKib;
  const peakBootRamKib = Number(
    Math.max(4, (useStreaming ? rawRamStreaming : rawRamBuffered) - (useStreaming ? 0 : ramSaved)).toFixed(1)
  );
  const ramMode: "STREAMING" | "BUFFERED" = useStreaming ? "STREAMING" : "BUFFERED";
  const ramUtilizationPct = Number(((peakBootRamKib / family.bootRamKib) * 100).toFixed(1));

  const bootLatencyMs = Number(Math.max(0.5, rawLatencyMs - latencySaved).toFixed(2));
  const latencyExceeded = bootLatencyMs > family.bootLatencyBudgetMs;
  const wdtExceeded = bootLatencyMs > family.wdtTimeoutMs;

  const { otaFragments, otaAirtimeSec, link } = computeOtaMetrics(family, algorithm);

  const lmsTreeExhaustionYears =
    algorithm.stateful && algorithm.maxSignatures
      ? Number((algorithm.maxSignatures / Math.max(1, family.otaReleasesPerYear)).toFixed(1))
      : undefined;

  // Build deterministic constraints
  const constraints: ConstraintFinding[] = [];

  if (flashOverflowKib > 0) {
    constraints.push({
      id: "CONST-FLASH-OVERFLOW",
      dimension: "FLASH",
      severity: flashOverflowKib > 48 ? "CRITICAL" : "HIGH",
      title: `Staging Slot B Overflow (+${flashOverflowKib} KiB)`,
      summary: `Firmware (${baseImageKib} KiB) + ${algorithm.shortName} code delta (+${pqcCodeDeltaKib} KiB) exceeds Slot B (${family.slotBKib} KiB).`,
      measured: `${effectiveImageKib} KiB`,
      budget: `${family.slotBKib} KiB`,
      margin: `-${flashOverflowKib} KiB`,
      compensable: flashOverflowKib <= 64,
      remediationIds: ["REMED-FLASH-LZ4"],
    });
  }

  if (headerExceeded) {
    constraints.push({
      id: "CONST-HEADER-TLV",
      dimension: "HEADER_TLV",
      severity: "HIGH",
      title: `MCUboot Header / TLV Trailer Overflow`,
      summary: `${algorithm.shortName} requires ${headerConsumedBytes} B for signature + public key TLV, exceeding the ${effectiveHeaderBudget} B trailer budget.`,
      measured: `${headerConsumedBytes} B`,
      budget: `${effectiveHeaderBudget} B`,
      margin: `-${headerConsumedBytes - effectiveHeaderBudget} B`,
      compensable: true,
      remediationIds: ["REMED-HDR-TLV"],
    });
  }

  if (peakBootRamKib > family.bootRamKib) {
    const over = Number((peakBootRamKib - family.bootRamKib).toFixed(1));
    constraints.push({
      id: "CONST-BOOT-SRAM",
      dimension: "BOOT_RAM",
      severity: "CRITICAL",
      title: `Peak Boot SRAM Exhaustion (+${over} KiB)`,
      summary: `Even in ${ramMode.toLowerCase()} mode, ${algorithm.shortName} requires ${peakBootRamKib} KiB SRAM vs. ${family.bootRamKib} KiB available.`,
      measured: `${peakBootRamKib} KiB`,
      budget: `${family.bootRamKib} KiB`,
      margin: `-${over} KiB`,
      compensable: false,
      remediationIds: ["REMED-RAM-STREAM"],
    });
  }

  if (latencyExceeded || wdtExceeded) {
    constraints.push({
      id: "CONST-WDT-LATENCY",
      dimension: "WDT_LATENCY",
      severity: wdtExceeded ? "CRITICAL" : "HIGH",
      title: wdtExceeded
        ? `Watchdog Timer Reset Hazard (${bootLatencyMs} ms > ${family.wdtTimeoutMs} ms WDT)`
        : `Boot Latency Budget Exceeded (${bootLatencyMs} ms > ${family.bootLatencyBudgetMs} ms)`,
      summary: `On ${family.soc} (${family.hwSha3 ? "HW SHA-3" : family.hwSha256 ? "HW SHA-256 only" : "Software Hash"}), verification takes ${bootLatencyMs} ms.`,
      measured: `${bootLatencyMs} ms`,
      budget: `${family.bootLatencyBudgetMs} ms (WDT ${family.wdtTimeoutMs} ms)`,
      margin: `-${Number((bootLatencyMs - family.bootLatencyBudgetMs).toFixed(2))} ms`,
      compensable: !wdtExceeded || bootLatencyMs * 0.65 <= family.wdtTimeoutMs,
      remediationIds: ["REMED-WDT-KICK"],
    });
  }

  if (family.romLocked && !romResolved) {
    constraints.push({
      id: "CONST-ROM-LOCKED",
      dimension: "BOOTLOADER_ROT",
      severity: "CRITICAL",
      title: `Immutable OTP ROM Root-of-Trust (${family.romCurrentAlg})`,
      summary: `First-stage ROM cannot natively verify ${algorithm.shortName}. Requires Two-Stage Hybrid SPL chaining or hardware revision.`,
      measured: `OTP ${family.romCurrentAlg}`,
      budget: `Mutable / Hybrid SPL`,
      margin: "ROM Locked",
      compensable: family.dualBank,
      remediationIds: ["REMED-ROT-SPL"],
    });
  }

  if (!family.dualBank) {
    constraints.push({
      id: "CONST-SINGLE-BANK",
      dimension: "BOOTLOADER_ROT",
      severity: "CRITICAL",
      title: `Single-Bank In-Place Update Brick Hazard`,
      summary: `Device lacks A/B dual-bank rollback staging. Power loss during PQC bootloader/image flash causes unrecoverable field bricking.`,
      measured: "Single Bank (No Swap)",
      budget: "Dual-Bank A/B Rollback",
      margin: "No Atomic Fallback",
      compensable: false,
      remediationIds: [],
    });
  }

  const otaConstrained = otaAirtimeSec > 15 || (otaFragments > 80 && otaAirtimeSec > 2);
  if (otaConstrained) {
    constraints.push({
      id: "CONST-OTA-MTU",
      dimension: "OTA_LINK",
      severity: "MEDIUM",
      title: `OTA Link Fragmentation Overhead (${link.label})`,
      summary: `PQC signature TLV (${headerConsumedBytes} B) splits into ${otaFragments} MTU frames (${otaAirtimeSec}s airtime), stressing battery/duty-cycle.`,
      measured: `${otaFragments} frames / ${otaAirtimeSec}s`,
      budget: `<= 15s airtime (or <= 80 frames on slow links)`,
      margin: `High Overhead`,
      compensable: true,
      remediationIds: [],
    });
  }

  if (lmsTreeExhaustionYears !== undefined && lmsTreeExhaustionYears < family.serviceLifeYears) {
    constraints.push({
      id: "CONST-STATEFUL-TREE",
      dimension: "STATEFUL_TREE",
      severity: "HIGH",
      title: `Stateful Hash Tree Exhaustion Risk`,
      summary: `At ${family.otaReleasesPerYear} OTA releases/yr, tree height H=${algorithm.treeHeight} exhausts in ${lmsTreeExhaustionYears} yrs (< ${family.serviceLifeYears} yr service life).`,
      measured: `${lmsTreeExhaustionYears} yrs`,
      budget: `${family.serviceLifeYears} yrs`,
      margin: `-${Number((family.serviceLifeYears - lmsTreeExhaustionYears).toFixed(1))} yrs`,
      compensable: true,
      remediationIds: [],
    });
  }

  // Determine Living State
  let livingState: LivingState = "CAN_MIGRATE";
  const hasUncompensableCritical = constraints.some(
    (c) => c.severity === "CRITICAL" && !c.compensable
  );
  if (hasUncompensableCritical) {
    livingState = "BLOCKED";
  } else if (constraints.length > 0) {
    livingState = "CAN_MIGRATE_WITH_CONSTRAINTS";
  }

  // Build transparent, strictly consistent Technical Verification Checks
  const checks: TechnicalCheck[] = [
    {
      id: "CHK-FLASH-01",
      layer: "Flash",
      name: "Staging Slot B Envelope",
      status: flashOverflowKib > 0 ? "FAIL" : flashUtilizationPct > 90 ? "WARN" : "PASS",
      measured: `${effectiveImageKib} KiB (${flashUtilizationPct}%)`,
      limit: `${family.slotBKib} KiB`,
      detail: `Base ${baseImageKib} KiB + PQC ${pqcCodeDeltaKib} KiB${flashSaved > 0 ? ` - ${flashSaved} KiB LZ4/Partition` : ""}`,
    },
    {
      id: "CHK-FLASH-02",
      layer: "Flash",
      name: "Header & Signature TLV Budget",
      status: headerExceeded ? "FAIL" : "PASS",
      measured: `${headerConsumedBytes} B`,
      limit: `${effectiveHeaderBudget} B`,
      detail: headerResolved
        ? `Compensated via REMED-HDR-TLV (${effectiveHeaderBudget} B trailer)`
        : `Signature (${algorithm.signatureBytes} B) + PubKey (${algorithm.publicKeyBytes} B) + TLV framing`,
    },
    {
      id: "CHK-RAM-01",
      layer: "RAM",
      name: `Peak Boot SRAM (${ramMode})`,
      status:
        peakBootRamKib > family.bootRamKib
          ? "FAIL"
          : ramUtilizationPct > 85
            ? "WARN"
            : "PASS",
      measured: `${peakBootRamKib} KiB (${ramUtilizationPct}%)`,
      limit: `${family.bootRamKib} KiB`,
      detail: `Buffered requires ${rawRamBuffered} KiB; Streaming requires ${rawRamStreaming} KiB.`,
    },
    {
      id: "CHK-LAT-01",
      layer: "Latency",
      name: "Boot Verification Latency vs WDT",
      status: wdtExceeded ? "FAIL" : latencyExceeded ? "WARN" : "PASS",
      measured: `${bootLatencyMs} ms`,
      limit: `${family.bootLatencyBudgetMs} ms (WDT ${family.wdtTimeoutMs} ms)`,
      detail: `Modeled on ${family.soc} (${family.clockMhz} MHz, ${algorithm.hashFamily}).`,
    },
    {
      id: "CHK-BOOT-01",
      layer: "Bootloader",
      name: "Root-of-Trust & Rollback Integrity",
      status: !family.dualBank || (family.romLocked && !romResolved) ? "FAIL" : "PASS",
      measured: family.romLocked
        ? romResolved
          ? "Two-Stage SPL Hybrid"
          : `OTP Locked (${family.romCurrentAlg})`
        : family.bootloaderName,
      limit: "Dual-Bank + PQC-Capable RoT",
      detail: family.dualBank
        ? "Dual-bank A/B atomic swap enabled."
        : "Single-bank flash lacks atomic rollback protection.",
    },
    {
      id: "CHK-OTA-01",
      layer: "OTA",
      name: `Transport MTU & Airtime (${link.label})`,
      status: otaConstrained ? "WARN" : "PASS",
      measured: `${otaFragments} frames (${otaAirtimeSec}s)`,
      limit: `<= 15s airtime`,
      detail: `MTU ${link.mtuBytes} B at ${(link.effectiveBps / 1000).toFixed(1)} kB/s effective throughput.`,
    },
    {
      id: "CHK-CRYPTO-01",
      layer: "Crypto",
      name: "Binary Quantum-Vulnerable Surface",
      status: binary.vulnerableAssetCount > 0 ? "WARN" : "PASS",
      measured: `${binary.vulnerableAssetCount} vulnerable / ${binary.pqcAssetCount} PQC`,
      limit: "0 quantum-vulnerable roots",
      detail: `Parsed ${binary.format} (${binary.fileName}), SHA-256 ${binary.sha256.slice(0, 12)}...`,
    },
  ];

  const paretoMatrix = buildParetoMatrix(family, baseImageKib);
  const mosca = buildMoscaRisk(family, quantumHorizonYears);
  const regulatory = evaluateRegulatoryDetermination({
    family,
    algorithm,
    binary,
    livingState,
    appliedControls,
    flashUtilizationPct,
    ramUtilizationPct,
    bootLatencyMs,
  });

  return {
    assessmentId: `PQC-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    evaluatedAt: new Date().toISOString(),
    family,
    algorithm,
    binary,
    livingState,
    appliedControls,
    envelope: {
      baseImageKib,
      pqcCodeDeltaKib,
      effectiveImageKib,
      slotBKib: family.slotBKib,
      flashUtilizationPct,
      flashOverflowKib,
      headerConsumedBytes,
      headerBudgetBytes: effectiveHeaderBudget,
      headerExceeded,
      peakBootRamKib,
      ramMode,
      bootRamBudgetKib: family.bootRamKib,
      ramUtilizationPct,
      bootLatencyMs,
      wdtTimeoutMs: family.wdtTimeoutMs,
      bootLatencyBudgetMs: family.bootLatencyBudgetMs,
      latencyExceeded,
      otaFragments,
      otaAirtimeSec,
      lmsTreeExhaustionYears,
    },
    constraints,
    remediations,
    paretoMatrix,
    checks,
    regulatory,
    mosca,
    ciPolicyYaml: buildCiPolicyYaml(family, algorithm, baseImageKib),
  };
}
