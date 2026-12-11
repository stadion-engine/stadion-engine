// SPDX-License-Identifier: AGPL-3.0-or-later

/** Data Pack schema version shipped with Milestone 5. */
export const DATA_PACK_SCHEMA_VERSION = 1 as const;

export type DataPackSportId = "football" | "basketball" | (string & {});

export const IMPLEMENTED_DATA_PACK_SPORTS = ["football", "basketball"] as const;

export interface DataPackManifestV1 {
  schemaVersion: typeof DATA_PACK_SCHEMA_VERSION;
  id: string;
  name: string;
  sport: DataPackSportId;
  license: string;
  author: string;
  description?: string;
  files: {
    teams: string;
    athletes: string;
    competitions: string;
    /** Optional club branding sidecar (colors / crests / kits). */
    graphics?: string;
  };
}

/** `#RRGGBB` club palette fields (all optional in overrides). */
export interface DataPackGraphicsColors {
  primary?: string;
  secondary?: string;
  accent?: string;
}

/**
 * Club crest / logo asset.
 * - `svg` + `markup`: inline SVG
 * - `image` + `path`: raster file in the pack (resolved to `src` data URL on load)
 * - `image` + `src`: already-resolved URL / data URL
 * - `ref` + `path`: file resolved by extension (`.svg` → svg, `.png`/… → image)
 */
export type DataPackCrestAsset =
  | { kind: "svg"; markup: string }
  | { kind: "image"; path: string; src?: string }
  | { kind: "image"; src: string; path?: string }
  | { kind: "ref"; path: string };

export interface DataPackKitOverride {
  style?: "solid" | "stripes" | "hoops" | "sash";
  shirt?: string;
  shorts?: string;
  socks?: string;
  trim?: string;
  /** Optional full kit SVG override. */
  markup?: string;
}

/** Per-team branding override in `graphics.json`. */
export interface DataPackGraphicsEntry {
  teamId: string;
  colors?: DataPackGraphicsColors;
  crest?: DataPackCrestAsset;
  kits?: {
    home?: DataPackKitOverride;
    away?: DataPackKitOverride;
  };
}

export interface DataPackTeamRow {
  id: string;
  name: string;
  reputation: number;
  balance: number;
  transferBudget: number;
  wageBudget: number;
  strategyId: string;
}

export interface DataPackAthleteRow {
  id: string;
  teamId: string;
  name: string;
  birthDate: string;
  /** Pipe-separated positions, e.g. `mf|fw`. */
  positions: string[];
  currentAbility: number;
  potentialAbility: number;
  wage: number;
  contractExpires: string;
  /** Sport-specific numeric attributes keyed by name. */
  attributes: Record<string, number>;
}

export interface DataPackCompetitionV1 {
  id: string;
  name: string;
  format: "roundRobin" | "knockout";
  legs: 1 | 2;
  teamIds: string[];
  tieBreakers: string[];
  /** Division tier (1 = top). Required on roundRobin when the pack has 2+ leagues. */
  tier?: number;
  /** Clubs promoted into this competition from the lower tier (roundRobin only). */
  promotionSlots?: number;
  /** Clubs relegated from this competition into the lower tier (roundRobin only). */
  relegationSlots?: number;
  /** Optional competition logo/crest asset. */
  logo?: DataPackCrestAsset;
}

export interface DataPackV1 {
  manifest: DataPackManifestV1;
  teams: DataPackTeamRow[];
  athletes: DataPackAthleteRow[];
  competitions: DataPackCompetitionV1[];
  /** Optional; missing file means all clubs use procedural graphics. */
  graphics?: DataPackGraphicsEntry[];
}

export interface ValidationIssue {
  path: string;
  code: string;
  message: string;
}

export type ValidateDataPackResult =
  | { ok: true; pack: DataPackV1; warnings: ValidationIssue[] }
  | { ok: false; errors: ValidationIssue[]; warnings: ValidationIssue[] };
