// SPDX-License-Identifier: AGPL-3.0-or-later
import type {
  DataPack,
  DataPackCompetition,
  DataPackFeederBridge,
  DataPackTerritory,
} from "@stadion-engine/data";
import {
  DEFAULT_WORLD_AUTHOR,
  DEFAULT_WORLD_LICENSE,
  DEFAULT_WORLD_VERSION,
} from "../constants.js";
import {
  BRA_RS_GEO_ADJACENCY,
  BRA_RS_GEO_CLUBS,
  BRA_RS_GEO_CLUBS_MAX,
  BRA_RS_GEO_CLUBS_MIN,
  BRA_RS_GEO_DIVISIONS,
  BRA_RS_GEO_LEAF_ADJACENCY,
  BRA_RS_GEO_LEAF_CLUBS,
  BRA_RS_GEO_LEAF_CLUBS_MAX,
  BRA_RS_GEO_LEAF_CLUBS_MIN,
  BRA_RS_GEO_LEAF_DIVISIONS,
  BRA_RS_GEO_STEP5_ADJACENCY,
  BRA_RS_GEO_STEP5_CLUBS,
  BRA_RS_GEO_STEP5_DIVISIONS,
  BRA_RS_GEO_SUB_ADJACENCY,
  BRA_RS_GEO_SUB_DIVISIONS,
  BRA_RS_GEO_WING_CLUBS,
  BRA_RS_NATIONAL_SLOTS,
  BRA_RS_RELEGATION_SLOTS,
  BRA_RS_STATE_CLUBS_PER_DIV,
  braRsCitiesByPopulation,
  braRsCitiesForGeo,
  braRsCitiesForLeafGeo,
  braRsCitiesForStep5Geo,
  braRsCitiesForSubGeo,
  braRsCityClubId,
  braRsCityClubSeeds,
  braRsHomeGeoForCity,
  braRsHomeLeafGeoForCity,
  braRsHomeStep5GeoForCity,
  braRsHomeSubGeoForCity,
  braRsLongitudeSplitForLeafGeo,
  braRsNationalClubCities,
  braRsOccupiedAboveFeedersNameSet,
  braRsReserveCitiesForGeo,
  braRsStateClubCities,
  braRsStep2OccupiedNameSet,
  braRsStep3OccupiedNameSet,
  citiesRankedForGeoLeague,
  citiesRankedForLeafGeoLeague,
  citiesRankedForSubGeoLeague,
  type RsGeoStep5Code,
} from "../geo/bra-rs-functional.js";
import { regionCompetitionTitles } from "../geo/bra-uf-gentilics.js";
import type { Admin1Def } from "../geo/admin1.js";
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

/**
 * Rio Grande do Sul English-style pyramid through step 5:
 * national bench → Gaúcho A–D (16) → Norte/Sul (16) → wings (14) → leaves (12) → step5 (12).
 * Remaining municipalities are reserves only (no league).
 */
export function buildBraRsRegionPack(opts: {
  scope: string;
  countryCode: string;
  regionCode: string;
  region: Admin1Def;
  country: CountryPackDef;
  packId: string;
  pyramidId: string;
  seed: number;
}): DataPack {
  const { scope, countryCode, regionCode, region, country, packId, pyramidId, seed } = opts;
  const lower = scope.toLowerCase();
  const nationalCities = braRsNationalClubCities();
  const stateCities = braRsStateClubCities();
  const aboveFeeders = braRsOccupiedAboveFeedersNameSet();
  const rsCities = braRsCitiesByPopulation();

  const clubs = braRsCityClubSeeds(rsCities).map((club) => {
    const nationalIdx = nationalCities.findIndex((c) => braRsCityClubId(c.name) === club.slug);
    if (nationalIdx >= 0) {
      return { ...club, tier: 1 as const, regionName: region.name };
    }
    const stateIdx = stateCities.findIndex((c) => braRsCityClubId(c.name) === club.slug);
    if (stateIdx >= 0) {
      const tier = (Math.floor(stateIdx / BRA_RS_STATE_CLUBS_PER_DIV) + 1) as 1 | 2 | 3 | 4;
      return { ...club, tier, regionName: region.name };
    }
    return { ...club, tier: 4 as const, regionName: region.name };
  });

  const stateClubDefs = braRsCityClubSeeds(stateCities).map((club, idx) => ({
    ...club,
    tier: (Math.floor(idx / BRA_RS_STATE_CLUBS_PER_DIV) + 1) as 1 | 2 | 3 | 4,
    regionName: region.name,
  }));
  const divA = stateClubDefs.slice(0, BRA_RS_STATE_CLUBS_PER_DIV);
  const divB = stateClubDefs.slice(BRA_RS_STATE_CLUBS_PER_DIV, BRA_RS_STATE_CLUBS_PER_DIV * 2);
  const divC = stateClubDefs.slice(BRA_RS_STATE_CLUBS_PER_DIV * 2, BRA_RS_STATE_CLUBS_PER_DIV * 3);
  const divD = stateClubDefs.slice(BRA_RS_STATE_CLUBS_PER_DIV * 3, BRA_RS_STATE_CLUBS_PER_DIV * 4);
  const stateClubs = [...divA, ...divB, ...divC, ...divD];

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
  const dId = `${lower}_d`;
  const cupId = `${lower}_cup`;

  const titles = regionCompetitionTitles(countryCode, regionCode, region.name, region.shortName);
  const titleA = titles.div("A");
  const titleB = titles.div("B");
  const titleC = titles.div("C");
  const titleD = titles.div("D");

  const competitions: DataPackCompetition[] = [
    leagueCompetition({
      id: aId,
      name: titleA.name,
      shortName: titleA.shortName,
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
      name: titleB.name,
      shortName: titleB.shortName,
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
      name: titleC.name,
      shortName: titleC.shortName,
      code: "RSC",
      teamIds: divC.map((c) => c.slug),
      tier: 3,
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
      id: dId,
      name: titleD.name,
      shortName: titleD.shortName,
      code: "RSD",
      teamIds: divD.map((c) => c.slug),
      tier: 4,
      calendarType: country.calendarType,
      startMonth: country.startMonth,
      endMonth: country.endMonth,
      promotionSlots: BRA_RS_RELEGATION_SLOTS,
      // Access from Norte/Sul via feederBridges.
      relegationSlots: BRA_RS_RELEGATION_SLOTS,
      pyramidId,
      countryId: countryCode,
      regionId: scope,
      territoryId: scope,
    }),
    cupCompetition({
      id: cupId,
      name: titles.cup.name,
      shortName: titles.cup.shortName,
      code: "CRS",
      teamIds: stateClubs.map((c) => c.slug),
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
  const rankingsByCompetition: Record<string, string[]> = {
    [aId]: divA.map((c) => c.slug),
    [bId]: divB.map((c) => c.slug),
    [cId]: divC.map((c) => c.slug),
    [dId]: divD.map((c) => c.slug),
  };
  const champions: Record<string, string> = {
    [aId]: divA[0]?.slug ?? "",
    [bId]: divB[0]?.slug ?? "",
    [cId]: divC[0]?.slug ?? "",
    [dId]: divD[0]?.slug ?? "",
  };

  const step2FeederIds: string[] = [];
  const homeRfByTeamId: Record<string, string> = {};
  const reserveTeamIdsByRf: Record<string, string[]> = {};
  const homeSubRfByTeamId: Record<string, string> = {};
  const reserveTeamIdsBySubRf: Record<string, string[]> = {};
  const homeLeafRfByTeamId: Record<string, string> = {};
  const reserveTeamIdsByLeafRf: Record<string, string[]> = {};
  const homeStep5RfByTeamId: Record<string, string> = {};
  const reserveTeamIdsByStep5Rf: Record<string, string[]> = {};
  const teamCoordsByTeamId: Record<string, { lat: number; lon: number }> = {};

  for (const city of rsCities) {
    const teamId = braRsCityClubId(city.name);
    const geo = braRsHomeGeoForCity(city.name);
    const sub = braRsHomeSubGeoForCity(city.name);
    const leaf = braRsHomeLeafGeoForCity(city.name);
    const step5 = braRsHomeStep5GeoForCity(city.name);
    if (geo) homeRfByTeamId[teamId] = geo;
    if (sub) homeSubRfByTeamId[teamId] = sub;
    if (leaf) homeLeafRfByTeamId[teamId] = leaf;
    if (step5) homeStep5RfByTeamId[teamId] = step5;
    teamCoordsByTeamId[teamId] = { lat: city.lat, lon: city.lon };
  }

  const step2CompetitionIdByGeo: Record<string, string> = {};
  for (const geo of BRA_RS_GEO_DIVISIONS) {
    const localScope = `${scope}-${geo.code}`;
    const div1Id = `${localScope.toLowerCase()}_div1`;
    step2CompetitionIdByGeo[geo.code] = div1Id;
    territories.push({
      id: localScope,
      parentId: scope,
      kind: "local",
      name: geo.name,
      shortName: geo.shortName,
      code: geo.sigla,
    });
    const geoCities = citiesRankedForGeoLeague(geo.code, BRA_RS_GEO_CLUBS, aboveFeeders);
    const geoTeamIds = geoCities.map((c) => braRsCityClubId(c.name));
    step2FeederIds.push(div1Id);
    reserveTeamIdsByRf[geo.code] = braRsReserveCitiesForGeo(geo.code).map((c) =>
      braRsCityClubId(c.name),
    );
    for (const city of braRsCitiesForGeo(geo.code)) {
      homeRfByTeamId[braRsCityClubId(city.name)] = geo.code;
    }
    competitions.push(
      leagueCompetition({
        id: div1Id,
        name: `Divisão Regional · ${geo.name.replace(/^Gaúcho /, "")}`,
        shortName: geo.shortName,
        code: geo.sigla,
        teamIds: geoTeamIds,
        tier: 1,
        legs: 2,
        calendarType: country.calendarType,
        startMonth: country.startMonth,
        endMonth: country.endMonth,
        relegationSlots: BRA_RS_RELEGATION_SLOTS,
        pyramidId: `local:${localScope}`,
        countryId: countryCode,
        regionId: scope,
        territoryId: localScope,
      }),
    );
    rankingsByCompetition[div1Id] = geoTeamIds;
    champions[div1Id] = geoTeamIds[0] ?? "";
  }

  const step2Occupied = braRsStep2OccupiedNameSet(aboveFeeders);
  const step3FeederIdsByParent: Record<string, string[]> = { NORTH: [], SOUTH: [] };
  const step3CompetitionIdByWing: Record<string, string> = {};

  for (const sub of BRA_RS_GEO_SUB_DIVISIONS) {
    const parentScope = `${scope}-${sub.parent}`;
    const localScope = `${scope}-${sub.code}`;
    const div1Id = `${localScope.toLowerCase()}_div1`;
    step3CompetitionIdByWing[sub.code] = div1Id;
    territories.push({
      id: localScope,
      parentId: parentScope,
      kind: "local",
      name: sub.name,
      shortName: sub.shortName,
      code: sub.sigla,
    });
    const wingCities = citiesRankedForSubGeoLeague(sub.code, BRA_RS_GEO_WING_CLUBS, step2Occupied);
    const wingTeamIds = wingCities.map((c) => braRsCityClubId(c.name));
    step3FeederIdsByParent[sub.parent]!.push(div1Id);
    for (const city of braRsCitiesForSubGeo(sub.code)) {
      homeSubRfByTeamId[braRsCityClubId(city.name)] = sub.code;
    }
    competitions.push(
      leagueCompetition({
        id: div1Id,
        name: `Divisão Regional · ${sub.name.replace(/^Gaúcho /, "")}`,
        shortName: sub.shortName,
        code: sub.sigla,
        teamIds: wingTeamIds,
        tier: 1,
        legs: 2,
        calendarType: country.calendarType,
        startMonth: country.startMonth,
        endMonth: country.endMonth,
        relegationSlots: BRA_RS_RELEGATION_SLOTS,
        pyramidId: `local:${localScope}`,
        countryId: countryCode,
        regionId: scope,
        territoryId: localScope,
      }),
    );
    rankingsByCompetition[div1Id] = wingTeamIds;
    champions[div1Id] = wingTeamIds[0] ?? "";
  }

  const step3Occupied = braRsStep3OccupiedNameSet(aboveFeeders);
  const step4FeederIdsByWing: Record<string, string[]> = {
    "NORTH-EAST": [],
    "NORTH-WEST": [],
    "SOUTH-EAST": [],
    "SOUTH-WEST": [],
  };
  const step4CompetitionIdByLeaf: Record<string, string> = {};

  for (const leaf of BRA_RS_GEO_LEAF_DIVISIONS) {
    const parentScope = `${scope}-${leaf.parent}`;
    const localScope = `${scope}-${leaf.code}`;
    const div1Id = `${localScope.toLowerCase()}_div1`;
    step4CompetitionIdByLeaf[leaf.code] = div1Id;
    territories.push({
      id: localScope,
      parentId: parentScope,
      kind: "local",
      name: leaf.name,
      shortName: leaf.shortName,
      code: leaf.sigla,
    });
    // Leave room under the leaf for two step-5 cells when the pool is thin.
    const eligibleInLeaf = braRsCitiesForLeafGeo(leaf.code).filter(
      (c) => !step3Occupied.has(c.name),
    ).length;
    const leafLimit = Math.min(
      BRA_RS_GEO_LEAF_CLUBS,
      Math.max(8, eligibleInLeaf - 2 * BRA_RS_GEO_STEP5_CLUBS),
    );
    const leafCities = citiesRankedForLeafGeoLeague(leaf.code, leafLimit, step3Occupied);
    const leafTeamIds = leafCities.map((c) => braRsCityClubId(c.name));
    step4FeederIdsByWing[leaf.parent]!.push(div1Id);
    for (const city of braRsCitiesForLeafGeo(leaf.code)) {
      homeLeafRfByTeamId[braRsCityClubId(city.name)] = leaf.code;
    }
    competitions.push(
      leagueCompetition({
        id: div1Id,
        name: `Divisão Regional · ${leaf.name.replace(/^Gaúcho /, "")}`,
        shortName: leaf.shortName,
        code: leaf.sigla,
        teamIds: leafTeamIds,
        tier: 1,
        legs: 2,
        calendarType: country.calendarType,
        startMonth: country.startMonth,
        endMonth: country.endMonth,
        relegationSlots: BRA_RS_RELEGATION_SLOTS,
        pyramidId: `local:${localScope}`,
        countryId: countryCode,
        regionId: scope,
        territoryId: localScope,
      }),
    );
    rankingsByCompetition[div1Id] = leafTeamIds;
    champions[div1Id] = leafTeamIds[0] ?? "";
  }

  // Occupied through step 4 = step3 + clubs actually placed in leaf leagues.
  const step4Occupied = new Set(step3Occupied);
  for (const leaf of BRA_RS_GEO_LEAF_DIVISIONS) {
    const leafCompId = step4CompetitionIdByLeaf[leaf.code]!;
    for (const id of rankingsByCompetition[leafCompId] ?? []) {
      const city = rsCities.find((c) => braRsCityClubId(c.name) === id);
      if (city) step4Occupied.add(city.name);
    }
  }
  const step5FeederIdsByLeaf: Record<string, string[]> = {};
  for (const leaf of BRA_RS_GEO_LEAF_DIVISIONS) {
    step5FeederIdsByLeaf[leaf.code] = [];
  }

  // Fill step-5 pairs per leaf with geographic preference + size balance.
  for (const leaf of BRA_RS_GEO_LEAF_DIVISIONS) {
    const cells = BRA_RS_GEO_STEP5_DIVISIONS.filter((c) => c.parent === leaf.code);
    const eastDef = cells.find((c) => c.side === "EAST")!;
    const westDef = cells.find((c) => c.side === "WEST")!;
    const splitLon = braRsLongitudeSplitForLeafGeo(leaf.code);
    const remainder = braRsCitiesForLeafGeo(leaf.code)
      .filter((c) => !step4Occupied.has(c.name))
      .sort((a, b) => b.population - a.population);
    const east: typeof remainder = [];
    const west: typeof remainder = [];
    for (const city of remainder) {
      const preferEast = city.lon >= splitLon;
      const primary = preferEast ? east : west;
      const secondary = preferEast ? west : east;
      if (primary.length < BRA_RS_GEO_STEP5_CLUBS) primary.push(city);
      else if (secondary.length < BRA_RS_GEO_STEP5_CLUBS) secondary.push(city);
    }
    // Balance toward 8+ when the leaf remainder is thin.
    while (east.length < 8 && west.length > east.length) east.push(west.pop()!);
    while (west.length < 8 && east.length > west.length) west.push(east.pop()!);

    const placed = new Set([...east, ...west].map((c) => c.name));
    for (const [def, bucket] of [
      [eastDef, east],
      [westDef, west],
    ] as const) {
      const parentScope = `${scope}-${def.parent}`;
      const localScope = `${scope}-${def.code}`;
      const div1Id = `${localScope.toLowerCase()}_div1`;
      territories.push({
        id: localScope,
        parentId: parentScope,
        kind: "local",
        name: def.name,
        shortName: def.shortName,
        code: def.sigla,
      });
      const cellTeamIds = bucket.map((c) => braRsCityClubId(c.name));
      step5FeederIdsByLeaf[def.parent]!.push(div1Id);
      reserveTeamIdsByStep5Rf[def.code] = braRsCitiesForStep5Geo(def.code as RsGeoStep5Code)
        .filter((c) => !step4Occupied.has(c.name) && !placed.has(c.name))
        .map((c) => braRsCityClubId(c.name));
      for (const city of braRsCitiesForLeafGeo(leaf.code)) {
        if (bucket.some((b) => b.name === city.name) || !placed.has(city.name)) {
          // Home map: prefer geographic cell; leftovers stay on nearest side.
          const side = city.lon >= splitLon ? "EAST" : "WEST";
          homeStep5RfByTeamId[braRsCityClubId(city.name)] = `${leaf.code}-${side}`;
        }
      }
      competitions.push(
        leagueCompetition({
          id: div1Id,
          name: `Divisão Regional · ${def.name.replace(/^Gaúcho /, "")}`,
          shortName: def.shortName,
          code: def.sigla,
          teamIds: cellTeamIds,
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
      rankingsByCompetition[div1Id] = cellTeamIds;
      champions[div1Id] = cellTeamIds[0] ?? "";
    }
  }

  const allActiveNames = new Set(step4Occupied);
  for (const cell of BRA_RS_GEO_STEP5_DIVISIONS) {
    const compId = `${scope}-${cell.code}`.toLowerCase() + "_div1";
    for (const id of rankingsByCompetition[compId] ?? []) {
      const city = rsCities.find((c) => braRsCityClubId(c.name) === id);
      if (city) allActiveNames.add(city.name);
    }
  }

  // Wing / leaf reserves = cities not placed in any active league under that node.
  for (const sub of BRA_RS_GEO_SUB_DIVISIONS) {
    const wingLeague = new Set(
      citiesRankedForSubGeoLeague(sub.code, BRA_RS_GEO_WING_CLUBS, step2Occupied).map(
        (c) => c.name,
      ),
    );
    reserveTeamIdsBySubRf[sub.code] = braRsCitiesForSubGeo(sub.code)
      .filter((c) => !aboveFeeders.has(c.name) && !step2Occupied.has(c.name))
      .filter((c) => !wingLeague.has(c.name) && !allActiveNames.has(c.name))
      .map((c) => braRsCityClubId(c.name));
  }

  for (const leaf of BRA_RS_GEO_LEAF_DIVISIONS) {
    const leafCompId = step4CompetitionIdByLeaf[leaf.code]!;
    const leafLeague = new Set(rankingsByCompetition[leafCompId] ?? []);
    reserveTeamIdsByLeafRf[leaf.code] = braRsCitiesForLeafGeo(leaf.code)
      .filter((c) => !step3Occupied.has(c.name))
      .filter((c) => !leafLeague.has(braRsCityClubId(c.name)) && !allActiveNames.has(c.name))
      .map((c) => braRsCityClubId(c.name));
  }

  const ranking = divA.map((c) => c.slug);
  const athletes = generateAthletesForTeams(
    teams,
    country.culture,
    hashSeed(packId, seed, "ath"),
    countryCode,
  );

  const sizeBand = {
    rfSizeMin: BRA_RS_GEO_CLUBS_MIN,
    rfSizeMax: BRA_RS_GEO_CLUBS_MAX,
  } as const;
  const leafSizeBand = {
    rfSizeMin: BRA_RS_GEO_LEAF_CLUBS_MIN,
    rfSizeMax: BRA_RS_GEO_LEAF_CLUBS_MAX,
  } as const;

  const adjacencyByRf = Object.fromEntries(
    Object.entries(BRA_RS_GEO_ADJACENCY).map(([k, v]) => [k, [...v]]),
  );
  const adjacencyBySubRf = Object.fromEntries(
    Object.entries(BRA_RS_GEO_SUB_ADJACENCY).map(([k, v]) => [k, [...v]]),
  );
  const adjacencyByLeafRf = Object.fromEntries(
    Object.entries(BRA_RS_GEO_LEAF_ADJACENCY).map(([k, v]) => [k, [...v]]),
  );
  const adjacencyByStep5Rf = Object.fromEntries(
    Object.entries(BRA_RS_GEO_STEP5_ADJACENCY).map(([k, v]) => [k, [...v]]),
  );

  const wingBridge = (wingCode: string): DataPackFeederBridge => {
    const leaves = BRA_RS_GEO_LEAF_DIVISIONS.filter((l) => l.parent === wingCode);
    return {
      targetCompetitionId: step3CompetitionIdByWing[wingCode]!,
      feederCompetitionIds: step4FeederIdsByWing[wingCode]!,
      promotionSlots: BRA_RS_RELEGATION_SLOTS,
      relegationSlots: BRA_RS_RELEGATION_SLOTS,
      homeRfByTeamId: homeLeafRfByTeamId,
      reserveTeamIdsByRf: Object.fromEntries(
        leaves.map((l) => [l.code, reserveTeamIdsByLeafRf[l.code] ?? []]),
      ),
      adjacencyByRf: Object.fromEntries(
        leaves.map((l) => [l.code, adjacencyByLeafRf[l.code] ?? []]),
      ),
      teamCoordsByTeamId,
      ...leafSizeBand,
    };
  };

  const leafBridge = (leafCode: string): DataPackFeederBridge => {
    const cells = BRA_RS_GEO_STEP5_DIVISIONS.filter((c) => c.parent === leafCode);
    return {
      targetCompetitionId: step4CompetitionIdByLeaf[leafCode]!,
      feederCompetitionIds: step5FeederIdsByLeaf[leafCode]!,
      promotionSlots: BRA_RS_RELEGATION_SLOTS,
      relegationSlots: BRA_RS_RELEGATION_SLOTS,
      homeRfByTeamId: homeStep5RfByTeamId,
      reserveTeamIdsByRf: Object.fromEntries(
        cells.map((c) => [c.code, reserveTeamIdsByStep5Rf[c.code] ?? []]),
      ),
      adjacencyByRf: Object.fromEntries(
        cells.map((c) => [c.code, adjacencyByStep5Rf[c.code] ?? []]),
      ),
      teamCoordsByTeamId,
      ...leafSizeBand,
    };
  };

  const feederBridges: DataPackFeederBridge[] = [
    {
      targetCompetitionId: dId,
      feederCompetitionIds: step2FeederIds,
      promotionSlots: BRA_RS_RELEGATION_SLOTS,
      relegationSlots: BRA_RS_RELEGATION_SLOTS,
      homeRfByTeamId,
      reserveTeamIdsByRf,
      adjacencyByRf,
      teamCoordsByTeamId,
      ...sizeBand,
    },
    {
      targetCompetitionId: step2CompetitionIdByGeo.NORTH!,
      feederCompetitionIds: step3FeederIdsByParent.NORTH!,
      promotionSlots: BRA_RS_RELEGATION_SLOTS,
      relegationSlots: BRA_RS_RELEGATION_SLOTS,
      homeRfByTeamId: homeSubRfByTeamId,
      reserveTeamIdsByRf: {
        "NORTH-EAST": reserveTeamIdsBySubRf["NORTH-EAST"] ?? [],
        "NORTH-WEST": reserveTeamIdsBySubRf["NORTH-WEST"] ?? [],
      },
      adjacencyByRf: {
        "NORTH-EAST": adjacencyBySubRf["NORTH-EAST"] ?? [],
        "NORTH-WEST": adjacencyBySubRf["NORTH-WEST"] ?? [],
      },
      teamCoordsByTeamId,
      ...sizeBand,
    },
    {
      targetCompetitionId: step2CompetitionIdByGeo.SOUTH!,
      feederCompetitionIds: step3FeederIdsByParent.SOUTH!,
      promotionSlots: BRA_RS_RELEGATION_SLOTS,
      relegationSlots: BRA_RS_RELEGATION_SLOTS,
      homeRfByTeamId: homeSubRfByTeamId,
      reserveTeamIdsByRf: {
        "SOUTH-EAST": reserveTeamIdsBySubRf["SOUTH-EAST"] ?? [],
        "SOUTH-WEST": reserveTeamIdsBySubRf["SOUTH-WEST"] ?? [],
      },
      adjacencyByRf: {
        "SOUTH-EAST": adjacencyBySubRf["SOUTH-EAST"] ?? [],
        "SOUTH-WEST": adjacencyBySubRf["SOUTH-WEST"] ?? [],
      },
      teamCoordsByTeamId,
      ...sizeBand,
    },
    wingBridge("NORTH-EAST"),
    wingBridge("NORTH-WEST"),
    wingBridge("SOUTH-EAST"),
    wingBridge("SOUTH-WEST"),
    ...BRA_RS_GEO_LEAF_DIVISIONS.map((l) => leafBridge(l.code)),
  ];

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
      description: `Rio Grande do Sul: ${BRA_RS_NATIONAL_SLOTS} nacionais + Gaúcho A–D (${BRA_RS_STATE_CLUBS_PER_DIV}) + feeders até step 5 (1→2→4→8→16); demais municípios em reserva.`,
      feederBridges,
      exports: {
        ranking,
        champions,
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
