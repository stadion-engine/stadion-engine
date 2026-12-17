// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Rio Grande do Sul — English-style geographic feeder pyramid.
 *
 * Top municipalities sit in the Brazil national pyramid (excluded here).
 * Statewide: Gaúcho A–D (16 each). Feeders: Norte/Sul → wings → leaves → step 5.
 * Ladder 1→2→4→8→16 through step 5; remaining municipalities are reserves only.
 */
import type { PlaceDef } from "./places.js";
import type { ClubSeedDef } from "../types.js";
import { BRA_RS_MUNICIPALITY_SEEDS } from "./bra-rs-municipalities-data.js";

export interface RsCitySeed {
  name: string;
  /** Approximate population — ranking / reserve priority only. */
  population: number;
  /** WGS84 latitude (negative = south). */
  lat: number;
  /** WGS84 longitude (negative = west). */
  lon: number;
}

export interface RsGeoDivisionDef {
  /** Internal scope segment under BRA-RS (NORTH / SOUTH). */
  code: "NORTH" | "SOUTH";
  /** Display badge (e.g. RS-N). */
  sigla: string;
  name: string;
  shortName: string;
}

export type RsGeoSubCode = "NORTH-EAST" | "NORTH-WEST" | "SOUTH-EAST" | "SOUTH-WEST";

export type RsGeoLeafCode =
  | "NORTH-EAST-NORTH"
  | "NORTH-EAST-SOUTH"
  | "NORTH-WEST-NORTH"
  | "NORTH-WEST-SOUTH"
  | "SOUTH-EAST-NORTH"
  | "SOUTH-EAST-SOUTH"
  | "SOUTH-WEST-NORTH"
  | "SOUTH-WEST-SOUTH";

export interface RsGeoSubDivisionDef {
  code: RsGeoSubCode;
  parent: "NORTH" | "SOUTH";
  /** EAST = lon ≥ median of parent half; WEST = lon < median. */
  wing: "EAST" | "WEST";
  /** Display badge (e.g. RS-NL). */
  sigla: string;
  name: string;
  shortName: string;
}

export interface RsGeoLeafDivisionDef {
  code: RsGeoLeafCode;
  parent: RsGeoSubCode;
  /** NORTH = lat ≥ median of parent wing; SOUTH = lat < median. */
  arm: "NORTH" | "SOUTH";
  /** Display badge (e.g. RS-NL-N). */
  sigla: string;
  name: string;
  shortName: string;
}

export type RsGeoStep5Side = "EAST" | "WEST";
export type RsGeoStep5Code = `${RsGeoLeafCode}-${RsGeoStep5Side}`;

export interface RsGeoStep5DivisionDef {
  code: RsGeoStep5Code;
  parent: RsGeoLeafCode;
  side: RsGeoStep5Side;
  sigla: string;
  name: string;
  shortName: string;
}

/** Official UF code for Rio Grande do Sul — scope is BRA-RS. */
export const BRA_RS_REGION_CODE = "RS";
export const BRA_RS_REGION_SCOPE = `BRA-${BRA_RS_REGION_CODE}`;

/**
 * Top municipalities by population reserved for the Brazil national pyramid
 * (not placed in Gaúcho / feeders until relegated from national).
 */
export const BRA_RS_NATIONAL_SLOTS = 8;
/** Campeonato Gaúcho A–D. */
export const BRA_RS_STATE_DIVISIONS = 4;
export const BRA_RS_STATE_CLUBS_PER_DIV = 16;
/** Step 2 — Norte / Sul. */
export const BRA_RS_GEO_CLUBS = 16;
/** Step 3 — Leste / Oeste wings. */
export const BRA_RS_GEO_WING_CLUBS = 14;
/** Step 4 — leaves under each wing. */
export const BRA_RS_GEO_LEAF_CLUBS = 12;
/** Step 5 — final active geographic level. */
export const BRA_RS_GEO_STEP5_CLUBS = 12;
/** @deprecated Alias kept for older call sites — prefer BRA_RS_GEO_CLUBS. */
export const BRA_RS_MESO_CLUBS = BRA_RS_GEO_CLUBS;
/** Size band for Norte/Sul and wings. */
export const BRA_RS_GEO_CLUBS_MIN = 12;
export const BRA_RS_GEO_CLUBS_MAX = 18;
/** Size band for step 4 / 5. */
export const BRA_RS_GEO_LEAF_CLUBS_MIN = 10;
export const BRA_RS_GEO_LEAF_CLUBS_MAX = 14;
/** @deprecated Prefer BRA_RS_GEO_CLUBS_MIN / MAX. */
export const BRA_RS_MESO_CLUBS_MIN = BRA_RS_GEO_CLUBS_MIN;
export const BRA_RS_MESO_CLUBS_MAX = BRA_RS_GEO_CLUBS_MAX;
/** Access slots between adjacent pyramid levels. */
export const BRA_RS_RELEGATION_SLOTS = 2;

/**
 * England-style parallel feeders under Gaúcho C.
 * Boundary is the median latitude of the municipality pool (computed at runtime).
 */
export const BRA_RS_GEO_DIVISIONS: readonly RsGeoDivisionDef[] = [
  { code: "NORTH", sigla: "RS-N", name: "Gaúcho Norte", shortName: "Norte" },
  { code: "SOUTH", sigla: "RS-S", name: "Gaúcho Sul", shortName: "Sul" },
];

/**
 * Step-3 style parallel feeders under Norte / Sul (longitude split within each half).
 */
export const BRA_RS_GEO_SUB_DIVISIONS: readonly RsGeoSubDivisionDef[] = [
  {
    code: "NORTH-EAST",
    parent: "NORTH",
    wing: "EAST",
    sigla: "RS-NL",
    name: "Gaúcho Norte Leste",
    shortName: "Norte Leste",
  },
  {
    code: "NORTH-WEST",
    parent: "NORTH",
    wing: "WEST",
    sigla: "RS-NO",
    name: "Gaúcho Norte Oeste",
    shortName: "Norte Oeste",
  },
  {
    code: "SOUTH-EAST",
    parent: "SOUTH",
    wing: "EAST",
    sigla: "RS-SL",
    name: "Gaúcho Sul Leste",
    shortName: "Sul Leste",
  },
  {
    code: "SOUTH-WEST",
    parent: "SOUTH",
    wing: "WEST",
    sigla: "RS-SO",
    name: "Gaúcho Sul Oeste",
    shortName: "Sul Oeste",
  },
];

/**
 * Step-4 leaves under each wing (latitude split within the wing) — 1→2→4→8.
 */
export const BRA_RS_GEO_LEAF_DIVISIONS: readonly RsGeoLeafDivisionDef[] = [
  {
    code: "NORTH-EAST-NORTH",
    parent: "NORTH-EAST",
    arm: "NORTH",
    sigla: "RS-NL-N",
    name: "Gaúcho Norte Leste Norte",
    shortName: "NL Norte",
  },
  {
    code: "NORTH-EAST-SOUTH",
    parent: "NORTH-EAST",
    arm: "SOUTH",
    sigla: "RS-NL-S",
    name: "Gaúcho Norte Leste Sul",
    shortName: "NL Sul",
  },
  {
    code: "NORTH-WEST-NORTH",
    parent: "NORTH-WEST",
    arm: "NORTH",
    sigla: "RS-NO-N",
    name: "Gaúcho Norte Oeste Norte",
    shortName: "NO Norte",
  },
  {
    code: "NORTH-WEST-SOUTH",
    parent: "NORTH-WEST",
    arm: "SOUTH",
    sigla: "RS-NO-S",
    name: "Gaúcho Norte Oeste Sul",
    shortName: "NO Sul",
  },
  {
    code: "SOUTH-EAST-NORTH",
    parent: "SOUTH-EAST",
    arm: "NORTH",
    sigla: "RS-SL-N",
    name: "Gaúcho Sul Leste Norte",
    shortName: "SL Norte",
  },
  {
    code: "SOUTH-EAST-SOUTH",
    parent: "SOUTH-EAST",
    arm: "SOUTH",
    sigla: "RS-SL-S",
    name: "Gaúcho Sul Leste Sul",
    shortName: "SL Sul",
  },
  {
    code: "SOUTH-WEST-NORTH",
    parent: "SOUTH-WEST",
    arm: "NORTH",
    sigla: "RS-SO-N",
    name: "Gaúcho Sul Oeste Norte",
    shortName: "SO Norte",
  },
  {
    code: "SOUTH-WEST-SOUTH",
    parent: "SOUTH-WEST",
    arm: "SOUTH",
    sigla: "RS-SO-S",
    name: "Gaúcho Sul Oeste Sul",
    shortName: "SO Sul",
  },
];

/** Step 5 under each leaf (longitude split) — 1→2→4→8→16; deeper pool = reserves only. */
export const BRA_RS_GEO_STEP5_DIVISIONS: readonly RsGeoStep5DivisionDef[] =
  BRA_RS_GEO_LEAF_DIVISIONS.flatMap((leaf) => {
    const baseName = leaf.name.replace(/^Gaúcho /, "");
    return [
      {
        code: `${leaf.code}-EAST` as RsGeoStep5Code,
        parent: leaf.code,
        side: "EAST" as const,
        sigla: `${leaf.sigla}-L`,
        name: `Gaúcho ${baseName} Leste`,
        shortName: `${leaf.shortName} L`,
      },
      {
        code: `${leaf.code}-WEST` as RsGeoStep5Code,
        parent: leaf.code,
        side: "WEST" as const,
        sigla: `${leaf.sigla}-O`,
        name: `Gaúcho ${baseName} Oeste`,
        shortName: `${leaf.shortName} O`,
      },
    ] satisfies RsGeoStep5DivisionDef[];
  });

/** @deprecated Compatibility alias — geographic divisions replaced mesorregiões. */
export const BRA_RS_FUNCTIONAL_REGIONS = BRA_RS_GEO_DIVISIONS;

/** Neighbors for cross-division rebalance (Norte ↔ Sul only). */
export const BRA_RS_GEO_ADJACENCY: Readonly<Record<string, readonly string[]>> = {
  NORTH: ["SOUTH"],
  SOUTH: ["NORTH"],
};

/** Neighbors for Step-3 wings (sibling pair within the same Norte/Sul half). */
export const BRA_RS_GEO_SUB_ADJACENCY: Readonly<Record<string, readonly string[]>> = {
  "NORTH-EAST": ["NORTH-WEST"],
  "NORTH-WEST": ["NORTH-EAST"],
  "SOUTH-EAST": ["SOUTH-WEST"],
  "SOUTH-WEST": ["SOUTH-EAST"],
};

/** Neighbors for Step-4 leaves (sibling pair within the same wing). */
export const BRA_RS_GEO_LEAF_ADJACENCY: Readonly<Record<string, readonly string[]>> = {
  "NORTH-EAST-NORTH": ["NORTH-EAST-SOUTH"],
  "NORTH-EAST-SOUTH": ["NORTH-EAST-NORTH"],
  "NORTH-WEST-NORTH": ["NORTH-WEST-SOUTH"],
  "NORTH-WEST-SOUTH": ["NORTH-WEST-NORTH"],
  "SOUTH-EAST-NORTH": ["SOUTH-EAST-SOUTH"],
  "SOUTH-EAST-SOUTH": ["SOUTH-EAST-NORTH"],
  "SOUTH-WEST-NORTH": ["SOUTH-WEST-SOUTH"],
  "SOUTH-WEST-SOUTH": ["SOUTH-WEST-NORTH"],
};

/** Neighbors for Step-5 pairs within the same leaf. */
export const BRA_RS_GEO_STEP5_ADJACENCY: Readonly<Record<string, readonly string[]>> =
  Object.fromEntries(
    BRA_RS_GEO_STEP5_DIVISIONS.map((d) => {
      const sibling = BRA_RS_GEO_STEP5_DIVISIONS.find(
        (o) => o.parent === d.parent && o.code !== d.code,
      );
      return [d.code, sibling ? [sibling.code] : []];
    }),
  );

/** @deprecated Prefer BRA_RS_GEO_ADJACENCY. */
export const BRA_RS_RF_ADJACENCY = BRA_RS_GEO_ADJACENCY;

/** All RS municipalities (IBGE) with coordinates — see bra-rs-municipalities-data.ts. */
export const BRA_RS_MUNICIPALITIES: readonly RsCitySeed[] = BRA_RS_MUNICIPALITY_SEEDS.map((s) => ({
  name: s.name,
  population: s.population,
  lat: s.lat,
  lon: s.lon,
}));

function slugifyCity(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Stable statewide club id (one municipality = one club across the RS pyramid). */
export function braRsCityClubId(cityName: string): string {
  return `bra_rs_${slugifyCity(cityName)}`;
}

/** Median latitude of the municipality pool — Norte/Sul boundary (England-style split). */
export function braRsLatitudeSplit(): number {
  const lats = [...BRA_RS_MUNICIPALITIES.map((c) => c.lat)].sort((a, b) => a - b);
  const mid = Math.floor(lats.length / 2);
  return lats.length % 2 === 0 ? (lats[mid - 1]! + lats[mid]!) / 2 : lats[mid]!;
}

export function isBraRsRegion(countryCode: string, regionCode: string): boolean {
  return countryCode === "BRA" && regionCode === BRA_RS_REGION_CODE;
}

export function braRsFunctionalPlaces(): PlaceDef[] {
  return BRA_RS_GEO_DIVISIONS.map((d) => ({
    code: d.code,
    name: d.name,
    shortName: d.shortName,
  }));
}

export function braRsFunctionalByCode(code: string): RsGeoDivisionDef | undefined {
  return BRA_RS_GEO_DIVISIONS.find((d) => d.code === code);
}

export function braRsSubDivisionByCode(code: string): RsGeoSubDivisionDef | undefined {
  return BRA_RS_GEO_SUB_DIVISIONS.find((d) => d.code === code);
}

export function braRsSubDivisionsForParent(
  parent: "NORTH" | "SOUTH",
): readonly RsGeoSubDivisionDef[] {
  return BRA_RS_GEO_SUB_DIVISIONS.filter((d) => d.parent === parent);
}

export function braRsLeafDivisionByCode(code: string): RsGeoLeafDivisionDef | undefined {
  return BRA_RS_GEO_LEAF_DIVISIONS.find((d) => d.code === code);
}

export function braRsLeafDivisionsForParent(parent: RsGeoSubCode): readonly RsGeoLeafDivisionDef[] {
  return BRA_RS_GEO_LEAF_DIVISIONS.filter((d) => d.parent === parent);
}

export function braRsStep5DivisionByCode(code: string): RsGeoStep5DivisionDef | undefined {
  return BRA_RS_GEO_STEP5_DIVISIONS.find((d) => d.code === code);
}

export function braRsStep5DivisionsForParent(
  parent: RsGeoLeafCode,
): readonly RsGeoStep5DivisionDef[] {
  return BRA_RS_GEO_STEP5_DIVISIONS.filter((d) => d.parent === parent);
}

export function braRsCityByName(name: string): RsCitySeed | undefined {
  const needle = name.trim().toLowerCase();
  return BRA_RS_MUNICIPALITIES.find((c) => c.name.toLowerCase() === needle);
}

/** All RS municipalities, sorted by population descending. */
export function braRsCitiesByPopulation(): RsCitySeed[] {
  return [...BRA_RS_MUNICIPALITIES].sort((a, b) => b.population - a.population);
}

/** Top municipalities reserved for Brazil national divisions (excluded from Gaúcho). */
export function braRsNationalClubCities(slots: number = BRA_RS_NATIONAL_SLOTS): RsCitySeed[] {
  return braRsCitiesByPopulation().slice(0, slots);
}

export function braRsNationalClubNameSet(
  slots: number = BRA_RS_NATIONAL_SLOTS,
): ReadonlySet<string> {
  return new Set(braRsNationalClubCities(slots).map((c) => c.name));
}

/**
 * Campeonato Gaúcho A–D: next municipalities after national slots.
 */
export function braRsStateClubCities(): RsCitySeed[] {
  const national = BRA_RS_NATIONAL_SLOTS;
  const stateSlots = BRA_RS_STATE_DIVISIONS * BRA_RS_STATE_CLUBS_PER_DIV;
  return braRsCitiesByPopulation().slice(national, national + stateSlots);
}

export function braRsStateClubNameSet(): ReadonlySet<string> {
  return new Set(braRsStateClubCities().map((c) => c.name));
}

/** Names unavailable for geographic feeders (national + Gaúcho). */
export function braRsOccupiedAboveFeedersNameSet(): Set<string> {
  const occupied = new Set(braRsNationalClubNameSet());
  for (const name of braRsStateClubNameSet()) occupied.add(name);
  return occupied;
}

/** Geographic feeder for a municipality (Norte = lat ≥ split, Sul = lat < split). */
export function braRsHomeGeoForCity(
  cityName: string,
  splitLat: number = braRsLatitudeSplit(),
): "NORTH" | "SOUTH" | undefined {
  const city = braRsCityByName(cityName);
  if (!city) return undefined;
  return city.lat >= splitLat ? "NORTH" : "SOUTH";
}

/** @deprecated Prefer braRsHomeGeoForCity. */
export function braRsHomeRfForCity(cityName: string): string | undefined {
  return braRsHomeGeoForCity(cityName);
}

export function braRsHomeGeoForTeamId(teamId: string): "NORTH" | "SOUTH" | undefined {
  for (const city of BRA_RS_MUNICIPALITIES) {
    if (braRsCityClubId(city.name) === teamId) return braRsHomeGeoForCity(city.name);
  }
  return undefined;
}

/** @deprecated Prefer braRsHomeGeoForTeamId. */
export function braRsHomeRfForTeamId(teamId: string): string | undefined {
  return braRsHomeGeoForTeamId(teamId);
}

function haversineKm(a: RsCitySeed, b: RsCitySeed): number {
  const toRad = (d: number) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLon = toRad(b.lon - a.lon);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Great-circle distance between two municipalities (km). */
export function braRsDistanceKm(cityA: string, cityB: string): number | undefined {
  const a = braRsCityByName(cityA);
  const b = braRsCityByName(cityB);
  if (!a || !b) return undefined;
  return haversineKm(a, b);
}

/** Municipalities belonging to a geographic feeder (by latitude split). */
export function braRsCitiesForGeo(
  code: "NORTH" | "SOUTH",
  splitLat: number = braRsLatitudeSplit(),
): RsCitySeed[] {
  return BRA_RS_MUNICIPALITIES.filter((c) =>
    code === "NORTH" ? c.lat >= splitLat : c.lat < splitLat,
  ).sort((a, b) => b.population - a.population);
}

/** Median longitude within a Norte/Sul half — Leste/Oeste boundary. */
export function braRsLongitudeSplitForGeo(
  parent: "NORTH" | "SOUTH",
  splitLat: number = braRsLatitudeSplit(),
): number {
  const lons = [...braRsCitiesForGeo(parent, splitLat).map((c) => c.lon)].sort((a, b) => a - b);
  if (lons.length === 0) return -52;
  const mid = Math.floor(lons.length / 2);
  return lons.length % 2 === 0 ? (lons[mid - 1]! + lons[mid]!) / 2 : lons[mid]!;
}

/** Municipalities in a Step-3 wing (latitude parent + longitude wing). */
export function braRsCitiesForSubGeo(
  code: RsGeoSubCode,
  splitLat: number = braRsLatitudeSplit(),
): RsCitySeed[] {
  const sub = braRsSubDivisionByCode(code);
  if (!sub) return [];
  const splitLon = braRsLongitudeSplitForGeo(sub.parent, splitLat);
  return braRsCitiesForGeo(sub.parent, splitLat)
    .filter((c) => (sub.wing === "EAST" ? c.lon >= splitLon : c.lon < splitLon))
    .sort((a, b) => b.population - a.population);
}

/** Step-3 wing for a municipality (lat → Norte/Sul, then lon → Leste/Oeste). */
export function braRsHomeSubGeoForCity(
  cityName: string,
  splitLat: number = braRsLatitudeSplit(),
): RsGeoSubCode | undefined {
  const parent = braRsHomeGeoForCity(cityName, splitLat);
  if (!parent) return undefined;
  const city = braRsCityByName(cityName);
  if (!city) return undefined;
  const splitLon = braRsLongitudeSplitForGeo(parent, splitLat);
  const wing = city.lon >= splitLon ? "EAST" : "WEST";
  return `${parent}-${wing}` as RsGeoSubCode;
}

export function braRsHomeSubGeoForTeamId(teamId: string): RsGeoSubCode | undefined {
  for (const city of BRA_RS_MUNICIPALITIES) {
    if (braRsCityClubId(city.name) === teamId) return braRsHomeSubGeoForCity(city.name);
  }
  return undefined;
}

/** Median latitude within a Step-3 wing — leaf N/S boundary. */
export function braRsLatitudeSplitForSubGeo(
  parent: RsGeoSubCode,
  splitLat: number = braRsLatitudeSplit(),
): number {
  const lats = [...braRsCitiesForSubGeo(parent, splitLat).map((c) => c.lat)].sort((a, b) => a - b);
  if (lats.length === 0) return splitLat;
  const mid = Math.floor(lats.length / 2);
  return lats.length % 2 === 0 ? (lats[mid - 1]! + lats[mid]!) / 2 : lats[mid]!;
}

/** Municipalities in a Step-4 leaf (wing + lat arm). */
export function braRsCitiesForLeafGeo(
  code: RsGeoLeafCode,
  splitLat: number = braRsLatitudeSplit(),
): RsCitySeed[] {
  const leaf = braRsLeafDivisionByCode(code);
  if (!leaf) return [];
  const armSplit = braRsLatitudeSplitForSubGeo(leaf.parent, splitLat);
  return braRsCitiesForSubGeo(leaf.parent, splitLat)
    .filter((c) => (leaf.arm === "NORTH" ? c.lat >= armSplit : c.lat < armSplit))
    .sort((a, b) => b.population - a.population);
}

/** Step-4 leaf for a municipality. */
export function braRsHomeLeafGeoForCity(
  cityName: string,
  splitLat: number = braRsLatitudeSplit(),
): RsGeoLeafCode | undefined {
  const wing = braRsHomeSubGeoForCity(cityName, splitLat);
  if (!wing) return undefined;
  const city = braRsCityByName(cityName);
  if (!city) return undefined;
  const armSplit = braRsLatitudeSplitForSubGeo(wing, splitLat);
  const arm = city.lat >= armSplit ? "NORTH" : "SOUTH";
  return `${wing}-${arm}` as RsGeoLeafCode;
}

export function braRsHomeLeafGeoForTeamId(teamId: string): RsGeoLeafCode | undefined {
  for (const city of BRA_RS_MUNICIPALITIES) {
    if (braRsCityClubId(city.name) === teamId) return braRsHomeLeafGeoForCity(city.name);
  }
  return undefined;
}

/** Median longitude within a Step-4 leaf — step-5 Leste/Oeste boundary. */
export function braRsLongitudeSplitForLeafGeo(
  parent: RsGeoLeafCode,
  splitLat: number = braRsLatitudeSplit(),
): number {
  const lons = [...braRsCitiesForLeafGeo(parent, splitLat).map((c) => c.lon)].sort((a, b) => a - b);
  if (lons.length === 0) return -52;
  const mid = Math.floor(lons.length / 2);
  return lons.length % 2 === 0 ? (lons[mid - 1]! + lons[mid]!) / 2 : lons[mid]!;
}

/** Municipalities in a Step-5 cell (leaf + lon side). */
export function braRsCitiesForStep5Geo(
  code: RsGeoStep5Code,
  splitLat: number = braRsLatitudeSplit(),
): RsCitySeed[] {
  const cell = braRsStep5DivisionByCode(code);
  if (!cell) return [];
  const splitLon = braRsLongitudeSplitForLeafGeo(cell.parent, splitLat);
  return braRsCitiesForLeafGeo(cell.parent, splitLat)
    .filter((c) => (cell.side === "EAST" ? c.lon >= splitLon : c.lon < splitLon))
    .sort((a, b) => b.population - a.population);
}

export function braRsHomeStep5GeoForCity(
  cityName: string,
  splitLat: number = braRsLatitudeSplit(),
): RsGeoStep5Code | undefined {
  const leaf = braRsHomeLeafGeoForCity(cityName, splitLat);
  if (!leaf) return undefined;
  const city = braRsCityByName(cityName);
  if (!city) return undefined;
  const splitLon = braRsLongitudeSplitForLeafGeo(leaf, splitLat);
  const side = city.lon >= splitLon ? "EAST" : "WEST";
  return `${leaf}-${side}` as RsGeoStep5Code;
}

export function braRsHomeStep5GeoForTeamId(teamId: string): RsGeoStep5Code | undefined {
  for (const city of BRA_RS_MUNICIPALITIES) {
    if (braRsCityClubId(city.name) === teamId) return braRsHomeStep5GeoForCity(city.name);
  }
  return undefined;
}

/** @deprecated Prefer braRsCitiesForGeo. */
export function braRsAllCitiesForRf(rf: { code: string }): RsCitySeed[] {
  if (rf.code === "NORTH" || rf.code === "SOUTH") return braRsCitiesForGeo(rf.code);
  const sub = braRsSubDivisionByCode(rf.code);
  if (sub) return braRsCitiesForSubGeo(sub.code);
  const leaf = braRsLeafDivisionByCode(rf.code);
  if (leaf) return braRsCitiesForLeafGeo(leaf.code);
  const step5 = braRsStep5DivisionByCode(rf.code);
  if (step5) return braRsCitiesForStep5Geo(step5.code);
  return [];
}

/**
 * Active feeder league cities: not in national/Gaúcho, in this geo half, highest population.
 */
export function citiesRankedForGeoLeague(
  code: "NORTH" | "SOUTH",
  limit: number,
  excludeNames: ReadonlySet<string> = braRsOccupiedAboveFeedersNameSet(),
): RsCitySeed[] {
  return braRsCitiesForGeo(code)
    .filter((city) => !excludeNames.has(city.name))
    .slice(0, limit);
}

/** Names in national + Gaúcho + Norte/Sul (excluded from Step-3 wings). */
export function braRsStep2OccupiedNameSet(
  aboveFeeders: ReadonlySet<string> = braRsOccupiedAboveFeedersNameSet(),
  geoLimit: number = BRA_RS_GEO_CLUBS,
): Set<string> {
  const occupied = new Set(aboveFeeders);
  for (const geo of BRA_RS_GEO_DIVISIONS) {
    for (const city of citiesRankedForGeoLeague(geo.code, geoLimit, aboveFeeders)) {
      occupied.add(city.name);
    }
  }
  return occupied;
}

/** Active Step-3 wing league. */
export function citiesRankedForSubGeoLeague(
  code: RsGeoSubCode,
  limit: number = BRA_RS_GEO_WING_CLUBS,
  excludeNames: ReadonlySet<string> = braRsStep2OccupiedNameSet(),
): RsCitySeed[] {
  return braRsCitiesForSubGeo(code)
    .filter((city) => !excludeNames.has(city.name))
    .slice(0, limit);
}

/** Names through wing leagues (excluded from Step-4). */
export function braRsStep3OccupiedNameSet(
  aboveFeeders: ReadonlySet<string> = braRsOccupiedAboveFeedersNameSet(),
  wingLimit: number = BRA_RS_GEO_WING_CLUBS,
): Set<string> {
  const step2 = braRsStep2OccupiedNameSet(aboveFeeders);
  const occupied = new Set(step2);
  for (const sub of BRA_RS_GEO_SUB_DIVISIONS) {
    for (const city of citiesRankedForSubGeoLeague(sub.code, wingLimit, step2)) {
      occupied.add(city.name);
    }
  }
  return occupied;
}

/** Active Step-4 leaf league. */
export function citiesRankedForLeafGeoLeague(
  code: RsGeoLeafCode,
  limit: number = BRA_RS_GEO_LEAF_CLUBS,
  excludeNames: ReadonlySet<string> = braRsStep3OccupiedNameSet(),
): RsCitySeed[] {
  return braRsCitiesForLeafGeo(code)
    .filter((city) => !excludeNames.has(city.name))
    .slice(0, limit);
}

/** Names through step-4 leaves (excluded from Step-5). */
export function braRsStep4OccupiedNameSet(
  aboveFeeders: ReadonlySet<string> = braRsOccupiedAboveFeedersNameSet(),
  leafLimit: number = BRA_RS_GEO_LEAF_CLUBS,
): Set<string> {
  const step3 = braRsStep3OccupiedNameSet(aboveFeeders);
  const occupied = new Set(step3);
  for (const leaf of BRA_RS_GEO_LEAF_DIVISIONS) {
    for (const city of citiesRankedForLeafGeoLeague(leaf.code, leafLimit, step3)) {
      occupied.add(city.name);
    }
  }
  return occupied;
}

/** Active Step-5 league. */
export function citiesRankedForStep5GeoLeague(
  code: RsGeoStep5Code,
  limit: number = BRA_RS_GEO_STEP5_CLUBS,
  excludeNames: ReadonlySet<string> = braRsStep4OccupiedNameSet(),
): RsCitySeed[] {
  return braRsCitiesForStep5Geo(code)
    .filter((city) => !excludeNames.has(city.name))
    .slice(0, limit);
}

/** @deprecated Prefer citiesRankedForGeoLeague. */
export function citiesRankedForRfLeague(
  rf: { code: string },
  limit: number,
  excludeNames: ReadonlySet<string> = braRsOccupiedAboveFeedersNameSet(),
): RsCitySeed[] {
  if (rf.code === "NORTH" || rf.code === "SOUTH") {
    return citiesRankedForGeoLeague(rf.code, limit, excludeNames);
  }
  const sub = braRsSubDivisionByCode(rf.code);
  if (sub) return citiesRankedForSubGeoLeague(sub.code, limit, excludeNames);
  const leaf = braRsLeafDivisionByCode(rf.code);
  if (leaf) return citiesRankedForLeafGeoLeague(leaf.code, limit, excludeNames);
  const step5 = braRsStep5DivisionByCode(rf.code);
  if (step5) return citiesRankedForStep5GeoLeague(step5.code, limit, excludeNames);
  return [];
}

export function citiesRankedForRf(rf: { code: string }, limit: number): RsCitySeed[] {
  return braRsAllCitiesForRf(rf).slice(0, limit);
}

/** Reserve pool: geo cities not in national/Gaúcho and not in the initial league slice. */
export function braRsReserveCitiesForGeo(
  code: "NORTH" | "SOUTH",
  leagueLimit: number = BRA_RS_GEO_CLUBS,
  excludeNames: ReadonlySet<string> = braRsOccupiedAboveFeedersNameSet(),
): RsCitySeed[] {
  const eligible = braRsCitiesForGeo(code).filter((c) => !excludeNames.has(c.name));
  return eligible.slice(leagueLimit);
}

export function braRsReserveCitiesForSubGeo(
  code: RsGeoSubCode,
  leagueLimit: number = BRA_RS_GEO_WING_CLUBS,
  excludeNames: ReadonlySet<string> = braRsStep2OccupiedNameSet(),
): RsCitySeed[] {
  const eligible = braRsCitiesForSubGeo(code).filter((c) => !excludeNames.has(c.name));
  return eligible.slice(leagueLimit);
}

export function braRsReserveCitiesForLeafGeo(
  code: RsGeoLeafCode,
  leagueLimit: number = BRA_RS_GEO_LEAF_CLUBS,
  excludeNames: ReadonlySet<string> = braRsStep3OccupiedNameSet(),
): RsCitySeed[] {
  const eligible = braRsCitiesForLeafGeo(code).filter((c) => !excludeNames.has(c.name));
  return eligible.slice(leagueLimit);
}

/** Reserve under a Step-5 cell (everyone else in that cell after the league slice). */
export function braRsReserveCitiesForStep5Geo(
  code: RsGeoStep5Code,
  leagueLimit: number = BRA_RS_GEO_STEP5_CLUBS,
  excludeNames: ReadonlySet<string> = braRsStep4OccupiedNameSet(),
): RsCitySeed[] {
  const eligible = braRsCitiesForStep5Geo(code).filter((c) => !excludeNames.has(c.name));
  return eligible.slice(leagueLimit);
}

/** @deprecated Prefer braRsReserveCitiesForGeo. */
export function braRsReserveCitiesForRf(rf: { code: string }): RsCitySeed[] {
  if (rf.code === "NORTH" || rf.code === "SOUTH") return braRsReserveCitiesForGeo(rf.code);
  const sub = braRsSubDivisionByCode(rf.code);
  if (sub) return braRsReserveCitiesForSubGeo(sub.code);
  const leaf = braRsLeafDivisionByCode(rf.code);
  if (leaf) return braRsReserveCitiesForLeafGeo(leaf.code);
  const step5 = braRsStep5DivisionByCode(rf.code);
  if (step5) return braRsReserveCitiesForStep5Geo(step5.code);
  return [];
}

/**
 * Among candidates in `fromCode`, pick the city closest (haversine) to the
 * centroid of `toCode` — used when borrowing across the Norte/Sul border.
 */
export function braRsNearestCityToGeo(
  candidates: readonly RsCitySeed[],
  toCode: "NORTH" | "SOUTH",
): RsCitySeed | undefined {
  if (candidates.length === 0) return undefined;
  const targets = braRsCitiesForGeo(toCode);
  if (targets.length === 0) return candidates[0];
  const centroid = {
    name: "_centroid",
    population: 0,
    lat: targets.reduce((s, c) => s + c.lat, 0) / targets.length,
    lon: targets.reduce((s, c) => s + c.lon, 0) / targets.length,
  };
  let best = candidates[0]!;
  let bestDist = haversineKm(best, centroid);
  for (let i = 1; i < candidates.length; i += 1) {
    const c = candidates[i]!;
    const d = haversineKm(c, centroid);
    if (d < bestDist) {
      best = c;
      bestDist = d;
    }
  }
  return best;
}

/** One club seed per municipality — shared across Gaúcho and feeder leagues. */
export function braRsCityClubSeeds(cities: readonly RsCitySeed[]): ClubSeedDef[] {
  const usedCodes = new Set<string>();
  return cities.map((city, idx) => {
    const letters = city.name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-zA-Z0-9]/g, "")
      .toUpperCase();
    let code = (letters.slice(0, 3) || "CLB").padEnd(3, "X");
    if (usedCodes.has(code)) {
      const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789";
      for (let i = 0; i < alphabet.length; i += 1) {
        const candidate = `${code.slice(0, 2)}${alphabet[i]}`;
        if (!usedCodes.has(candidate)) {
          code = candidate;
          break;
        }
      }
    }
    usedCodes.add(code);
    return {
      slug: braRsCityClubId(city.name),
      name: city.name,
      shortName: city.name,
      code,
      tier: 1 as const,
      reputation: Math.min(8200, 2800 + Math.round(city.population / 250) - idx * 5),
      regionName: "Rio Grande do Sul",
    };
  });
}
