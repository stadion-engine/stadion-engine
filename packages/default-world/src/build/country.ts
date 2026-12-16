// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack, DataPackSlotLink } from "@stadion-engine/data";
import {
  countryPackId,
  DEFAULT_WORLD_AUTHOR,
  DEFAULT_WORLD_LICENSE,
  DEFAULT_WORLD_VERSION,
  regionPackId,
} from "../constants.js";
import { admin1ForCountry } from "../geo/admin1.js";
import { RESOLVED_COUNTRY_BY_CODE, tierForCountry } from "../geo/countries.js";
import { TIER_DENSITY } from "../geo/tiers.js";
import { buildClubs } from "../data/club-helper.js";
import {
  assignStrategies,
  cupCompetition,
  generateAthletesForTeams,
  graphicsForTeams,
  hashSeed,
  leagueCompetition,
  teamRowsFromClubs,
} from "./common.js";

export function countryRegionLinks(countryCode: string): DataPackSlotLink[] {
  const country = RESOLVED_COUNTRY_BY_CODE.get(countryCode);
  if (!country) return [];
  const tier = tierForCountry(countryCode);
  const density = TIER_DENSITY[tier];
  const regions = admin1ForCountry(countryCode, tier, density.regions);
  const links: DataPackSlotLink[] = [];
  for (const region of regions) {
    const scope = `${countryCode}-${region.code}`;
    links.push({
      competitionId: country.div1.id,
      targetType: "region",
      targetScope: scope,
      slots: 1,
      mode: "qualification",
      source: { kind: "champion", competitionId: `${scope.toLowerCase()}_a1` },
      initialResolution: "exports",
    });
  }
  return links;
}

export function buildCountryPack(countryCode: string, seed = 1): DataPack {
  const country = RESOLVED_COUNTRY_BY_CODE.get(countryCode);
  if (!country) {
    throw new Error(`Unknown country code: ${countryCode}`);
  }
  const tier = tierForCountry(countryCode);
  const density = TIER_DENSITY[tier];
  const packId = countryPackId(countryCode);
  const pyramidId = `country:${countryCode}`;

  let clubs = [...country.clubs];
  const needed = density.countryDiv1 + (density.countryDiv2 ?? 0);
  if (clubs.length < needed) {
    const extra = buildClubs(
      countryCode.toLowerCase(),
      Array.from({ length: needed - clubs.length }, (_, i) => {
        const n = clubs.length + i + 1;
        return [
          `${country.shortName} District ${n}`,
          `${country.code}${n}`,
          (n <= density.countryDiv1 ? 1 : 2) as 1 | 2,
          5500 - i * 20,
          country.name,
        ] as const;
      }),
    );
    clubs = [...clubs, ...extra];
  }
  clubs = clubs.slice(0, needed);

  const div1Clubs = clubs.filter((c) => c.tier === 1).slice(0, density.countryDiv1);
  let div2Clubs = clubs.filter((c) => c.tier === 2);
  if (density.countryDiv2 != null) {
    if (div2Clubs.length < density.countryDiv2) {
      const fromTier1 = clubs.filter((c) => c.tier === 1).slice(density.countryDiv1);
      div2Clubs = [...div2Clubs, ...fromTier1].slice(0, density.countryDiv2);
    } else {
      div2Clubs = div2Clubs.slice(0, density.countryDiv2);
    }
  } else {
    div2Clubs = [];
  }

  const allClubs = [...div1Clubs, ...div2Clubs];
  let teams = teamRowsFromClubs(allClubs, {
    countryId: countryCode,
    territoryId: countryCode,
  });
  teams = assignStrategies(teams, hashSeed(packId, seed));

  const competitions = [
    leagueCompetition({
      id: country.div1.id,
      name: country.div1.name,
      shortName: country.div1.shortName,
      code: country.div1.code,
      teamIds: div1Clubs.map((c) => c.slug),
      tier: 1,
      calendarType: country.calendarType,
      startMonth: country.startMonth,
      endMonth: country.endMonth,
      ...(density.countryDiv2 != null && country.promotionSlots
        ? {
            relegationSlots: country.promotionSlots,
          }
        : {}),
      pyramidId,
      countryId: countryCode,
      territoryId: countryCode,
    }),
  ];

  if (country.div2 && density.countryDiv2 != null) {
    competitions.push(
      leagueCompetition({
        id: country.div2.id,
        name: country.div2.name,
        shortName: country.div2.shortName,
        code: country.div2.code,
        teamIds: div2Clubs.map((c) => c.slug),
        tier: 2,
        calendarType: country.calendarType,
        startMonth: country.startMonth,
        endMonth: country.endMonth,
        promotionSlots: country.promotionSlots ?? density.promotionSlots,
        pyramidId,
        countryId: countryCode,
        territoryId: countryCode,
      }),
    );
  }

  competitions.push(
    cupCompetition({
      id: country.cup.id,
      name: country.cup.name,
      shortName: country.cup.shortName,
      code: country.cup.code,
      teamIds: allClubs.map((c) => c.slug),
      calendarType: country.calendarType,
      startMonth: country.cupStartMonth,
      endMonth: country.cupEndMonth,
      pyramidId,
      countryId: countryCode,
      territoryId: countryCode,
      legs: 1,
    }),
  );

  const links = countryRegionLinks(countryCode).map((link) => ({
    ...link,
    // Ensure targetScope matches region pack scope codes.
    targetScope: link.targetScope,
  }));

  // Annotate links with resolved region pack awareness via fallbackTeams empty — resolver handles missing.
  const ranking = div1Clubs.map((c) => c.slug);
  const athletes = generateAthletesForTeams(
    teams,
    country.culture,
    hashSeed(packId, seed, "ath"),
    countryCode,
  );

  const fallbackTeams: Record<string, typeof teams> = {};
  for (const link of links) {
    fallbackTeams[link.targetScope] = teams.slice(0, link.slots).map((team, index) => ({
      ...team,
      id: `fb_${countryCode.toLowerCase()}_${link.targetScope.toLowerCase()}_${index + 1}`,
      name: `${link.targetScope} National Qualifier ${index + 1}`,
      shortName: `${link.targetScope} Q${index + 1}`,
      canonicalId: `fb_${countryCode.toLowerCase()}_${link.targetScope.toLowerCase()}_${index + 1}`,
    }));
  }

  return {
    manifest: {
      schemaVersion: 2,
      id: packId,
      name: country.name,
      shortName: country.shortName,
      code: countryCode,
      version: DEFAULT_WORLD_VERSION,
      type: "country",
      scope: {
        code: countryCode,
        countryCode,
        continentCode: country.continent,
        territoryId: countryCode,
        parentScope: country.continent,
      },
      playable: true,
      standalone: true,
      sport: "football",
      license: DEFAULT_WORLD_LICENSE,
      author: DEFAULT_WORLD_AUTHOR,
      description: `Geographic national pyramid for ${country.name}. Clubs are cities/districts/municipalities — no club trademarks.`,
      links,
      fallbackTeams,
      exports: {
        ranking,
        champions: { [country.div1.id]: ranking[0] ?? "" },
        cupWinners: { [country.cup.id]: ranking[0] ?? "" },
        rankingsByCompetition: {
          [country.div1.id]: ranking,
          ...(country.div2 ? { [country.div2.id]: div2Clubs.map((c) => c.slug) } : {}),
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

export function listRegionScopesForCountry(countryCode: string): string[] {
  const tier = tierForCountry(countryCode);
  const density = TIER_DENSITY[tier];
  return admin1ForCountry(countryCode, tier, density.regions).map(
    (r) => `${countryCode}-${r.code}`,
  );
}

export function regionPackIdForScope(scope: string): string {
  const [country, region] = scope.split("-");
  if (!country || !region) return regionPackId(scope, "X");
  return regionPackId(country, region);
}
