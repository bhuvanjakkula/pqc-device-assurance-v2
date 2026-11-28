import type { DeviceFamily, PqcAlgorithmProfile } from "./types";

export type BootFaultScenario =
  | "NOMINAL"
  | "POWER_LOSS_MID_FLASH"
  | "TAMPERED_SIGNATURE"
  | "ROLLBACK_DOWNGRADE"
  | "WDT_STARVATION";

export interface BootTraceStep {
  timestampMs: number;
  stage: "ROM" | "SPL_STAGE1" | "MCUBOOT_STAGE2" | "CRYPTO_VERIFY" | "APP_HANDOFF";
  action: string;
  status: "OK" | "WARN" | "FAULT" | "RECOVERED" | "BRICKED";
}

export interface BootSimulationResult {
  scenario: BootFaultScenario;
  outcome: "BOOT_VERIFIED" | "ATOMIC_ROLLBACK_SAFE" | "SECURE_HALT_SAFE" | "FIELD_BRICKED";
  totalBootMs: number;
  wdtTimeoutMs: number;
  steps: BootTraceStep[];
  summary: string;
}

export function simulateSecureBootChain(params: {
  family: DeviceFamily;
  algorithm: PqcAlgorithmProfile;
  verifyLatencyMs: number;
  scenario: BootFaultScenario;
}): BootSimulationResult {
  const { family, algorithm, verifyLatencyMs, scenario } = params;
  const steps: BootTraceStep[] = [];
  let t = 0;

  const push = (
    dt: number,
    stage: BootTraceStep["stage"],
    action: string,
    status: BootTraceStep["status"]
  ) => {
    t = Number((t + dt).toFixed(3));
    steps.push({ timestampMs: t, stage, action, status });
  };

  push(0.45, "ROM", `Cold reset on ${family.soc}; WDT armed (${family.wdtTimeoutMs} ms ceiling).`, "OK");

  if (family.romLocked) {
    push(
      1.8,
      "ROM",
      `OTP ROM (${family.romCurrentAlg}) verifies Stage-1 PQC SPL + NV anti-rollback counter.`,
      "OK"
    );
    push(
      0.9,
      "SPL_STAGE1",
      `Stage-1 SPL initializes ${algorithm.shortName} verifier (${algorithm.standard}).`,
      "OK"
    );
  } else {
    push(
      1.2,
      "MCUBOOT_STAGE2",
      `${family.bootloaderName} loads Slot A/B headers & TLV trailer (${algorithm.tlvOverheadBytes} B).`,
      "OK"
    );
  }

  if (scenario === "POWER_LOSS_MID_FLASH") {
    push(3.2, "MCUBOOT_STAGE2", "FAULT INJECTED: Brown-out power loss at 62% of Slot B image write.", "FAULT");
    if (family.dualBank) {
      push(
        1.1,
        "MCUBOOT_STAGE2",
        "Dual-Bank magic trailer incomplete; atomic swap aborted. Reverting boot vector to verified Slot A.",
        "RECOVERED"
      );
      push(verifyLatencyMs, "CRYPTO_VERIFY", `Slot A ${algorithm.shortName} signature re-verified cleanly.`, "OK");
      push(0.5, "APP_HANDOFF", "Device boots safely into previous certified Slot A firmware.", "OK");
      return {
        scenario,
        outcome: "ATOMIC_ROLLBACK_SAFE",
        totalBootMs: t,
        wdtTimeoutMs: family.wdtTimeoutMs,
        steps,
        summary: "Dual-Bank A/B architecture absorbed mid-flash power loss with zero field bricking.",
      };
    } else {
      push(
        0.5,
        "MCUBOOT_STAGE2",
        "CRITICAL: Single-bank in-place overwrite corrupted active image. No fallback slot exists.",
        "BRICKED"
      );
      return {
        scenario,
        outcome: "FIELD_BRICKED",
        totalBootMs: t,
        wdtTimeoutMs: family.wdtTimeoutMs,
        steps,
        summary: "UNRECOVERABLE FIELD BRICK: Single-bank flash cannot recover from mid-update power loss.",
      };
    }
  }

  if (scenario === "ROLLBACK_DOWNGRADE") {
    push(
      0.8,
      "MCUBOOT_STAGE2",
      "FAULT INJECTED: Attacker replays older signed classical image (security_counter=3 < NV_counter=4).",
      "FAULT"
    );
    push(
      0.4,
      "CRYPTO_VERIFY",
      "Monotonic NV counter check rejected downgrade before signature execution; locking in Slot A.",
      "RECOVERED"
    );
    return {
      scenario,
      outcome: "SECURE_HALT_SAFE",
      totalBootMs: t,
      wdtTimeoutMs: family.wdtTimeoutMs,
      steps,
      summary: "Anti-rollback monotonic counter blocked classical downgrade attack.",
    };
  }

  if (scenario === "TAMPERED_SIGNATURE") {
    push(
      verifyLatencyMs,
      "CRYPTO_VERIFY",
      `FAULT INJECTED: 1-bit flip in ${algorithm.shortName} signature TLV; verification returned ERR_SIG_INVALID.`,
      "FAULT"
    );
    if (family.dualBank) {
      push(0.6, "MCUBOOT_STAGE2", "Quarantining Slot B image and falling back to certified Slot A.", "RECOVERED");
      return {
        scenario,
        outcome: "ATOMIC_ROLLBACK_SAFE",
        totalBootMs: t,
        wdtTimeoutMs: family.wdtTimeoutMs,
        steps,
        summary: "Tampered PQC signature rejected; device safely reverted to Slot A.",
      };
    }
    push(0.4, "MCUBOOT_STAGE2", "Halting boot in recovery DFU trap (no secondary bank).", "RECOVERED");
    return {
      scenario,
      outcome: "SECURE_HALT_SAFE",
      totalBootMs: t,
      wdtTimeoutMs: family.wdtTimeoutMs,
      steps,
      summary: "Tampered PQC signature rejected; secure halt prevented unauthorized execution.",
    };
  }

  if (scenario === "WDT_STARVATION") {
    const stressedMs = Number((verifyLatencyMs * 2.6).toFixed(2));
    push(
      stressedMs,
      "CRYPTO_VERIFY",
      `1st-Order DPA-masked ${algorithm.shortName} verify took ${stressedMs} ms (WDT ceiling: ${family.wdtTimeoutMs} ms).`,
      stressedMs > family.wdtTimeoutMs ? "FAULT" : "OK"
    );
    if (stressedMs > family.wdtTimeoutMs) {
      push(0.1, "CRYPTO_VERIFY", "HARDWARE WATCHDOG RESET TRIGGERED — Boot loop hazard without WDT prescaler hook!", "BRICKED");
      return {
        scenario,
        outcome: "FIELD_BRICKED",
        totalBootMs: t,
        wdtTimeoutMs: family.wdtTimeoutMs,
        steps,
        summary: `Masked verification (${stressedMs} ms) tripped the ${family.wdtTimeoutMs} ms Watchdog Timer. Apply REMED-WDT-KICK.`,
      };
    }
    push(0.6, "APP_HANDOFF", "Completed within WDT ceiling; handing off to certified application.", "OK");
    return {
      scenario,
      outcome: "BOOT_VERIFIED",
      totalBootMs: t,
      wdtTimeoutMs: family.wdtTimeoutMs,
      steps,
      summary: `Even under 1st-order DPA masking (${stressedMs} ms), boot stayed inside the ${family.wdtTimeoutMs} ms WDT ceiling.`,
    };
  }

  // NOMINAL
  push(
    verifyLatencyMs,
    "CRYPTO_VERIFY",
    `${algorithm.shortName} (${algorithm.standard}) signature & SHA-256 digest verified cleanly.`,
    "OK"
  );
  push(0.5, "APP_HANDOFF", `Jumping to certified firmware entry point @ 0x08010200.`, "OK");

  return {
    scenario,
    outcome: "BOOT_VERIFIED",
    totalBootMs: t,
    wdtTimeoutMs: family.wdtTimeoutMs,
    steps,
    summary: `Clean PQC secure boot verified in ${t} ms (${((t / family.wdtTimeoutMs) * 100).toFixed(1)}% of WDT ceiling).`,
  };
}
