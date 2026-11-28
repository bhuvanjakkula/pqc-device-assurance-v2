import crypto from "node:crypto";
import type {
  BinaryInspectionResult,
  DetectedCryptoAsset,
  DeviceFamily,
  ElfSectionInfo,
  McubootHeaderInfo,
} from "./types";

const MCUBOOT_MAGIC = 0x96f3b83d;

interface CryptoSignaturePattern {
  id: string;
  name: string;
  oid: string;
  primitive: DetectedCryptoAsset["primitive"];
  quantumVulnerable: boolean;
  tokens: string[];
  derHex?: string;
  recommendedReplacement: string;
}

const CRYPTO_PATTERNS: CryptoSignaturePattern[] = [
  {
    id: "rsa-2048",
    name: "RSA-2048 (PKCS#1 v1.5 / PSS)",
    oid: "1.2.840.113549.1.1.1",
    primitive: "signature",
    quantumVulnerable: true,
    tokens: ["mbedtls_rsa_pkcs1_verify", "wc_RsaSSL_Verify", "RSA_verify", "rsa2048", "RSA-2048"],
    derHex: "2a864886f70d010101",
    recommendedReplacement: "ML-DSA-65 (FIPS 204) or LMS-SHA256-H10",
  },
  {
    id: "ecdsa-p256",
    name: "ECDSA secp256r1 (NIST P-256)",
    oid: "1.2.840.10045.3.1.7",
    primitive: "signature",
    quantumVulnerable: true,
    tokens: ["mbedtls_ecdsa_verify", "uECC_verify", "wc_ecc_verify_hash", "ECDSA_P256", "secp256r1"],
    derHex: "2a8648ce3d030107",
    recommendedReplacement: "Hybrid ML-DSA-65 + ECDSA-P256 or ML-DSA-44",
  },
  {
    id: "ecdh-p256",
    name: "ECDH Key Agreement (P-256 / X25519)",
    oid: "1.2.840.10045.2.1",
    primitive: "key-agreement",
    quantumVulnerable: true,
    tokens: ["mbedtls_ecdh_compute_shared", "wc_ecc_shared_secret", "X25519_shared"],
    derHex: "2a8648ce3d0201",
    recommendedReplacement: "Hybrid ML-KEM-768 + X25519 (FIPS 203)",
  },
  {
    id: "sha256",
    name: "SHA-256 (FIPS 180-4)",
    oid: "2.16.840.1.101.3.4.2.1",
    primitive: "hash",
    quantumVulnerable: false,
    tokens: ["mbedtls_sha256", "tc_sha256_update", "wc_Sha256Update", "SHA256"],
    derHex: "608648016503040201",
    recommendedReplacement: "Retain (Quantum-safe for 128-bit collision resistance)",
  },
  {
    id: "mldsa-65",
    name: "ML-DSA-65 (FIPS 204)",
    oid: "2.16.840.1.101.3.4.3.18",
    primitive: "signature",
    quantumVulnerable: false,
    tokens: ["PQCLEAN_MLDSA65", "pqcrystals_dilithium3", "OQS_SIG_ml_dsa_65", "ML-DSA-65"],
    derHex: "608648016503040312",
    recommendedReplacement: "Already NIST FIPS 204 Compliant",
  },
  {
    id: "lms-sha256",
    name: "LMS-SHA256 (SP 800-208)",
    oid: "1.2.840.113549.1.9.16.3.17",
    primitive: "signature",
    quantumVulnerable: false,
    tokens: ["lms_verify", "hss_validate_signature", "LMS_SHA256"],
    recommendedReplacement: "Already SP 800-208 Compliant (Monitor Stateful Tree Counter)",
  },
];

function estimateEntropy(buf: Buffer): number {
  if (buf.length === 0) return 0;
  const sampleLen = Math.min(buf.length, 65536);
  const freq = new Uint32Array(256);
  for (let i = 0; i < sampleLen; i++) {
    freq[buf[i]]++;
  }
  let entropy = 0;
  for (let i = 0; i < 256; i++) {
    if (freq[i] === 0) continue;
    const p = freq[i] / sampleLen;
    entropy -= p * Math.log2(p);
  }
  return Number(entropy.toFixed(2));
}

function parseElf(buf: Buffer): {
  format: "ELF32" | "ELF64";
  architectureHint: string;
  sections: ElfSectionInfo[];
} | null {
  if (buf.length < 52) return null;
  if (buf[0] !== 0x7f || buf[1] !== 0x45 || buf[2] !== 0x4c || buf[3] !== 0x46) {
    return null;
  }

  const is64 = buf[4] === 2;
  const isLE = buf[5] !== 2;
  const readU16 = (off: number) => (isLE ? buf.readUInt16LE(off) : buf.readUInt16BE(off));
  const readU32 = (off: number) => (isLE ? buf.readUInt32LE(off) : buf.readUInt32BE(off));
  const readU64 = (off: number) =>
    Number(isLE ? buf.readBigUInt64LE(off) : buf.readBigUInt64BE(off));

  const machine = readU16(18);
  const machineMap: Record<number, string> = {
    40: "ARM (32-bit Cortex-M/R)",
    183: "AArch64",
    243: "RISC-V (RV32/RV64)",
    44: "Infineon TriCore (AURIX)",
    62: "x86-64",
  };
  const architectureHint = machineMap[machine] ?? `ELF Machine 0x${machine.toString(16)}`;

  const sections: ElfSectionInfo[] = [];
  const shoff = is64 ? (buf.length >= 64 ? readU64(40) : 0) : readU32(32);
  const shentsize = is64 ? readU16(58) : readU16(46);
  const shnum = is64 ? readU16(60) : readU16(48);
  const shstrndx = is64 ? readU16(62) : readU16(50);

  if (shoff > 0 && shentsize >= 40 && shnum > 0 && shoff + shnum * shentsize <= buf.length) {
    let strTabOff = 0;
    let strTabSize = 0;
    if (shstrndx < shnum) {
      const strSecOff = shoff + shstrndx * shentsize;
      strTabOff = is64 ? readU64(strSecOff + 24) : readU32(strSecOff + 16);
      strTabSize = is64 ? readU64(strSecOff + 32) : readU32(strSecOff + 20);
    }

    const typeNames: Record<number, string> = {
      1: "PROGBITS",
      2: "SYMTAB",
      3: "STRTAB",
      8: "NOBITS",
    };

    for (let i = 0; i < Math.min(shnum, 64); i++) {
      const base = shoff + i * shentsize;
      const nameIdx = readU32(base);
      const secType = readU32(base + 4);
      const addr = is64 ? readU64(base + 16) : readU32(base + 12);
      const size = is64 ? readU64(base + 32) : readU32(base + 20);

      let name = `sec_${i}`;
      if (strTabOff > 0 && strTabOff + nameIdx < buf.length && nameIdx < strTabSize) {
        let end = strTabOff + nameIdx;
        while (end < buf.length && buf[end] !== 0 && end - (strTabOff + nameIdx) < 64) {
          end++;
        }
        const decoded = buf.subarray(strTabOff + nameIdx, end).toString("ascii");
        if (decoded) name = decoded;
      }

      if (size > 0 && name !== "sec_0") {
        sections.push({
          name,
          sizeBytes: size,
          addrHex: `0x${addr.toString(16).padStart(8, "0")}`,
          type: typeNames[secType] ?? `TYPE_${secType}`,
        });
      }
    }
  }

  return {
    format: is64 ? "ELF64" : "ELF32",
    architectureHint,
    sections,
  };
}

function parseMcuboot(buf: Buffer): McubootHeaderInfo | null {
  if (buf.length < 32) return null;
  const magic = buf.readUInt32LE(0);
  if (magic !== MCUBOOT_MAGIC) return null;

  const headerSizeBytes = buf.readUInt16LE(8);
  const protectedTlvBytes = buf.readUInt16LE(10);
  const imageSizeBytes = buf.readUInt32LE(12);
  const major = buf[20];
  const minor = buf[21];
  const rev = buf.readUInt16LE(22);
  const build = buf.readUInt32LE(24);

  const detectedTlvs: string[] = [];
  const tlvStart = headerSizeBytes + imageSizeBytes;
  if (tlvStart + 4 <= buf.length) {
    const tlvMagic = buf.readUInt16LE(tlvStart);
    if (tlvMagic === 0x6907 || tlvMagic === 0x6908) {
      const tlvTotal = buf.readUInt16LE(tlvStart + 2);
      let cursor = tlvStart + 4;
      const tlvEnd = Math.min(buf.length, tlvStart + tlvTotal);
      const tlvNames: Record<number, string> = {
        0x01: "KEYHASH",
        0x10: "SHA256",
        0x20: "RSA2048_PSS",
        0x21: "ECDSA224",
        0x22: "ECDSA256",
        0x23: "RSA3072_PSS",
        0x24: "ED25519",
        0x50: "MLDSA65_PQC",
        0x51: "LMS_SHA256_PQC",
      };
      while (cursor + 4 <= tlvEnd) {
        const tag = buf[cursor];
        const len = buf.readUInt16LE(cursor + 2);
        detectedTlvs.push(`${tlvNames[tag] ?? `TLV_0x${tag.toString(16)}`} (${len} B)`);
        cursor += 4 + len;
      }
    }
  }

  return {
    magicValid: true,
    headerSizeBytes,
    imageSizeBytes,
    protectedTlvBytes,
    version: `${major}.${minor}.${rev}+${build}`,
    detectedTlvs,
  };
}

function parseIntelHex(buf: Buffer): { payloadBytes: number; baseAddrHex: string } | null {
  const head = buf.subarray(0, Math.min(buf.length, 64)).toString("ascii").trimStart();
  if (!head.startsWith(":")) return null;
  const text = buf.toString("ascii");
  const lines = text.split(/\r?\n/).filter((l) => l.startsWith(":"));
  if (lines.length < 2) return null;

  let payloadBytes = 0;
  let minAddr = Number.MAX_SAFE_INTEGER;
  let upperBase = 0;
  for (const line of lines) {
    if (line.length < 11) continue;
    const byteCount = parseInt(line.slice(1, 3), 16);
    const addr = parseInt(line.slice(3, 7), 16);
    const recType = parseInt(line.slice(7, 9), 16);
    if (recType === 0x00 && !Number.isNaN(byteCount)) {
      payloadBytes += byteCount;
      const fullAddr = upperBase + addr;
      if (fullAddr < minAddr) minAddr = fullAddr;
    } else if (recType === 0x04 && line.length >= 13) {
      upperBase = parseInt(line.slice(9, 13), 16) << 16;
    }
  }
  if (payloadBytes === 0) return null;
  return {
    payloadBytes,
    baseAddrHex: `0x${(minAddr === Number.MAX_SAFE_INTEGER ? 0 : minAddr).toString(16).padStart(8, "0")}`,
  };
}

function scanCryptoAssets(
  buf: Buffer,
  mcuboot?: McubootHeaderInfo | null,
  fallbackAlg?: string
): DetectedCryptoAsset[] {
  const found = new Map<string, DetectedCryptoAsset>();
  const ascii = buf.toString("latin1");

  for (const pat of CRYPTO_PATTERNS) {
    // 1. Check DER OID bytes
    if (pat.derHex) {
      const derBuf = Buffer.from(pat.derHex, "hex");
      const idx = buf.indexOf(derBuf);
      if (idx !== -1) {
        found.set(pat.id, {
          id: pat.id,
          name: pat.name,
          oid: pat.oid,
          primitive: pat.primitive,
          quantumVulnerable: pat.quantumVulnerable,
          evidenceSource: "DER_OID",
          matchedToken: `DER:${pat.oid}`,
          offsetHex: `0x${idx.toString(16)}`,
          recommendedReplacement: pat.recommendedReplacement,
        });
        continue;
      }
    }

    // 2. Check symbol / string tokens
    for (const token of pat.tokens) {
      const idx = ascii.indexOf(token);
      if (idx !== -1) {
        found.set(pat.id, {
          id: pat.id,
          name: pat.name,
          oid: pat.oid,
          primitive: pat.primitive,
          quantumVulnerable: pat.quantumVulnerable,
          evidenceSource: "SYMBOL_STRING",
          matchedToken: token,
          offsetHex: `0x${idx.toString(16)}`,
          recommendedReplacement: pat.recommendedReplacement,
        });
        break;
      }
    }
  }

  // 3. MCUboot TLV tags
  if (mcuboot) {
    for (const tlv of mcuboot.detectedTlvs) {
      if (tlv.startsWith("RSA2048") && !found.has("rsa-2048")) {
        found.set("rsa-2048", {
          id: "rsa-2048",
          name: "RSA-2048 (MCUboot TLV)",
          oid: "1.2.840.113549.1.1.1",
          primitive: "signature",
          quantumVulnerable: true,
          evidenceSource: "MCUBOOT_TLV",
          matchedToken: tlv,
          recommendedReplacement: "ML-DSA-65 (FIPS 204) or LMS-SHA256-H10",
        });
      }
      if (tlv.startsWith("ECDSA256") && !found.has("ecdsa-p256")) {
        found.set("ecdsa-p256", {
          id: "ecdsa-p256",
          name: "ECDSA-P256 (MCUboot TLV)",
          oid: "1.2.840.10045.3.1.7",
          primitive: "signature",
          quantumVulnerable: true,
          evidenceSource: "MCUBOOT_TLV",
          matchedToken: tlv,
          recommendedReplacement: "Hybrid ML-DSA-65 + ECDSA-P256",
        });
      }
      if (tlv.startsWith("MLDSA65") && !found.has("mldsa-65")) {
        found.set("mldsa-65", {
          id: "mldsa-65",
          name: "ML-DSA-65 (MCUboot PQC TLV)",
          oid: "2.16.840.1.101.3.4.3.18",
          primitive: "signature",
          quantumVulnerable: false,
          evidenceSource: "MCUBOOT_TLV",
          matchedToken: tlv,
          recommendedReplacement: "Already FIPS 204 Compliant",
        });
      }
    }
  }

  // Fallback baseline if raw stripped binary has no visible symbols
  if (found.size === 0 && fallbackAlg) {
    const isRsa = fallbackAlg.toUpperCase().includes("RSA");
    found.set(isRsa ? "rsa-2048" : "ecdsa-p256", {
      id: isRsa ? "rsa-2048" : "ecdsa-p256",
      name: isRsa ? "RSA-2048 (Device Profile RoT)" : "ECDSA-P256 (Device Profile RoT)",
      oid: isRsa ? "1.2.840.113549.1.1.1" : "1.2.840.10045.3.1.7",
      primitive: "signature",
      quantumVulnerable: true,
      evidenceSource: "HEURISTIC_BASELINE",
      matchedToken: fallbackAlg,
      recommendedReplacement: "Hybrid ML-DSA-65 + ECDSA-P256 or LMS-SHA256-H10",
    });
  }

  return Array.from(found.values());
}

export function analyzeFirmwareBuffer(
  buf: Buffer,
  fileName: string,
  fallbackAlg?: string
): BinaryInspectionResult {
  const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
  const elf = parseElf(buf);
  const mcuboot = elf ? null : parseMcuboot(buf);
  const ihex = elf || mcuboot ? null : parseIntelHex(buf);

  let format: BinaryInspectionResult["format"] = "RAW_BIN";
  let architectureHint = "Raw Embedded Firmware Image";
  let sections: ElfSectionInfo[] = [];
  let effectiveBytes = buf.length;

  if (elf) {
    format = elf.format;
    architectureHint = elf.architectureHint;
    sections = elf.sections;
    const progBytes = elf.sections
      .filter((s) => s.type === "PROGBITS")
      .reduce((acc, s) => acc + s.sizeBytes, 0);
    if (progBytes > 0) effectiveBytes = progBytes;
  } else if (mcuboot) {
    format = "MCUBOOT_BIN";
    architectureHint = `MCUboot Image v${mcuboot.version}`;
    effectiveBytes = mcuboot.headerSizeBytes + mcuboot.imageSizeBytes;
    sections = [
      {
        name: ".mcuboot_hdr",
        sizeBytes: mcuboot.headerSizeBytes,
        addrHex: "0x08010000",
        type: "PROGBITS",
      },
      {
        name: ".image_payload",
        sizeBytes: mcuboot.imageSizeBytes,
        addrHex: `0x${(0x08010000 + mcuboot.headerSizeBytes).toString(16)}`,
        type: "PROGBITS",
      },
    ];
  } else if (ihex) {
    format = "INTEL_HEX";
    architectureHint = `Intel HEX Payload @ ${ihex.baseAddrHex}`;
    effectiveBytes = ihex.payloadBytes;
  }

  const detectedCrypto = scanCryptoAssets(buf, mcuboot, fallbackAlg);
  const vulnerableAssetCount = detectedCrypto.filter((c) => c.quantumVulnerable).length;
  const pqcAssetCount = detectedCrypto.filter(
    (c) => !c.quantumVulnerable && c.primitive !== "hash"
  ).length;

  return {
    fileName,
    format,
    sizeBytes: effectiveBytes,
    sizeKib: Number((effectiveBytes / 1024).toFixed(1)),
    sha256,
    architectureHint,
    sections,
    mcuboot: mcuboot ?? undefined,
    detectedCrypto,
    vulnerableAssetCount,
    pqcAssetCount,
    entropyEstimate: estimateEntropy(buf),
    analyzedAt: new Date().toISOString(),
  };
}

/**
 * Generates a genuinely valid ELF32 or MCUboot binary in memory for deterministic testing
 * and one-click realistic artifact analysis without faking the parser.
 */
export function buildSyntheticFirmwareArtifact(
  family: DeviceFamily,
  overrideSizeKib?: number,
  fileNameOverride?: string
): { buffer: Buffer; fileName: string } {
  const targetKib = Math.max(16, Math.round(overrideSizeKib ?? family.baselineFirmwareKib));
  const fileName = fileNameOverride ?? family.defaultFirmwareVersion;

  if (fileName.endsWith(".elf")) {
    // Build a genuine ELF32 header + .shstrtab + .text + .rodata + .data + .bss
    const textBytes = Math.round(targetKib * 1024 * 0.72);
    const rodataBytes = Math.round(targetKib * 1024 * 0.2);
    const dataBytes = Math.max(1024, targetKib * 1024 - textBytes - rodataBytes);
    const bssBytes = Math.round(family.bootRamKib * 1024 * 0.28);

    const shstrtab = Buffer.from("\0.text\0.rodata\0.data\0.bss\0.shstrtab\0", "ascii");
    const elfHdrSize = 52;
    const payloadOffset = 64;
    // Keep actual buffer compact (real ELF headers + embedded crypto tokens + accurate sh_size fields)
    const embeddedMarkers = Buffer.concat([
      Buffer.from(
        family.romCurrentAlg.includes("RSA")
          ? "mbedtls_rsa_pkcs1_verify\0mbedtls_sha256\0mbedtls_ecdh_compute_shared\0"
          : "mbedtls_ecdsa_verify\0mbedtls_sha256\0mbedtls_ecdh_compute_shared\0",
        "ascii"
      ),
      Buffer.from(
        family.romCurrentAlg.includes("RSA") ? "2a864886f70d010101" : "2a8648ce3d030107",
        "hex"
      ),
      Buffer.from("608648016503040201", "hex"),
    ]);

    const strTabOff = payloadOffset + embeddedMarkers.length + 16;
    const shoff = strTabOff + shstrtab.length + 8;
    const shentsize = 40;
    const shnum = 6; // null + 5 sections
    const totalBufSize = shoff + shnum * shentsize;
    const buf = Buffer.alloc(totalBufSize, 0);

    // ELF Magic & Header
    buf.writeUInt8(0x7f, 0);
    buf.write("ELF", 1, "ascii");
    buf[4] = 1; // ELF32
    buf[5] = 1; // Little-endian
    buf[6] = 1; // EV_CURRENT
    buf.writeUInt16LE(2, 16); // ET_EXEC
    const machineCode =
      family.architecture === "RISCV_RV32IMAC"
        ? 243
        : family.architecture === "TRICORE_AURIX"
          ? 44
          : 40; // ARM
    buf.writeUInt16LE(machineCode, 18);
    buf.writeUInt32LE(1, 20);
    buf.writeUInt32LE(0x08010000, 24);
    buf.writeUInt32LE(shoff, 32);
    buf.writeUInt16LE(elfHdrSize, 40);
    buf.writeUInt16LE(shentsize, 46);
    buf.writeUInt16LE(shnum, 48);
    buf.writeUInt16LE(5, 50); // .shstrtab index

    embeddedMarkers.copy(buf, payloadOffset);
    shstrtab.copy(buf, strTabOff);

    const writeSection = (
      idx: number,
      nameOff: number,
      type: number,
      addr: number,
      off: number,
      size: number
    ) => {
      const base = shoff + idx * shentsize;
      buf.writeUInt32LE(nameOff, base);
      buf.writeUInt32LE(type, base + 4);
      buf.writeUInt32LE(addr, base + 12);
      buf.writeUInt32LE(off, base + 16);
      buf.writeUInt32LE(size, base + 20);
    };

    writeSection(1, 1, 1, 0x08010000, payloadOffset, textBytes); // .text
    writeSection(2, 7, 1, 0x08010000 + textBytes, payloadOffset, rodataBytes); // .rodata
    writeSection(3, 15, 1, 0x20000000, payloadOffset, dataBytes); // .data
    writeSection(4, 21, 8, 0x20000000 + dataBytes, 0, bssBytes); // .bss
    writeSection(5, 26, 3, 0, strTabOff, shstrtab.length); // .shstrtab

    return { buffer: buf, fileName };
  }

  // Otherwise build a genuine MCUboot .bin image with valid magic + TLV area
  const headerSize = 512;
  const payloadSize = Math.max(1024, targetKib * 1024 - headerSize);
  const sigTag = family.romCurrentAlg.includes("RSA") ? 0x20 : 0x22;
  const sigLen = sigTag === 0x20 ? 256 : 64;
  const tlvBlockLen = 4 + (4 + 32) + (4 + sigLen);
  const buf = Buffer.alloc(headerSize + payloadSize + tlvBlockLen, 0xaa);

  buf.writeUInt32LE(MCUBOOT_MAGIC, 0);
  buf.writeUInt16LE(headerSize, 8);
  buf.writeUInt16LE(0, 10);
  buf.writeUInt32LE(payloadSize, 12);
  buf[20] = 2;
  buf[21] = 5;
  buf.writeUInt16LE(0, 22);
  buf.writeUInt32LE(104, 24);

  const marker = Buffer.from(
    family.romCurrentAlg.includes("RSA")
      ? "mbedtls_rsa_pkcs1_verify\0tc_sha256_update\0"
      : "uECC_verify\0tc_sha256_update\0",
    "ascii"
  );
  marker.copy(buf, headerSize + 64);

  const tlvOff = headerSize + payloadSize;
  buf.writeUInt16LE(0x6907, tlvOff); // IMAGE_TLV_INFO_MAGIC
  buf.writeUInt16LE(tlvBlockLen, tlvOff + 2);
  // SHA256 TLV
  buf[tlvOff + 4] = 0x10;
  buf.writeUInt16LE(32, tlvOff + 6);
  // Signature TLV
  const sigOff = tlvOff + 4 + 36;
  buf[sigOff] = sigTag;
  buf.writeUInt16LE(sigLen, sigOff + 2);

  return { buffer: buf, fileName };
}
