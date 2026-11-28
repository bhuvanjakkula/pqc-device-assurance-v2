import type { DeviceFamily, OtaTransport } from "./types";

export interface TlsPkiProfileResult {
  id: string;
  name: string;
  standard: string;
  certChainBytes: number;
  keyShareBytes: number;
  handshakeTotalBytes: number;
  tls13Records: number; // 16384 B max per RFC 8446 record
  mtuPackets: number;
  estimatedHandshakeMs: number;
  mbedtlsHeapPeakKib: number;
  exceeds16kRecordLimit: boolean;
  fitsDeviceRam: boolean;
  recommended: boolean;
  notes: string;
}

export interface TlsPkiSimulationResult {
  familySlug: string;
  soc: string;
  otaTransport: OtaTransport;
  bootRamKib: number;
  profiles: TlsPkiProfileResult[];
  mbedtlsConfigPatch: string;
}

const LINK_PARAMS: Record<OtaTransport, { mtu: number; rttMs: number; bps: number }> = {
  ETHERNET_TLS: { mtu: 1460, rttMs: 12, bps: 1_250_000 },
  CAN_FD: { mtu: 64, rttMs: 8, bps: 250_000 },
  BLE_5: { mtu: 244, rttMs: 30, bps: 95_000 },
  NB_IOT: { mtu: 128, rttMs: 420, bps: 3_200 },
  LORAWAN: { mtu: 51, rttMs: 1200, bps: 120 },
};

export function simulateTlsAndPkiChains(family: DeviceFamily): TlsPkiSimulationResult {
  const link = LINK_PARAMS[family.otaTransport];
  // Estimate available TLS heap (~1.6x boot SRAM budget on typical embedded RTOS)
  const tlsRamBudgetKib = Math.max(24, Math.round(family.bootRamKib * 1.6));

  const rawProfiles = [
    {
      id: "classical-ecdsa-x25519",
      name: "Classical ECDSA-P256 + X25519 (Baseline)",
      standard: "RFC 8446 (Quantum-Vulnerable)",
      certChainBytes: 1850, // 3-cert X.509 chain
      keyShareBytes: 96,
      overheadBytes: 520,
      heapKib: 22,
      notes: "Compact baseline, but vulnerable to Harvest-Now-Decrypt-Later (HNDL) quantum attacks.",
    },
    {
      id: "hybrid-mldsa65-mlkem768-x509",
      name: "Hybrid X.509 (ML-DSA-65 + ML-KEM-768)",
      standard: "FIPS 203 + FIPS 204 + RFC 8446",
      certChainBytes: 21400, // 3-cert hybrid X.509 chain (pubkeys + sigs)
      keyShareBytes: 2336, // ML-KEM-768 pk+ct + X25519
      overheadBytes: 3900, // CertificateVerify ML-DSA-65 + ECDSA
      heapKib: 68,
      notes: "Full drop-in hybrid X.509 mTLS; exceeds 16 KiB TLS record limit and stresses constrained MCUs.",
    },
    {
      id: "pure-mldsa44-mlkem512-x509",
      name: "Compact X.509 (ML-DSA-44 + ML-KEM-512)",
      standard: "FIPS 203 L1 + FIPS 204 L2",
      certChainBytes: 14600,
      keyShareBytes: 1568,
      overheadBytes: 2650,
      heapKib: 48,
      notes: "Lower heap than Level 3 hybrid, but 3-cert X.509 chain still exceeds 16 KiB single-record budget.",
    },
    {
      id: "ietf-mtc-mlkem768",
      name: "IETF Merkle-Tree Certs (MTC) + ML-KEM-768",
      standard: "IETF PLANTS / draft-ietf-tls-merkle-tree-certs",
      certChainBytes: 1180, // Compact Merkle inclusion proof replaces 3-cert chain!
      keyShareBytes: 2336,
      overheadBytes: 620,
      heapKib: 31,
      notes: "Frontier IETF standard: replaces 21 KiB PQC X.509 chains with a 1.18 KiB Merkle inclusion proof — cuts wire size by ~84%!",
    },
    {
      id: "kemtls-mlkem768",
      name: "KEMTLS (Implicit KEM Auth, Zero Sig in Handshake)",
      standard: "CCS / IETF KEMTLS + FIPS 203",
      certChainBytes: 2850,
      keyShareBytes: 3424,
      overheadBytes: 480,
      heapKib: 34,
      notes: "Replaces handshake signatures with KEM encapsulation; slashes both CPU verify latency and wire bytes.",
    },
  ];

  const profiles: TlsPkiProfileResult[] = rawProfiles.map((p) => {
    const handshakeTotalBytes = p.certChainBytes + p.keyShareBytes + p.overheadBytes;
    const tls13Records = Math.ceil(handshakeTotalBytes / 16384);
    const mtuPackets = Math.ceil(handshakeTotalBytes / link.mtu);
    const estimatedHandshakeMs = Number(
      (link.rttMs * (1 + tls13Records * 0.5) + (handshakeTotalBytes / link.bps) * 1000).toFixed(1)
    );
    const exceeds16kRecordLimit = handshakeTotalBytes > 16384;
    const fitsDeviceRam = p.heapKib <= tlsRamBudgetKib;

    return {
      id: p.id,
      name: p.name,
      standard: p.standard,
      certChainBytes: p.certChainBytes,
      keyShareBytes: p.keyShareBytes,
      handshakeTotalBytes,
      tls13Records,
      mtuPackets,
      estimatedHandshakeMs,
      mbedtlsHeapPeakKib: p.heapKib,
      exceeds16kRecordLimit,
      fitsDeviceRam,
      recommended: p.id === "ietf-mtc-mlkem768",
      notes: p.notes,
    };
  });

  const mbedtlsConfigPatch = `/* Auto-synthesized PQC TLS 1.3 / MTC Config for ${family.productName} (${family.soc}) */
#define MBEDTLS_SSL_PROTO_TLS1_3
#define MBEDTLS_SSL_IN_CONTENT_LEN   ${tlsRamBudgetKib >= 64 ? 24576 : 16384} /* ${tlsRamBudgetKib >= 64 ? "Supports Hybrid X.509" : "Requires IETF MTC to stay <= 16 KiB"} */
#define MBEDTLS_SSL_OUT_CONTENT_LEN  8192
#define MBEDTLS_PSA_CRYPTO_C
#define PSA_WANT_ALG_ML_KEM_768      1
#define MBEDTLS_SSL_TLS1_3_MERKLE_TREE_CERTS 1 /* Cuts PQC handshake from 27.6 KiB -> 4.1 KiB */`;

  return {
    familySlug: family.slug,
    soc: family.soc,
    otaTransport: family.otaTransport,
    bootRamKib: family.bootRamKib,
    profiles,
    mbedtlsConfigPatch,
  };
}
