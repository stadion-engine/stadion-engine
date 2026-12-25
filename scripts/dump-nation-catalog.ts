// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Writes the structural default-world catalog the Rust campaign builder loads.
 * Athletes stay out of the file — stadion-football generates them from the seed.
 *
 *   pnpm exec tsx scripts/dump-nation-catalog.ts
 */
import { writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildCountryPack } from "../packages/default-world/src/build/country.ts";
import { countryPackId } from "../packages/default-world/src/constants.ts";
import { RESOLVED_COUNTRY_BY_CODE } from "../packages/default-world/src/geo/countries.ts";
import { listCultureNamePools } from "../packages/default-world/src/names.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dataDir = resolve(root, "crates/stadion-football/data");

interface CatalogClub {
  id: string;
  name: string;
  reputation: number;
  balance: number;
  primary: string;
  secondary: string;
  accent: string;
  crest?: string;
  crestSrc?: string;
  regionId?: string;
}

interface CatalogPhase {
  name: string;
  order: number;
  format: string;
  groupCount: number;
  teamsPerGroup: number;
  advancePerGroup: number;
  bestRunnersUp: number;
  knockoutRounds: number;
  twoLegged: boolean;
  roundLegs: number[];
  teamsQualify: number;
}

interface CatalogCompetition {
  id: string;
  name: string;
  format: string;
  legs: number;
  tier: number;
  teamIds: string[];
  phases: CatalogPhase[];
  promotionSlots: number;
  relegationSlots: number;
  pyramidId: string;
  startMonth: number;
  endMonth: number;
  preferredWeekday: string;
  weekdaySpread: number;
  maxMatchesPerWeek: number;
  cupDraw?: {
    shuffle?: boolean;
    avoidSameRegionUntilTeams?: number;
    avoidSameDivisionUntilTeams?: number;
    oppositeDivisions?: boolean;
    penaltiesOnDraw?: boolean;
  };
  roundLegs?: number[];
  startDay?: number;
  startWeekday?: number;
  startAfter?: string;
  startOffsetDays?: number;
  endWeekLast?: boolean;
  endWeekday?: number;
  endOffsetDays?: number;
  roundMonths?: number[];
  mondayMatches?: number;
  sundayLeadMin?: number;
  sundayLeadMax?: number;
  fridayOverflowMax?: number;
  lastRoundSameDay?: boolean;
}

const WEEKDAY_INDEX: Record<string, number> = {
  sunday: 0,
  monday: 1,
  tuesday: 2,
  wednesday: 3,
  thursday: 4,
  friday: 5,
  saturday: 6,
};

function weekdayIndex(value: string | number | undefined): number | undefined {
  if (typeof value === "number" && value >= 0 && value <= 6) return value;
  if (typeof value === "string") return WEEKDAY_INDEX[value.trim().toLowerCase()];
  return undefined;
}

function startDayFromDate(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const day = Number(value.slice(3, 5));
  return Number.isInteger(day) && day >= 1 && day <= 31 ? day : undefined;
}

const nations = [];
for (const [code, country] of RESOLVED_COUNTRY_BY_CODE) {
  const pack = buildCountryPack(code, 1);
  const graphicsByTeam = new Map((pack.graphics ?? []).map((entry) => [entry.teamId, entry]));
  const clubs: CatalogClub[] = pack.teams.map((team) => {
    const graphics = graphicsByTeam.get(team.id);
    // Procedural SVG crests are rebuilt in the UI from the club id, name, and colors.
    const crestSrc =
      graphics?.crest?.kind === "image" && graphics.crest.src ? graphics.crest.src : undefined;
    const club: CatalogClub = {
      id: team.id,
      name: team.name,
      reputation: team.reputation,
      balance: team.balance,
      primary: graphics?.colors?.primary ?? "#1f2933",
      secondary: graphics?.colors?.secondary ?? "#e5e7eb",
      accent: graphics?.colors?.accent ?? "#c9a227",
    };
    if (crestSrc) club.crestSrc = crestSrc;
    if (team.regionId) club.regionId = team.regionId;
    return club;
  });
  const competitions: CatalogCompetition[] = pack.competitions.map((comp) => ({
    id: comp.id,
    name: comp.name,
    format: comp.format,
    legs: comp.legs ?? (comp.format === "pure_knockout" ? 2 : 2),
    tier: comp.tier ?? 1,
    teamIds: comp.teamIds,
    phases: (comp.calendar?.phases ?? []).map((phase) => ({
      name: phase.name,
      order: phase.order,
      format: phase.format,
      groupCount: phase.groupStage?.groupCount ?? 0,
      teamsPerGroup: phase.groupStage?.teamsPerGroup ?? 0,
      advancePerGroup: phase.groupStage?.advancePerGroup ?? 0,
      bestRunnersUp: phase.groupStage?.bestRunnersUp ?? 0,
      knockoutRounds: phase.knockoutRounds?.length ?? 0,
      twoLegged: phase.knockoutRounds?.some((round) => round.twoLegged) ?? false,
      roundLegs: (phase.knockoutRounds ?? []).map((round) => (round.twoLegged ? 2 : 1)),
      teamsQualify: phase.teamsQualify ?? 0,
    })),
    promotionSlots: comp.promotionSlots ?? 0,
    relegationSlots: comp.relegationSlots ?? 0,
    pyramidId: comp.pyramidId ?? "",
    startMonth: comp.calendar?.startMonth ?? 1,
    endMonth: comp.calendar?.endMonth ?? 12,
    preferredWeekday:
      typeof comp.calendar?.preferredWeekday === "string"
        ? comp.calendar.preferredWeekday
        : comp.format === "pure_knockout"
          ? "wednesday"
          : "saturday",
    weekdaySpread: comp.calendar?.weekdaySpread ?? 2,
    maxMatchesPerWeek:
      comp.calendar?.maxMatchesPerWeek ?? (comp.format === "pure_knockout" ? 24 : 12),
    ...(comp.cupDraw ? { cupDraw: comp.cupDraw } : {}),
    roundLegs: (comp.calendar?.phases ?? []).flatMap((phase) =>
      (phase.knockoutRounds ?? []).map((round) => (round.twoLegged ? 2 : 1)),
    ),
    ...(startDayFromDate(comp.calendar?.startDate) != null
      ? { startDay: startDayFromDate(comp.calendar?.startDate) }
      : {}),
    ...(weekdayIndex(comp.calendar?.startWeekday) != null
      ? { startWeekday: weekdayIndex(comp.calendar?.startWeekday) }
      : {}),
    ...(comp.calendar?.startAfter ? { startAfter: comp.calendar.startAfter } : {}),
    ...(comp.calendar?.startOffsetDays != null
      ? { startOffsetDays: comp.calendar.startOffsetDays }
      : {}),
    ...(comp.calendar?.endWeek === "last" ? { endWeekLast: true } : {}),
    ...(weekdayIndex(comp.calendar?.endWeekday) != null
      ? { endWeekday: weekdayIndex(comp.calendar?.endWeekday) }
      : {}),
    ...(comp.calendar?.endOffsetDays != null ? { endOffsetDays: comp.calendar.endOffsetDays } : {}),
    ...(comp.calendar?.roundMonths && comp.calendar.roundMonths.length > 0
      ? { roundMonths: comp.calendar.roundMonths }
      : {}),
    ...(comp.calendar?.mondayMatches != null ? { mondayMatches: comp.calendar.mondayMatches } : {}),
    ...(comp.calendar?.sundayLeadMin != null ? { sundayLeadMin: comp.calendar.sundayLeadMin } : {}),
    ...(comp.calendar?.sundayLeadMax != null ? { sundayLeadMax: comp.calendar.sundayLeadMax } : {}),
    ...(comp.calendar?.fridayOverflowMax != null
      ? { fridayOverflowMax: comp.calendar.fridayOverflowMax }
      : {}),
    ...(comp.calendar?.lastRoundSameDay != null
      ? { lastRoundSameDay: comp.calendar.lastRoundSameDay }
      : {}),
    ...(comp.calendar?.definitionDate ? { definitionDate: comp.calendar.definitionDate } : {}),
  }));
  nations.push({
    code,
    name: country.name,
    packId: countryPackId(code),
    culture: country.culture,
    clubs,
    competitions,
  });
  process.stdout.write(`catalog ${code} clubs=${clubs.length}\n`);
}

nations.sort((a, b) => a.code.localeCompare(b.code));
writeFileSync(resolve(dataDir, "nations.json"), `${JSON.stringify({ nations }, null, 2)}\n`);
writeFileSync(
  resolve(dataDir, "names.json"),
  `${JSON.stringify(listCultureNamePools(), null, 2)}\n`,
);
process.stdout.write(`wrote ${nations.length} nations\n`);
