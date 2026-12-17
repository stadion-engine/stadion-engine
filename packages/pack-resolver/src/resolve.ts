// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  validateDataPack,
  type DataPack,
  type DataPackManifest,
  type DataPackType,
  type ValidationIssue,
} from "@stadion-engine/data";
import { buildPackDag, scopeKeyOf } from "./dag.js";
import { resolvePackLinks } from "./links.js";
import { mergePlayableEntities } from "./merge.js";
import { mergeGeography, type MergedGeography } from "./territories.js";
import type {
  GeneratedScopeRecord,
  ResolvedPacksResult,
  ResolvePacksOptions,
  ResolveProgressEvent,
  ScopePackGenerator,
} from "./types.js";
import { validateMergedCompetitions } from "./validate-cross.js";

/** Browser-safe deterministic FNV-1a 32-bit seed hash. */
export function hashSeed(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Derives a deterministic 32-bit seed for an auto-generated scope module. */
export function deriveScopeSeed(
  saveSeed: number | string,
  scopeType: Exclude<DataPackType, "atlas">,
  scopeCode: string,
): number {
  return hashSeed(`${saveSeed}:scope:${scopeType}:${scopeCode}`);
}

const MAX_JOINED_PACK_NAMES = 3;

function packDisplayName(pack: DataPack): string {
  return pack.manifest.shortName ?? pack.manifest.name;
}

/** Compact label for multi-module worlds — never join hundreds of names. */
function composeResolvedWorldName(orderedPacks: readonly DataPack[]): string {
  if (orderedPacks.length <= MAX_JOINED_PACK_NAMES) {
    return orderedPacks.map(packDisplayName).join(" + ");
  }
  return `Assembled World (${orderedPacks.length} modules)`;
}

/** Deduplicate licenses so the subtitle does not repeat the same string N times. */
function composeResolvedLicense(orderedPacks: readonly DataPack[]): string {
  const unique = [
    ...new Set(
      orderedPacks
        .map((p) => p.manifest.license?.trim())
        .filter((license): license is string => Boolean(license)),
    ),
  ];
  if (unique.length === 0) return "Unknown";
  if (unique.length === 1) return unique[0]!;
  if (unique.length <= 3) return unique.join(" | ");
  return "Multiple licenses";
}

function collectFeederBridges(orderedPacks: readonly DataPack[]) {
  const bridges = orderedPacks.flatMap((p) => p.manifest.feederBridges ?? []);
  return bridges.length > 0 ? bridges : undefined;
}

function buildCompositeManifest(
  orderedPacks: readonly DataPack[],
  merged: ReturnType<typeof mergePlayableEntities>,
): DataPackManifest {
  const feederBridges = collectFeederBridges(orderedPacks);
  if (orderedPacks.length === 1) {
    const single = orderedPacks[0]!;
    return {
      ...single.manifest,
      links: [],
      ...(Object.keys(merged.effectiveRulePrecedence).length > 0
        ? { rulePrecedence: merged.effectiveRulePrecedence }
        : {}),
      ...(feederBridges !== undefined ? { feederBridges } : {}),
    };
  }

  const root = orderedPacks[orderedPacks.length - 1]!;
  const name = composeResolvedWorldName(orderedPacks);
  return {
    schemaVersion: 2,
    id: "resolved-world",
    name,
    shortName: name,
    type: root.manifest.type,
    scope: root.manifest.scope,
    ...(root.manifest.standalone !== undefined ? { standalone: root.manifest.standalone } : {}),
    sport: root.manifest.sport,
    license: composeResolvedLicense(orderedPacks),
    author: "Stadion Engine Resolver",
    ...(Object.keys(merged.effectiveRulePrecedence).length > 0
      ? { rulePrecedence: merged.effectiveRulePrecedence }
      : {}),
    ...(feederBridges !== undefined ? { feederBridges } : {}),
    files: {
      teams: "teams.csv",
      athletes: "athletes.csv",
      competitions: "competitions.json",
    },
    competitionSchemaVersion: 2,
  };
}

function findTerritoryName(geography: MergedGeography, scopeCode: string): string | undefined {
  const needle = scopeCode.trim().toLowerCase();
  const fromTerritory = geography.territories.find(
    (t) => t.id.toLowerCase() === needle || t.code.toLowerCase() === needle,
  );
  if (fromTerritory) return fromTerritory.name;
  const fromCountry = geography.countries.find(
    (c) => c.id.toLowerCase() === needle || c.code.toLowerCase() === needle,
  );
  if (fromCountry) return fromCountry.name;
  const fromRegion = geography.regions.find(
    (r) => r.id.toLowerCase() === needle || r.code.toLowerCase() === needle,
  );
  return fromRegion?.name;
}

function hasMissingLinkedScope(packs: readonly DataPack[]): boolean {
  const existingKeys = new Set(
    packs.map((p) => scopeKeyOf(p.manifest.type, p.manifest.scope.code)),
  );
  const existingCodes = new Set(packs.map((p) => p.manifest.scope.code));
  for (const pack of packs) {
    for (const link of pack.manifest.links ?? []) {
      const targetType: Exclude<DataPackType, "atlas"> = link.targetType ?? "custom";
      const key = scopeKeyOf(targetType, link.targetScope);
      if (!existingKeys.has(key) && (link.targetType || !existingCodes.has(link.targetScope))) {
        return true;
      }
    }
  }
  return false;
}

function autoGenerateMissingScopes(
  initialPacks: readonly DataPack[],
  saveSeed: number | string,
  seasonYear: number,
  geography: MergedGeography,
  scopeGenerator: ScopePackGenerator,
  onProgress: ((event: ResolveProgressEvent) => void) | undefined,
  errors: ValidationIssue[],
  warnings: ValidationIssue[],
  infos: ValidationIssue[],
): {
  packs: DataPack[];
  generatedScopes: GeneratedScopeRecord[];
  generatedScopeKeys: Set<string>;
} {
  const packs = [...initialPacks];
  const generatedScopes: GeneratedScopeRecord[] = [];
  const generatedScopeKeys = new Set<string>();

  const existingKeys = new Set(
    packs.map((p) => scopeKeyOf(p.manifest.type, p.manifest.scope.code)),
  );
  const existingCodes = new Set(packs.map((p) => p.manifest.scope.code));

  const missingRequests = new Map<
    string,
    {
      scopeType: Exclude<DataPackType, "atlas">;
      scopeCode: string;
      parentScopeCode?: string;
      requestedSlots: number;
    }
  >();

  for (const pack of packs) {
    for (const link of pack.manifest.links ?? []) {
      const targetType: Exclude<DataPackType, "atlas"> = link.targetType ?? "custom";
      const key = scopeKeyOf(targetType, link.targetScope);
      if (existingKeys.has(key) || (!link.targetType && existingCodes.has(link.targetScope))) {
        continue;
      }
      // Respect parent fallbackTeams when already sufficient for the requested slots.
      const fbCount = pack.manifest.fallbackTeams?.[link.targetScope]?.length ?? 0;
      if (fbCount >= link.slots) {
        continue;
      }
      const prev = missingRequests.get(key);
      if (prev) {
        prev.requestedSlots = Math.max(prev.requestedSlots, link.slots);
      } else {
        missingRequests.set(key, {
          scopeType: targetType,
          scopeCode: link.targetScope,
          parentScopeCode: pack.manifest.scope.code,
          requestedSlots: link.slots,
        });
      }
    }
  }

  const sortedMissing = [...missingRequests.entries()].sort(([a], [b]) => a.localeCompare(b));
  sortedMissing.forEach(([key, req], index) => {
    onProgress?.({
      phase: "generating_scope",
      scopeType: req.scopeType,
      scopeCode: req.scopeCode,
      current: index + 1,
      total: sortedMissing.length,
    });
    const seed = deriveScopeSeed(saveSeed, req.scopeType, req.scopeCode);
    const territoryName = findTerritoryName(geography, req.scopeCode);
    const generatedPack = scopeGenerator({
      scopeType: req.scopeType,
      scopeCode: req.scopeCode,
      ...(req.parentScopeCode !== undefined ? { parentScopeCode: req.parentScopeCode } : {}),
      ...(territoryName !== undefined ? { territoryName } : {}),
      seed,
      requestedSlots: req.requestedSlots,
      seasonYear,
      detailLevel: "basic",
    });

    const validation = validateDataPack(generatedPack);
    warnings.push(...validation.warnings);
    if (!validation.ok) {
      errors.push(...validation.errors);
      return;
    }

    packs.push(generatedPack);
    existingKeys.add(key);
    existingCodes.add(req.scopeCode);
    generatedScopeKeys.add(
      scopeKeyOf(generatedPack.manifest.type, generatedPack.manifest.scope.code),
    );
    generatedScopes.push({
      scopeType: req.scopeType,
      scopeCode: req.scopeCode,
      ...(req.parentScopeCode !== undefined ? { parentScopeCode: req.parentScopeCode } : {}),
      seed,
      requestedSlots: req.requestedSlots,
      detailLevel: "basic",
    });
    infos.push({
      path: `generated.${req.scopeCode}`,
      code: "GENERATED_FICTIONAL_SCOPE",
      message: `Generated 100% fictional module for scope "${req.scopeCode}" (${req.scopeType})`,
    });
  });

  return { packs, generatedScopes, generatedScopeKeys };
}

/**
 * Multi-pass resolver transforming selected Data Pack modules into one validated,
 * unified universe ready for simulation.
 */
export function resolveDataPacks(
  packs: readonly DataPack[],
  options: ResolvePacksOptions = {},
): ResolvedPacksResult {
  const sourcePackCount = packs.length;
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const infos: ValidationIssue[] = [];

  for (const pack of packs) {
    const check = validateDataPack(pack);
    warnings.push(...check.warnings);
    if (!check.ok) {
      errors.push(...check.errors);
    }
  }

  const atlasPacks = packs.filter(
    (p) => p.manifest.type === "atlas" || p.manifest.playable === false,
  );
  let playablePacks = packs.filter(
    (p) => p.manifest.type !== "atlas" && p.manifest.playable !== false,
  );

  let geography = mergeGeography(packs);
  if (playablePacks.length === 0) {
    errors.push({
      path: "packs",
      code: "NO_PLAYABLE_PACKS",
      message: "Select at least one playable Data Pack module to start a campaign",
    });
  }

  if (errors.length > 0) {
    return {
      ok: false,
      sourcePackCount,
      territories: geography.territories,
      countries: geography.countries,
      regions: geography.regions,
      linkBindings: [],
      generatedScopes: [],
      usedFallbacks: [],
      errors,
      warnings,
      infos,
    };
  }

  let dag = buildPackDag(playablePacks);
  if (dag.errors.length > 0) {
    return {
      ok: false,
      sourcePackCount,
      territories: geography.territories,
      countries: geography.countries,
      regions: geography.regions,
      linkBindings: [],
      generatedScopes: [],
      usedFallbacks: [],
      errors: [...errors, ...dag.errors],
      warnings,
      infos,
    };
  }

  const baseSeed =
    typeof options.saveSeed === "number"
      ? options.saveSeed
      : hashSeed(String(options.saveSeed ?? "stadion-default-seed"));
  const seasonYear = options.seasonYear ?? 2026;

  let generatedScopes: GeneratedScopeRecord[] = [];
  let generatedScopeKeys = new Set<string>();
  if (options.autoGenerateMissing && options.scopeGenerator) {
    const gen = autoGenerateMissingScopes(
      playablePacks,
      options.saveSeed ?? baseSeed,
      seasonYear,
      geography,
      options.scopeGenerator,
      options.onProgress,
      errors,
      warnings,
      infos,
    );
    playablePacks = gen.packs;
    generatedScopes = gen.generatedScopes;
    generatedScopeKeys = gen.generatedScopeKeys;

    if (errors.length > 0) {
      return {
        ok: false,
        sourcePackCount,
        territories: geography.territories,
        countries: geography.countries,
        regions: geography.regions,
        linkBindings: [],
        generatedScopes,
        usedFallbacks: [],
        errors,
        warnings,
        infos,
      };
    }

    if (generatedScopes.length > 0) {
      geography = mergeGeography([...atlasPacks, ...playablePacks]);
      dag = buildPackDag(playablePacks);
      if (dag.errors.length > 0) {
        return {
          ok: false,
          sourcePackCount,
          territories: geography.territories,
          countries: geography.countries,
          regions: geography.regions,
          linkBindings: [],
          generatedScopes,
          usedFallbacks: [],
          errors: [...errors, ...dag.errors],
          warnings,
          infos,
        };
      }
    }
  } else if (
    options.autoGenerateMissing &&
    !options.scopeGenerator &&
    hasMissingLinkedScope(playablePacks)
  ) {
    warnings.push({
      path: "options.scopeGenerator",
      code: "MISSING_SCOPE_GENERATOR",
      message:
        "autoGenerateMissing is enabled but no scopeGenerator was supplied; falling back to fallbackTeams",
    });
  }

  const merged = mergePlayableEntities(dag.orderedPacks);
  infos.push(...merged.infos);

  const linkOutput = resolvePackLinks({
    orderedPacks: dag.orderedPacks,
    childByLinkKey: dag.childByLinkKey,
    generatedScopeKeys,
    merged,
    seasonYear,
    baseSeed,
  });
  errors.push(...linkOutput.errors);
  warnings.push(...linkOutput.warnings);
  infos.push(...linkOutput.infos);

  const mergedCompetitionErrors = validateMergedCompetitions(merged.competitions);
  errors.push(...mergedCompetitionErrors);

  const mergedPack: DataPack = {
    manifest: buildCompositeManifest(dag.orderedPacks, merged),
    teams: merged.teams,
    athletes: merged.athletes,
    competitions: merged.competitions,
    ...(geography.countries.length > 0 ? { countries: geography.countries } : {}),
    ...(geography.territories.length > 0 ? { territories: geography.territories } : {}),
    ...(geography.regions.length > 0 ? { regions: geography.regions } : {}),
    ...(merged.graphics.length > 0 ? { graphics: merged.graphics } : {}),
  };

  return {
    ok: errors.length === 0,
    ...(errors.length === 0 ? { mergedPack } : {}),
    sourcePackCount,
    territories: geography.territories,
    countries: geography.countries,
    regions: geography.regions,
    linkBindings: linkOutput.linkBindings,
    generatedScopes,
    usedFallbacks: linkOutput.usedFallbacks,
    errors,
    warnings,
    infos,
  };
}
