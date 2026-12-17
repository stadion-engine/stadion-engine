// SPDX-License-Identifier: AGPL-3.0-or-later

/** Official geographic default-world content license (toponyms, not club trademarks). */
export const DEFAULT_WORLD_LICENSE = "CC-BY-SA-4.0";

export const DEFAULT_WORLD_AUTHOR = "Stadion Engine";

export const DEFAULT_WORLD_VERSION = "1.0.0";

/** Virtual path prefix used by the desktop to identify built-in packs. */
export const BUILTIN_PATH_PREFIX = "builtin:default-world/";

export function builtinPathFor(packId: string): string {
  return `${BUILTIN_PATH_PREFIX}${packId}`;
}

export function isBuiltinDefaultWorldPath(path: string): boolean {
  return path.startsWith(BUILTIN_PATH_PREFIX);
}

export function packIdFromBuiltinPath(path: string): string | null {
  if (!isBuiltinDefaultWorldPath(path)) return null;
  const id = path.slice(BUILTIN_PATH_PREFIX.length).trim();
  return id.length > 0 ? id : null;
}

export const ATLAS_PACK_ID = "default-world-atlas";
export const WORLD_PACK_ID = "default-world-clubs-cup";

export function countryPackId(code: string): string {
  return `default-country-${code.toLowerCase()}`;
}

export function continentalPackId(continent: string): string {
  return `default-continental-${continent.toLowerCase()}`;
}

export function regionPackId(countryCode: string, regionCode: string): string {
  return `default-region-${countryCode.toLowerCase()}-${regionCode.toLowerCase()}`;
}

export function localPackId(countryCode: string, regionCode: string, localCode: string): string {
  return `default-local-${countryCode.toLowerCase()}-${regionCode.toLowerCase()}-${localCode.toLowerCase()}`;
}

export const TIE_BREAKERS = [
  "points",
  "scoreDifference",
  "scoreFor",
  "headToHead",
  "participantName",
] as const;

export const STRATEGY_POOL = ["balanced", "attacking", "defensive", "counter"] as const;
