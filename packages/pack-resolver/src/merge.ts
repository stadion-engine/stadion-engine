// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  DataPack,
  DataPackAthleteRow,
  DataPackCompetition,
  DataPackGraphicsEntry,
  DataPackRulePrecedence,
  DataPackTeamRow,
  ValidationIssue,
} from "@stadion-engine/data";

export interface MergeEntitiesResult {
  teams: DataPackTeamRow[];
  athletes: DataPackAthleteRow[];
  competitions: DataPackCompetition[];
  graphics: DataPackGraphicsEntry[];
  effectiveRulePrecedence: DataPackRulePrecedence;
  teamIdMapByPackId: Map<string, Map<string, string>>;
  compIdMapByPackId: Map<string, Map<string, string>>;
  infos: ValidationIssue[];
}

function canonicalKeyForTeam(pack: DataPack, team: DataPackTeamRow): string {
  if (team.canonicalId) return team.canonicalId;
  if (pack.manifest.type === "world" && pack.manifest.standalone) {
    return team.id;
  }
  const scopePrefix = pack.manifest.scope.countryCode ?? pack.manifest.scope.code;
  return `${scopePrefix}:${team.id}`;
}

function remapCompetitionTeams(
  comp: DataPackCompetition,
  teamIdMap: ReadonlyMap<string, string>,
): DataPackCompetition {
  const remap = (id: string) => teamIdMap.get(id) ?? id;
  const phases = comp.calendar?.phases.map((phase) => {
    const groups = phase.groupStage?.groups?.map((g) => ({
      ...g,
      teamIds: g.teamIds.map(remap),
    }));
    const participantTeamIds = phase.participantTeamIds?.map(remap);
    return {
      ...phase,
      ...(participantTeamIds !== undefined ? { participantTeamIds } : {}),
      ...(phase.groupStage !== undefined
        ? {
            groupStage: {
              ...phase.groupStage,
              ...(groups !== undefined ? { groups } : {}),
            },
          }
        : {}),
    };
  });

  return {
    ...comp,
    teamIds: comp.teamIds.map(remap),
    ...(comp.calendar !== undefined && phases !== undefined
      ? { calendar: { ...comp.calendar, phases } }
      : {}),
  };
}

/**
 * Pass 1: merges teams, athletes, graphics, and competitions in topological
 * leaves-to-roots order, resolving canonical IDs, disambiguating raw ID
 * collisions across scopes, and isolating league pyramids via `pyramidId`.
 */
export function mergePlayableEntities(orderedPacks: readonly DataPack[]): MergeEntitiesResult {
  const infos: ValidationIssue[] = [];

  // 1. Discover raw ID collisions across distinct canonical keys so unrelated
  // countries sharing a club slug (e.g. BRA:nacional vs URU:nacional) stay separate.
  const canonicalKeysByRawId = new Map<string, Set<string>>();
  for (const pack of orderedPacks) {
    for (const team of pack.teams) {
      const key = canonicalKeyForTeam(pack, team);
      const set = canonicalKeysByRawId.get(team.id) ?? new Set<string>();
      set.add(key);
      canonicalKeysByRawId.set(team.id, set);
    }
  }

  const finalIdByCanonicalKey = new Map<string, string>();
  const teamIdMapByPackId = new Map<string, Map<string, string>>();
  for (const pack of orderedPacks) {
    const packMap = new Map<string, string>();
    for (const team of pack.teams) {
      const canonicalKey = canonicalKeyForTeam(pack, team);
      const collisionCount = canonicalKeysByRawId.get(team.id)?.size ?? 1;
      const existingFinal = finalIdByCanonicalKey.get(canonicalKey);
      const finalId = existingFinal ?? (collisionCount > 1 ? canonicalKey : team.id);
      finalIdByCanonicalKey.set(canonicalKey, finalId);
      packMap.set(team.id, finalId);
    }
    teamIdMapByPackId.set(pack.manifest.id, packMap);
  }

  // 2. Merge teams & athletes in topological order (upper wins on shared canonical clubs).
  const mergedTeamsById = new Map<string, DataPackTeamRow>();
  const athletesByTeamId = new Map<string, DataPackAthleteRow[]>();
  const graphicsByTeamId = new Map<string, DataPackGraphicsEntry>();

  for (const pack of orderedPacks) {
    const packTeamMap = teamIdMapByPackId.get(pack.manifest.id)!;
    const packAthletesByFinalTeam = new Map<string, DataPackAthleteRow[]>();
    for (const athlete of pack.athletes) {
      const finalTeamId = packTeamMap.get(athlete.teamId) ?? athlete.teamId;
      const list = packAthletesByFinalTeam.get(finalTeamId) ?? [];
      list.push({ ...athlete, teamId: finalTeamId });
      packAthletesByFinalTeam.set(finalTeamId, list);
    }

    for (const team of pack.teams) {
      const canonicalKey = canonicalKeyForTeam(pack, team);
      const finalId = packTeamMap.get(team.id)!;
      const prev = mergedTeamsById.get(finalId);
      if (prev) {
        infos.push({
          path: `teams.${finalId}`,
          code: "CLUB_MERGED_ACROSS_LEVELS",
          message: `Club "${team.name}" (${finalId}) unified across modules (latest: ${pack.manifest.id})`,
        });
      }
      mergedTeamsById.set(finalId, {
        ...prev,
        ...team,
        id: finalId,
        canonicalId: canonicalKey,
      });

      const packSquad = packAthletesByFinalTeam.get(finalId);
      if (packSquad && packSquad.length > 0) {
        athletesByTeamId.set(finalId, packSquad);
      } else if (!athletesByTeamId.has(finalId)) {
        athletesByTeamId.set(finalId, []);
      }
    }

    for (const entry of pack.graphics ?? []) {
      const finalTeamId = packTeamMap.get(entry.teamId) ?? entry.teamId;
      const prev = graphicsByTeamId.get(finalTeamId);
      graphicsByTeamId.set(finalTeamId, {
        ...prev,
        ...entry,
        teamId: finalTeamId,
        ...(prev?.colors || entry.colors ? { colors: { ...prev?.colors, ...entry.colors } } : {}),
        ...(prev?.kits || entry.kits ? { kits: { ...prev?.kits, ...entry.kits } } : {}),
      });
    }
  }

  // Deduplicate global athlete IDs (keep most recently merged entry).
  const athleteById = new Map<string, DataPackAthleteRow>();
  for (const squad of athletesByTeamId.values()) {
    for (const athlete of squad) {
      athleteById.set(athlete.id, athlete);
    }
  }

  // 3. Merge competitions. Identical ids across packs are deduped (first wins) so
  // curated pyramids that embed the same league in parent+child don't double up.
  // Distinct accidental collisions still get a scope-qualified id.
  const compIdUsageCount = new Map<string, number>();
  for (const pack of orderedPacks) {
    for (const comp of pack.competitions) {
      compIdUsageCount.set(comp.id, (compIdUsageCount.get(comp.id) ?? 0) + 1);
    }
  }

  const competitions: DataPackCompetition[] = [];
  const compIdMapByPackId = new Map<string, Map<string, string>>();
  const firstFinalIdByCompId = new Map<string, string>();
  const effectiveRulePrecedence: DataPackRulePrecedence = {};

  for (const pack of orderedPacks) {
    const packTeamMap = teamIdMapByPackId.get(pack.manifest.id)!;
    const compMap = new Map<string, string>();
    const defaultPyramidId = `${pack.manifest.type}:${pack.manifest.scope.code}`;

    if (pack.manifest.rulePrecedence) {
      const rp = pack.manifest.rulePrecedence;
      if (
        rp.foreignPlayerLimit !== undefined &&
        effectiveRulePrecedence.foreignPlayerLimit === undefined
      ) {
        effectiveRulePrecedence.foreignPlayerLimit = rp.foreignPlayerLimit;
      }
      if (
        rp.youthPlayerRequirements !== undefined &&
        effectiveRulePrecedence.youthPlayerRequirements === undefined
      ) {
        effectiveRulePrecedence.youthPlayerRequirements = rp.youthPlayerRequirements;
      }
      if (
        rp.transferWindows !== undefined &&
        effectiveRulePrecedence.transferWindows === undefined
      ) {
        effectiveRulePrecedence.transferWindows = rp.transferWindows;
      }
    }

    for (const comp of pack.competitions) {
      const already = firstFinalIdByCompId.get(comp.id);
      if (already) {
        // Same competition embedded in parent + child (e.g. RS RF leagues).
        compMap.set(comp.id, already);
        continue;
      }
      // Accidental id reuse across unrelated packs still gets a scoped id.
      const collides = (compIdUsageCount.get(comp.id) ?? 0) > 1;
      const finalCompId = collides ? `${pack.manifest.scope.code}:${comp.id}` : comp.id;
      firstFinalIdByCompId.set(comp.id, finalCompId);
      compMap.set(comp.id, finalCompId);
      const remapped = remapCompetitionTeams(comp, packTeamMap);
      competitions.push({
        ...remapped,
        id: finalCompId,
        pyramidId: comp.pyramidId ?? defaultPyramidId,
      });
    }
    compIdMapByPackId.set(pack.manifest.id, compMap);
  }

  return {
    teams: [...mergedTeamsById.values()],
    athletes: [...athleteById.values()],
    competitions,
    graphics: [...graphicsByTeamId.values()],
    effectiveRulePrecedence,
    teamIdMapByPackId,
    compIdMapByPackId,
    infos,
  };
}
