import crypto from "node:crypto";
import type { AssessmentResult } from "./types";

export interface AuditClaimLeaf {
  key: string;
  label: string;
  value: string;
  sensitive: boolean;
  disclosed: boolean;
  saltHex: string;
  leafHashHex: string;
  proofPath: Array<{ position: "left" | "right"; siblingHex: string }>;
}

export interface SelectiveDisclosureProofBundle {
  protocol: "SHA256-Salted-Merkle-Selective-Disclosure-v1";
  assessmentId: string;
  commitmentRootHex: string;
  disclosedCount: number;
  redactedCount: number;
  claims: AuditClaimLeaf[];
  allDisclosedProofsValid: boolean;
}

function sha256Hex(input: string): string {
  return crypto.createHash("sha256").update(input, "utf8").digest("hex");
}

function hashLeaf(key: string, value: string, saltHex: string): string {
  return sha256Hex(`LEAF|${key}|${value}|${saltHex}`);
}

function hashNode(leftHex: string, rightHex: string): string {
  return sha256Hex(`NODE|${leftHex}|${rightHex}`);
}

export function buildSelectiveDisclosureAuditProof(
  assessment: AssessmentResult,
  discloseKeys?: string[]
): SelectiveDisclosureProofBundle {
  const defaultDisclosed = [
    "living_state",
    "regulatory_regime",
    "flash_fits",
    "ram_fits",
    "wdt_fits",
    "dual_bank_verified",
  ];
  const allowedSet = new Set(discloseKeys ?? defaultDisclosed);

  // 8-leaf power-of-2 Merkle tree: 6 public compliance predicates + 2 proprietary OEM secrets (redacted by default)
  const rawClaims = [
    {
      key: "living_state",
      label: "PQC Living State Verdict",
      value: assessment.livingState,
      sensitive: false,
    },
    {
      key: "regulatory_regime",
      label: "Certified Regulatory Regime",
      value: assessment.regulatory.regimeLabel,
      sensitive: false,
    },
    {
      key: "flash_fits",
      label: "Flash Envelope Bound",
      value: assessment.envelope.flashOverflowKib === 0 ? "WITHIN_CERTIFIED_LIMIT" : "EXCEEDED",
      sensitive: false,
    },
    {
      key: "ram_fits",
      label: "Boot SRAM Bound",
      value:
        assessment.envelope.peakBootRamKib <= assessment.envelope.bootRamBudgetKib
          ? "WITHIN_CERTIFIED_LIMIT"
          : "EXCEEDED",
      sensitive: false,
    },
    {
      key: "wdt_fits",
      label: "Watchdog Timer Bound",
      value:
        assessment.envelope.bootLatencyMs <= assessment.envelope.wdtTimeoutMs
          ? "WITHIN_WDT_CEILING"
          : "EXCEEDED",
      sensitive: false,
    },
    {
      key: "dual_bank_verified",
      label: "Atomic A/B Rollback",
      value: assessment.family.dualBank ? "DUAL_BANK_VERIFIED" : "SINGLE_BANK_RISK",
      sensitive: false,
    },
    {
      key: "proprietary_binary_size",
      label: "Exact Proprietary Binary Size & Layout",
      value: `${assessment.binary.sizeKib} KiB / ${assessment.family.slotBKib} KiB (${assessment.binary.fileName})`,
      sensitive: true,
    },
    {
      key: "proprietary_soc_clock",
      label: "Internal SoC Clock & Memory Map",
      value: `${assessment.family.soc} | ${assessment.family.bootRamKib} KiB SRAM`,
      sensitive: true,
    },
  ];

  // Deterministic salts tied to assessmentId so proofs are reproducible for the same assessment
  const leafHashes: string[] = [];
  const salts: string[] = [];
  for (const c of rawClaims) {
    const saltHex = sha256Hex(`SALT|${assessment.assessmentId}|${c.key}`).slice(0, 32);
    salts.push(saltHex);
    leafHashes.push(hashLeaf(c.key, c.value, saltHex));
  }

  // Build Merkle Tree layers
  const layers: string[][] = [leafHashes];
  while (layers[layers.length - 1].length > 1) {
    const prev = layers[layers.length - 1];
    const next: string[] = [];
    for (let i = 0; i < prev.length; i += 2) {
      next.push(hashNode(prev[i], prev[i + 1]));
    }
    layers.push(next);
  }
  const commitmentRootHex = layers[layers.length - 1][0];

  const claims: AuditClaimLeaf[] = rawClaims.map((c, idx) => {
    const disclosed = allowedSet.has(c.key);
    const proofPath: Array<{ position: "left" | "right"; siblingHex: string }> = [];
    let curIdx = idx;
    for (let lvl = 0; lvl < layers.length - 1; lvl++) {
      const isLeft = curIdx % 2 === 0;
      const sibIdx = isLeft ? curIdx + 1 : curIdx - 1;
      proofPath.push({
        position: isLeft ? "right" : "left",
        siblingHex: layers[lvl][sibIdx],
      });
      curIdx >>= 1;
    }

    return {
      key: c.key,
      label: c.label,
      value: disclosed ? c.value : "[REDACTED — COMMITTED IN MERKLE ROOT]",
      sensitive: c.sensitive,
      disclosed,
      saltHex: disclosed ? salts[idx] : "[REDACTED]",
      leafHashHex: leafHashes[idx],
      proofPath,
    };
  });

  // Independently verify every disclosed claim reconstructs the exact commitmentRootHex
  const allDisclosedProofsValid = claims
    .filter((c) => c.disclosed)
    .every((c) => {
      let cur = hashLeaf(c.key, c.value, c.saltHex);
      for (const step of c.proofPath) {
        cur =
          step.position === "left"
            ? hashNode(step.siblingHex, cur)
            : hashNode(cur, step.siblingHex);
      }
      return cur === commitmentRootHex;
    });

  return {
    protocol: "SHA256-Salted-Merkle-Selective-Disclosure-v1",
    assessmentId: assessment.assessmentId,
    commitmentRootHex,
    disclosedCount: claims.filter((c) => c.disclosed).length,
    redactedCount: claims.filter((c) => !c.disclosed).length,
    claims,
    allDisclosedProofsValid,
  };
}
