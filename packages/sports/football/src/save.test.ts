// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPack } from "@stadion-engine/data";
import { resolveDataPacks } from "@stadion-engine/pack-resolver";
import { SqliteSaveGameRepository } from "@stadion-engine/persist";
import { describe, expect, it } from "vitest";
import { generateScopePack } from "./generate-scope.js";
import {
  createFootballSaveGame,
  footballCampaignFromSavePayload,
  footballSavePayloadFromCampaign,
  rehydrateFootballPayload,
  type CampaignWorldManifest,
  type FootballSavePayload,
} from "./save.js";
import {
  createFootballCampaignFromResolvedPacks,
  playFootballCampaignToEnd,
  runFootballSeason,
  startNextFootballSeason,
} from "./season.js";

describe("football save round-trip", () => {
  it("persists and restores a season table", () => {
    const result = runFootballSeason({ seed: 42, teams: 6 });
    const game = createFootballSaveGame({
      id: "demo",
      seed: 42,
      result,
      label: "test",
    });

    const repo = new SqliteSaveGameRepository(":memory:");
    repo.save(game);
    const loaded = repo.load<FootballSavePayload>(game.meta.id);
    expect(loaded).not.toBeNull();

    const payload = rehydrateFootballPayload(loaded!.payload);
    expect(payload.standings).toEqual(result.standings);
    expect(payload.universe.participants).toHaveLength(6);
    repo.close();
  });

  it("round-trips datapack graphics overrides on the payload", () => {
    const result = runFootballSeason({ seed: 7, teams: 4 });
    const teamId = result.universe.participants[0]!.id;
    const game = createFootballSaveGame({
      id: "pack-branding",
      seed: 7,
      result,
      label: "branded",
    });
    game.payload.packId = "sample-fictional";
    game.payload.packName = "Sample Fictional";
    game.payload.graphicsOverrides = [
      {
        teamId,
        colors: { primary: "#112233", secondary: "#445566", accent: "#778899" },
        crest: { kind: "image", src: "data:image/png;base64,abc" },
      },
    ];

    const repo = new SqliteSaveGameRepository(":memory:");
    repo.save(game);
    const loaded = repo.load<FootballSavePayload>(game.meta.id);
    expect(loaded).not.toBeNull();

    const payload = rehydrateFootballPayload(loaded!.payload);
    expect(payload.packId).toBe("sample-fictional");
    expect(payload.packName).toBe("Sample Fictional");
    expect(payload.graphicsOverrides?.[0]?.teamId).toBe(teamId);
    expect(payload.graphicsOverrides?.[0]?.colors?.primary).toBe("#112233");
    expect(payload.graphicsOverrides?.[0]?.crest).toEqual({
      kind: "image",
      src: "data:image/png;base64,abc",
    });
    repo.close();
  });

  it("persists CampaignWorldManifest + linkBindings and rolls into Season 2 without external files", () => {
    const countryTeams = Array.from({ length: 6 }, (_, i) => ({
      id: `vsp_${i + 1}`,
      name: `Vesperia ${i + 1}`,
      shortName: `VSP${i + 1}`,
      code: `V0${i + 1}`,
      reputation: 4500 - i * 180,
      balance: 2_000_000,
      transferBudget: 400_000,
      wageBudget: 120_000,
      strategyId: "balanced",
      countryId: "VSP",
    }));
    const countryAthletes = countryTeams.flatMap((team) =>
      Array.from({ length: 14 }, (_, idx) => ({
        id: `${team.id}_a${idx + 1}`,
        teamId: team.id,
        name: `${team.shortName} Player ${idx + 1}`,
        birthDate: "2001-05-10",
        positions: [idx < 2 ? "gk" : idx < 6 ? "df" : idx < 10 ? "mf" : "fw"],
        currentAbility: 82,
        potentialAbility: 92,
        wage: 2200,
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

    const countryPack: DataPack = {
      manifest: {
        schemaVersion: 2,
        id: "country-vsp",
        name: "Vesperia",
        version: "1.0.0",
        type: "country",
        scope: { code: "VSP", countryCode: "VSP" },
        sport: "football",
        license: "Procedural",
        author: "Test",
        exports: { ranking: countryTeams.map((t) => t.id) },
        files: { teams: "teams.csv", athletes: "athletes.csv", competitions: "competitions.json" },
        competitionSchemaVersion: 2,
      },
      teams: countryTeams,
      athletes: countryAthletes,
      competitions: [
        {
          id: "vsp_league",
          name: "Liga Vesperia",
          format: "league_round_robin",
          legs: 2,
          tier: 1,
          pyramidId: "country:VSP",
          countryId: "VSP",
          teamIds: countryTeams.map((t) => t.id),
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
        version: "1.2.0",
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
      teams: countryTeams.slice(0, 2),
      athletes: countryAthletes.filter((a) => a.teamId === "vsp_1" || a.teamId === "vsp_2"),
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

    const resolved = resolveDataPacks([continentalPack, countryPack], {
      autoGenerateMissing: true,
      saveSeed: "save-phase6-seed",
      seasonYear: 2026,
      scopeGenerator: (opts) => generateScopePack(opts),
    });
    expect(resolved.ok).toBe(true);

    const campaign = createFootballCampaignFromResolvedPacks(resolved, {
      seed: 314,
      seasonYear: 2026,
    });
    playFootballCampaignToEnd(campaign);
    expect(campaign.phase).toBe("ended");

    const basePayload = footballSavePayloadFromCampaign(campaign);
    const worldManifest: CampaignWorldManifest = {
      packSnapshots: [
        {
          id: "cont-meridia",
          name: "Copa Meridia",
          version: "1.2.0",
          type: "continental",
          scopeCode: "MRD",
          fileHash: "11".repeat(32),
        },
        {
          id: "country-vsp",
          name: "Vesperia",
          version: "1.0.0",
          type: "country",
          scopeCode: "VSP",
          fileHash: "22".repeat(32),
        },
      ],
      generatedScopes: resolved.generatedScopes,
      linkBindings: campaign.linkBindings ?? resolved.linkBindings,
      worldSeed: "save-phase6-seed",
    };

    const saveGame = createFootballSaveGame({
      id: "multi-season-manifest",
      seed: 314,
      payload: {
        ...basePayload,
        packId: resolved.mergedPack!.manifest.id,
        packName: resolved.mergedPack!.manifest.name,
        worldManifest,
      },
    });

    const repo = new SqliteSaveGameRepository(":memory:");
    repo.save(saveGame);
    const listed = repo.list();
    expect(listed).toHaveLength(1);
    expect(listed[0]?.packSnapshots?.map((s) => s.id)).toEqual(["cont-meridia", "country-vsp"]);

    const loaded = repo.load<FootballSavePayload>("multi-season-manifest");
    expect(loaded).not.toBeNull();

    const restored = footballCampaignFromSavePayload(loaded!.payload, loaded!.meta.seed);
    expect(restored).not.toBeNull();
    expect(restored!.linkBindings?.length).toBeGreaterThanOrEqual(2);
    expect(loaded!.payload.worldManifest?.generatedScopes).toHaveLength(1);
    expect(loaded!.payload.worldManifest?.worldSeed).toBe("save-phase6-seed");

    // Roll into Season 2 strictly from saved campaign state (no external pack access)
    startNextFootballSeason(restored!);
    expect(restored!.phase).toBe("playing");
    expect(restored!.universe.seasonYear).toBe(2027);
    const cup = restored!.universe.competitions.find((c) => c.id === "copa_mrd");
    expect(cup?.participantIds).toHaveLength(4);
    repo.close();
  });
});
