// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  DataPack,
  DataPackCompetition,
  DataPackCountry,
  DataPackRegion,
  DataPackTerritory,
} from "@stadion-engine/data";
import type { ResolvedPacksResult } from "@stadion-engine/pack-resolver";
import type { ClubCrestView } from "../worker/messages";
import type { LobbyClubOption } from "./clubOptions";

export interface WizardDivisionNode {
  id: string;
  name: string;
  shortName?: string;
  code?: string;
  tier?: number;
  pyramidId?: string;
  pyramidLabel?: string;
  isCup?: boolean;
  clubs: LobbyClubOption[];
}

export interface WizardCountryNode {
  id: string;
  name: string;
  fullName?: string;
  shortName?: string;
  code?: string;
  flag?: ClubCrestView;
  divisions: WizardDivisionNode[];
}

export interface WizardTerritoryNode {
  id: string;
  kind: string;
  name: string;
  fullName?: string;
  shortName?: string;
  code?: string;
  flag?: ClubCrestView;
  children: WizardTerritoryNode[];
  divisions: WizardDivisionNode[];
  totalClubCount: number;
}

export interface BuildCampaignHierarchyParams {
  dataPack: DataPack | null;
  clubOptions: readonly LobbyClubOption[];
  fallbackCountryLabel: string;
  fallbackDivisionLabel: string;
  otherClubsDivisionLabel: string;
}

export interface BuildAdaptiveHierarchyParams {
  resolvedPacks?: ResolvedPacksResult | null;
  dataPack?: DataPack | null;
  clubOptions: readonly LobbyClubOption[];
  fallbackTerritoryLabel: string;
  fallbackDivisionLabel: string;
  otherClubsDivisionLabel: string;
}

const CUP_FORMATS = new Set<string>(["pure_knockout", "super_cup", "knockout"]);

function isCupCompetition(comp: DataPackCompetition): boolean {
  return comp.isCup === true || CUP_FORMATS.has(comp.format);
}

/**
 * Club-picker eligibility: league divisions only.
 * Hides continental cups, world club cups, and national cups.
 * Region/local league tables remain when those packs are loaded.
 * Standalone world tournaments keep their main competition as the entry list.
 */
function isLeagueDivisionForClubPicker(comp: DataPackCompetition, pack: DataPack): boolean {
  if (isCupCompetition(comp)) return false;

  const pyramid = comp.pyramidId ?? "";
  if (pyramid.startsWith("continental:")) return false;

  if (pack.manifest.type === "world" && pack.manifest.standalone) {
    return true;
  }

  if (pyramid.startsWith("world:")) return false;
  if (comp.format === "league_cup_hybrid") return false;

  if (
    pyramid.startsWith("country:") ||
    pyramid.startsWith("region:") ||
    pyramid.startsWith("local:")
  ) {
    return true;
  }

  // State championships and tiered leagues without a pyramid prefix.
  if (comp.format === "state_championship") return true;
  return (comp.tier ?? 0) >= 1;
}

function sortClubsByName(clubs: readonly LobbyClubOption[]): LobbyClubOption[] {
  return [...clubs].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { sensitivity: "base" }),
  );
}

function sortDivisions(divisions: readonly WizardDivisionNode[]): WizardDivisionNode[] {
  return [...divisions].sort((a, b) => {
    // Leagues before cups within the same territory.
    const cupDiff = Number(Boolean(a.isCup)) - Number(Boolean(b.isCup));
    if (cupDiff !== 0) return cupDiff;
    const pyrA = a.pyramidId ?? "";
    const pyrB = b.pyramidId ?? "";
    const pyrDiff = pyrA.localeCompare(pyrB, undefined, { sensitivity: "base" });
    if (pyrDiff !== 0) return pyrDiff;
    const tierDiff = (a.tier ?? 999) - (b.tier ?? 999);
    if (tierDiff !== 0) return tierDiff;
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
  });
}

function toFlagView(flag: DataPackCountry["flag"]): ClubCrestView | undefined {
  if (!flag) return undefined;
  if (flag.kind === "svg") return { kind: "svg", markup: flag.markup };
  if (flag.kind === "image") {
    const src = flag.src ?? flag.path;
    if (src) return { kind: "image", src };
  }
  return undefined;
}

interface CountryMeta {
  id: string;
  name: string;
  fullName?: string;
  shortName?: string;
  code?: string;
  flag?: ClubCrestView;
}

function metaFromPackCountry(country: DataPackCountry): CountryMeta {
  const flag = toFlagView(country.flag);
  return {
    id: country.id,
    name: country.name,
    code: country.code,
    ...(country.fullName !== undefined ? { fullName: country.fullName } : {}),
    ...(country.shortName !== undefined ? { shortName: country.shortName } : {}),
    ...(flag !== undefined ? { flag } : {}),
  };
}

function buildCountryResolver(pack: DataPack, fallbackCountryLabel: string) {
  const metas = (pack.countries ?? []).map(metaFromPackCountry);
  const byKey = new Map<string, CountryMeta>();
  const register = (meta: CountryMeta) => {
    byKey.set(meta.id.toLowerCase(), meta);
    if (meta.code) byKey.set(meta.code.toLowerCase(), meta);
    byKey.set(meta.name.toLowerCase(), meta);
    if (meta.shortName) byKey.set(meta.shortName.toLowerCase(), meta);
    if (meta.fullName) byKey.set(meta.fullName.toLowerCase(), meta);
  };
  for (const meta of metas) register(meta);

  const ensureInline = (ref: string): CountryMeta => {
    const hit = byKey.get(ref.toLowerCase());
    if (hit) return hit;
    const slug =
      ref
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "country";
    const created: CountryMeta = {
      id: slug,
      name: ref,
      code:
        ref
          .replace(/[^a-zA-Z0-9]/g, "")
          .slice(0, 3)
          .toUpperCase() || undefined,
    };
    register(created);
    return created;
  };

  const singlePackCountry = metas.length === 1 ? metas[0] : undefined;
  const manifestRef = pack.manifest.countryId?.trim() || pack.manifest.country?.trim();
  const defaultCountry: CountryMeta = manifestRef
    ? ensureInline(manifestRef)
    : (singlePackCountry ?? { id: "default-country", name: fallbackCountryLabel });

  const resolveForCompetition = (comp: DataPackCompetition): CountryMeta => {
    const ref = comp.countryId?.trim() || comp.country?.trim();
    return ref ? ensureInline(ref) : defaultCountry;
  };

  return { defaultCountry, resolveForCompetition };
}

/**
 * Legacy Country -> Division -> Club tree builder (kept for direct single-pack callers).
 */
export function buildCampaignHierarchy({
  dataPack,
  clubOptions,
  fallbackCountryLabel,
  fallbackDivisionLabel,
  otherClubsDivisionLabel,
}: BuildCampaignHierarchyParams): WizardCountryNode[] {
  if (!dataPack) {
    return [
      {
        id: "generated-world",
        name: fallbackCountryLabel,
        divisions: [
          {
            id: "generated-division-1",
            name: fallbackDivisionLabel,
            tier: 1,
            clubs: sortClubsByName(clubOptions),
          },
        ],
      },
    ];
  }

  const clubById = new Map(clubOptions.map((club) => [club.id, club]));
  const nonCup = dataPack.competitions.filter((comp) => !isCupCompetition(comp));
  const primaryLeagues = nonCup.filter((comp) => comp.format !== "state_championship");
  const eligibleDivisions =
    primaryLeagues.length > 0 ? primaryLeagues : nonCup.length > 0 ? nonCup : dataPack.competitions;

  const { defaultCountry, resolveForCompetition } = buildCountryResolver(
    dataPack,
    fallbackCountryLabel,
  );

  const countryBuckets = new Map<string, { meta: CountryMeta; divisions: WizardDivisionNode[] }>();
  const ensureBucket = (meta: CountryMeta) => {
    let bucket = countryBuckets.get(meta.id);
    if (!bucket) {
      bucket = { meta, divisions: [] };
      countryBuckets.set(meta.id, bucket);
    }
    return bucket;
  };

  const assignedClubIds = new Set<string>();

  for (const comp of eligibleDivisions) {
    const meta = resolveForCompetition(comp);
    const seenInDivision = new Set<string>();
    const clubs: LobbyClubOption[] = [];

    for (const teamId of comp.teamIds) {
      if (seenInDivision.has(teamId)) continue;
      const club = clubById.get(teamId);
      if (!club) continue;
      seenInDivision.add(teamId);
      assignedClubIds.add(teamId);
      clubs.push(club);
    }

    if (clubs.length === 0) continue;

    ensureBucket(meta).divisions.push({
      id: comp.id,
      name: comp.name,
      ...(comp.shortName !== undefined ? { shortName: comp.shortName } : {}),
      ...(comp.code !== undefined ? { code: comp.code } : {}),
      ...(comp.tier !== undefined ? { tier: comp.tier } : {}),
      clubs: sortClubsByName(clubs),
    });
  }

  const unassignedClubs = sortClubsByName(
    clubOptions.filter((club) => !assignedClubIds.has(club.id)),
  );
  if (unassignedClubs.length > 0) {
    ensureBucket(defaultCountry).divisions.push({
      id: "other-clubs",
      name: otherClubsDivisionLabel,
      clubs: unassignedClubs,
    });
  }

  return [...countryBuckets.values()]
    .sort((a, b) =>
      (a.meta.shortName ?? a.meta.name).localeCompare(b.meta.shortName ?? b.meta.name, undefined, {
        sensitivity: "base",
      }),
    )
    .map(({ meta, divisions }) => ({
      ...meta,
      divisions: sortDivisions(divisions),
    }));
}

interface InternalTerritoryRecord {
  id: string;
  parentId?: string;
  kind: string;
  name: string;
  fullName?: string;
  shortName?: string;
  code?: string;
  flag?: ClubCrestView;
}

function collectUnifiedTerritories(
  pack: DataPack,
  resolvedPacks: ResolvedPacksResult | null | undefined,
): InternalTerritoryRecord[] {
  const map = new Map<string, InternalTerritoryRecord>();
  const register = (record: InternalTerritoryRecord) => {
    const prev = map.get(record.id);
    map.set(record.id, {
      ...prev,
      ...record,
      ...(record.parentId !== undefined ? { parentId: record.parentId } : {}),
      ...(record.flag !== undefined ? { flag: record.flag } : {}),
    });
  };

  const countries: readonly DataPackCountry[] = [
    ...(resolvedPacks?.countries ?? []),
    ...(pack.countries ?? []),
  ];
  for (const c of countries) {
    const flag = toFlagView(c.flag);
    register({
      id: c.id,
      kind: "country",
      name: c.name,
      code: c.code,
      ...(c.fullName !== undefined ? { fullName: c.fullName } : {}),
      ...(c.shortName !== undefined ? { shortName: c.shortName } : {}),
      ...(flag !== undefined ? { flag } : {}),
    });
  }

  const regions: readonly DataPackRegion[] = [
    ...(resolvedPacks?.regions ?? []),
    ...(pack.regions ?? []),
  ];
  for (const r of regions) {
    const flag = toFlagView(r.flag);
    register({
      id: r.id,
      parentId: r.countryId,
      kind: "region",
      name: r.name,
      code: r.code,
      ...(r.shortName !== undefined ? { shortName: r.shortName } : {}),
      ...(flag !== undefined ? { flag } : {}),
    });
  }

  const territories: readonly DataPackTerritory[] = [
    ...(resolvedPacks?.territories ?? []),
    ...(pack.territories ?? []),
  ];
  for (const t of territories) {
    const flag = toFlagView(t.flag);
    register({
      id: t.id,
      kind: t.kind,
      name: t.name,
      code: t.code,
      ...(t.parentId !== undefined ? { parentId: t.parentId } : {}),
      ...(t.fullName !== undefined ? { fullName: t.fullName } : {}),
      ...(t.shortName !== undefined ? { shortName: t.shortName } : {}),
      ...(flag !== undefined ? { flag } : {}),
    });
  }

  return [...map.values()];
}

/** Prefer readable names; never promote a scope/ISO/UF code over a real place name. */
export function territoryDisplayName(territory: {
  name: string;
  shortName?: string;
  code?: string;
}): string {
  const name = territory.name.trim();
  const short = territory.shortName?.trim();
  if (!short) return name;

  const code = territory.code?.trim().toUpperCase();
  const shortUpper = short.toUpperCase();

  // "BRA" / "RS" / trailing segment of "BRA-RS" are codes, not labels.
  if (code && shortUpper === code) return name;
  if (code && (code.endsWith(`-${shortUpper}`) || code.startsWith(`${shortUpper}-`))) {
    return name;
  }
  // Compact admin codes (UF, RF1, ISO) — uppercase only so "Sul"/"Norte" stay short labels.
  if (/^[A-Z0-9]{1,4}$/.test(short) && name.length > short.length) return name;

  return short;
}

function formatPyramidLabel(
  _comp: DataPackCompetition,
  territory: InternalTerritoryRecord,
): string {
  return territoryDisplayName(territory);
}

/**
 * Builds an arbitrary-depth Territory -> ... -> Division -> Club tree for the
 * v0.9 adaptive campaign setup wizard, preserving regional/local pyramids and
 * automatically collapsing empty intermediate levels.
 */
/**
 * Leaf territories with a single competition: Miller can skip their column and
 * show clubs immediately after the parent selection (e.g. Regional Norte/Sul).
 */
export function isSingleDivisionLeaf(territory: WizardTerritoryNode): boolean {
  return territory.children.length === 0 && territory.divisions.length === 1;
}

export function buildAdaptiveCampaignHierarchy({
  resolvedPacks,
  dataPack,
  clubOptions,
  fallbackTerritoryLabel,
  fallbackDivisionLabel,
  otherClubsDivisionLabel,
}: BuildAdaptiveHierarchyParams): WizardTerritoryNode[] {
  const pack = resolvedPacks?.mergedPack ?? dataPack ?? null;

  if (!pack) {
    return [
      {
        id: "generated-world",
        kind: "world",
        name: fallbackTerritoryLabel,
        children: [],
        divisions: [
          {
            id: "generated-division-1",
            name: fallbackDivisionLabel,
            tier: 1,
            clubs: sortClubsByName(clubOptions),
          },
        ],
        totalClubCount: clubOptions.length,
      },
    ];
  }

  const records = collectUnifiedTerritories(pack, resolvedPacks);
  const byId = new Map<string, InternalTerritoryRecord>();
  const byKey = new Map<string, InternalTerritoryRecord>();

  const registerKeys = (rec: InternalTerritoryRecord) => {
    byId.set(rec.id, rec);
    byKey.set(rec.id.toLowerCase(), rec);
    if (rec.code) byKey.set(rec.code.toLowerCase(), rec);
    byKey.set(rec.name.toLowerCase(), rec);
    if (rec.shortName) byKey.set(rec.shortName.toLowerCase(), rec);
    if (rec.fullName) byKey.set(rec.fullName.toLowerCase(), rec);
  };
  for (const rec of records) registerKeys(rec);

  // Single-module packs often omit countries/territories; use the manifest name
  // so the picker shows "Afeganistão" instead of bare "AFG".
  if (pack.manifest.id !== "resolved-world") {
    const scope = pack.manifest.scope;
    const manifestTerritoryId = scope?.territoryId ?? scope?.code ?? pack.manifest.code;
    if (manifestTerritoryId) {
      const existing = byKey.get(manifestTerritoryId.toLowerCase());
      if (!existing || existing.name === existing.code) {
        registerKeys({
          id: manifestTerritoryId,
          kind:
            pack.manifest.type === "continental" ? "continent" : (pack.manifest.type ?? "country"),
          name: pack.manifest.name,
          ...(pack.manifest.shortName !== undefined ? { shortName: pack.manifest.shortName } : {}),
          code: pack.manifest.code ?? scope?.code ?? manifestTerritoryId,
          ...(existing?.parentId !== undefined ? { parentId: existing.parentId } : {}),
          ...(existing?.flag !== undefined ? { flag: existing.flag } : {}),
          ...(existing?.fullName !== undefined ? { fullName: existing.fullName } : {}),
        });
      }
    }
  }

  const ensureRecord = (ref: string, defaultKind = "country"): InternalTerritoryRecord => {
    const hit = byKey.get(ref.toLowerCase());
    if (hit) return hit;
    const slug =
      ref
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "") || "territory";
    const created: InternalTerritoryRecord = {
      id: slug,
      kind: defaultKind,
      name: ref,
      code:
        ref
          .replace(/[^a-zA-Z0-9]/g, "")
          .slice(0, 4)
          .toUpperCase() || undefined,
    };
    registerKeys(created);
    return created;
  };

  /** Keep region/local nodes under their country (or region) so they never float as roots. */
  const ensureParentLink = (
    child: InternalTerritoryRecord,
    parentRef: string | undefined,
    parentKind: string,
  ) => {
    if (!parentRef || !parentRef.trim() || parentRef === child.id) return;
    if (child.parentId) {
      const existingParent = byId.get(child.parentId) ?? byKey.get(child.parentId.toLowerCase());
      if (existingParent) return;
    }
    const parent = ensureRecord(parentRef.trim(), parentKind);
    if (parent.id === child.id) return;
    child.parentId = parent.id;
    byId.set(child.id, child);
  };

  const singleRecord = records.length === 1 ? records[0] : undefined;
  const manifestScopeRef =
    pack.manifest.scope?.territoryId ??
    pack.manifest.scope?.regionCode ??
    pack.manifest.scope?.countryCode ??
    pack.manifest.scope?.code ??
    pack.manifest.countryId ??
    pack.manifest.country;
  const defaultTerritory: InternalTerritoryRecord = manifestScopeRef
    ? ensureRecord(manifestScopeRef, pack.manifest.type === "atlas" ? "world" : pack.manifest.type)
    : (singleRecord ??
      (pack.manifest.type === "world" && pack.manifest.standalone
        ? {
            id: pack.manifest.scope?.code || pack.manifest.id,
            kind: "world",
            name: pack.manifest.shortName ?? pack.manifest.name,
            code: pack.manifest.code ?? pack.manifest.scope?.code,
          }
        : {
            id: "default-territory",
            kind: pack.manifest.type ?? "country",
            name: fallbackTerritoryLabel,
          }));
  registerKeys(defaultTerritory);

  const resolveTerritoryForComp = (comp: DataPackCompetition): InternalTerritoryRecord => {
    const directRefs = [comp.territoryId, comp.regionId, comp.countryId, comp.country];
    for (const ref of directRefs) {
      if (ref && ref.trim()) {
        return ensureRecord(ref.trim());
      }
    }
    if (comp.pyramidId) {
      const idx = comp.pyramidId.indexOf(":");
      const scopePart = idx >= 0 ? comp.pyramidId.slice(idx + 1) : comp.pyramidId;
      if (scopePart) {
        const hit = byKey.get(scopePart.toLowerCase());
        if (hit) return hit;
      }
    }
    return defaultTerritory;
  };

  const clubById = new Map(clubOptions.map((club) => [club.id, club]));
  // Club selection lists league divisions only (no continental/national cups).
  const eligible = pack.competitions.filter((comp) => isLeagueDivisionForClubPicker(comp, pack));

  const divisionsByTerritoryId = new Map<string, WizardDivisionNode[]>();
  const assignedClubIds = new Set<string>();

  for (const comp of eligible) {
    const territory = resolveTerritoryForComp(comp);
    // National comps stay on the country; regional/local comps nest under country → region.
    if (
      comp.territoryId &&
      comp.regionId &&
      territory.id === comp.territoryId &&
      comp.territoryId !== comp.regionId
    ) {
      ensureParentLink(territory, comp.regionId, "region");
      const region = byId.get(comp.regionId) ?? byKey.get(comp.regionId.toLowerCase());
      if (region) ensureParentLink(region, comp.countryId, "country");
    } else if (comp.regionId && territory.id === comp.regionId) {
      ensureParentLink(territory, comp.countryId, "country");
    }

    const seen = new Set<string>();
    const clubs: LobbyClubOption[] = [];

    for (const teamId of comp.teamIds) {
      if (seen.has(teamId)) continue;
      const club = clubById.get(teamId);
      if (!club) continue;
      seen.add(teamId);
      assignedClubIds.add(teamId);
      clubs.push(club);
    }
    if (clubs.length === 0) continue;

    const list = divisionsByTerritoryId.get(territory.id) ?? [];
    if (list.some((d) => d.id === comp.id || d.name === comp.name)) {
      // Guard against duplicate league/cup rows for the same territory.
      continue;
    }
    list.push({
      id: comp.id,
      name: comp.name,
      ...(comp.shortName !== undefined ? { shortName: comp.shortName } : {}),
      ...(comp.code !== undefined ? { code: comp.code } : {}),
      ...(comp.tier !== undefined ? { tier: comp.tier } : {}),
      ...(comp.pyramidId !== undefined ? { pyramidId: comp.pyramidId } : {}),
      pyramidLabel: formatPyramidLabel(comp, territory),
      isCup: isCupCompetition(comp),
      clubs: sortClubsByName(clubs),
    });
    divisionsByTerritoryId.set(territory.id, list);
  }

  // Only use the "other clubs" bucket when the pack has no national divisions
  // at all (e.g. thin procedural packs). Never dump cup/continental leftovers
  // into the club picker alongside real league tables.
  const unassigned = sortClubsByName(clubOptions.filter((club) => !assignedClubIds.has(club.id)));
  if (unassigned.length > 0 && eligible.length === 0) {
    const list = divisionsByTerritoryId.get(defaultTerritory.id) ?? [];
    list.push({
      id: "other-clubs",
      name: otherClubsDivisionLabel,
      pyramidId: "__other__",
      clubs: unassigned,
    });
    divisionsByTerritoryId.set(defaultTerritory.id, list);
  }

  // Build parent -> children map among all known territory records
  const childrenByParentId = new Map<string, InternalTerritoryRecord[]>();
  const rootRecords: InternalTerritoryRecord[] = [];
  for (const rec of byId.values()) {
    const parent =
      rec.parentId && rec.parentId !== rec.id
        ? (byId.get(rec.parentId) ?? byKey.get(rec.parentId.toLowerCase()))
        : undefined;
    if (parent && parent.id !== rec.id) {
      const list = childrenByParentId.get(parent.id) ?? [];
      list.push(rec);
      childrenByParentId.set(parent.id, list);
    } else {
      rootRecords.push(rec);
    }
  }

  const collectClubIds = (node: WizardTerritoryNode, acc: Set<string>) => {
    for (const div of node.divisions) {
      for (const club of div.clubs) acc.add(club.id);
    }
    for (const child of node.children) {
      collectClubIds(child, acc);
    }
  };

  const visiting = new Set<string>();
  const buildNode = (rec: InternalTerritoryRecord): WizardTerritoryNode | null => {
    if (visiting.has(rec.id)) return null;
    visiting.add(rec.id);

    const rawChildren = (childrenByParentId.get(rec.id) ?? [])
      .map(buildNode)
      .filter((n): n is WizardTerritoryNode => n !== null)
      .sort((a, b) =>
        territoryDisplayName(a).localeCompare(territoryDisplayName(b), undefined, {
          sensitivity: "base",
        }),
      );

    const divisions = sortDivisions(divisionsByTerritoryId.get(rec.id) ?? []);
    visiting.delete(rec.id);

    // Keep every pyramid level that has competitions or deeper structure:
    // World → Continent → Country → Region → Local.
    if (divisions.length === 0 && rawChildren.length === 0) {
      return null;
    }

    // Same Miller pattern as country: own divisions on top, child territories below
    // (RS: Regional A/B/C then Norte/Sul; Norte: league then Leste/Oeste).
    const node: WizardTerritoryNode = {
      id: rec.id,
      kind: rec.kind,
      name: rec.name,
      ...(rec.fullName !== undefined ? { fullName: rec.fullName } : {}),
      ...(rec.shortName !== undefined ? { shortName: rec.shortName } : {}),
      ...(rec.code !== undefined ? { code: rec.code } : {}),
      ...(rec.flag !== undefined ? { flag: rec.flag } : {}),
      children: rawChildren,
      divisions,
      totalClubCount: 0,
    };

    const uniqueClubs = new Set<string>();
    collectClubIds(node, uniqueClubs);
    node.totalClubCount = uniqueClubs.size;
    return node;
  };

  let roots = rootRecords.map(buildNode).filter((n): n is WizardTerritoryNode => n !== null);

  // Prefer a single WORLD root when present among peers.
  const worldRoot = roots.find((r) => r.kind === "world" || r.id === "WORLD");
  if (worldRoot) {
    const others = roots.filter((r) => r !== worldRoot);
    if (others.length > 0) {
      worldRoot.children = [...worldRoot.children, ...others].sort((a, b) =>
        territoryDisplayName(a).localeCompare(territoryDisplayName(b), undefined, {
          sensitivity: "base",
        }),
      );
      const uniqueClubs = new Set<string>();
      collectClubIds(worldRoot, uniqueClubs);
      worldRoot.totalClubCount = uniqueClubs.size;
    }
    roots = [worldRoot];
  }

  // Re-home only *floating* region/local roots under their country.
  // Never steal locals already nested under a state/region (e.g. RS → RF1).
  const indexCountries = (nodes: WizardTerritoryNode[], into: Map<string, WizardTerritoryNode>) => {
    for (const node of nodes) {
      if (node.kind === "country") into.set(node.id, node);
      indexCountries(node.children, into);
    }
  };
  const countriesById = new Map<string, WizardTerritoryNode>();
  indexCountries(roots, countriesById);

  const rehomeOrphans = (
    nodes: WizardTerritoryNode[],
    parentKind?: string,
  ): WizardTerritoryNode[] => {
    const kept: WizardTerritoryNode[] = [];
    const parentIsStructural =
      parentKind === undefined || parentKind === "world" || parentKind === "continent";
    for (const node of nodes) {
      node.children = rehomeOrphans(node.children, node.kind);
      if (parentIsStructural && (node.kind === "region" || node.kind === "local")) {
        const countryId =
          (node.id.includes("-") ? node.id.slice(0, node.id.indexOf("-")) : undefined) ??
          node.code?.split("-")[0];
        const country = countryId ? countriesById.get(countryId) : undefined;
        if (country && !country.children.some((c) => c.id === node.id)) {
          country.children = [...country.children, node].sort((a, b) =>
            territoryDisplayName(a).localeCompare(territoryDisplayName(b), undefined, {
              sensitivity: "base",
            }),
          );
          const uniqueClubs = new Set<string>();
          collectClubIds(country, uniqueClubs);
          country.totalClubCount = uniqueClubs.size;
          continue;
        }
      }
      kept.push(node);
    }
    return kept;
  };
  roots = rehomeOrphans(roots);

  return roots.sort((a, b) =>
    territoryDisplayName(a).localeCompare(territoryDisplayName(b), undefined, {
      sensitivity: "base",
    }),
  );
}
