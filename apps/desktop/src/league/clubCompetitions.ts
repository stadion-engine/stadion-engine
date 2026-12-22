// SPDX-License-Identifier: AGPL-3.0-or-later
import { baseCompetitionIdOf } from "@stadion-engine/football";
import { clubInvolvedInCupDraw } from "../sim/cupDraw";
import type { CompetitionView, SeasonView } from "../worker/messages";

/** Competitions the followed club is in, including cups before the first fixture exists. */
export function competitionsRelevantToClub(
  season: SeasonView,
  clubId: string | null | undefined = season.managedClubId,
): CompetitionView[] {
  if (!clubId) return season.competitions;

  const ids = new Set<string>();
  for (const competition of season.competitions) {
    if (competition.participantIds.includes(clubId)) ids.add(competition.id);
  }
  for (const fixture of season.fixtures) {
    if (fixture.homeId === clubId || fixture.awayId === clubId) {
      ids.add(baseCompetitionIdOf(fixture.competitionId));
    }
  }
  for (const draw of season.drawDays ?? []) {
    const competitionId = baseCompetitionIdOf(draw.competitionId);
    const competition = season.competitions.find((item) => item.id === competitionId);
    if (clubInvolvedInCupDraw(draw, clubId, competition)) ids.add(competitionId);
  }
  return season.competitions.filter((competition) => ids.has(competition.id));
}
