// SPDX-License-Identifier: AGPL-3.0-or-later
import type { CompetitionView, SeasonView } from "../worker/messages";

export type StandingZone =
  "champion" | "promotion" | "continental" | "continentalSecondary" | "nextPhase" | "relegation";

export interface StandingZoneInfo {
  zone: StandingZone;
  /** Continental competition reached by this zone, when it has a name. */
  competitionName?: string;
}

export interface StandingZoneOptions {
  /** Group tables mark the places that advance to the next phase. */
  groupStage?: boolean;
}

function isContinental(competition: CompetitionView): boolean {
  return Boolean(competition.pyramidId?.trim().toLowerCase().startsWith("continental:"));
}

function competitionNation(competition: CompetitionView): string | null {
  const code = competition.nationCode ?? competition.countryId;
  if (code) return code.toUpperCase();
  const pyramid = competition.pyramidId?.trim() ?? "";
  if (pyramid.toLowerCase().startsWith("country:")) {
    return pyramid.slice("country:".length).trim().toUpperCase();
  }
  return null;
}

function isTopDivision(competition: CompetitionView): boolean {
  if (isContinental(competition)) return false;
  const pyramid = competition.pyramidId?.trim().toLowerCase() ?? "";
  if (pyramid.startsWith("region:")) return false;
  return (competition.tier ?? 1) === 1 && competition.kind === "roundRobin";
}

function groupAdvanceCount(competition: CompetitionView): number {
  const phase = competition.calendar?.phases?.find(
    (item) => item.format === "groups" && item.groupStage,
  );
  return phase?.groupStage?.advancePerGroup ?? 0;
}

function continentalPlaces(
  season: SeasonView,
  league: CompetitionView,
): { main: number; secondary: number; mainName?: string; secondaryName?: string } {
  const nation = competitionNation(league);
  if (!nation || !isTopDivision(league)) {
    return { main: 0, secondary: 0 };
  }

  const clubNation = new Map(
    season.clubs.map((club) => [club.id, club.nationId?.toUpperCase() ?? ""]),
  );
  const continental = season.competitions.filter(
    (competition) => isContinental(competition) && !competition.id.includes("__"),
  );
  const participantsOf = (competition: CompetitionView) =>
    competition.participantIds.filter((clubId) => clubNation.get(clubId) === nation).length;

  const continent = continental
    .find((competition) => participantsOf(competition) > 0)
    ?.id.slice(0, 2)
    .toUpperCase();
  const rankingNation =
    season.coefficientRanking?.continents
      ?.find((item) => item.continent === continent)
      ?.nations.find((row) => row.nation.toUpperCase() === nation) ??
    season.coefficientRanking?.nations.find((row) => row.nation.toUpperCase() === nation);
  const ofContinent = continental.filter(
    (competition) => !continent || competition.id.slice(0, 2).toUpperCase() === continent,
  );
  const mainCompetition = ofContinent.find((competition) =>
    competition.id.endsWith("_continental_cup"),
  );
  const secondaryCompetition = ofContinent.find((competition) =>
    competition.id.endsWith("_club_cup"),
  );

  if (rankingNation && mainCompetition) {
    return {
      main: rankingNation.mainSlots,
      secondary: secondaryCompetition ? rankingNation.secondarySlots : 0,
      mainName: mainCompetition.name,
      secondaryName: secondaryCompetition?.name,
    };
  }

  const relevant = continental.filter((competition) => participantsOf(competition) > 0);
  const main = relevant.reduce((sum, competition) => sum + participantsOf(competition), 0);
  return {
    main,
    secondary: 0,
    mainName: relevant.length === 1 ? relevant[0]?.name : undefined,
  };
}

/**
 * Zone shown beside each position of a league table.
 * The first place is the champion. Promotion, continental qualification and
 * relegation follow the competition rules and the continental places of the country.
 */
export function standingZones(
  season: SeasonView,
  competition: CompetitionView | null | undefined,
  rowCount: number,
  options: StandingZoneOptions = {},
): Array<StandingZoneInfo | null> {
  const zones: Array<StandingZoneInfo | null> = Array.from({ length: rowCount }, () => null);
  if (!competition || rowCount === 0) return zones;

  if (options.groupStage) {
    const advance = Math.min(groupAdvanceCount(competition), rowCount);
    for (let index = 0; index < advance; index += 1) {
      zones[index] = { zone: "nextPhase" };
    }
    return zones;
  }

  if (competition.kind !== "roundRobin") return zones;

  const continental = isContinental(competition);
  zones[0] = { zone: "champion" };

  if (!continental) {
    const promotion = competition.rules?.promotionSlots ?? 0;
    for (let index = 1; index < Math.min(promotion, rowCount); index += 1) {
      zones[index] = { zone: "promotion" };
    }

    const places = continentalPlaces(season, competition);
    const mainEnd = Math.min(places.main, rowCount);
    for (let index = 1; index < mainEnd; index += 1) {
      if (!zones[index]) {
        zones[index] = { zone: "continental", competitionName: places.mainName };
      }
    }
    const secondaryEnd = Math.min(places.main + places.secondary, rowCount);
    for (let index = Math.max(mainEnd, 1); index < secondaryEnd; index += 1) {
      if (!zones[index]) {
        zones[index] = {
          zone: "continentalSecondary",
          competitionName: places.secondaryName,
        };
      }
    }

    const relegation = competition.rules?.relegationSlots ?? 0;
    for (let index = Math.max(0, rowCount - relegation); index < rowCount; index += 1) {
      if (index === 0 || zones[index]) continue;
      zones[index] = { zone: "relegation" };
    }
  }

  return zones;
}

export function zonesInLegend(zones: Array<StandingZoneInfo | null>): StandingZoneInfo[] {
  const seen = new Set<StandingZone>();
  const result: StandingZoneInfo[] = [];
  for (const zone of zones) {
    if (!zone || seen.has(zone.zone)) continue;
    seen.add(zone.zone);
    result.push(zone);
  }
  const order: StandingZone[] = [
    "champion",
    "promotion",
    "continental",
    "continentalSecondary",
    "nextPhase",
    "relegation",
  ];
  return result.sort((left, right) => order.indexOf(left.zone) - order.indexOf(right.zone));
}
