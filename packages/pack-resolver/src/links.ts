// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  DataPack,
  DataPackAthleteRow,
  DataPackCompetition,
  DataPackSlotLink,
  DataPackTeamRow,
  ValidationIssue,
} from "@stadion-engine/data";
import { linkLookupKey } from "./dag.js";
import { buildFallbackSquad } from "./fallbacks.js";
import type { MergeEntitiesResult } from "./merge.js";
import type { LinkBinding } from "./types.js";

export interface ResolveLinksContext {
  orderedPacks: readonly DataPack[];
  childByLinkKey: ReadonlyMap<string, DataPack>;
  generatedScopeKeys: ReadonlySet<string>;
  merged: MergeEntitiesResult;
  seasonYear: number;
  baseSeed: number;
}

export interface ResolveLinksOutput {
  linkBindings: LinkBinding[];
  usedFallbacks: string[];
  errors: ValidationIssue[];
  warnings: ValidationIssue[];
  infos: ValidationIssue[];
}

function candidatesFromChild(
  child: DataPack,
  source: DataPackSlotLink["source"],
  childTeamMap: ReadonlyMap<string, string>,
  mergedCompById: ReadonlyMap<string, DataPackCompetition>,
  childCompMap: ReadonlyMap<string, string> | undefined,
): string[] {
  const exp = child.manifest.exports;
  let rawIds: string[] = [];

  if (source.kind === "cupWinner") {
    const id =
      (source.competitionId ? exp?.cupWinners?.[source.competitionId] : undefined) ??
      (exp?.cupWinners ? Object.values(exp.cupWinners)[0] : undefined);
    if (id) rawIds = [id];
  } else if (source.kind === "champion") {
    const id =
      (source.competitionId ? exp?.champions?.[source.competitionId] : undefined) ??
      (exp?.champions ? Object.values(exp.champions)[0] : undefined);
    if (id) rawIds = [id];
  } else {
    const offset = source.offset ?? 0;
    const list =
      (source.competitionId
        ? (exp?.rankingsByCompetition?.[source.competitionId] ??
          child.competitions.find((c) => c.id === source.competitionId)?.teamIds)
        : undefined) ??
      exp?.ranking ??
      (exp?.rankingsByCompetition ? Object.values(exp.rankingsByCompetition)[0] : undefined);
    if (list && list.length > 0) {
      rawIds = list.slice(offset);
    }
  }

  if (rawIds.length === 0) {
    const offset = source.kind === "ranking" ? (source.offset ?? 0) : 0;
    const topLeague = [...child.competitions].sort((a, b) => (a.tier ?? 99) - (b.tier ?? 99))[0];
    rawIds = (topLeague?.teamIds ?? child.teams.map((t) => t.id)).slice(offset);

    if (rawIds.length === 0 && childCompMap) {
      const targetCompId =
        (source.kind === "ranking" && source.competitionId
          ? childCompMap.get(source.competitionId)
          : undefined) ?? childCompMap.values().next().value;
      const mergedComp = targetCompId ? mergedCompById.get(targetCompId) : undefined;
      if (mergedComp && mergedComp.teamIds.length > 0) {
        // Already canonical IDs populated earlier in Pass 2's leaves-to-roots order.
        return mergedComp.teamIds.slice(offset);
      }
    }
  }

  return rawIds.map((id) => childTeamMap.get(id) ?? id);
}

/** Target field size for linked upper competitions (group stage or opening knockout). */
export function competitionLinkCapacity(comp: DataPackCompetition): number | undefined {
  for (const phase of comp.calendar?.phases ?? []) {
    if (phase.groupStage) {
      return phase.groupStage.groupCount * phase.groupStage.teamsPerGroup;
    }
  }
  let maxKnockout = 0;
  for (const phase of comp.calendar?.phases ?? []) {
    for (const round of phase.knockoutRounds ?? []) {
      if (round.teams > maxKnockout) maxKnockout = round.teams;
    }
  }
  return maxKnockout > 0 ? maxKnockout : undefined;
}

/**
 * Pass 2: populates upper competitions from child `exports` (or initial seed)
 * or parent `fallbackTeams` in leaves-to-roots topological order.
 *
 * `initialResolution: "exports"` replaces seed `teamIds` (placeholders) and
 * fills up to the competition capacity so linked fields are not doubled.
 * Unset/`seedTeamIds` keep append / keep-seed behavior for additive cups.
 */
export function resolvePackLinks(ctx: ResolveLinksContext): ResolveLinksOutput {
  const linkBindings: LinkBinding[] = [];
  const usedFallbackSet = new Set<string>();
  const errors: ValidationIssue[] = [];
  const warnings: ValidationIssue[] = [];
  const infos: ValidationIssue[] = [];

  const compById = new Map<string, DataPackCompetition>(
    ctx.merged.competitions.map((comp) => [comp.id, comp]),
  );
  const teamIdsInDb = new Set<string>(ctx.merged.teams.map((t) => t.id));
  const extraTeams: DataPackTeamRow[] = [];
  const extraAthletes: DataPackAthleteRow[] = [];
  const exportsCleared = new Set<string>();

  const addFallbackTeamsForLink = (
    parent: DataPack,
    link: DataPackSlotLink,
    needed: number,
    alreadyInComp: Set<string>,
  ): string[] => {
    const pool = parent.manifest.fallbackTeams?.[link.targetScope] ?? [];
    const added: string[] = [];
    for (let idx = 0; idx < pool.length && added.length < needed; idx += 1) {
      const fb = pool[idx]!;
      const fbId = fb.canonicalId ?? fb.id;
      if (alreadyInComp.has(fbId)) continue;
      alreadyInComp.add(fbId);
      added.push(fbId);
      if (!teamIdsInDb.has(fbId)) {
        teamIdsInDb.add(fbId);
        const teamRow: DataPackTeamRow = { ...fb, id: fbId };
        extraTeams.push(teamRow);
        extraAthletes.push(...buildFallbackSquad(teamRow, ctx.baseSeed + idx + 1, ctx.seasonYear));
      }
    }
    return added;
  };

  for (const parent of ctx.orderedPacks) {
    const links = parent.manifest.links ?? [];
    const parentCompMap = ctx.merged.compIdMapByPackId.get(parent.manifest.id);

    links.forEach((link, idx) => {
      const finalCompId = parentCompMap?.get(link.competitionId) ?? link.competitionId;
      const targetComp = compById.get(finalCompId);
      if (!targetComp) {
        errors.push({
          path: `packs.${parent.manifest.id}.links[${idx}].competitionId`,
          code: "invalid_link_competition",
          message: `Link references unknown competition "${link.competitionId}"`,
        });
        return;
      }

      const replaceSeeds = link.initialResolution === "exports";
      if (replaceSeeds && !exportsCleared.has(finalCompId)) {
        targetComp.teamIds = [];
        exportsCleared.add(finalCompId);
      }

      const existingSet = new Set(targetComp.teamIds);
      const capacity = replaceSeeds ? competitionLinkCapacity(targetComp) : undefined;
      const remaining =
        capacity === undefined
          ? Number.POSITIVE_INFINITY
          : Math.max(0, capacity - targetComp.teamIds.length);
      const child = ctx.childByLinkKey.get(linkLookupKey(parent.manifest.id, idx));

      if (remaining <= 0) {
        linkBindings.push({
          parentPackId: parent.manifest.id,
          competitionId: finalCompId,
          ...(link.phaseName !== undefined ? { phaseName: link.phaseName } : {}),
          ...(link.targetType !== undefined ? { targetType: link.targetType } : {}),
          targetScope: link.targetScope,
          slots: link.slots,
          mode: link.mode ?? "qualification",
          source: link.source,
          resolution: child ? "child_exports" : "fallback",
          resolvedTeamIds: [],
        });
        return;
      }

      const slotsToFill = Math.min(link.slots, remaining);

      if (child) {
        if (link.initialResolution === "seedTeamIds" && targetComp.teamIds.length > 0) {
          linkBindings.push({
            parentPackId: parent.manifest.id,
            competitionId: finalCompId,
            ...(link.phaseName !== undefined ? { phaseName: link.phaseName } : {}),
            ...(link.targetType !== undefined ? { targetType: link.targetType } : {}),
            targetScope: link.targetScope,
            slots: link.slots,
            mode: link.mode ?? "qualification",
            source: link.source,
            resolution: "child_seed",
            resolvedTeamIds: targetComp.teamIds.slice(0, link.slots),
          });
          return;
        }

        const childTeamMap = ctx.merged.teamIdMapByPackId.get(child.manifest.id) ?? new Map();
        const childCompMap = ctx.merged.compIdMapByPackId.get(child.manifest.id);
        const candidates = candidatesFromChild(
          child,
          link.source,
          childTeamMap,
          compById,
          childCompMap,
        );
        const picked: string[] = [];
        for (const teamId of candidates) {
          if (picked.length >= slotsToFill) break;
          if (existingSet.has(teamId)) continue;
          existingSet.add(teamId);
          picked.push(teamId);
        }

        if (picked.length < slotsToFill) {
          warnings.push({
            path: `packs.${parent.manifest.id}.links[${idx}]`,
            code: "SLOTS_EXCEED_CHILD_TEAMS",
            message: `${link.targetScope}: ${slotsToFill} slot(s) requested, child provided ${picked.length}`,
          });
          const toppedUp = addFallbackTeamsForLink(
            parent,
            link,
            slotsToFill - picked.length,
            existingSet,
          );
          if (toppedUp.length > 0) {
            usedFallbackSet.add(link.targetScope);
            picked.push(...toppedUp);
          }
        }

        targetComp.teamIds = [...targetComp.teamIds, ...picked];
        const childKey = `${child.manifest.type}:${child.manifest.scope.code}`;
        const resolution = ctx.generatedScopeKeys.has(childKey)
          ? "auto_generated"
          : "child_exports";
        linkBindings.push({
          parentPackId: parent.manifest.id,
          competitionId: finalCompId,
          ...(link.phaseName !== undefined ? { phaseName: link.phaseName } : {}),
          ...(link.targetType !== undefined ? { targetType: link.targetType } : {}),
          targetScope: link.targetScope,
          slots: link.slots,
          mode: link.mode ?? "qualification",
          source: link.source,
          resolution,
          resolvedTeamIds: picked,
        });
        return;
      }

      // Linked lower module is absent: fall back to parent.manifest.fallbackTeams
      warnings.push({
        path: `packs.${parent.manifest.id}.links[${idx}]`,
        code: "MISSING_LINKED_SCOPE",
        message: `Pack ${parent.manifest.id} references ${link.targetScope}, which is not loaded`,
      });
      infos.push({
        path: `packs.${parent.manifest.id}.links[${idx}]`,
        code: "SUGGEST_LOAD_SCOPE",
        message: `Load module for scope "${link.targetScope}" or enable auto-generation`,
      });

      const fbAdded = addFallbackTeamsForLink(parent, link, slotsToFill, existingSet);
      if (fbAdded.length > 0) {
        usedFallbackSet.add(link.targetScope);
        warnings.push({
          path: `packs.${parent.manifest.id}.links[${idx}]`,
          code: "FALLBACK_TEAMS_USED",
          message: `${fbAdded.length} fallback team(s) used for ${link.targetScope}`,
        });
      }
      targetComp.teamIds = [...targetComp.teamIds, ...fbAdded];

      if (fbAdded.length < slotsToFill) {
        errors.push({
          path: `packs.${parent.manifest.id}.links[${idx}]`,
          code: "INSUFFICIENT_FALLBACKS",
          message: `Scope ${link.targetScope} is missing (${slotsToFill} slot(s) needed, only ${fbAdded.length} fallback team(s) available)`,
        });
      }

      linkBindings.push({
        parentPackId: parent.manifest.id,
        competitionId: finalCompId,
        ...(link.phaseName !== undefined ? { phaseName: link.phaseName } : {}),
        ...(link.targetType !== undefined ? { targetType: link.targetType } : {}),
        targetScope: link.targetScope,
        slots: link.slots,
        mode: link.mode ?? "qualification",
        source: link.source,
        resolution: "fallback",
        resolvedTeamIds: fbAdded,
      });
    });
  }

  ctx.merged.teams.push(...extraTeams);
  ctx.merged.athletes.push(...extraAthletes);

  return {
    linkBindings,
    usedFallbacks: [...usedFallbackSet],
    errors,
    warnings,
    infos,
  };
}
