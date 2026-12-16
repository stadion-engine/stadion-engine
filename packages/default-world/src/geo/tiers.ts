// SPDX-License-Identifier: AGPL-3.0-or-later

/** Football-weight density tier controlling pyramid size. */
export type DensityTier = "A" | "B" | "C";

export interface TierDensitySpec {
  countryDiv1: number;
  countryDiv2: number | null;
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

/** ~50 mid-tier nations (Tier B) — curated leftovers + strong confederations. */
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
