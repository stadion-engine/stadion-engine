// SPDX-License-Identifier: AGPL-3.0-or-later
import type { SeasonView } from "../worker/messages";

/** League tier per club id from round-robin competitions (for cup cross-division cues). */
export function clubDivisionById(season: SeasonView): Record<string, number> {
  const map: Record<string, number> = {};
  for (const competition of season.competitions) {
    if (competition.kind !== "roundRobin" || competition.tier === undefined) continue;
    for (const participantId of competition.participantIds ?? []) {
      map[participantId] = competition.tier;
    }
    for (const row of season.standingsByCompetitionId[competition.id] ?? []) {
      map[row.participantId] = competition.tier;
    }
  }
  return map;
}
