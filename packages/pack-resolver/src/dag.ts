// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  DataPack,
  DataPackSlotLink,
  DataPackType,
  ValidationIssue,
} from "@stadion-engine/data";

/** Returns the canonical scope identifier (`"${type}:${scopeCode}"`) for a pack module. */
export function scopeKeyOf(type: DataPackType, scopeCode: string): string {
  return `${type}:${scopeCode}`;
}

export interface PackDagResult {
  /** Topologically ordered playable packs: leaves first, roots last. */
  orderedPacks: DataPack[];
  /** Lookup of loaded child pack by link identity (`"${parentPackId}:${linkIndex}"`). */
  childByLinkKey: Map<string, DataPack>;
  errors: ValidationIssue[];
}

export function linkLookupKey(parentPackId: string, linkIndex: number): string {
  return `${parentPackId}::${linkIndex}`;
}

function findMatchingChild(
  link: DataPackSlotLink,
  parent: DataPack,
  byScopeKey: Map<string, DataPack>,
  byScopeCode: Map<string, DataPack[]>,
  errors: ValidationIssue[],
  linkIdx: number,
): DataPack | undefined {
  if (link.targetType) {
    return byScopeKey.get(scopeKeyOf(link.targetType, link.targetScope));
  }
  const matches = byScopeCode.get(link.targetScope) ?? [];
  if (matches.length > 1) {
    errors.push({
      path: `packs.${parent.manifest.id}.links[${linkIdx}]`,
      code: "AMBIGUOUS_LINK_TARGET",
      message: `Multiple loaded packs share scope "${link.targetScope}"; specify targetType on the link`,
    });
    return undefined;
  }
  return matches[0];
}

/**
 * Validates scope uniqueness and link acyclicity across playable packs,
 * returning packs in topological leaves-to-roots order via Kahn's algorithm.
 */
export function buildPackDag(playablePacks: readonly DataPack[]): PackDagResult {
  const errors: ValidationIssue[] = [];
  const sortedPacks = [...playablePacks].sort((a, b) => a.manifest.id.localeCompare(b.manifest.id));

  const byScopeKey = new Map<string, DataPack>();
  const byScopeCode = new Map<string, DataPack[]>();
  const byPackId = new Map<string, DataPack>();

  for (const pack of sortedPacks) {
    if (byPackId.has(pack.manifest.id)) {
      errors.push({
        path: `packs.${pack.manifest.id}`,
        code: "DUPLICATE_PACK_ID",
        message: `Duplicate pack id "${pack.manifest.id}"`,
      });
      continue;
    }
    byPackId.set(pack.manifest.id, pack);

    const key = scopeKeyOf(pack.manifest.type, pack.manifest.scope.code);
    const existing = byScopeKey.get(key);
    if (existing) {
      errors.push({
        path: `packs.${pack.manifest.id}.scope`,
        code: "DUPLICATE_PLAYABLE_SCOPE",
        message: `Multiple playable packs claim scope "${key}": ${existing.manifest.id} and ${pack.manifest.id}`,
      });
      continue;
    }
    byScopeKey.set(key, pack);

    const list = byScopeCode.get(pack.manifest.scope.code) ?? [];
    list.push(pack);
    byScopeCode.set(pack.manifest.scope.code, list);
  }

  // Adjacency for Kahn's sort: edge `child -> parent` so leaves emit before parents.
  const parentsOf = new Map<string, Set<string>>();
  const inDegree = new Map<string, number>();
  for (const pack of sortedPacks) {
    parentsOf.set(pack.manifest.id, new Set());
    inDegree.set(pack.manifest.id, 0);
  }

  const childByLinkKey = new Map<string, DataPack>();
  for (const parent of sortedPacks) {
    const links = parent.manifest.links ?? [];
    links.forEach((link, idx) => {
      if (
        link.targetScope === parent.manifest.scope.code &&
        (!link.targetType || link.targetType === parent.manifest.type)
      ) {
        errors.push({
          path: `packs.${parent.manifest.id}.links[${idx}]`,
          code: "SELF_LINK_FORBIDDEN",
          message: `Pack ${parent.manifest.id} cannot link to its own scope "${parent.manifest.scope.code}"`,
        });
        return;
      }

      const child = findMatchingChild(link, parent, byScopeKey, byScopeCode, errors, idx);
      if (!child) return;
      childByLinkKey.set(linkLookupKey(parent.manifest.id, idx), child);

      if (child.manifest.id === parent.manifest.id) {
        errors.push({
          path: `packs.${parent.manifest.id}.links[${idx}]`,
          code: "SELF_LINK_FORBIDDEN",
          message: `Pack ${parent.manifest.id} cannot link to itself`,
        });
        return;
      }

      const edges = parentsOf.get(child.manifest.id)!;
      if (!edges.has(parent.manifest.id)) {
        edges.add(parent.manifest.id);
        inDegree.set(parent.manifest.id, (inDegree.get(parent.manifest.id) ?? 0) + 1);
      }
    });
  }

  const ready = sortedPacks
    .filter((p) => (inDegree.get(p.manifest.id) ?? 0) === 0)
    .map((p) => p.manifest.id)
    .sort((a, b) => a.localeCompare(b));

  const orderedPacks: DataPack[] = [];
  while (ready.length > 0) {
    const currentId = ready.shift()!;
    const pack = byPackId.get(currentId);
    if (pack) orderedPacks.push(pack);

    const neighbors = [...(parentsOf.get(currentId) ?? [])].sort((a, b) => a.localeCompare(b));
    for (const parentId of neighbors) {
      const nextDeg = (inDegree.get(parentId) ?? 0) - 1;
      inDegree.set(parentId, nextDeg);
      if (nextDeg === 0) {
        ready.push(parentId);
        ready.sort((a, b) => a.localeCompare(b));
      }
    }
  }

  if (orderedPacks.length < byPackId.size) {
    const orderedIds = new Set(orderedPacks.map((p) => p.manifest.id));
    const cycleParticipants = sortedPacks
      .map((p) => p.manifest.id)
      .filter((id) => !orderedIds.has(id));
    errors.push({
      path: "packs.links",
      code: "CYCLE_DETECTED",
      message: `Cyclic link dependencies detected among packs: ${cycleParticipants.join(", ")}`,
    });
  }

  return { orderedPacks, childByLinkKey, errors };
}
