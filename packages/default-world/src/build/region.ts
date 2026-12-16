// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  DataPack,
  DataPackCompetition,
  DataPackSlotLink,
  DataPackTerritory,
} from "@stadion-engine/data";
import {
  DEFAULT_WORLD_AUTHOR,
  DEFAULT_WORLD_LICENSE,
  DEFAULT_WORLD_VERSION,
  localPackId,
  regionPackId,
} from "../constants.js";
import { buildClubs } from "../data/club-helper.js";
import { admin1ForCountry, type Admin1Def } from "../geo/admin1.js";
import {
  BRA_RS_FUNCTIONAL_REGIONS,
  BRA_RS_MESO_CLUBS,
  BRA_RS_RELEGATION_SLOTS,
  BRA_RS_STATE_CLUBS_PER_DIV,
  BRA_RS_STATE_DIVISIONS,
  braRsCitiesByPopulation,
  braRsCityClubId,
  braRsCityClubSeeds,
  citiesRankedForRf,
  isBraRsRegion,
} from "../geo/bra-rs-functional.js";
import { RESOLVED_COUNTRY_BY_CODE, tierForCountry } from "../geo/countries.js";
import { geographicClubNames, placesForRegion } from "../geo/places.js";
import { TIER_DENSITY } from "../geo/tiers.js";
import type { CountryPackDef } from "../types.js";
import {
  assignStrategies,
  cupCompetition,
  generateAthletesForTeams,
  graphicsForTeams,
  hashSeed,
  leagueCompetition,
  teamRowsFromClubs,
} from "./common.js";

export function parseRegionScope(
  scope: string,
): { countryCode: string; regionCode: string } | null {
  const idx = scope.indexOf("-");
  if (idx <= 0) return null;
  return {
    countryCode: scope.slice(0, idx),
    regionCode: scope.slice(idx + 1),
  };
}

export function resolveAdmin1(countryCode: string, regionCode: string): Admin1Def | null {
  const tier = tierForCountry(countryCode);
  const density = TIER_DENSITY[tier];
  return (
    admin1ForCountry(countryCode, tier, density.regions).find((r) => r.code === regionCode) ?? null
  );
}

export function regionLocalLinks(countryCode: string, region: Admin1Def): DataPackSlotLink[] {
  const country = RESOLVED_COUNTRY_BY_CODE.get(countryCode);
  if (!country) return [];
  const tier = tierForCountry(countryCode);
  const density = TIER_DENSITY[tier];
  const places = placesForRegion(region, country.culture, density.localsPerRegion, countryCode);
  const scopePrefix = `${countryCode}-${region.code}`;
  const serieAId = `${scopePrefix.toLowerCase()}_a`;
  return places.map((place) => {
    const localScope = `${scopePrefix}-${place.code}`;
    return {
      competitionId: serieAId,
      targetType: "local" as const,
      targetScope: localScope,
      slots: 1,
      mode: "qualification" as const,
      source: { kind: "champion" as const, competitionId: `${localScope.toLowerCase()}_div1` },
      initialResolution: "exports" as const,
    };
  });
}

export function buildRegionPack(scope: string, seed = 1): DataPack {
  const parsed = parseRegionScope(scope);
  if (!parsed) throw new Error(`Invalid region scope: ${scope}`);
  const { countryCode, regionCode } = parsed;
  const country = RESOLVED_COUNTRY_BY_CODE.get(countryCode);
  if (!country) throw new Error(`Unknown country for region: ${countryCode}`);
  const region = resolveAdmin1(countryCode, regionCode);
  if (!region) throw new Error(`Unknown region ${regionCode} in ${countryCode}`);

  const tier = tierForCountry(countryCode);
  const density = TIER_DENSITY[tier];
  const packId = regionPackId(countryCode, regionCode);
  const pyramidId = `region:${scope}`;
  const lower = scope.toLowerCase();

  const places = placesForRegion(
    region,
    country.culture,
    Math.max(density.localsPerRegion, 4),
    countryCode,
  );
  const isRs = isBraRsRegion(countryCode, regionCode);
  if (isRs) {
    return buildBraRsRegionPack({
      scope,
      countryCode,
      regionCode,
      region,
      country,
      packId,
      pyramidId,
      seed,
    });
  }

  const needed = density.regionDiv1 + (density.regionDiv2 ?? 0);
  const clubSeeds = geographicClubNames(
    places.map((p) => p.name),
    needed,
    country.culture,
    region.name,
  );
  const clubs = buildClubs(
    `${countryCode.toLowerCase()}_${regionCode.toLowerCase()}`,
    clubSeeds.map((club, idx) => [
      club.name,
      club.shortName,
      (idx < density.regionDiv1 ? 1 : 2) as 1 | 2,
      Math.round(4800 - idx * 40 + (tier === "A" ? 600 : tier === "B" ? 250 : 0)),
      region.name,
    ]),
  );

  const div1 = clubs.filter((c) => c.tier === 1).slice(0, density.regionDiv1);
  const div2 =
    density.regionDiv2 != null
      ? clubs.filter((c) => c.tier === 2).slice(0, density.regionDiv2)
      : [];
  const regionClubs = [...div1, ...div2];

  let teams = teamRowsFromClubs(regionClubs, {
    countryId: countryCode,
    regionId: `${countryCode}-${regionCode}`,
    territoryId: `${countryCode}-${regionCode}`,
    balanceScale: 0.45,
  });
  teams = assignStrategies(teams, hashSeed(packId, seed));

  const a1Id = `${lower}_a`;
  const a2Id = `${lower}_b`;
  const cupId = `${lower}_cup`;

  const competitions: DataPackCompetition[] = [
    leagueCompetition({
      id: a1Id,
      name: `${region.name} Série A`,
      shortName: `${region.shortName} A`,
      code: `${regionCode.slice(0, 2)}A`,
      teamIds: div1.map((c) => c.slug),
      tier: 1,
      calendarType: country.calendarType,
      startMonth: country.startMonth,
      endMonth: country.endMonth,
      ...(density.regionDiv2 != null ? { relegationSlots: 2 } : {}),
      pyramidId,
      countryId: countryCode,
      regionId: `${countryCode}-${regionCode}`,
      territoryId: `${countryCode}-${regionCode}`,
    }),
  ];

  if (density.regionDiv2 != null && div2.length > 0) {
    competitions.push(
      leagueCompetition({
        id: a2Id,
        name: `${region.name} Série B`,
        shortName: `${region.shortName} B`,
        code: `${regionCode.slice(0, 2)}B`,
        teamIds: div2.map((c) => c.slug),
        tier: 2,
        calendarType: country.calendarType,
        startMonth: country.startMonth,
        endMonth: country.endMonth,
        promotionSlots: 2,
        pyramidId,
        countryId: countryCode,
        regionId: `${countryCode}-${regionCode}`,
        territoryId: `${countryCode}-${regionCode}`,
      }),
    );
  }

  competitions.push(
    cupCompetition({
      id: cupId,
      name: `Copa ${region.name}`,
      shortName: `Copa ${region.shortName}`,
      code: `C${regionCode.slice(0, 2)}`,
      teamIds: regionClubs.map((c) => c.slug),
      calendarType: country.calendarType,
      startMonth: country.cupStartMonth,
      endMonth: country.cupEndMonth,
      pyramidId,
      countryId: countryCode,
      regionId: `${countryCode}-${regionCode}`,
      territoryId: `${countryCode}-${regionCode}`,
    }),
  );

  const ranking = div1.map((c) => c.slug);
  const athletes = generateAthletesForTeams(
    teams,
    country.culture,
    hashSeed(packId, seed, "ath"),
    countryCode,
  );
  const links = regionLocalLinks(countryCode, region);
  const fallbackTeams: Record<string, typeof teams> = {};
  for (const link of links) {
    fallbackTeams[link.targetScope] = teams.slice(0, link.slots).map((team, index) => ({
      ...team,
      id: `fb_${scope.toLowerCase()}_${link.targetScope.toLowerCase()}_${index + 1}`,
      name: `${link.targetScope} Regional Qualifier ${index + 1}`,
      shortName: `${link.targetScope} Q${index + 1}`,
      canonicalId: `fb_${scope.toLowerCase()}_${link.targetScope.toLowerCase()}_${index + 1}`,
    }));
  }

  return {
    manifest: {
      schemaVersion: 2,
      id: packId,
      name: region.name,
      shortName: region.shortName,
      code: scope,
      version: DEFAULT_WORLD_VERSION,
      type: "region",
      scope: {
        code: scope,
        parentScope: countryCode,
        countryCode,
        regionCode: scope,
        continentCode: country.continent,
        territoryId: `${countryCode}-${regionCode}`,
      },
      playable: true,
      standalone: true,
      sport: "football",
      license: DEFAULT_WORLD_LICENSE,
      author: DEFAULT_WORLD_AUTHOR,
      description: `Regional geographic pyramid for ${region.name}, ${country.name}.`,
      ...(links.length > 0 ? { links } : {}),
      ...(Object.keys(fallbackTeams).length > 0 ? { fallbackTeams } : {}),
      exports: {
        ranking,
        champions: { [a1Id]: ranking[0] ?? "" },
        cupWinners: { [cupId]: ranking[0] ?? "" },
        rankingsByCompetition: {
          [a1Id]: ranking,
          ...(div2.length > 0 ? { [a2Id]: div2.map((c) => c.slug) } : {}),
        },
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

/** Rio Grande do Sul canon: Gauchão A/B/C (3×12) + Copa + 9 mesorregiões (liga 10) with links. */
function buildBraRsRegionPack(opts: {
  scope: string;
  countryCode: string;
  regionCode: string;
  region: Admin1Def;
  country: CountryPackDef;
  packId: string;
  pyramidId: string;
  seed: number;
}): DataPack {
  const { scope, countryCode, region, country, packId, pyramidId, seed } = opts;
  const lower = scope.toLowerCase();
  const stateSlots = BRA_RS_STATE_DIVISIONS * BRA_RS_STATE_CLUBS_PER_DIV;
  const rsCities = braRsCitiesByPopulation();
  const clubs = braRsCityClubSeeds(rsCities).map((club, idx) => ({
    ...club,
    tier: (idx < BRA_RS_STATE_CLUBS_PER_DIV ? 1 : idx < BRA_RS_STATE_CLUBS_PER_DIV * 2 ? 2 : 3) as
      1 | 2 | 3,
    regionName: region.name,
  }));

  const divA = clubs.slice(0, BRA_RS_STATE_CLUBS_PER_DIV);
  const divB = clubs.slice(BRA_RS_STATE_CLUBS_PER_DIV, BRA_RS_STATE_CLUBS_PER_DIV * 2);
  const divC = clubs.slice(BRA_RS_STATE_CLUBS_PER_DIV * 2, stateSlots);
  const gauchaoClubs = [...divA, ...divB, ...divC];

  let teams = teamRowsFromClubs(clubs, {
    countryId: countryCode,
    regionId: scope,
    territoryId: scope,
    balanceScale: 0.45,
  });
  teams = assignStrategies(teams, hashSeed(packId, seed));

  const aId = `${lower}_a`;
  const bId = `${lower}_b`;
  const cId = `${lower}_c`;
  const cupId = `${lower}_cup`;

  const competitions: DataPackCompetition[] = [
    leagueCompetition({
      id: aId,
      name: "Gauchão Série A",
      shortName: "Gauchão A",
      code: "RSA",
      teamIds: divA.map((c) => c.slug),
      tier: 1,
      calendarType: country.calendarType,
      startMonth: country.startMonth,
      endMonth: country.endMonth,
      relegationSlots: BRA_RS_RELEGATION_SLOTS,
      pyramidId,
      countryId: countryCode,
      regionId: scope,
      territoryId: scope,
    }),
    leagueCompetition({
      id: bId,
      name: "Gauchão Série B",
      shortName: "Gauchão B",
      code: "RSB",
      teamIds: divB.map((c) => c.slug),
      tier: 2,
      calendarType: country.calendarType,
      startMonth: country.startMonth,
      endMonth: country.endMonth,
      promotionSlots: BRA_RS_RELEGATION_SLOTS,
      relegationSlots: BRA_RS_RELEGATION_SLOTS,
      pyramidId,
      countryId: countryCode,
      regionId: scope,
      territoryId: scope,
    }),
    leagueCompetition({
      id: cId,
      name: "Gauchão Série C",
      shortName: "Gauchão C",
      code: "RSC",
      teamIds: divC.map((c) => c.slug),
      tier: 3,
      calendarType: country.calendarType,
      startMonth: country.startMonth,
      endMonth: country.endMonth,
      promotionSlots: BRA_RS_RELEGATION_SLOTS,
      pyramidId,
      countryId: countryCode,
      regionId: scope,
      territoryId: scope,
    }),
    cupCompetition({
      id: cupId,
      name: "Copa do Rio Grande do Sul",
      shortName: "Copa do RS",
      code: "CRS",
      teamIds: gauchaoClubs.map((c) => c.slug),
      calendarType: country.calendarType,
      startMonth: country.cupStartMonth,
      endMonth: country.cupEndMonth,
      pyramidId,
      countryId: countryCode,
      regionId: scope,
      territoryId: scope,
    }),
  ];

  const territories: DataPackTerritory[] = [];
  const links: DataPackSlotLink[] = [];
  const rankingsByCompetition: Record<string, string[]> = {
    [aId]: divA.map((c) => c.slug),
    [bId]: divB.map((c) => c.slug),
    [cId]: divC.map((c) => c.slug),
  };
  const champions: Record<string, string> = {
    [aId]: divA[0]?.slug ?? "",
    [bId]: divB[0]?.slug ?? "",
    [cId]: divC[0]?.slug ?? "",
  };

  for (const rf of BRA_RS_FUNCTIONAL_REGIONS) {
    const localScope = `${scope}-${rf.code}`;
    const localLower = localScope.toLowerCase();
    const div1Id = `${localLower}_div1`;
    territories.push({
      id: localScope,
      parentId: scope,
      kind: "local",
      name: rf.name,
      shortName: rf.shortName,
      code: rf.code,
    });
    const rfCities = citiesRankedForRf(rf, BRA_RS_MESO_CLUBS);
    const rfTeamIds = rfCities.map((c) => braRsCityClubId(c.name));
    competitions.push(
      leagueCompetition({
        id: div1Id,
        name: `Liga ${rf.name}`,
        shortName: `Liga ${rf.shortName}`,
        code: `${rf.code}L`,
        teamIds: rfTeamIds,
        tier: 1,
        legs: 2,
        calendarType: country.calendarType,
        startMonth: country.startMonth,
        endMonth: country.endMonth,
        pyramidId: `local:${localScope}`,
        countryId: countryCode,
        regionId: scope,
        territoryId: localScope,
      }),
    );
    rankingsByCompetition[div1Id] = rfTeamIds;
    champions[div1Id] = rfTeamIds[0] ?? "";
    // Mesorregião classifies into Gauchão Série C (and feeds the state cup story).
    links.push({
      competitionId: cId,
      targetType: "local",
      targetScope: localScope,
      slots: 1,
      mode: "qualification",
      source: { kind: "champion", competitionId: div1Id },
      initialResolution: "exports",
    });
  }

  const ranking = divA.map((c) => c.slug);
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
      name: region.name,
      shortName: region.shortName,
      code: scope,
      version: DEFAULT_WORLD_VERSION,
      type: "region",
      scope: {
        code: scope,
        parentScope: countryCode,
        countryCode,
        regionCode: scope,
        continentCode: country.continent,
        territoryId: scope,
      },
      playable: true,
      standalone: true,
      sport: "football",
      license: DEFAULT_WORLD_LICENSE,
      author: DEFAULT_WORLD_AUTHOR,
      description:
        "Rio Grande do Sul: Gauchão A/B/C (3×12) + Copa do RS + 9 mesorregiões (liga de 10) com classificação para a Série C. Clubes = municípios.",
      links,
      exports: {
        ranking,
        champions: {
          ...champions,
        },
        cupWinners: { [cupId]: ranking[0] ?? "" },
        rankingsByCompetition,
      },
      files: {
        teams: "teams.csv",
        athletes: "athletes.csv",
        competitions: "competitions.json",
        graphics: "graphics.json",
        territories: "territories.json",
      },
      competitionSchemaVersion: 2,
    },
    teams,
    athletes,
    competitions,
    graphics: graphicsForTeams(teams),
    territories,
  };
}

export function listLocalScopesForRegion(scope: string): string[] {
  const parsed = parseRegionScope(scope);
  if (!parsed) return [];
  const country = RESOLVED_COUNTRY_BY_CODE.get(parsed.countryCode);
  const region = resolveAdmin1(parsed.countryCode, parsed.regionCode);
  if (!country || !region) return [];
  const tier = tierForCountry(parsed.countryCode);
  const density = TIER_DENSITY[tier];
  return placesForRegion(region, country.culture, density.localsPerRegion, parsed.countryCode).map(
    (p) => `${scope}-${p.code}`,
  );
}

export function localPackIdForScope(localScope: string): string {
  const parts = localScope.split("-");
  if (parts.length < 3) return localPackId(localScope, "X", "Y");
  const [country, region, ...rest] = parts;
  return localPackId(country!, region!, rest.join("-"));
}
