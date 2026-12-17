// SPDX-License-Identifier: AGPL-3.0-or-later
import {
  validateDataPack,
  validateManifest,
  type DataPack,
  type DataPackType,
} from "@stadion-engine/data";
import { createRng } from "@stadion-engine/kernel";
import { resolveDataPacks } from "@stadion-engine/pack-resolver";
import { describe, expect, it } from "vitest";
import {
  calibrateAbilityFromReputation,
  calibrateScopeReputation,
  deriveScopeSeed,
  generateScopePack,
} from "./generate-scope.js";
import {
  createFootballCampaignFromResolvedPacks,
  playFootballCampaignToEnd,
  startNextFootballSeason,
} from "./season.js";

const ATTRIBUTE_KEYS = [
  "finishing",
  "shooting",
  "passing",
  "tackling",
  "positioning",
  "pace",
  "stamina",
] as const;

describe("procedural scope generator (v0.9 phase 4)", () => {
  it("produces identical byte-for-byte output for the same seed and scope parameters", () => {
    const seed = deriveScopeSeed("campaign-alpha", "country", "ARC");
    const first = generateScopePack({
      scopeType: "country",
      scopeCode: "ARC",
      territoryName: "Arcadia",
      seed,
      requestedSlots: 4,
      seasonYear: 2026,
      detailLevel: "basic",
    });
    const second = generateScopePack({
      scopeType: "country",
      scopeCode: "ARC",
      territoryName: "Arcadia",
      seed,
      requestedSlots: 4,
      seasonYear: 2026,
      detailLevel: "basic",
    });
    const differentSeed = generateScopePack({
      scopeType: "country",
      scopeCode: "ARC",
      territoryName: "Arcadia",
      seed: deriveScopeSeed("campaign-beta", "country", "ARC"),
      requestedSlots: 4,
      seasonYear: 2026,
      detailLevel: "basic",
    });

    expect(JSON.stringify(first)).toBe(JSON.stringify(second));
    expect(JSON.stringify(first)).not.toBe(JSON.stringify(differentSeed));
  });

  it("calibrates reputation monotonically with requestedSlots and derives CA/PA properly", () => {
    const twoSlots = calibrateScopeReputation("country", 2);
    const eightSlots = calibrateScopeReputation("country", 8);
    expect(eightSlots.tier1Min).toBeGreaterThan(twoSlots.tier1Min);
    expect(eightSlots.tier1Max).toBeGreaterThan(twoSlots.tier1Max);

    const lowAbilities = calibrateAbilityFromReputation(1200, createRng(101));
    const highAbilities = calibrateAbilityFromReputation(8200, createRng(101));
    expect(highAbilities.currentAbility).toBeGreaterThan(lowAbilities.currentAbility);
    expect(highAbilities.potentialAbility).toBeGreaterThanOrEqual(highAbilities.currentAbility);
  });

  it("passes strict validateManifest & validateDataPack cleanly across all playable scope types", () => {
    const scopeTypes: Exclude<DataPackType, "atlas">[] = [
      "local",
      "custom",
      "region",
      "country",
      "continental",
      "world",
    ];

    for (const scopeType of scopeTypes) {
      const scopeCode =
        scopeType === "region" ? "ARC-NTH" : scopeType === "local" ? "ARC-CTY" : "ARC";
      const pack = generateScopePack({
        scopeType,
        scopeCode,
        ...(scopeType === "region" ? { parentScopeCode: "ARC" } : {}),
        ...(scopeType === "local" ? { parentScopeCode: "ARC-NTH" } : {}),
        seed: deriveScopeSeed("validation-seed", scopeType, scopeCode),
        requestedSlots: 4,
        seasonYear: 2026,
        detailLevel: "basic",
      });

      const manifestCheck = validateManifest(pack.manifest);
      expect(manifestCheck.errors).toEqual([]);

      const validation = validateDataPack(pack);
      expect(validation.ok).toBe(true);
      if (validation.ok) {
        expect(validation.warnings).toEqual([]);
      }

      const teamIds = new Set(pack.teams.map((t) => t.id));
      expect(pack.graphics?.length).toBe(pack.teams.length);

      for (const team of pack.teams) {
        const squad = pack.athletes.filter((a) => a.teamId === team.id);
        expect(squad.length).toBeGreaterThanOrEqual(18);
        expect(squad.length).toBeLessThanOrEqual(22);
        for (const ath of squad) {
          for (const key of ATTRIBUTE_KEYS) {
            expect(ath.attributes[key]).toBeGreaterThanOrEqual(1);
            expect(ath.attributes[key]).toBeLessThanOrEqual(20);
          }
        }
        const gfx = pack.graphics?.find((g) => g.teamId === team.id);
        expect(gfx?.crest?.kind).toBe("svg");
        expect(gfx?.colors?.primary).toMatch(/^#[0-9A-Fa-f]{6}$/);
        expect(gfx?.kits?.home?.markup).toContain("<svg");
        expect(gfx?.kits?.away?.markup).toContain("<svg");
      }

      // Exports populated and reference real generated club IDs
      expect(pack.manifest.exports?.ranking?.length).toBe(pack.teams.length);
      for (const rankedId of pack.manifest.exports?.ranking ?? []) {
        expect(teamIds.has(rankedId)).toBe(true);
      }
      expect(Object.keys(pack.manifest.exports?.champions ?? {}).length).toBeGreaterThanOrEqual(1);
      expect(Object.keys(pack.manifest.exports?.cupWinners ?? {}).length).toBe(1);
    }
  });

  it("integrates with resolveDataPacks Pass 1.5 and simulates multiple seasons seamlessly", () => {
    const loadedCountryTeams = Array.from({ length: 6 }, (_, i) => ({
      id: `vsp_${i + 1}`,
      name: `Vesperia Club ${i + 1}`,
      shortName: `VSP ${i + 1}`,
      code: `V0${i + 1}`,
      reputation: 4600 - i * 200,
      balance: 2_000_000,
      transferBudget: 500_000,
      wageBudget: 120_000,
      strategyId: "balanced",
      countryId: "VSP",
    }));
    const loadedAthletes = loadedCountryTeams.flatMap((team) =>
      Array.from({ length: 14 }, (_, idx) => ({
        id: `${team.id}_a${idx + 1}`,
        teamId: team.id,
        name: `${team.shortName} Player ${idx + 1}`,
        birthDate: "2001-04-10",
        positions: [idx < 2 ? "gk" : idx < 6 ? "df" : idx < 11 ? "mf" : "fw"],
        currentAbility: 85,
        potentialAbility: 95,
        wage: 2500,
        contractExpires: "2028-06-30",
        nationalityCountryId: "VSP",
        attributes: {
          finishing: 10,
          shooting: 10,
          passing: 10,
          tackling: 10,
          positioning: 10,
          pace: 10,
          stamina: 10,
        },
      })),
    );

    const vspPack: DataPack = {
      manifest: {
        schemaVersion: 2,
        id: "country-vsp",
        name: "Vesperia",
        type: "country",
        scope: { code: "VSP", countryCode: "VSP" },
        sport: "football",
        license: "Procedural",
        author: "Test",
        exports: { ranking: loadedCountryTeams.map((t) => t.id) },
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
        competitionSchemaVersion: 2,
      },
      teams: loadedCountryTeams,
      athletes: loadedAthletes,
      competitions: [
        {
          id: "vsp_league",
          name: "Liga Vesperia",
          format: "league_round_robin",
          legs: 2,
          tier: 1,
          pyramidId: "country:VSP",
          countryId: "VSP",
          teamIds: loadedCountryTeams.map((t) => t.id),
          tieBreakers: ["points", "scoreDifference", "scoreFor"],
          calendar: {
            type: "calendar_year",
            startMonth: 4,
            endMonth: 10,
            phases: [
              {
                type: "regular_season",
                name: "Regular Season",
                order: 1,
                format: "round_robin",
                teamsQualify: 1,
                pointsCarryOver: false,
                tieBreakers: ["points"],
              },
            ],
          },
        },
      ],
    };

    const continentalPack: DataPack = {
      manifest: {
        schemaVersion: 2,
        id: "cont-meridia",
        name: "Copa Meridia",
        type: "continental",
        scope: { code: "MRD" },
        sport: "football",
        license: "Procedural",
        author: "Test",
        links: [
          {
            competitionId: "copa_mrd",
            targetType: "country",
            targetScope: "VSP",
            slots: 2,
            source: { kind: "ranking", competitionId: "vsp_league" },
          },
          {
            competitionId: "copa_mrd",
            targetType: "country",
            targetScope: "NORD",
            slots: 2,
            source: { kind: "ranking" },
          },
        ],
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
        competitionSchemaVersion: 2,
      },
      teams: loadedCountryTeams.slice(0, 2),
      athletes: loadedAthletes.filter((a) => a.teamId === "vsp_1" || a.teamId === "vsp_2"),
      competitions: [
        {
          id: "copa_mrd",
          name: "Copa Meridia",
          format: "pure_knockout",
          legs: 1,
          isCup: true,
          pyramidId: "continental:MRD",
          teamIds: [],
          tieBreakers: ["scoreDifference"],
          calendar: {
            type: "calendar_year",
            startMonth: 3,
            endMonth: 10,
            phases: [
              {
                type: "knockout",
                name: "Knockout",
                order: 1,
                format: "knockout",
                knockoutRounds: [
                  { round: "semi", teams: 4, twoLegged: false },
                  { round: "final", teams: 2, twoLegged: false },
                ],
                teamsQualify: 1,
                pointsCarryOver: false,
                tieBreakers: ["scoreDifference"],
              },
            ],
          },
        },
      ],
    };

    const resolved = resolveDataPacks([continentalPack, vspPack], {
      autoGenerateMissing: true,
      saveSeed: "phase4-integration",
      seasonYear: 2026,
      scopeGenerator: (opts) => generateScopePack(opts),
    });

    expect(resolved.ok).toBe(true);
    expect(resolved.generatedScopes).toHaveLength(1);
    expect(resolved.generatedScopes[0]?.scopeCode).toBe("NORD");
    const autoBinding = resolved.linkBindings.find((b) => b.targetScope === "NORD");
    expect(autoBinding?.resolution).toBe("auto_generated");
    expect(autoBinding?.resolvedTeamIds).toHaveLength(2);

    const campaign = createFootballCampaignFromResolvedPacks(resolved, {
      seed: 909,
      seasonYear: 2026,
    });
    expect(campaign.universe.competitions.length).toBeGreaterThanOrEqual(5);

    playFootballCampaignToEnd(campaign);
    expect(campaign.phase).toBe("ended");

    startNextFootballSeason(campaign);
    expect(campaign.phase).toBe("playing");
    expect(campaign.universe.seasonYear).toBe(2027);
    const updatedCup = campaign.universe.competitions.find((c) => c.id === "copa_mrd");
    expect(updatedCup?.participantIds).toHaveLength(4);
  });
});
