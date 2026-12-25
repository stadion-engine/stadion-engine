// SPDX-License-Identifier: AGPL-3.0-or-later

/** Football-weight density tier controlling pyramid size. */
export type DensityTier = "A" | "B" | "C";

export interface TierDensitySpec {
  countryDiv1: number;
  countryDiv2: number | null;
  countryDiv3: number | null;
  countryDiv4: number | null;
  countryDiv5: number | null;
  countryDiv6: number | null;
  regions: number;
  regionDiv1: number;
  regionDiv2: number | null;
  localsPerRegion: number;
  localDiv1: number;
  localDiv2: number | null;
  promotionSlots: number;
  continentalSlots: number;
}

export const TIER_DENSITY: Record<DensityTier, TierDensitySpec> = {
  A: {
    countryDiv1: 16,
    countryDiv2: 16,
    countryDiv3: null,
    countryDiv4: null,
    countryDiv5: null,
    countryDiv6: null,
    regions: 5,
    regionDiv1: 12,
    regionDiv2: 12,
    localsPerRegion: 2,
    localDiv1: 10,
    localDiv2: null,
    promotionSlots: 3,
    continentalSlots: 3,
  },
  B: {
    countryDiv1: 14,
    countryDiv2: 14,
    countryDiv3: null,
    countryDiv4: null,
    countryDiv5: null,
    countryDiv6: null,
    regions: 3,
    regionDiv1: 12,
    regionDiv2: 10,
    localsPerRegion: 1,
    localDiv1: 10,
    localDiv2: null,
    promotionSlots: 2,
    continentalSlots: 2,
  },
  C: {
    countryDiv1: 12,
    countryDiv2: null,
    countryDiv3: null,
    countryDiv4: null,
    countryDiv5: null,
    countryDiv6: null,
    regions: 2,
    regionDiv1: 10,
    regionDiv2: null,
    localsPerRegion: 1,
    localDiv1: 8,
    localDiv2: null,
    promotionSlots: 0,
    continentalSlots: 1,
  },
};

/**
 * Brazil national pyramid:
 * Divisões 1–4 ×20 + divisões 5–6 ×24 = 128 clubs (exact national cup bracket).
 */
export const BRA_NATIONAL_DENSITY: TierDensitySpec = {
  ...TIER_DENSITY.A,
  countryDiv1: 20,
  countryDiv2: 20,
  countryDiv3: 20,
  countryDiv4: 20,
  countryDiv5: 24,
  countryDiv6: 24,
  promotionSlots: 4,
  continentalSlots: 4,
};

/** @deprecated Prefer importing from `./density-for-country.js` — kept for re-export stability. */
export function densityForCountry(countryCode: string): TierDensitySpec {
  return TIER_DENSITY[densityTierFor(countryCode)];
}

export function nationalClubSlots(density: TierDensitySpec): number {
  return (
    density.countryDiv1 +
    (density.countryDiv2 ?? 0) +
    (density.countryDiv3 ?? 0) +
    (density.countryDiv4 ?? 0) +
    (density.countryDiv5 ?? 0) +
    (density.countryDiv6 ?? 0)
  );
}

export type NationalDivisionTier = 1 | 2 | 3 | 4 | 5 | 6;

export function divisionSizeForTier(density: TierDensitySpec, tier: NationalDivisionTier): number {
  if (tier === 1) return density.countryDiv1;
  if (tier === 2) return density.countryDiv2 ?? 0;
  if (tier === 3) return density.countryDiv3 ?? 0;
  if (tier === 4) return density.countryDiv4 ?? 0;
  if (tier === 5) return density.countryDiv5 ?? 0;
  return density.countryDiv6 ?? 0;
}

/** Maps a 0-based club index into the national division tier for this density. */
export function nationalTierForIndex(
  index: number,
  density: TierDensitySpec,
): NationalDivisionTier {
  let cursor = density.countryDiv1;
  if (index < cursor) return 1;
  cursor += density.countryDiv2 ?? 0;
  if (index < cursor) return 2;
  cursor += density.countryDiv3 ?? 0;
  if (index < cursor) return 3;
  cursor += density.countryDiv4 ?? 0;
  if (index < cursor) return 4;
  cursor += density.countryDiv5 ?? 0;
  if (index < cursor) return 5;
  return 6;
}

/** ~30 major football nations (Tier A). */
const TIER_A = new Set([
  "ARG",
  "BRA",
  "ENG",
  "ESP",
  "ITA",
  "GER",
  "FRA",
  "POR",
  "NED",
  "BEL",
  "URU",
  "COL",
  "CHI",
  "MEX",
  "USA",
  "JPN",
  "KOR",
  "TUR",
  "CRO",
  "DEN",
  "SWE",
  "SUI",
  "AUT",
  "POL",
  "UKR",
  "EGY",
  "MAR",
  "NGA",
  "SEN",
  "AUS",
]);

/** ~50 mid-tier nations (Tier B) — curated leftovers + strong national pyramids. */
const TIER_B = new Set([
  "SCO",
  "CZE",
  "SRB",
  "GRE",
  "NOR",
  "ROU",
  "ECU",
  "PAR",
  "PER",
  "BOL",
  "VEN",
  "CAN",
  "CRC",
  "PAN",
  "JAM",
  "KSA",
  "QAT",
  "UAE",
  "IRN",
  "CHN",
  "IND",
  "THA",
  "RSA",
  "TUN",
  "ALG",
  "CIV",
  "NZL",
  "FIJ",
  "IRL",
  "WAL",
  "NIR",
  "ISL",
  "HUN",
  "SVK",
  "SVN",
  "BIH",
  "BUL",
  "FIN",
  "RUS",
  "ISR",
  "KSA",
  "GHA",
  "CMR",
  "COD",
  "TUN",
  "HON",
  "SLV",
  "GUA",
  "PRY",
  "IRQ",
  "UZB",
  "VIE",
  "IDN",
  "MYS",
  "PHI",
  "ALB",
  "MKD",
  "MNE",
  "GEO",
  "ARM",
  "AZE",
  "BLR",
  "LVA",
  "LTU",
  "EST",
  "CYP",
  "MLT",
  "LUX",
  "ISL",
]);

export function densityTierFor(countryCode: string): DensityTier {
  const code = countryCode.toUpperCase();
  if (TIER_A.has(code)) return "A";
  if (TIER_B.has(code)) return "B";
  return "C";
}
