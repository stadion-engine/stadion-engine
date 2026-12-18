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
}

const nations = [];
for (const [code, country] of RESOLVED_COUNTRY_BY_CODE) {
  const pack = buildCountryPack(code, 1);
  const graphicsByTeam = new Map((pack.graphics ?? []).map((entry) => [entry.teamId, entry]));
  const clubs: CatalogClub[] = pack.teams.map((team) => {
    const graphics = graphicsByTeam.get(team.id);
    const crest =
      graphics?.crest?.kind === "svg" && graphics.crest.markup ? graphics.crest.markup : undefined;
    const club: CatalogClub = {
      id: team.id,
      name: team.name,
      reputation: team.reputation,
      balance: team.balance,
      primary: graphics?.colors?.primary ?? "#1f2933",
      secondary: graphics?.colors?.secondary ?? "#e5e7eb",
      accent: graphics?.colors?.accent ?? "#c9a227",
    };
    if (crest && crest.length <= 700) club.crest = crest;
    return club;
  });
  const competitions: CatalogCompetition[] = pack.competitions.map((comp) => ({
    id: comp.id,
    name: comp.name,
    format: comp.format,
    legs: comp.legs ?? (comp.format === "pure_knockout" ? 1 : 2),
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
      teamsQualify: phase.teamsQualify ?? 0,
    })),
    promotionSlots: comp.promotionSlots ?? 0,
    relegationSlots: comp.relegationSlots ?? 0,
    pyramidId: comp.pyramidId ?? "",
    startMonth: comp.calendar?.startMonth ?? 1,
    endMonth: comp.calendar?.endMonth ?? 12,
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
writeFileSync(resolve(dataDir, "nations.json"), JSON.stringify({ nations }));
writeFileSync(resolve(dataDir, "names.json"), JSON.stringify(listCultureNamePools()));
process.stdout.write(`wrote ${nations.length} nations\n`);
