import type { AssessmentResult } from "./types";

export function compileSarif210Report(assessment: AssessmentResult) {
  const rules = assessment.constraints.map((c) => ({
    id: c.id,
    name: c.dimension,
    shortDescription: { text: c.title },
    fullDescription: { text: c.summary },
    defaultConfiguration: {
      level: c.severity === "CRITICAL" ? "error" : c.severity === "HIGH" ? "warning" : "note",
    },
  }));

  const results = assessment.constraints.map((c) => ({
    ruleId: c.id,
    level: c.severity === "CRITICAL" ? "error" : c.severity === "HIGH" ? "warning" : "note",
    message: {
      text: `${c.title}: measured ${c.measured} vs certified budget ${c.budget} (margin ${c.margin}). ${c.summary}`,
    },
    locations: [
      {
        physicalLocation: {
          artifactLocation: { uri: assessment.binary.fileName },
        },
      },
    ],
  }));

  return {
    $schema: "https://json.schemastore.org/sarif-2.1.0.json",
    version: "2.1.0",
    runs: [
      {
        tool: {
          driver: {
            name: "PQC Device Assurance Engine",
            version: "2.0.0",
            informationUri: "https://pqc-device-assurance.vercel.app",
            rules,
          },
        },
        invocations: [
          {
            executionSuccessful: assessment.livingState !== "BLOCKED",
            endTimeUtc: assessment.evaluatedAt,
          },
        ],
        results,
      },
    ],
  };
}

export function compileOpaRegoPolicy(assessment: AssessmentResult): string {
  const { family, algorithm } = assessment;
  return `# Auto-compiled Open Policy Agent (OPA) Rego Policy
# Device Family: ${family.productName} (${family.slug}) | Regime: ${family.regulatoryRegime}
package pqc.device.assurance

default allow := false

allow if {
    count(deny) == 0
}

deny contains msg if {
    input.envelope.effectiveImageKib > ${family.slotBKib}
    msg := sprintf("PQC Flash Cliff exceeded: %v KiB > ${family.slotBKib} KiB Slot B budget", [input.envelope.effectiveImageKib])
}

deny contains msg if {
    input.envelope.peakBootRamKib > ${family.bootRamKib}
    msg := sprintf("Boot SRAM exceeded: %v KiB > ${family.bootRamKib} KiB limit", [input.envelope.peakBootRamKib])
}

deny contains msg if {
    input.envelope.bootLatencyMs > ${family.wdtTimeoutMs}
    msg := sprintf("Watchdog Timer hazard: %v ms > ${family.wdtTimeoutMs} ms WDT ceiling", [input.envelope.bootLatencyMs])
}

deny contains msg if {
    not input.family.dualBank
    msg := "Single-bank flash lacks atomic A/B rollback protection (${family.regulatoryRegime})"
}

deny contains msg if {
    input.algorithm.id != "${algorithm.id}"
    input.algorithm.nistLevel < ${algorithm.nistLevel}
    msg := sprintf("Algorithm %v below required NIST Security Level ${algorithm.nistLevel}", [input.algorithm.id])
}`;
}

export function compileCryptoAgilityHalHeader(assessment: AssessmentResult): string {
  const { family, algorithm } = assessment;
  return `/* Auto-synthesized Crypto-Agility Hardware Abstraction Layer (pqc_agility_hal.h)
 * Target: ${family.productName} (${family.soc})
 * Active Policy: ${algorithm.name} (${algorithm.standard}, OID ${algorithm.oid})
 * Decouples firmware from hardcoded RSA/ECDSA so future PQC swaps require zero app changes.
 */
#ifndef PQC_AGILITY_HAL_H
#define PQC_AGILITY_HAL_H

#include <stdint.h>
#include <stddef.h>

typedef enum {
    PQC_ALG_HYBRID_MLDSA65_ECDSA = 0x2041,
    PQC_ALG_MLDSA44_PURE         = 0x2042,
    PQC_ALG_LMS_SHA256_H10       = 0x2081,
    PQC_ALG_SLHDSA_128S          = 0x2051
} pqc_alg_id_t;

#define PQC_ACTIVE_BOOT_ALG_OID      "${algorithm.oid}"
#define PQC_MAX_SIG_BYTES            ${algorithm.signatureBytes}u
#define PQC_MAX_PUBKEY_BYTES         ${algorithm.publicKeyBytes}u
#define PQC_STREAMING_SCRATCH_BYTES  ${Math.round(algorithm.bootRamStreamingKib * 1024)}u

int pqc_hal_verify_firmware(
    pqc_alg_id_t alg_id,
    const uint8_t *img_sha256,
    const uint8_t *sig_tlv,
    size_t sig_len,
    const uint8_t *pubkey_der,
    size_t pubkey_len
);

#endif /* PQC_AGILITY_HAL_H */`;
}
