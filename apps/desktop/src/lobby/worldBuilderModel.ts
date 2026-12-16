// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPackType } from "@stadion-engine/data";
import type { UserDataPackEntry } from "../userData/listDataPacks";

export interface WorldBuilderTreeNode {
  entry: UserDataPackEntry;
  children: WorldBuilderTreeNode[];
  depth: number;
}

export interface WorldPackTree {
  atlas: UserDataPackEntry[];
  playableRoots: WorldBuilderTreeNode[];
  incompatible: UserDataPackEntry[];
}

export interface LinkCompletenessSummary {
  packPath: string;
  packName: string;
  totalTargets: number;
  loadedTargets: number;
  missingScopes: string[];
  fallbackCoveredScopes: string[];
  uncoveredScopes: string[];
}

export interface WorldPreviewValidation {
  canProceed: boolean;
  hasPlayableSelection: boolean;
  duplicateScopeConflicts: { scopeKey: string; packNames: string[] }[];
  cyclePackNames: string[];
  completeness: LinkCompletenessSummary[];
  uncoveredMissingScopes: { parentName: string; targetScope: string }[];
  restrictiveLicenses: { packName: string; license: string }[];
}

const TYPE_RANK: Record<DataPackType, number> = {
  atlas: 0,
  world: 1,
  continental: 2,
  country: 3,
  region: 4,
  local: 5,
  custom: 6,
};

const PERMISSIVE_LICENSE_PATTERN =
  /^(mit|cc0|cc-by|apache|bsd|isc|agpl|gpl|lgpl|mpl|unlicense|public domain|procedural)/i;

/** Returns true for non-open / community IP licenses that warrant an attribution notice. */
export function isRestrictiveLicense(license: string | null): boolean {
  if (!license) return false;
  return !PERMISSIVE_LICENSE_PATTERN.test(license.trim());
}

function compareEntries(a: UserDataPackEntry, b: UserDataPackEntry): number {
  const rankA = a.type ? TYPE_RANK[a.type] : 99;
  const rankB = b.type ? TYPE_RANK[b.type] : 99;
  if (rankA !== rankB) return rankA - rankB;
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

function scopeKey(type: DataPackType, code: string): string {
  return `${type}:${code}`;
}

/**
 * Organizes discovered packs into atlas layers, an arbitrary-depth recursive tree
 * of playable modules (`parentScope` + `links`), and incompatible packs missing v0.9 metadata.
 */
export function buildWorldPackTree(entries: readonly UserDataPackEntry[]): WorldPackTree {
  const incompatible: UserDataPackEntry[] = [];
  const atlas: UserDataPackEntry[] = [];
  const playable: UserDataPackEntry[] = [];

  for (const entry of entries) {
    if (!entry.validManifest || !entry.type || !entry.scope) {
      incompatible.push(entry);
      continue;
    }
    if (entry.type === "atlas" || !entry.playable) {
      atlas.push(entry);
      continue;
    }
    playable.push(entry);
  }

  atlas.sort(compareEntries);
  incompatible.sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
  const sortedPlayable = [...playable].sort(compareEntries);

  const byScopeKey = new Map<string, UserDataPackEntry>();
  const byScopeCode = new Map<string, UserDataPackEntry[]>();
  for (const entry of sortedPlayable) {
    if (!entry.type || !entry.scope) continue;
    const k = scopeKey(entry.type, entry.scope.code);
    if (!byScopeKey.has(k)) byScopeKey.set(k, entry);
    const list = byScopeCode.get(entry.scope.code) ?? [];
    list.push(entry);
    byScopeCode.set(entry.scope.code, list);
  }

  // Reverse lookup: child scope -> first parent that declares a link targeting it
  const linkingParentByScopeKey = new Map<string, UserDataPackEntry>();
  const linkingParentByScopeCode = new Map<string, UserDataPackEntry>();
  for (const parent of sortedPlayable) {
    for (const link of parent.links) {
      if (link.targetType) {
        const lk = scopeKey(link.targetType, link.targetScope);
        if (!linkingParentByScopeKey.has(lk)) linkingParentByScopeKey.set(lk, parent);
      } else if (!linkingParentByScopeCode.has(link.targetScope)) {
        linkingParentByScopeCode.set(link.targetScope, parent);
      }
    }
  }

  const childrenByParentPath = new Map<string, UserDataPackEntry[]>();
  const roots: UserDataPackEntry[] = [];

  const createsCycle = (candidateParent: UserDataPackEntry, childPath: string): boolean => {
    const visited = new Set<string>([childPath]);
    let cursor: UserDataPackEntry | undefined = candidateParent;
    while (cursor) {
      if (visited.has(cursor.path)) return true;
      visited.add(cursor.path);
      cursor = parentPathFor(cursor);
    }
    return false;
  };

  function parentPathFor(entry: UserDataPackEntry): UserDataPackEntry | undefined {
    if (!entry.type || !entry.scope) return undefined;
    if (entry.scope.parentScope) {
      const candidates = byScopeCode.get(entry.scope.parentScope) ?? [];
      const match = candidates.find((c) => c.path !== entry.path) ?? undefined;
      if (match) return match;
    }
    const ek = scopeKey(entry.type, entry.scope.code);
    const viaKey = linkingParentByScopeKey.get(ek);
    if (viaKey && viaKey.path !== entry.path) return viaKey;
    const viaCode = linkingParentByScopeCode.get(entry.scope.code);
    if (viaCode && viaCode.path !== entry.path) return viaCode;
    return undefined;
  }

  const assignedParent = new Map<string, string>();
  for (const entry of sortedPlayable) {
    const parent = parentPathFor(entry);
    if (parent && !createsCycle(parent, entry.path)) {
      assignedParent.set(entry.path, parent.path);
      const list = childrenByParentPath.get(parent.path) ?? [];
      list.push(entry);
      childrenByParentPath.set(parent.path, list);
    } else {
      roots.push(entry);
    }
  }

  const builtPaths = new Set<string>();
  const buildNode = (entry: UserDataPackEntry, depth: number): WorldBuilderTreeNode => {
    builtPaths.add(entry.path);
    const childEntries = (childrenByParentPath.get(entry.path) ?? []).sort(compareEntries);
    const children: WorldBuilderTreeNode[] = [];
    for (const child of childEntries) {
      if (builtPaths.has(child.path)) continue;
      children.push(buildNode(child, depth + 1));
    }
    return { entry, children, depth };
  };

  const playableRoots = roots.sort(compareEntries).map((root) => buildNode(root, 0));

  return { atlas, playableRoots, incompatible };
}

/** Depth-first list of pack paths in a subtree (node first, then descendants). */
export function collectSubtreePaths(node: WorldBuilderTreeNode): string[] {
  const paths = [node.entry.path];
  for (const child of node.children) {
    paths.push(...collectSubtreePaths(child));
  }
  return paths;
}

/** Valid v0.9 entries filtered by pack type. */
export function entriesOfType(
  entries: readonly UserDataPackEntry[],
  type: DataPackType,
): UserDataPackEntry[] {
  return entries.filter((e) => e.validManifest && e.type === type && e.scope).sort(compareEntries);
}

/** Region/local packs whose scope sits under a country code (parentScope or countryCode). */
export function entriesUnderCountry(
  entries: readonly UserDataPackEntry[],
  countryCode: string,
  types: readonly DataPackType[] = ["region", "local"],
): UserDataPackEntry[] {
  const typeSet = new Set(types);
  return entries
    .filter((e) => {
      if (!e.validManifest || !e.type || !e.scope || !typeSet.has(e.type)) return false;
      return e.scope.countryCode === countryCode || e.scope.parentScope === countryCode;
    })
    .sort(compareEntries);
}

/** Local packs under a region scope code (e.g. BRA-RIOG). */
export function entriesUnderRegion(
  entries: readonly UserDataPackEntry[],
  regionScope: string,
): UserDataPackEntry[] {
  return entries
    .filter((e) => {
      if (!e.validManifest || e.type !== "local" || !e.scope) return false;
      return e.scope.parentScope === regionScope || e.scope.regionCode === regionScope;
    })
    .sort(compareEntries);
}

/**
 * Toggle inclusion of `target` and optional related paths into a selection set.
 * When turning off, also drops `relatedWhenOff` (e.g. country → its regions).
 */
export function withPackToggle(
  selected: ReadonlySet<string>,
  targetPaths: readonly string[],
  relatedWhenOff: readonly string[] = [],
): Set<string> {
  const next = new Set(selected);
  const allOn = targetPaths.length > 0 && targetPaths.every((p) => next.has(p));
  if (allOn) {
    for (const p of targetPaths) next.delete(p);
    for (const p of relatedWhenOff) next.delete(p);
  } else {
    for (const p of targetPaths) next.add(p);
  }
  return next;
}

export type SubtreeSelectionState = "none" | "partial" | "all";

/** Selection state of a node relative to `selectedPaths` (for cascading checkboxes). */
export function subtreeSelectionState(
  node: WorldBuilderTreeNode,
  selectedPaths: ReadonlySet<string>,
): SubtreeSelectionState {
  const paths = collectSubtreePaths(node);
  let selectedCount = 0;
  for (const path of paths) {
    if (selectedPaths.has(path)) selectedCount += 1;
  }
  if (selectedCount === 0) return "none";
  if (selectedCount === paths.length) return "all";
  return "partial";
}

/**
 * Real-time client-side DAG & link preview validation for World Builder selection.
 */
export function evaluateWorldSelection(
  allEntries: readonly UserDataPackEntry[],
  selectedPaths: ReadonlySet<string>,
  autoGenerateMissing: boolean,
): WorldPreviewValidation {
  const selectedAll = allEntries.filter((e) => selectedPaths.has(e.path) && e.validManifest);
  const selectedPlayable = selectedAll.filter((e) => e.type !== "atlas" && e.playable);

  const restrictiveLicenses: { packName: string; license: string }[] = [];
  for (const entry of selectedAll) {
    if (entry.license && isRestrictiveLicense(entry.license)) {
      restrictiveLicenses.push({ packName: entry.name, license: entry.license });
    }
  }

  if (selectedPlayable.length === 0) {
    return {
      canProceed: true,
      hasPlayableSelection: false,
      duplicateScopeConflicts: [],
      cyclePackNames: [],
      completeness: [],
      uncoveredMissingScopes: [],
      restrictiveLicenses,
    };
  }

  // 1. Duplicate scope conflicts
  const scopeGroups = new Map<string, UserDataPackEntry[]>();
  const byScopeKey = new Map<string, UserDataPackEntry>();
  const byScopeCode = new Map<string, UserDataPackEntry[]>();
  for (const entry of selectedPlayable) {
    if (!entry.type || !entry.scope) continue;
    const key = scopeKey(entry.type, entry.scope.code);
    const list = scopeGroups.get(key) ?? [];
    list.push(entry);
    scopeGroups.set(key, list);
    if (!byScopeKey.has(key)) byScopeKey.set(key, entry);
    const byCode = byScopeCode.get(entry.scope.code) ?? [];
    byCode.push(entry);
    byScopeCode.set(entry.scope.code, byCode);
  }

  const duplicateScopeConflicts: { scopeKey: string; packNames: string[] }[] = [];
  for (const [key, list] of scopeGroups) {
    if (list.length > 1) {
      duplicateScopeConflicts.push({
        scopeKey: key,
        packNames: list.map((p) => p.name),
      });
    }
  }

  // 2. Kahn cycle detection among selected playable packs
  const parentsOf = new Map<string, Set<string>>();
  const inDegree = new Map<string, number>();
  for (const entry of selectedPlayable) {
    parentsOf.set(entry.path, new Set());
    inDegree.set(entry.path, 0);
  }

  for (const parent of selectedPlayable) {
    for (const link of parent.links) {
      const child = link.targetType
        ? byScopeKey.get(scopeKey(link.targetType, link.targetScope))
        : (byScopeCode.get(link.targetScope)?.[0] ?? undefined);
      if (!child || child.path === parent.path) continue;
      const edges = parentsOf.get(child.path)!;
      if (!edges.has(parent.path)) {
        edges.add(parent.path);
        inDegree.set(parent.path, (inDegree.get(parent.path) ?? 0) + 1);
      }
    }
  }

  const ready = selectedPlayable
    .filter((p) => (inDegree.get(p.path) ?? 0) === 0)
    .map((p) => p.path);
  const visited = new Set<string>();
  while (ready.length > 0) {
    const current = ready.shift()!;
    visited.add(current);
    for (const parentPath of parentsOf.get(current) ?? []) {
      const next = (inDegree.get(parentPath) ?? 0) - 1;
      inDegree.set(parentPath, next);
      if (next === 0) ready.push(parentPath);
    }
  }
  const cyclePackNames = selectedPlayable.filter((p) => !visited.has(p.path)).map((p) => p.name);

  // 3. Link completeness & fallback coverage
  const completeness: LinkCompletenessSummary[] = [];
  const uncoveredMissingScopes: { parentName: string; targetScope: string }[] = [];

  for (const pack of selectedPlayable) {
    if (pack.links.length === 0) continue;
    const seenTargets = new Set<string>();
    const missingScopes: string[] = [];
    const fallbackCoveredScopes: string[] = [];
    const uncoveredScopes: string[] = [];
    const fallbackSet = new Set(pack.fallbackScopes);
    let totalTargets = 0;
    let loadedTargets = 0;

    for (const link of pack.links) {
      const targetKey = `${link.targetType ?? "*"}:${link.targetScope}`;
      if (seenTargets.has(targetKey)) continue;
      seenTargets.add(targetKey);
      totalTargets += 1;

      const isLoaded = link.targetType
        ? byScopeKey.has(scopeKey(link.targetType, link.targetScope))
        : byScopeCode.has(link.targetScope);

      if (isLoaded) {
        loadedTargets += 1;
      } else {
        missingScopes.push(link.targetScope);
        if (fallbackSet.has(link.targetScope)) {
          fallbackCoveredScopes.push(link.targetScope);
        } else {
          uncoveredScopes.push(link.targetScope);
          uncoveredMissingScopes.push({
            parentName: pack.name,
            targetScope: link.targetScope,
          });
        }
      }
    }

    completeness.push({
      packPath: pack.path,
      packName: pack.name,
      totalTargets,
      loadedTargets,
      missingScopes,
      fallbackCoveredScopes,
      uncoveredScopes,
    });
  }

  const canProceed =
    duplicateScopeConflicts.length === 0 &&
    cyclePackNames.length === 0 &&
    (autoGenerateMissing || uncoveredMissingScopes.length === 0);

  return {
    canProceed,
    hasPlayableSelection: true,
    duplicateScopeConflicts,
    cyclePackNames,
    completeness,
    uncoveredMissingScopes,
    restrictiveLicenses,
  };
}
