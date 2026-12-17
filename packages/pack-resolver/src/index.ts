// SPDX-License-Identifier: AGPL-3.0-or-later
export { buildPackDag, scopeKeyOf, type PackDagResult } from "./dag.js";
export { buildFallbackSquad } from "./fallbacks.js";
export { mergeGeography, territoryDisplayName, type MergedGeography } from "./territories.js";
export { deriveScopeSeed, hashSeed, resolveDataPacks } from "./resolve.js";
export type {
  GeneratedScopeRecord,
  LinkBinding,
  ResolvedPacksResult,
  ResolvePacksOptions,
  ResolveProgressEvent,
  ScopePackGenerator,
  ScopePackGeneratorOptions,
} from "./types.js";
