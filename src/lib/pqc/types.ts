export type RegulatoryRegime =
  | "IEC_62443_4_2"
  | "FDA_524B"
  | "UN_R155_ISO_21434"
  | "DO_178C"
  | "ANSI_C12_22"
  | "EU_CRA_RED";

export type LivingState =
  | "CAN_MIGRATE"
  | "CAN_MIGRATE_WITH_CONSTRAINTS"
  | "BLOCKED";

export type FilingImpact =
  | "NO_REOPEN"
  | "LETTER_TO_FILE"
  | "LETTER_TO_FILE_COMPENSATED"
  | "REGULATORY_RECERTIFICATION_REQUIRED";

export type OtaTransport =
  | "ETHERNET_TLS"
  | "CAN_FD"
  | "BLE_5"
  | "NB_IOT"
  | "LORAWAN";

export type McuArchitecture =
  | "ARM_CORTEX_M0P"
  | "ARM_CORTEX_M4F"
  | "ARM_CORTEX_M7"
  | "ARM_CORTEX_M33"
  | "RISCV_RV32IMAC"
  | "TRICORE_AURIX";

export interface DeviceFamily {
  slug: string;
  vendor: string;
  productName: string;
  soc: string;
  architecture: McuArchitecture;
  clockMhz: number;
  hwSha256: boolean;
  hwSha3: boolean;
  regulatoryRegime: RegulatoryRegime;
  totalFlashKib: number;
  bootloaderKib: number;
  slotAKib: number;
  slotBKib: number;
  scratchKib: number;
  headerBudgetBytes: number;
  bootRamKib: number;
  wdtTimeoutMs: number;
  bootLatencyBudgetMs: number;
  dualBank: boolean;
  romLocked: boolean;
  romCurrentAlg: string;
  bootloaderName: string;
  otaTransport: OtaTransport;
  otaReleasesPerYear: number;
  serviceLifeYears: number;
  // Mosca's Theorem (X + Y > Z) & Fleet Economics
  dataShelfLifeYears: number; // X
  migrationLeadTimeYears: number; // Y
  fleetSize: number;
  truckRollCostUsd: number;
  baselineFirmwareKib: number;
  defaultScenarioTag: string;
  defaultFirmwareVersion: string;
}

export interface PqcAlgorithmProfile {
  id: string;
  name: string;
  shortName: string;
  standard: string;
  oid: string;
  category: "SIGNATURE" | "HYBRID_SIGNATURE" | "KEM_HYBRID";
  nistLevel: 1 | 3 | 5;
  stateful: boolean;
  maxSignatures?: number;
  treeHeight?: number;
  signatureBytes: number;
  publicKeyBytes: number;
  tlvOverheadBytes: number;
  codeDeltaKib: number;
  bootRamBufferedKib: number;
  bootRamStreamingKib: number;
  verifyCyclesSw: number; // baseline Cortex-M4 cycles without HW hash accel
  verifyCyclesHwHash: number; // cycles with HW SHA256/SHA3 accel
  hashFamily: "SHAKE256" | "SHA256";
  notes: string;
}

export interface ElfSectionInfo {
  name: string;
  sizeBytes: number;
  addrHex: string;
  type: string;
}

export interface McubootHeaderInfo {
  magicValid: boolean;
  headerSizeBytes: number;
  imageSizeBytes: number;
  protectedTlvBytes: number;
  version: string;
  detectedTlvs: string[];
}

export interface DetectedCryptoAsset {
  id: string;
  name: string;
  oid: string;
  primitive: "signature" | "key-agreement" | "hash" | "pke" | "kem";
  quantumVulnerable: boolean;
  evidenceSource: "DER_OID" | "SYMBOL_STRING" | "MCUBOOT_TLV" | "HEURISTIC_BASELINE";
  matchedToken: string;
  offsetHex?: string;
  recommendedReplacement: string;
}

export interface BinaryInspectionResult {
  fileName: string;
  format: "ELF32" | "ELF64" | "MCUBOOT_BIN" | "INTEL_HEX" | "RAW_BIN";
  sizeBytes: number;
  sizeKib: number;
  sha256: string;
  architectureHint: string;
  sections: ElfSectionInfo[];
  mcuboot?: McubootHeaderInfo;
  detectedCrypto: DetectedCryptoAsset[];
  vulnerableAssetCount: number;
  pqcAssetCount: number;
  entropyEstimate: number;
  analyzedAt: string;
}

export interface ConstraintFinding {
  id: string;
  dimension: "FLASH" | "HEADER_TLV" | "BOOT_RAM" | "WDT_LATENCY" | "BOOTLOADER_ROT" | "OTA_LINK" | "STATEFUL_TREE";
  severity: "CRITICAL" | "HIGH" | "MEDIUM";
  title: string;
  summary: string;
  measured: string;
  budget: string;
  margin: string;
  compensable: boolean;
  remediationIds: string[];
}

export interface RemediationPatch {
  id: string;
  title: string;
  dimension: ConstraintFinding["dimension"];
  impactSummary: string;
  flashSavedKib: number;
  ramSavedKib: number;
  latencySavedMs: number;
  resolvesHeaderBudget: boolean;
  resolvesRomLock: boolean;
  filePath: string;
  language: "yaml" | "dts" | "c" | "diff";
  patchContent: string;
}

export interface ParetoCandidate {
  algorithmId: string;
  name: string;
  standard: string;
  nistLevel: number;
  stateful: boolean;
  totalImageKib: number;
  flashFitPct: number;
  ramMode: "STREAMING" | "BUFFERED";
  peakRamKib: number;
  ramFitPct: number;
  bootLatencyMs: number;
  latencyFitPct: number;
  headerConsumedBytes: number;
  headerFits: boolean;
  otaAirtimeSec: number;
  otaFragments: number;
  feasible: boolean;
  feasibleWithControls: boolean;
  paretoOptimal: boolean;
  compositeScore: number;
  blockingReasons: string[];
}

export interface TechnicalCheck {
  id: string;
  layer: "Flash" | "RAM" | "Bootloader" | "Latency" | "OTA" | "Crypto";
  name: string;
  status: "PASS" | "WARN" | "FAIL";
  measured: string;
  limit: string;
  detail: string;
}

export interface RegulatoryClause {
  standard: string;
  clauseId: string;
  requirement: string;
  status: "SATISFIED" | "COMPENSATED" | "NON_COMPLIANT";
  evidenceRef: string;
}

export interface RegulatoryDetermination {
  regime: RegulatoryRegime;
  regimeLabel: string;
  dossierId: string;
  filingImpact: FilingImpact;
  estimatedSavingsUsd: number;
  estimatedMonthsSaved: number;
  rationale: string;
  clauses: RegulatoryClause[];
  letterToFileMemo: string;
}

export interface MoscaRiskProfile {
  familySlug: string;
  productName: string;
  regime: RegulatoryRegime;
  xDataShelfLifeYears: number;
  yMigrationLeadTimeYears: number;
  zQuantumHorizonYears: number;
  urgencyGapYears: number; // (X + Y) - Z
  riskTier: "CRITICAL_HNDL" | "HIGH_PRIORITY" | "MODERATE" | "MONITOR";
  fleetSize: number;
  avoidedTruckRollExposureUsd: number;
  recommendedAction: string;
}

export interface AssessmentResult {
  assessmentId: string;
  evaluatedAt: string;
  family: DeviceFamily;
  algorithm: PqcAlgorithmProfile;
  binary: BinaryInspectionResult;
  livingState: LivingState;
  appliedControls: string[];
  envelope: {
    baseImageKib: number;
    pqcCodeDeltaKib: number;
    effectiveImageKib: number;
    slotBKib: number;
    flashUtilizationPct: number;
    flashOverflowKib: number;
    headerConsumedBytes: number;
    headerBudgetBytes: number;
    headerExceeded: boolean;
    peakBootRamKib: number;
    ramMode: "STREAMING" | "BUFFERED";
    bootRamBudgetKib: number;
    ramUtilizationPct: number;
    bootLatencyMs: number;
    wdtTimeoutMs: number;
    bootLatencyBudgetMs: number;
    latencyExceeded: boolean;
    otaFragments: number;
    otaAirtimeSec: number;
    lmsTreeExhaustionYears?: number;
  };
  constraints: ConstraintFinding[];
  remediations: RemediationPatch[];
  paretoMatrix: ParetoCandidate[];
  checks: TechnicalCheck[];
  regulatory: RegulatoryDetermination;
  mosca: MoscaRiskProfile;
  ciPolicyYaml: string;
}
