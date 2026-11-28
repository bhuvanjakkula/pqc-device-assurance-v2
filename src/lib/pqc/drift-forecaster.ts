import type { DeviceFamily, PqcAlgorithmProfile } from "./types";

export interface DriftProjectionPoint {
  releaseIndex: number;
  versionLabel: string;
  monthsFromNow: number;
  projectedBaseKib: number;
  projectedWithPqcKib: number;
  slotBCeilingKib: number;
  compensatedCeilingKib: number;
  status: "SAFE" | "WARNING_CLIFF" | "CROSSED_CLIFF" | "BEYOND_COMPENSATION";
}

export interface DriftForecastResult {
  familySlug: string;
  algorithmId: string;
  growthKibPerRelease: number;
  releasesPerYear: number;
  currentHeadroomKib: number;
  cliffCrossingRelease: string | null;
  monthsToCliff: number | null;
  maxSafePrDeltaBytes: number;
  points: DriftProjectionPoint[];
  recommendation: string;
}

export function forecastPqcCliffDrift(params: {
  family: DeviceFamily;
  algorithm: PqcAlgorithmProfile;
  currentBaseKib: number;
  growthKibPerRelease?: number;
  horizonReleases?: number;
}): DriftForecastResult {
  const { family, algorithm, currentBaseKib } = params;
  const growth = Math.max(0.5, params.growthKibPerRelease ?? Math.max(2, Math.round(family.slotBKib * 0.015)));
  const horizon = Math.max(6, Math.min(18, params.horizonReleases ?? 12));
  const monthsPerRelease = 12 / Math.max(1, family.otaReleasesPerYear);

  const slotBCeilingKib = family.slotBKib;
  const compensatedCeilingKib = family.slotBKib + 48; // With LZ4 + partition tuning

  const points: DriftProjectionPoint[] = [];
  let cliffCrossingRelease: string | null = null;
  let monthsToCliff: number | null = null;

  for (let i = 0; i <= horizon; i++) {
    const projectedBaseKib = Number((currentBaseKib + i * growth).toFixed(1));
    const projectedWithPqcKib = Number((projectedBaseKib + algorithm.codeDeltaKib).toFixed(1));
    const monthsFromNow = Number((i * monthsPerRelease).toFixed(1));
    const versionLabel = i === 0 ? "Current (N)" : `Release N+${i}`;

    let status: DriftProjectionPoint["status"] = "SAFE";
    if (projectedWithPqcKib > compensatedCeilingKib) {
      status = "BEYOND_COMPENSATION";
    } else if (projectedWithPqcKib > slotBCeilingKib) {
      status = "CROSSED_CLIFF";
    } else if (projectedWithPqcKib > slotBCeilingKib * 0.9) {
      status = "WARNING_CLIFF";
    }

    if (cliffCrossingRelease === null && projectedWithPqcKib > slotBCeilingKib) {
      cliffCrossingRelease = versionLabel;
      monthsToCliff = monthsFromNow;
    }

    points.push({
      releaseIndex: i,
      versionLabel,
      monthsFromNow,
      projectedBaseKib,
      projectedWithPqcKib,
      slotBCeilingKib,
      compensatedCeilingKib,
      status,
    });
  }

  const currentHeadroomKib = Number(
    (slotBCeilingKib - (currentBaseKib + algorithm.codeDeltaKib)).toFixed(1)
  );
  const maxSafePrDeltaBytes = Math.max(
    512,
    Math.round(((Math.max(0, currentHeadroomKib) / Math.max(1, horizon)) * 1024) / 4)
  );

  const recommendation =
    currentHeadroomKib < 0
      ? `Already past PQC Cliff by ${Math.abs(currentHeadroomKib)} KiB. Apply LZ4/Partition remediation or switch to a smaller Pareto scheme immediately.`
      : cliffCrossingRelease
        ? `At +${growth} KiB/release, ${family.productName} crosses the PQC Cliff at ${cliffCrossingRelease} (~${monthsToCliff} mos). Enforce a CI/CD PR size gate <= ${maxSafePrDeltaBytes} B/PR.`
        : `Healthy headroom (+${currentHeadroomKib} KiB) across all ${horizon} projected releases. Maintain automated CI/CD Cliff Gate.`;

  return {
    familySlug: family.slug,
    algorithmId: algorithm.id,
    growthKibPerRelease: growth,
    releasesPerYear: family.otaReleasesPerYear,
    currentHeadroomKib,
    cliffCrossingRelease,
    monthsToCliff,
    maxSafePrDeltaBytes,
    points,
    recommendation,
  };
}
