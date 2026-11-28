import crypto from "node:crypto";
import type { AssessmentResult } from "./types";

// Ephemeral Ed25519 keypair per runtime instance (or loaded from PQC_ATTESTATION_PRIVATE_KEY_PEM)
let cachedKeys: {
  publicKeyPem: string;
  privateKey: crypto.KeyObject;
  publicKey: crypto.KeyObject;
  keyId: string;
} | null = null;

function getSigningKeyPair() {
  if (cachedKeys) return cachedKeys;

  const envPem = process.env.PQC_ATTESTATION_PRIVATE_KEY_PEM;
  let privateKey: crypto.KeyObject;
  let publicKey: crypto.KeyObject;

  if (envPem) {
    privateKey = crypto.createPrivateKey(envPem);
    publicKey = crypto.createPublicKey(privateKey);
  } else {
    const pair = crypto.generateKeyPairSync("ed25519");
    privateKey = pair.privateKey;
    publicKey = pair.publicKey;
  }

  const publicKeyPem = publicKey.export({ type: "spki", format: "pem" }).toString();
  const keyId = `ed25519:${crypto.createHash("sha256").update(publicKeyPem).digest("hex").slice(0, 16)}`;

  cachedKeys = { publicKeyPem, privateKey, publicKey, keyId };
  return cachedKeys;
}

export interface SignedAttestationBundle {
  payloadType: "application/vnd.in-toto+json";
  payloadBase64: string;
  statement: Record<string, unknown>;
  signatures: Array<{
    keyid: string;
    alg: "Ed25519";
    sig: string;
  }>;
  publicKeyPem: string;
  verified: boolean;
}

export function createSignedAttestation(assessment: AssessmentResult): SignedAttestationBundle {
  const { privateKey, publicKey, publicKeyPem, keyId } = getSigningKeyPair();

  const statement = {
    _type: "https://in-toto.io/Statement/v1",
    subject: [
      {
        name: assessment.binary.fileName,
        digest: { sha256: assessment.binary.sha256 },
      },
    ],
    predicateType: "https://pqc-device-assurance.dev/attestation/v2",
    predicate: {
      assessmentId: assessment.assessmentId,
      evaluatedAt: assessment.evaluatedAt,
      deviceFamily: {
        slug: assessment.family.slug,
        vendor: assessment.family.vendor,
        productName: assessment.family.productName,
        soc: assessment.family.soc,
        regime: assessment.family.regulatoryRegime,
      },
      targetAlgorithm: {
        id: assessment.algorithm.id,
        name: assessment.algorithm.name,
        standard: assessment.algorithm.standard,
        oid: assessment.algorithm.oid,
      },
      verdict: {
        livingState: assessment.livingState,
        filingImpact: assessment.regulatory.filingImpact,
        dossierId: assessment.regulatory.dossierId,
        appliedControls: assessment.appliedControls,
      },
      envelopeProof: {
        effectiveImageKib: assessment.envelope.effectiveImageKib,
        slotBKib: assessment.envelope.slotBKib,
        peakBootRamKib: assessment.envelope.peakBootRamKib,
        bootRamBudgetKib: assessment.envelope.bootRamBudgetKib,
        bootLatencyMs: assessment.envelope.bootLatencyMs,
        wdtTimeoutMs: assessment.envelope.wdtTimeoutMs,
        headerConsumedBytes: assessment.envelope.headerConsumedBytes,
        headerBudgetBytes: assessment.envelope.headerBudgetBytes,
      },
    },
  };

  const canonicalJson = JSON.stringify(statement);
  const payloadBase64 = Buffer.from(canonicalJson, "utf8").toString("base64");
  const pae = Buffer.from(
    `DSSEv1 29 application/vnd.in-toto+json ${Buffer.byteLength(canonicalJson)} ${canonicalJson}`,
    "utf8"
  );

  const signature = crypto.sign(null, pae, privateKey);
  const verified = crypto.verify(null, pae, publicKey, signature);

  return {
    payloadType: "application/vnd.in-toto+json",
    payloadBase64,
    statement,
    signatures: [
      {
        keyid: keyId,
        alg: "Ed25519",
        sig: signature.toString("base64"),
      },
    ],
    publicKeyPem,
    verified,
  };
}
