import crypto from "node:crypto";
import type { AssessmentResult } from "./types";

export function generateCycloneDxCbom(assessment: AssessmentResult) {
  const { family, algorithm, binary } = assessment;

  const detectedComponents = binary.detectedCrypto.map((asset) => ({
    type: "cryptographic-asset",
    "bom-ref": `crypto-detected-${asset.id}`,
    name: asset.name,
    description: `Detected via ${asset.evidenceSource} (${asset.matchedToken}${
      asset.offsetHex ? ` @ ${asset.offsetHex}` : ""
    })`,
    cryptoProperties: {
      assetType: "algorithm",
      oid: asset.oid,
      algorithmProperties: {
        primitive: asset.primitive,
        nistQuantumSecurityLevel: asset.quantumVulnerable ? 0 : 3,
        classicalSecurityLevel: asset.quantumVulnerable ? 128 : 192,
      },
    },
    properties: [
      { name: "pqc:quantumVulnerable", value: String(asset.quantumVulnerable) },
      { name: "pqc:recommendedMigration", value: asset.recommendedReplacement },
    ],
  }));

  const targetComponent = {
    type: "cryptographic-asset",
    "bom-ref": `crypto-target-${algorithm.id}`,
    name: algorithm.name,
    description: `Target PQC migration profile (${algorithm.standard})`,
    cryptoProperties: {
      assetType: "algorithm",
      oid: algorithm.oid,
      algorithmProperties: {
        primitive: algorithm.category === "KEM_HYBRID" ? "kem" : "signature",
        nistQuantumSecurityLevel: algorithm.nistLevel,
      },
    },
    properties: [
      { name: "pqc:signatureBytes", value: String(algorithm.signatureBytes) },
      { name: "pqc:publicKeyBytes", value: String(algorithm.publicKeyBytes) },
      { name: "pqc:codeDeltaKib", value: String(algorithm.codeDeltaKib) },
      { name: "pqc:stateful", value: String(algorithm.stateful) },
      { name: "pqc:livingState", value: assessment.livingState },
    ],
  };

  return {
    $schema: "http://cyclonedx.org/schema/bom-1.6.schema.json",
    bomFormat: "CycloneDX",
    specVersion: "1.6",
    serialNumber: `urn:uuid:${crypto.randomUUID()}`,
    version: 1,
    metadata: {
      timestamp: assessment.evaluatedAt,
      tools: {
        components: [
          {
            type: "application",
            name: "PQC Device Assurance Engine",
            version: "2.0.0",
          },
        ],
      },
      component: {
        type: "firmware",
        "bom-ref": `fw-${family.slug}`,
        name: `${family.productName} (${binary.fileName})`,
        version: binary.mcuboot?.version ?? family.defaultFirmwareVersion,
        supplier: { name: family.vendor },
        hashes: [{ alg: "SHA-256", content: binary.sha256 }],
        properties: [
          { name: "hardware:soc", value: family.soc },
          { name: "hardware:totalFlashKib", value: String(family.totalFlashKib) },
          { name: "hardware:slotBKib", value: String(family.slotBKib) },
          { name: "hardware:bootRamKib", value: String(family.bootRamKib) },
          { name: "regulatory:regime", value: family.regulatoryRegime },
          { name: "regulatory:filingImpact", value: assessment.regulatory.filingImpact },
        ],
      },
    },
    components: [...detectedComponents, targetComponent],
  };
}
