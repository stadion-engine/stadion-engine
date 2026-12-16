// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack } from "@stadion-engine/data";
import {
  DEFAULT_WORLD_AUTHOR,
  DEFAULT_WORLD_LICENSE,
  DEFAULT_WORLD_VERSION,
  localPackId,
} from "../constants.js";
import { buildClubs } from "../data/club-helper.js";
import {
  BRA_RS_MESO_CLUBS,
  braRsCityClubSeeds,
  braRsFunctionalByCode,
  citiesRankedForRf,
  isBraRsRegion,
} from "../geo/bra-rs-functional.js";
import { RESOLVED_COUNTRY_BY_CODE, tierForCountry } from "../geo/countries.js";
import { geographicClubNames, placesForRegion } from "../geo/places.js";
import { TIER_DENSITY } from "../geo/tiers.js";
import {
  assignStrategies,
  cupCompetition,
  generateAthletesForTeams,
  graphicsForTeams,
  hashSeed,
  leagueCompetition,
  teamRowsFromClubs,
} from "./common.js";
import { resolveAdmin1 } from "./region.js";

export function parseLocalScope(
  scope: string,
): { countryCode: string; regionCode: string; localCode: string; regionScope: string } | null {
  const parts = scope.split("-");
  if (parts.length < 3) return null;
  const countryCode = parts[0]!;
  const regionCode = parts[1]!;
  const localCode = parts.slice(2).join("-");
  return {
    countryCode,
    regionCode,
    localCode,
    regionScope: `${countryCode}-${regionCode}`,
  };
}

export function buildLocalPack(scope: string, seed = 1): DataPack {
  const parsed = parseLocalScope(scope);
  if (!parsed) throw new Error(`Invalid local scope: ${scope}`);
  const { countryCode, regionCode, localCode, regionScope } = parsed;
  const country = RESOLVED_COUNTRY_BY_CODE.get(countryCode);
  if (!country) throw new Error(`Unknown country for local: ${countryCode}`);
  const region = resolveAdmin1(countryCode, regionCode);
  if (!region) throw new Error(`Unknown region for local: ${regionScope}`);

  const tier = tierForCountry(countryCode);
  const density = TIER_DENSITY[tier];
  const places = placesForRegion(region, country.culture, density.localsPerRegion, countryCode);
  const place = places.find((p) => p.code === localCode) ?? {
    code: localCode,
    name: `${region.shortName} ${localCode}`,
    shortName: localCode,
  };

  const packId = localPackId(countryCode, regionCode, localCode);
  const pyramidId = `local:${scope}`;
  const lower = scope.toLowerCase();
  const rsRf = isBraRsRegion(countryCode, regionCode)
    ? braRsFunctionalByCode(localCode)
    : undefined;
  const localSlots = rsRf ? BRA_RS_MESO_CLUBS : density.localDiv1 + (density.localDiv2 ?? 0);
  const rankedCities = rsRf ? citiesRankedForRf(rsRf, localSlots) : null;
  const clubs = rankedCities
    ? braRsCityClubSeeds(rankedCities)
    : buildClubs(
        `${countryCode.toLowerCase()}_${regionCode.toLowerCase()}_${localCode.toLowerCase()}`,
        geographicClubNames(
          [
            place.name,
            `${place.shortName} Norte`,
            `${place.shortName} Sul`,
            `${place.shortName} Centro`,
          ],
          localSlots,
          country.culture,
          place.name,
        ).map((club, idx) => [
          club.name,
          club.name,
          (idx < density.localDiv1 ? 1 : 2) as 1 | 2,
          Math.round(2200 - idx * 30 + (tier === "A" ? 400 : 0)),
          place.name,
        ]),
      );

  const div1 = clubs.slice(0, rsRf ? BRA_RS_MESO_CLUBS : density.localDiv1);
  let teams = teamRowsFromClubs(div1, {
    countryId: countryCode,
    regionId: regionScope,
    territoryId: scope,
    balanceScale: 0.2,
  });
  teams = assignStrategies(teams, hashSeed(packId, seed));

  const div1Id = `${lower}_div1`;
  const cupId = `${lower}_cup`;
  const leagueName = rsRf ? `Liga ${rsRf.name}` : `${place.name} Municipal Division`;
  const leagueShort = rsRf ? `Liga ${rsRf.shortName}` : `${place.shortName} Div. 1`;

  const competitions = [
    leagueCompetition({
      id: div1Id,
      name: leagueName,
      shortName: leagueShort,
      code: rsRf ? `${localCode}L` : `${localCode.slice(0, 2)}1`,
      teamIds: div1.map((c) => c.slug),
      tier: 1,
      legs: 2,
      calendarType: country.calendarType,
      startMonth: country.startMonth,
      endMonth: country.endMonth,
      pyramidId,
      countryId: countryCode,
      regionId: regionScope,
      territoryId: scope,
    }),
    ...(rsRf
      ? []
      : [
          cupCompetition({
            id: cupId,
            name: `Copa ${place.name}`,
            shortName: `Copa ${place.shortName}`,
            code: `C${localCode.slice(0, 2)}`,
            teamIds: div1.map((c) => c.slug),
            calendarType: country.calendarType,
            startMonth: country.cupStartMonth,
            endMonth: country.cupEndMonth,
            pyramidId,
            countryId: countryCode,
            regionId: regionScope,
            territoryId: scope,
          }),
        ]),
  ];

  const ranking = div1.map((c) => c.slug);
  const athletes = generateAthletesForTeams(
    teams,
    country.culture,
    hashSeed(packId, seed, "ath"),
    countryCode,
  );

  return {
    manifest: {
      schemaVersion: 2,
      id: packId,
      name: `${place.name} (${region.shortName})`,
      shortName: place.shortName,
      code: scope,
      version: DEFAULT_WORLD_VERSION,
      type: "local",
      scope: {
        code: scope,
        parentScope: regionScope,
        countryCode,
        regionCode: regionScope,
        continentCode: country.continent,
        territoryId: scope,
      },
      playable: true,
      standalone: true,
      sport: "football",
      license: DEFAULT_WORLD_LICENSE,
      author: DEFAULT_WORLD_AUTHOR,
      description: rsRf
        ? `Mesorregião ${rsRf.name} (${rsRf.seat}): liga de ${BRA_RS_MESO_CLUBS} municípios; classifica para o Gauchão.`
        : `Municipal/local geographic league for ${place.name}.`,
      exports: {
        ranking,
        champions: { [div1Id]: ranking[0] ?? "" },
        ...(rsRf ? {} : { cupWinners: { [cupId]: ranking[0] ?? "" } }),
        rankingsByCompetition: { [div1Id]: ranking },
      },
      files: {
        teams: "teams.csv",
        athletes: "athletes.csv",
        competitions: "competitions.json",
        graphics: "graphics.json",
      },
      competitionSchemaVersion: 2,
    },
    teams,
    athletes,
    competitions,
    graphics: graphicsForTeams(teams),
  };
}
