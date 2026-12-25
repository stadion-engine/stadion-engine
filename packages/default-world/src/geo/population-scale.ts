// SPDX-License-Identifier: AGPL-3.0-or-later
import { BRA_NATIONAL_DENSITY, TIER_DENSITY, type TierDensitySpec } from "./tiers.js";

// Note: imports BRA_NATIONAL_DENSITY from tiers (one-way). density-for-country
// imports this module — do not import density-for-country here.

/**
 * Brazil is the reference national pyramid for geographic scaling:
 * 6 divisions, 128 city-clubs (20+20+20+20+24+24), ~203.1M inhabitants.
 *
 * South America peers:
 *   floor = 2 divisions × 16 clubs
 *   population share vs Brazil opens more divisions and grows table sizes (12–20).
 */
export const BRA_POPULATION_REFERENCE = 203_080_756;
export const BRA_NATIONAL_CLUBS_REFERENCE = 128;
export const BRA_NATIONAL_DIVISIONS_REFERENCE = 6;
/** Relative sizes of Brazil's six national divisions. */
export const BRA_DIVISION_SHAPE = [20, 20, 20, 20, 24, 24] as const;

/**
 * Soft weights for SA peer pyramids (prefer larger top flights, allow 12–20).
 * Tuned so ARG/COL land near 20/18/16/14-style tables when they open 4 divisions.
 */
export const SA_DIVISION_SHAPE = [20, 18, 16, 14, 12, 12] as const;

export const BRA_CLUBS_PER_MILLION =
  BRA_NATIONAL_CLUBS_REFERENCE / (BRA_POPULATION_REFERENCE / 1_000_000);

/** Approx. mid-2020s populations used only for pyramid sizing (not gameplay stats). */
export const COUNTRY_POPULATION: Readonly<Record<string, number>> = {
  BRA: BRA_POPULATION_REFERENCE,
  COL: 52_321_152,
  ARG: 45_538_401,
  PER: 34_352_719,
  VEN: 28_838_499,
  CHI: 19_629_588,
  ECU: 18_190_484,
  BOL: 12_388_730,
  PAR: 6_844_146,
  URU: 3_423_108,
  GUY: 813_834,
  SUR: 623_236,
};

const SA_CODES = new Set(Object.keys(COUNTRY_POPULATION));

/**
 * Minimum national pyramid for South American peers:
 * at least two divisions of 16 city-clubs each (32 total).
 */
export const SA_MIN_NATIONAL_DIVISIONS = 2;
export const SA_FLOOR_DIVISION_SIZE = 16;
export const SA_MIN_NATIONAL_CLUBS = SA_MIN_NATIONAL_DIVISIONS * SA_FLOOR_DIVISION_SIZE;

/** Lower/upper club counts allowed in SA peer divisions (after the 2×16 floor). */
export const SA_MIN_CLUBS_PER_DIVISION = 12;
export const SA_MAX_CLUBS_PER_DIVISION = 20;

/**
 * Population-share step that awards +1 division beyond the floor of 2.
 * ~0.125 → COL/ARG (~0.22–0.26) get +2 (4 divisions total).
 */
export const SA_EXTRA_DIVISION_SHARE_STEP = 0.125;

/**
 * Amplifies Brazil-relative club growth so mid/large SA nations fill their
 * extra divisions with tables in the 12–20 band (not stuck at the 32 floor).
 */
export const SA_CLUB_GROWTH_AMPLIFIER = 1.4;

export function isSouthAmericaCountry(countryCode: string): boolean {
  return SA_CODES.has(countryCode.toUpperCase());
}

function snapEven(n: number): number {
  return n % 2 === 0 ? n : n + 1;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

/** Min/max club totals that fit `divisions` tables under SA size rules. */
export function saClubBoundsForDivisions(divisions: number): { min: number; max: number } {
  const tiers = Math.max(SA_MIN_NATIONAL_DIVISIONS, divisions);
  const min =
    SA_FLOOR_DIVISION_SIZE * Math.min(2, tiers) +
    SA_MIN_CLUBS_PER_DIVISION * Math.max(0, tiers - 2);
  const max = SA_MAX_CLUBS_PER_DIVISION * tiers;
  return { min, max };
}

/**
 * How many national divisions a population opens vs Brazil.
 * Floor 2; COL/ARG land on 4; mid peers often 3; small peers stay at 2.
 */
export function targetNationalDivisionsFromPopulation(population: number): number {
  const share = population / BRA_POPULATION_REFERENCE;
  const extra = Math.round(share / SA_EXTRA_DIVISION_SHARE_STEP);
  return clamp(
    SA_MIN_NATIONAL_DIVISIONS + extra,
    SA_MIN_NATIONAL_DIVISIONS,
    BRA_NATIONAL_DIVISIONS_REFERENCE,
  );
}

/**
 * Target national city-club count from Brazil population share.
 * Starts at 2×16 and grows so larger nations fill 3–4 divisions (sizes 12–20).
 */
export function targetNationalClubsFromPopulation(population: number): number {
  const divisions = targetNationalDivisionsFromPopulation(population);
  const share = population / BRA_POPULATION_REFERENCE;
  const { min, max } = saClubBoundsForDivisions(divisions);

  let clubs =
    SA_MIN_NATIONAL_CLUBS +
    Math.round(
      (BRA_NATIONAL_CLUBS_REFERENCE - SA_MIN_NATIONAL_CLUBS) * share * SA_CLUB_GROWTH_AMPLIFIER,
    );
  clubs = snapEven(clubs);
  clubs = clamp(clubs, min, max);
  clubs = snapEven(clubs);
  if (clubs > max) clubs = max - (max % 2);
  if (clubs < min) clubs = min + (min % 2 === 0 ? 0 : 1);
  return clamp(clubs, min, max);
}

/**
 * Fallback when only a club count is known (keeps public API stable).
 * Prefers the division count implied by filling ~16-club tables, floored at 2.
 */
export function targetNationalDivisions(clubCount: number): number {
  const bySize = Math.ceil(clubCount / SA_FLOOR_DIVISION_SIZE);
  return clamp(Math.max(SA_MIN_NATIONAL_DIVISIONS, bySize), SA_MIN_NATIONAL_DIVISIONS, 6);
}

function minSizeForTier(tierIndex: number): number {
  return tierIndex < 2 ? SA_FLOOR_DIVISION_SIZE : SA_MIN_CLUBS_PER_DIVISION;
}

/**
 * Split `totalClubs` across `tierCount` divisions.
 * Starts at the floor (16/16/12…), then pours leftover clubs from the top so
 * Div1 ≥ Div2 ≥ … and sizes stay in the 12–20 band (first two ≥ 16).
 */
export function allocateDivisionSizes(totalClubs: number, tierCount: number): number[] {
  const tiers = clamp(tierCount, SA_MIN_NATIONAL_DIVISIONS, SA_DIVISION_SHAPE.length);
  const { min, max } = saClubBoundsForDivisions(tiers);
  const clubs = clamp(snapEven(totalClubs), min, max);

  const sizes = Array.from({ length: tiers }, (_, idx) => minSizeForTier(idx));
  let left = clubs - sizes.reduce((a, b) => a + b, 0);
  let guard = 0;

  while (left > 0 && guard < 10_000) {
    guard += 1;
    let progressed = false;
    for (let idx = 0; idx < tiers && left > 0; idx += 1) {
      const prevCap = idx === 0 ? SA_MAX_CLUBS_PER_DIVISION : sizes[idx - 1]!;
      const room = Math.min(SA_MAX_CLUBS_PER_DIVISION, prevCap) - sizes[idx]!;
      if (room <= 0) continue;
      const step = left >= 2 && room >= 2 ? 2 : 1;
      if (step > room || step > left) continue;
      sizes[idx]! += step;
      left -= step;
      progressed = true;
      break; // restart from the top to keep the pyramid top-heavy
    }
    if (!progressed) {
      for (let idx = 0; idx < tiers && left > 0; idx += 1) {
        if (sizes[idx]! >= SA_MAX_CLUBS_PER_DIVISION) continue;
        sizes[idx]! += 1;
        left -= 1;
        progressed = true;
        break;
      }
    }
    if (!progressed) break;
  }
  return sizes;
}

export function tierDensityFromDivisionSizes(
  sizes: readonly number[],
  base: TierDensitySpec = TIER_DENSITY.A,
): TierDensitySpec {
  const s = [...sizes];
  while (s.length < 6) s.push(0);
  const openTiers = s.filter((n) => n > 0).length;
  const top = s[0] ?? base.countryDiv1;
  const promo =
    openTiers < 2
      ? 0
      : top >= 18
        ? 4
        : top >= 14
          ? 3
          : top >= 10
            ? 2
            : top >= 8
              ? 1
              : base.promotionSlots;
  const continental =
    top >= 18 ? 4 : top >= 14 ? 3 : top >= 10 ? 2 : Math.max(1, base.continentalSlots);

  return {
    ...base,
    countryDiv1: s[0] || base.countryDiv1,
    countryDiv2: s[1] && s[1] > 0 ? s[1] : null,
    countryDiv3: s[2] && s[2] > 0 ? s[2] : null,
    countryDiv4: s[3] && s[3] > 0 ? s[3] : null,
    countryDiv5: s[4] && s[4] > 0 ? s[4] : null,
    countryDiv6: s[5] && s[5] > 0 ? s[5] : null,
    promotionSlots: promo,
    continentalSlots: continental,
  };
}

/** Build a national density spec from country population using the Brazil coefficient. */
export function nationalDensityFromPopulation(
  population: number,
  base: TierDensitySpec = TIER_DENSITY.A,
): TierDensitySpec {
  const divisions = targetNationalDivisionsFromPopulation(population);
  const clubs = targetNationalClubsFromPopulation(population);
  const sizes = allocateDivisionSizes(clubs, divisions);
  return tierDensityFromDivisionSizes(sizes, base);
}

export function southAmericaDensityFor(countryCode: string): TierDensitySpec | null {
  const code = countryCode.toUpperCase();
  if (code === "BRA") return BRA_NATIONAL_DENSITY;
  const population = COUNTRY_POPULATION[code];
  if (population == null) return null;
  return nationalDensityFromPopulation(population, TIER_DENSITY.A);
}

/** Brazil-relative sizing used to compensate budgets / market power (BRA = 1). */
export interface BrazilRelativeScale {
  countryCode: string;
  population: number;
  /** Population ÷ Brazil (BRA = 1). */
  populationShare: number;
  /** Clubs delivered by the SA pyramid rules. */
  clubs: number;
  /** Clubs ÷ Brazil's 128 (BRA = 1). */
  clubShare: number;
  /** Pure clubs-per-million target before SA floor / growth amplifier. */
  rawClubTarget: number;
  /**
   * How much the delivered pyramid exceeds the pure Brazil coefficient
   * (floor + amplifier can boost small nations).
   */
  pyramidBoost: number;
  /**
   * Economic compensation vs Brazil (BRA = 1).
   * √populationShare softens tiny markets, then ÷ √pyramidBoost so the
   * floor does not inflate finances to Brazil-like levels.
   */
  compensationScale: number;
}

const COMPENSATION_MIN = 0.08;

function rawClubTargetFromPopulation(population: number): number {
  return (population / 1_000_000) * BRA_CLUBS_PER_MILLION;
}

/**
 * Scale a South American (or Brazil) nation relative to Brazil for pyramid
 * comparison and financial compensation.
 */
export function brazilRelativeScaleFor(countryCode: string): BrazilRelativeScale | null {
  const code = countryCode.toUpperCase();
  const population = COUNTRY_POPULATION[code];
  if (population == null) return null;

  const populationShare = population / BRA_POPULATION_REFERENCE;
  const rawClubTarget = rawClubTargetFromPopulation(population);
  const clubs =
    code === "BRA" ? BRA_NATIONAL_CLUBS_REFERENCE : targetNationalClubsFromPopulation(population);
  const clubShare = clubs / BRA_NATIONAL_CLUBS_REFERENCE;
  const pyramidBoost = rawClubTarget > 0 ? clubs / rawClubTarget : 1;
  const compensationScale = Math.min(
    1,
    Math.max(COMPENSATION_MIN, Math.sqrt(populationShare) / Math.sqrt(Math.max(1, pyramidBoost))),
  );

  return {
    countryCode: code,
    population,
    populationShare,
    clubs,
    clubShare,
    rawClubTarget,
    pyramidBoost,
    compensationScale: code === "BRA" ? 1 : compensationScale,
  };
}

/** Convenience: BRA = 1 compensation factor for budgets (non-SA → 1). */
export function brazilCompensationScale(countryCode: string): number {
  const scale = brazilRelativeScaleFor(countryCode);
  return scale?.compensationScale ?? 1;
}
