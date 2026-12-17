// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack, DataPackCompetition, DataPackSlotLink } from "@stadion-engine/data";
import {
  DEFAULT_WORLD_AUTHOR,
  DEFAULT_WORLD_LICENSE,
  DEFAULT_WORLD_VERSION,
  localPackId,
  regionPackId,
} from "../constants.js";
import { buildClubs } from "../data/club-helper.js";
import { admin1ForCountry, type Admin1Def } from "../geo/admin1.js";
import { BRA_RS_GEO_DIVISIONS, isBraRsRegion } from "../geo/bra-rs-functional.js";
import { regionCompetitionTitles } from "../geo/bra-uf-gentilics.js";
import { curatedCitiesForScope, hasCuratedRegionalCities } from "../geo/cities.js";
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
import { buildBraRsRegionPack } from "./bra-rs-region-pack.js";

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
  // Brazilian locals (except RS Norte/Sul embedded in the region pack) are not separate modules.
  if (countryCode === "BRA") return [];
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
  const cityNames = curatedCitiesForScope(countryCode, regionCode);
  const fallbackNames = [region.name, country.name, country.shortName].filter(
    (name, index, all) =>
      Boolean(name?.trim()) &&
      all.findIndex((other) => other.toLowerCase() === name.toLowerCase()) === index,
  );
  let placePool = cityNames.length > 0 ? [...cityNames] : [...fallbackNames];
  // Country-wide pools are shared by sibling regions — rotate so they do not clone
  // the same first N cities. Dedicated regional lists keep their curated order.
  if (cityNames.length > 0 && !hasCuratedRegionalCities(countryCode, regionCode)) {
    const regionIndex = Math.max(
      0,
      admin1ForCountry(countryCode, tier, density.regions).findIndex((r) => r.code === regionCode),
    );
    const offset = regionIndex % placePool.length;
    placePool = [...placePool.slice(offset), ...placePool.slice(0, offset)];
  }
  const clubSeeds = geographicClubNames(placePool, needed, country.culture, region.name);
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
  const titles = regionCompetitionTitles(countryCode, regionCode, region.name, region.shortName);
  const divA = titles.div("A");
  const divB = titles.div("B");

  const competitions: DataPackCompetition[] = [
    leagueCompetition({
      id: a1Id,
      name: divA.name,
      shortName: divA.shortName,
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
        name: divB.name,
        shortName: divB.shortName,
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
      name: titles.cup.name,
      shortName: titles.cup.shortName,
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

export function listLocalScopesForRegion(scope: string): string[] {
  const parsed = parseRegionScope(scope);
  if (!parsed) return [];
  // RS Norte/Sul feeders live inside the region pack — expose scopes for local builder/tests.
  if (isBraRsRegion(parsed.countryCode, parsed.regionCode)) {
    return BRA_RS_GEO_DIVISIONS.map((geo) => `${scope}-${geo.code}`);
  }
  // Other Brazilian UFs: no separate local modules (avoids leftover fake "city zone" leagues).
  if (parsed.countryCode === "BRA") return [];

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
