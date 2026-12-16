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
  braRsCitiesByPopulation,
  braRsCityClubId,
  braRsCityClubSeeds,
  citiesRankedForRf,
  isBraRsRegion,
} from "../geo/bra-rs-functional.js";
import { RESOLVED_COUNTRY_BY_CODE, tierForCountry } from "../geo/countries.js";
import { geographicClubNames, placesForRegion } from "../geo/places.js";
import { TIER_DENSITY } from "../geo/tiers.js";
import type { ClubSeedDef } from "../types.js";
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
  const needed = density.regionDiv1 + (density.regionDiv2 ?? 0);
  const isRs = isBraRsRegion(countryCode, regionCode);
  const rsCities = isRs ? braRsCitiesByPopulation() : null;

  let clubs: ClubSeedDef[];
  if (rsCities) {
    // All municipalities once — Gauchão + RF leagues share the same club ids.
    clubs = braRsCityClubSeeds(rsCities).map((club, idx) => ({
      ...club,
      tier: (idx < density.regionDiv1 ? 1 : 2) as 1 | 2,
      regionName: region.name,
    }));
  } else {
    const clubSeeds = geographicClubNames(
      places.map((p) => p.name),
      needed,
      country.culture,
      region.name,
    );
    clubs = buildClubs(
      `${countryCode.toLowerCase()}_${regionCode.toLowerCase()}`,
      clubSeeds.map((club, idx) => [
        club.name,
        club.shortName,
        (idx < density.regionDiv1 ? 1 : 2) as 1 | 2,
        Math.round(4800 - idx * 40 + (tier === "A" ? 600 : tier === "B" ? 250 : 0)),
        region.name,
      ]),
    );
  }

  const div1 = clubs.filter((c) => c.tier === 1).slice(0, density.regionDiv1);
  const div2 =
    density.regionDiv2 != null
      ? clubs.filter((c) => c.tier === 2).slice(0, density.regionDiv2)
      : [];
  const gauchaoClubs = [...div1, ...div2];
  // RS region pack carries every city club so RF competitions resolve without
  // requiring the separate local packs to be selected.
  const packClubs = isRs ? clubs : gauchaoClubs;

  let teams = teamRowsFromClubs(packClubs, {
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
      name: isRs ? "Gauchão Série A" : `${region.name} Série A`,
      shortName: isRs ? "Gauchão A" : `${region.shortName} A`,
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
        name: isRs ? "Gauchão Série B" : `${region.name} Série B`,
        shortName: isRs ? "Gauchão B" : `${region.shortName} B`,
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
      name: isRs ? "Copa do Rio Grande do Sul" : `Copa ${region.name}`,
      shortName: isRs ? "Copa do RS" : `Copa ${region.shortName}`,
      code: `C${regionCode.slice(0, 2)}`,
      teamIds: gauchaoClubs.map((c) => c.slug),
      calendarType: country.calendarType,
      startMonth: country.cupStartMonth,
      endMonth: country.cupEndMonth,
      pyramidId,
      countryId: countryCode,
      regionId: `${countryCode}-${regionCode}`,
      territoryId: `${countryCode}-${regionCode}`,
    }),
  );

  const territories: DataPackTerritory[] = [];
  if (isRs) {
    for (const rf of BRA_RS_FUNCTIONAL_REGIONS) {
      const localScope = `${scope}-${rf.code}`;
      const localLower = localScope.toLowerCase();
      territories.push({
        id: localScope,
        parentId: scope,
        kind: "local",
        name: rf.name,
        shortName: rf.shortName,
        code: rf.code,
      });
      const rfCities = citiesRankedForRf(rf, density.localDiv1);
      const rfTeamIds = rfCities.map((c) => braRsCityClubId(c.name));
      competitions.push(
        leagueCompetition({
          id: `${localLower}_div1`,
          name: `Liga ${rf.name}`,
          shortName: `Liga ${rf.shortName}`,
          code: `${rf.code.slice(0, 2)}1`,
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
        cupCompetition({
          id: `${localLower}_cup`,
          name: `Copa ${rf.name}`,
          shortName: `Copa ${rf.shortName}`,
          code: `C${rf.code.slice(0, 2)}`,
          teamIds: rfTeamIds,
          calendarType: country.calendarType,
          startMonth: country.cupStartMonth,
          endMonth: country.cupEndMonth,
          pyramidId: `local:${localScope}`,
          countryId: countryCode,
          regionId: scope,
          territoryId: localScope,
        }),
      );
    }
  }

  const ranking = div1.map((c) => c.slug);
  const athletes = generateAthletesForTeams(
    teams,
    country.culture,
    hashSeed(packId, seed, "ath"),
    countryCode,
  );
  // RS embeds RF leagues inside this pack — no child-module links/fallbacks (avoids
  // "BRA-RIOG-RF1 Q1" ghost clubs and duplicate competitions when locals are also loaded).
  const links = isRs ? [] : regionLocalLinks(countryCode, region);
  const fallbackTeams: Record<string, typeof teams> = {};
  if (!isRs) {
    for (const link of links) {
      fallbackTeams[link.targetScope] = teams.slice(0, link.slots).map((team, index) => ({
        ...team,
        id: `fb_${scope.toLowerCase()}_${link.targetScope.toLowerCase()}_${index + 1}`,
        name: `${link.targetScope} Regional Qualifier ${index + 1}`,
        shortName: `${link.targetScope} Q${index + 1}`,
        canonicalId: `fb_${scope.toLowerCase()}_${link.targetScope.toLowerCase()}_${index + 1}`,
      }));
    }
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
      description: isRs
        ? "Rio Grande do Sul: Gauchão + Copa do RS + 9 Regiões Funcionais de Planejamento (municípios como clubes)."
        : `Regional geographic pyramid for ${region.name}, ${country.name}.`,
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
        ...(territories.length > 0 ? { territories: "territories.json" } : {}),
      },
      competitionSchemaVersion: 2,
    },
    teams,
    athletes,
    competitions,
    graphics: graphicsForTeams(teams),
    ...(territories.length > 0 ? { territories } : {}),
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
