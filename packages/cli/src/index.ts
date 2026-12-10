// SPDX-License-Identifier: AGPL-3.0-or-later
import { mkdirSync } from "node:fs";
import { dirname } from "node:path";
import {
  basketballUniverseFromDataPack,
  createBasketballSaveGame,
  formatBasketballStandingsTable,
  rehydrateBasketballPayload,
  runBasketballSeason,
  simulateBasketballSeason,
  type BasketballSavePayload,
} from "@stadion-engine/basketball";
import { formatValidationIssues } from "@stadion-engine/data";
import { loadDataPackFromDirectory } from "@stadion-engine/data/node";
import {
  createFootballSaveGame,
  footballUniverseFromDataPack,
  formatMarketEvents,
  formatStandingsTable,
  rehydrateFootballPayload,
  runFootballSeason,
  runFootballSeasons,
  simulateFootballSeason,
  type FootballSavePayload,
  type MarketTranslate,
} from "@stadion-engine/football";
import { createI18n } from "@stadion-engine/i18n";
import { SqliteSaveGameRepository } from "@stadion-engine/persist";
import { parseArgs } from "./args.js";

function ensureDbDir(dbPath: string): void {
  if (dbPath === ":memory:") return;
  mkdirSync(dirname(dbPath), { recursive: true });
}

async function main(): Promise<void> {
  const locale = process.env.LANG?.slice(0, 2);
  const i18n = await createI18n(locale ? { locale } : {});
  const marketT: MarketTranslate = (key, params) =>
    params === undefined ? i18n.t(key) : i18n.t(key, params as Record<string, string>);
  const args = parseArgs(process.argv.slice(2));

  console.log(i18n.t("cli.banner"));

  if (args.help) {
    console.log(i18n.t("cli.help"));
    console.log(i18n.t("cli.usage"));
    return;
  }

  if (args.validatePack) {
    const result = loadDataPackFromDirectory(args.validatePack);
    if (!result.ok) {
      console.error(i18n.t("errors.packInvalid"));
      console.error(formatValidationIssues(result.errors));
      process.exitCode = 1;
      return;
    }
    console.log(
      i18n.t("cli.packValid", {
        id: result.pack.manifest.id,
        teams: String(result.pack.teams.length),
        athletes: String(result.pack.athletes.length),
      }),
    );
    if (result.warnings.length > 0) {
      console.log(formatValidationIssues(result.warnings));
    }
    return;
  }

  if (args.sport !== "football" && args.sport !== "basketball") {
    console.error(i18n.t("errors.unsupportedSport", { sport: args.sport }));
    process.exitCode = 1;
    return;
  }

  ensureDbDir(args.db);
  const repo = new SqliteSaveGameRepository(args.db);

  if (args.listSaves) {
    const saves = repo.list();
    if (saves.length === 0) {
      console.log(i18n.t("cli.noSaves"));
      repo.close();
      return;
    }
    for (const meta of saves) {
      console.log(
        `${meta.id}  sport=${meta.sportId}  seed=${meta.seed}  ${meta.createdAt}  ${meta.label ?? ""}`.trim(),
      );
    }
    repo.close();
    return;
  }

  if (args.sport === "basketball") {
    if (args.load) {
      const loaded = repo.load<BasketballSavePayload>(args.load);
      if (!loaded || loaded.meta.sportId !== "basketball") {
        console.error(i18n.t("errors.saveNotFound", { id: args.load }));
        process.exitCode = 1;
        repo.close();
        return;
      }
      const payload = rehydrateBasketballPayload(loaded.payload);
      const nameById: Record<string, string> = {};
      for (const participant of payload.universe.participants) {
        nameById[participant.id] = participant.name;
      }
      console.log(i18n.t("cli.loadedSave", { id: loaded.meta.id }));
      console.log(formatBasketballStandingsTable(payload.standings, nameById));
      repo.close();
      return;
    }

    let result;
    if (args.pack) {
      const loaded = loadDataPackFromDirectory(args.pack);
      if (!loaded.ok) {
        console.error(i18n.t("errors.packInvalid"));
        console.error(formatValidationIssues(loaded.errors));
        process.exitCode = 1;
        repo.close();
        return;
      }
      const universe = basketballUniverseFromDataPack(loaded.pack);
      result = simulateBasketballSeason(universe, args.seed);
      console.log(
        i18n.t("cli.packSeasonHeader", {
          pack: loaded.pack.manifest.id,
          seed: String(args.seed),
        }),
      );
    } else {
      result = runBasketballSeason({
        seed: args.seed,
        teams: args.teams,
      });
      console.log(
        i18n.t("cli.basketballSeasonHeader", {
          seed: String(args.seed),
          teams: String(result.universe.participants.length),
        }),
      );
    }

    const nameById: Record<string, string> = {};
    for (const participant of result.universe.participants) {
      nameById[participant.id] = participant.name;
    }
    console.log(formatBasketballStandingsTable(result.standings, nameById));
    console.log(
      i18n.t("cli.basketballOvertimeSummary", {
        overtimeGames: String(result.overtimeGames),
      }),
    );

    if (args.save) {
      const game = createBasketballSaveGame({
        id: args.save,
        seed: args.seed,
        result,
        label: `basketball-${result.universe.participants.length}t-seed${args.seed}`,
      });
      repo.save(game);
      console.log(i18n.t("cli.savedGame", { id: game.meta.id, db: args.db }));
    }
    repo.close();
    return;
  }

  if (args.load) {
    const loaded = repo.load<FootballSavePayload>(args.load);
    if (!loaded || loaded.meta.sportId !== "football") {
      console.error(i18n.t("errors.saveNotFound", { id: args.load }));
      process.exitCode = 1;
      repo.close();
      return;
    }
    const payload = rehydrateFootballPayload(loaded.payload);
    const nameById: Record<string, string> = {};
    for (const participant of payload.universe.participants) {
      nameById[participant.id] = participant.name;
    }
    console.log(i18n.t("cli.loadedSave", { id: loaded.meta.id }));
    console.log(formatStandingsTable(payload.standings, nameById));
    repo.close();
    return;
  }

  if (args.pack) {
    const loaded = loadDataPackFromDirectory(args.pack);
    if (!loaded.ok) {
      console.error(i18n.t("errors.packInvalid"));
      console.error(formatValidationIssues(loaded.errors));
      process.exitCode = 1;
      repo.close();
      return;
    }
    const universe = footballUniverseFromDataPack(loaded.pack);
    const result = simulateFootballSeason(universe, args.seed);
    const nameById: Record<string, string> = {};
    for (const participant of result.universe.participants) {
      nameById[participant.id] = participant.name;
    }
    console.log(
      i18n.t("cli.packSeasonHeader", {
        pack: loaded.pack.manifest.id,
        seed: String(args.seed),
      }),
    );
    for (const competition of result.universe.competitions) {
      const kind = competition.format.kind;
      const tier = competition.tier === undefined ? "" : ` tier=${competition.tier}`;
      console.log(`# ${competition.name} (${kind}${tier})`);
      const rows = result.standingsByCompetitionId[competition.id];
      if (rows && kind === "roundRobin") {
        console.log(formatStandingsTable(rows, nameById));
      }
    }
    console.log(formatMarketEvents(result.marketEvents, marketT, nameById));
    repo.close();
    return;
  }

  if (args.seasons === 1) {
    const result = runFootballSeason({
      seed: args.seed,
      teams: args.teams,
    });
    const nameById: Record<string, string> = {};
    for (const participant of result.universe.participants) {
      nameById[participant.id] = participant.name;
    }
    console.log(
      i18n.t("cli.seasonHeader", {
        seed: String(args.seed),
        teams: String(args.teams),
      }),
    );
    console.log(formatStandingsTable(result.standings, nameById));
    const transfers = result.marketEvents.filter((event) => event.kind === "transfer").length;
    const renewals = result.marketEvents.filter((event) => event.kind === "renewal").length;
    console.log(
      i18n.t("cli.marketSummary", {
        transfers: String(transfers),
        renewals: String(renewals),
      }),
    );
    console.log(formatMarketEvents(result.marketEvents, marketT, nameById));

    if (args.save) {
      const game = createFootballSaveGame({
        id: args.save,
        seed: args.seed,
        result,
        label: `football-${args.teams}t-seed${args.seed}`,
      });
      repo.save(game);
      console.log(i18n.t("cli.savedGame", { id: game.meta.id, db: args.db }));
    }
    repo.close();
    return;
  }

  const report = runFootballSeasons({
    seed: args.seed,
    teams: args.teams,
    seasons: args.seasons,
  });
  console.log(
    i18n.t("cli.multiSeasonHeader", {
      seasons: String(args.seasons),
      seed: String(args.seed),
      ms: String(report.elapsedMs),
    }),
  );
  console.log(formatStandingsTable(report.finalStandings, report.nameById));

  if (args.save) {
    const game = createFootballSaveGame({
      id: args.save,
      seed: args.seed,
      result: report.lastSeason,
      label: `football-${args.teams}t-${args.seasons}s-seed${args.seed}`,
    });
    repo.save(game);
    console.log(i18n.t("cli.savedGame", { id: game.meta.id, db: args.db }));
  }
  repo.close();
}

await main();
