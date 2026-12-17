/// <reference lib="webworker" />
// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPackGraphicsEntry } from "@stadion-engine/data";
import {
  advanceFootballDay,
  advanceFootballDays,
  advanceFootballMatchday,
  advanceFootballMatchdays,
  advanceToManagedMatchday,
  athleteAge,
  baseCompetitionIdOf,
  buyFootballAthlete,
  createFootballCampaign,
  createFootballCampaignFromDataPack,
  createFootballCampaignFromResolvedPacks,
  createFootballSportPack,
  footballCampaignFromSavePayload,
  footballCampaignSnapshot,
  footballSavePayloadFromCampaign,
  generateScopePack,
  isFixtureOfCompetition,
  isFootballTransferWindowOpen,
  manualFootballTransferFee,
  playFootballCampaignToEnd,
  playFootballCampaignToEndByDay,
  defaultBenchAthleteIds,
  preferredSlotsFromAutoXi,
  primaryLeague,
  primaryStandings,
  rehydrateFootballPayload,
  resolveStartingEleven,
  sellFootballAthlete,
  resolveClubTactics,
  seedOpeningFinanceLedger,
  setFootballClubBench,
  setFootballClubLineup,
  setFootballClubTactics,
  startNextFootballSeason,
  type CampaignInitProgressEvent,
  type CampaignWorldManifest,
  type FootballCampaign,
  type FootballLineupSlot,
  type FootballPosition,
  type FootballSavePayload,
  type SeasonResult,
} from "@stadion-engine/football";
import { resolveClubGraphics, type ClubGraphicsOverride } from "@stadion-engine/graphics";
import { sortStandings, type StandingRow } from "@stadion-engine/kernel";
import {
  materializeDefaultWorldPacks,
  type MaterializeProgress,
} from "@stadion-engine/default-world";
import { resolveDataPacks } from "@stadion-engine/pack-resolver";
import type {
  ClubGraphicsView,
  ClubView,
  CompetitionCrestView,
  CompetitionView,
  CountryView,
  MarketEventView,
  SeasonView,
  StandingView,
  WorkerRequest,
  WorkerResponse,
} from "./messages";

let activeCampaign: FootballCampaign | null = null;
let activePackMeta: { id: string; name: string } | null = null;
let activeGraphicsOverrides: ReadonlyMap<string, ClubGraphicsOverride> = new Map();
let activeWorldManifest: CampaignWorldManifest | null = null;

function packGraphicsToOverrides(
  entries: readonly DataPackGraphicsEntry[] | undefined,
): Map<string, ClubGraphicsOverride> {
  const map = new Map<string, ClubGraphicsOverride>();
  for (const entry of entries ?? []) {
    const override: ClubGraphicsOverride = { teamId: entry.teamId };
    if (entry.colors) override.colors = entry.colors;
    if (entry.crest?.kind === "svg" && entry.crest.markup) {
      override.crest = { kind: "svg", markup: entry.crest.markup };
    } else if (entry.crest?.kind === "image" && entry.crest.src) {
      override.crest = { kind: "image", src: entry.crest.src };
    }
    if (entry.kits) override.kits = entry.kits;
    map.set(entry.teamId, override);
  }
  return map;
}

function assertManagedClubAction(campaign: FootballCampaign, clubId: string): void {
  if (campaign.managedClubId && clubId !== campaign.managedClubId) {
    throw new Error("Manager mode only allows actions on your club");
  }
}

function clubGraphicsView(teamId: string, name: string): ClubGraphicsView {
  const resolved = resolveClubGraphics(
    { id: teamId, name },
    activeGraphicsOverrides.get(teamId) ?? null,
  );
  return {
    primary: resolved.colors.primary,
    secondary: resolved.colors.secondary,
    accent: resolved.colors.accent,
    crest:
      resolved.crest.kind === "image"
        ? { kind: "image", src: resolved.crest.src }
        : { kind: "svg", markup: resolved.crest.markup },
    homeKitMarkup: resolved.kits.home.markup,
    awayKitMarkup: resolved.kits.away.markup,
  };
}

function toMarketEventViews(
  events: SeasonResult["marketEvents"] | FootballSavePayload["marketEvents"],
): MarketEventView[] {
  return (events ?? []).map((event) => ({
    kind: event.kind,
    athleteId: event.athleteId,
    athleteName: event.athleteName,
    detail: event.detail,
    ...(event.fromId === undefined ? {} : { fromId: event.fromId }),
    ...(event.toId === undefined ? {} : { toId: event.toId }),
    ...(event.fromName === undefined ? {} : { fromName: event.fromName }),
    ...(event.toName === undefined ? {} : { toName: event.toName }),
    ...(event.fee === undefined ? {} : { fee: event.fee }),
    ...(event.wage === undefined ? {} : { wage: event.wage }),
  }));
}

function displayStandingsFor(
  campaign: FootballCampaign,
  competitionId: string,
  rows: StandingRow[],
): StandingRow[] {
  if (campaign.phase === "ended") {
    return rows;
  }
  const pack = createFootballSportPack();
  return sortStandings({
    standings: rows.map((row) => ({ ...row })),
    tieBreakers: pack.competitionRules.tieBreakers,
    points: pack.competitionRules.points,
    fixtures: campaign.fixtures.filter((fixture) =>
      competitionId.includes("__PHASE__")
        ? fixture.competitionId === competitionId
        : isFixtureOfCompetition(fixture.competitionId, competitionId),
    ),
  });
}

function resolveCompetitionDisplayName(
  fixtureCompetitionId: string,
  competitionNameById: Readonly<Record<string, string>>,
): string {
  const exact = competitionNameById[fixtureCompetitionId];
  if (exact) return exact;
  const baseId = baseCompetitionIdOf(fixtureCompetitionId);
  return competitionNameById[baseId] ?? fixtureCompetitionId;
}

function toStandingViews(rows: StandingRow[], nameById: Record<string, string>): StandingView[] {
  return rows.map((row) => ({
    participantId: row.participantId,
    name: nameById[row.participantId] ?? row.participantId,
    played: row.played,
    won: row.won,
    drawn: row.drawn,
    lost: row.lost,
    scoreFor: row.scoreFor,
    scoreAgainst: row.scoreAgainst,
    points: row.points,
  }));
}

/** League/cup prestige from member clubs, with a tier-based fallback. */
function competitionReputation(
  competition: FootballCampaign["universe"]["competitions"][number],
  participants: FootballCampaign["universe"]["participants"],
): number {
  const byId = new Map(participants.map((club) => [String(club.id), club]));
  const reps = competition.participantIds
    .map((id) => byId.get(String(id))?.reputation)
    .filter((value): value is number => typeof value === "number");
  if (reps.length > 0) {
    return Math.round(reps.reduce((sum, value) => sum + value, 0) / reps.length);
  }
  const tier = competition.tier ?? 2;
  return Math.max(2_000, 10_000 - (tier - 1) * 2_000);
}

function crestAssetToView(
  asset: { kind: "svg"; markup: string } | { kind: "image"; src: string } | undefined,
): CompetitionCrestView | undefined {
  if (!asset) return undefined;
  return asset.kind === "svg"
    ? { kind: "svg", markup: asset.markup }
    : { kind: "image", src: asset.src };
}

function buildCountryViews(universe: FootballCampaign["universe"]): {
  countries: CountryView[] | undefined;
  byId: Map<string, CountryView>;
} {
  const raw = universe.countries;
  if (!raw || raw.length === 0) {
    return { countries: undefined, byId: new Map() };
  }
  const byId = new Map<string, CountryView>();
  const countries = raw.map((country) => {
    const flag = crestAssetToView(country.flag);
    const view: CountryView = {
      id: country.id,
      name: country.name,
      code: country.code,
      ...(country.fullName !== undefined ? { fullName: country.fullName } : {}),
      ...(country.shortName !== undefined ? { shortName: country.shortName } : {}),
      ...(country.region !== undefined ? { region: country.region } : {}),
      ...(flag !== undefined ? { flag } : {}),
    };
    byId.set(view.id, view);
    return view;
  });
  return { countries, byId };
}

function competitionViews(
  campaign: FootballCampaign,
  countryById: ReadonlyMap<string, CountryView>,
): CompetitionView[] {
  return campaign.universe.competitions.map((competition) => {
    const logo = crestAssetToView(competition.logo);
    const country = competition.countryId ? countryById.get(competition.countryId) : undefined;

    const calendar = competition.calendar
      ? {
          type: competition.calendar.type,
          startMonth: competition.calendar.startMonth,
          endMonth: competition.calendar.endMonth,
          winterBreak: competition.calendar.winterBreak,
          phases: competition.calendar.phases.map((phase) => ({
            type: phase.type,
            name: phase.name,
            order: phase.order,
            format: phase.format,
            groupStage: phase.groupStage
              ? {
                  groupCount: phase.groupStage.groupCount,
                  teamsPerGroup: phase.groupStage.teamsPerGroup,
                  advancePerGroup: phase.groupStage.advancePerGroup,
                  bestRunnersUp: phase.groupStage.bestRunnersUp,
                  format: phase.groupStage.format,
                  ...(phase.groupStage.groups?.some((g) => g.name)
                    ? {
                        groupNames: phase.groupStage.groups.map(
                          (g, idx) => g.name ?? String(idx + 1),
                        ),
                      }
                    : {}),
                }
              : undefined,
            teamsQualify: phase.teamsQualify,
            pointsCarryOver: phase.pointsCarryOver,
            pointsMultiplier: phase.pointsMultiplier,
          })),
        }
      : undefined;

    return {
      id: competition.id,
      name: competition.name,
      ...(competition.shortName === undefined ? {} : { shortName: competition.shortName }),
      ...(competition.code === undefined ? {} : { code: competition.code }),
      kind: competition.format.kind,
      reputation: competitionReputation(competition, campaign.universe.participants),
      participantIds: competition.participantIds.map(String),
      ...(competition.tier === undefined ? {} : { tier: competition.tier }),
      ...(logo === undefined ? {} : { logo }),
      ...(competition.countryId === undefined ? {} : { countryId: competition.countryId }),
      ...(country === undefined ? {} : { country }),
      ...(calendar === undefined ? {} : { calendar }),
    };
  });
}

function lastPlayedRound(fixtures: FootballCampaign["fixtures"]): number {
  let max = 0;
  for (const fixture of fixtures) {
    if (fixture.result && fixture.round > max) max = fixture.round;
  }
  return max;
}

function ensureFinanceLedger(campaign: FootballCampaign): void {
  if (campaign.financeLedger && campaign.financeLedger.length > 0) return;
  // Older saves: seed a single opening point so Finances still charts the current balance.
  campaign.financeLedger = seedOpeningFinanceLedger(
    campaign.universe.participants,
    campaign.currentDate ?? campaign.seasonStartDate,
  );
}

function seasonViewFromCampaign(campaign: FootballCampaign): SeasonView {
  ensureFinanceLedger(campaign);
  const snapshot = footballCampaignSnapshot(campaign);
  const nameById: Record<string, string> = {};
  for (const participant of campaign.universe.participants) {
    nameById[participant.id] = participant.name;
  }

  const competitionNameById: Record<string, string> = {};
  for (const competition of campaign.universe.competitions) {
    competitionNameById[competition.id] = competition.name;
  }

  const standingsByCompetitionId: Record<string, StandingView[]> = {};
  for (const [competitionId, rows] of Object.entries(campaign.standingsByCompetitionId)) {
    standingsByCompetitionId[competitionId] = toStandingViews(
      displayStandingsFor(campaign, competitionId, rows),
      nameById,
    );
  }
  const primary = primaryLeague(campaign.universe);
  const standings =
    standingsByCompetitionId[primary.id] ??
    toStandingViews(
      displayStandingsFor(campaign, primary.id, primaryStandings(campaign)),
      nameById,
    );

  const seasonYear = campaign.universe.seasonYear;
  const clubs = campaign.universe.participants.map((participant) => {
    const savedSlots = campaign.lineupByClubId?.[participant.id];
    const hasCustomLineup = Boolean(savedSlots && savedSlots.length === 11);
    const preferredLineup = (
      hasCustomLineup
        ? savedSlots!
        : preferredSlotsFromAutoXi(participant, campaign.universe.athletes)
    ).map((slot) => ({ athleteId: slot.athleteId, position: slot.position }));
    const startingIds = new Set(preferredLineup.map((slot) => slot.athleteId));
    const savedBench = campaign.benchByClubId?.[participant.id];
    const hasCustomBench = Boolean(savedBench);
    const preferredBench = hasCustomBench
      ? savedBench!.filter((id) => !startingIds.has(id))
      : defaultBenchAthleteIds(participant, campaign.universe.athletes, startingIds);

    const lineup = resolveStartingEleven(participant, campaign.universe.athletes, savedSlots).map(
      (player) => {
        const athlete = campaign.universe.athletes[player.athleteId];
        return {
          athleteId: player.athleteId,
          name: athlete?.name ?? player.athleteId,
          position: player.position,
          currentAbility: athlete?.currentAbility ?? 0,
          form: player.form ?? 1,
          attributes: { ...(athlete?.attributes ?? player.attributes) },
        };
      },
    );

    const squad = participant.squad.map((athleteId) => {
      const athlete = campaign.universe.athletes[athleteId];
      return {
        athleteId,
        name: athlete?.name ?? athleteId,
        position: athlete?.positions[0] ?? "mf",
        currentAbility: athlete?.currentAbility ?? 0,
        potentialAbility: athlete?.potentialAbility ?? athlete?.currentAbility ?? 0,
        age: athlete ? athleteAge(athlete, seasonYear) : 0,
        form: athlete?.form ?? 1,
        fatigue: athlete?.fatigue ?? 0,
        marketValue: athlete ? manualFootballTransferFee(athlete, seasonYear) : 0,
        wage: athlete?.contract?.wage ?? 0,
      };
    });

    const strategyId = participant.defaultStrategyId ?? "balanced";
    const resolved = resolveClubTactics(strategyId, campaign.tacticsAxesByClubId?.[participant.id]);

    return {
      id: participant.id,
      name: participant.name,
      ...(participant.shortName === undefined ? {} : { shortName: participant.shortName }),
      ...(participant.code === undefined ? {} : { code: participant.code }),
      reputation: participant.reputation,
      strategyId,
      tacticsAxes: {
        mentality: resolved.mentality,
        pressing: resolved.pressing,
        defensiveLine: resolved.defensiveLine,
        width: resolved.width,
        verticalSpread: resolved.verticalSpread,
      },
      lineup,
      preferredLineup,
      hasCustomLineup,
      preferredBench,
      hasCustomBench,
      squad,
      balance: participant.finances.balance,
      transferBudget: participant.finances.transferBudget,
      wageBudget: participant.finances.wageBudget,
      wageBill: squad.reduce((sum, player) => sum + player.wage, 0),
      squadValue: squad.reduce((sum, player) => sum + player.marketValue, 0),
      graphics: clubGraphicsView(participant.id, participant.name),
    } satisfies ClubView;
  });

  const fixtures = campaign.fixtures.map((fixture) => {
    const homeId = fixture.participantIds[0] ?? "";
    const awayId = fixture.participantIds[1] ?? "";
    return {
      id: fixture.id,
      competitionId: fixture.competitionId,
      competitionName: resolveCompetitionDisplayName(fixture.competitionId, competitionNameById),
      round: fixture.round,
      homeId,
      awayId,
      homeName: nameById[homeId] ?? homeId,
      awayName: nameById[awayId] ?? awayId,
      homeScore: fixture.result?.scores[homeId] ?? null,
      awayScore: fixture.result?.scores[awayId] ?? null,
      ...(fixture.scheduledOn === undefined ? {} : { scheduledOn: fixture.scheduledOn }),
    };
  });

  const { countries, byId: countryById } = buildCountryViews(campaign.universe);

  return {
    seed: campaign.seed,
    teams: campaign.teams,
    seasonYear,
    competitions: competitionViews(campaign, countryById),
    ...(countries === undefined ? {} : { countries }),
    standings,
    standingsByCompetitionId,
    clubs,
    fixtures,
    marketEvents: toMarketEventViews(snapshot.marketEvents),
    financeLedger: (campaign.financeLedger ?? []).map((entry) => ({
      id: entry.id,
      date: entry.date,
      clubId: entry.clubId,
      kind: entry.kind,
      amount: entry.amount,
      balanceAfter: entry.balanceAfter,
      label: entry.label,
    })),
    phase: campaign.phase,
    nextRound: campaign.nextRound,
    totalRounds: campaign.totalRounds,
    lastPlayedRound: lastPlayedRound(campaign.fixtures),
    currentDate: campaign.currentDate,
    seasonStartDate: campaign.seasonStartDate,
    winterDate: campaign.winterDate,
    transferWindowOpen: isFootballTransferWindowOpen(campaign),
    ...(activePackMeta ? { packId: activePackMeta.id, packName: activePackMeta.name } : {}),
    ...(campaign.managedClubId === undefined ? {} : { managedClubId: campaign.managedClubId }),
  };
}

function graphicsOverridesForSave(): FootballSavePayload["graphicsOverrides"] {
  if (activeGraphicsOverrides.size === 0) return undefined;
  return [...activeGraphicsOverrides.values()].map((entry) => ({
    teamId: entry.teamId,
    ...(entry.colors === undefined ? {} : { colors: { ...entry.colors } }),
    ...(entry.crest === undefined ? {} : { crest: { ...entry.crest } }),
    ...(entry.kits === undefined
      ? {}
      : {
          kits: {
            ...(entry.kits.home === undefined ? {} : { home: { ...entry.kits.home } }),
            ...(entry.kits.away === undefined ? {} : { away: { ...entry.kits.away } }),
          },
        }),
  }));
}

function restoreGraphicsFromSave(payload: FootballSavePayload): void {
  activePackMeta =
    payload.packId && payload.packName ? { id: payload.packId, name: payload.packName } : null;
  activeWorldManifest = payload.worldManifest ?? null;
  const map = new Map<string, ClubGraphicsOverride>();
  for (const entry of payload.graphicsOverrides ?? []) {
    const override: ClubGraphicsOverride = { teamId: entry.teamId };
    if (entry.colors) override.colors = entry.colors;
    if (entry.crest?.kind === "svg" && entry.crest.markup) {
      override.crest = { kind: "svg", markup: entry.crest.markup };
    } else if (entry.crest?.kind === "image" && entry.crest.src) {
      override.crest = { kind: "image", src: entry.crest.src };
    }
    if (entry.kits) {
      override.kits = entry.kits as ClubGraphicsOverride["kits"];
    }
    map.set(entry.teamId, override);
  }
  activeGraphicsOverrides = map;
}

function respondCampaign(campaign: FootballCampaign): WorkerResponse {
  activeCampaign = campaign;
  const base = footballSavePayloadFromCampaign(campaign);
  const graphicsOverrides = graphicsOverridesForSave();
  const worldManifest: CampaignWorldManifest | undefined = activeWorldManifest
    ? {
        ...activeWorldManifest,
        linkBindings: campaign.linkBindings ?? activeWorldManifest.linkBindings,
      }
    : undefined;
  if (worldManifest) {
    activeWorldManifest = worldManifest;
  }
  const savePayload: FootballSavePayload = {
    ...base,
    ...(activePackMeta ? { packId: activePackMeta.id, packName: activePackMeta.name } : {}),
    ...(worldManifest === undefined ? {} : { worldManifest }),
    ...(graphicsOverrides === undefined ? {} : { graphicsOverrides }),
  };
  return {
    type: "ok",
    season: seasonViewFromCampaign(campaign),
    savePayload,
  };
}

function seasonViewFromEndedPayload(
  payload: FootballSavePayload,
  seed: number,
  teams: number,
): { season: SeasonView; savePayload: FootballSavePayload } {
  const hydrated = rehydrateFootballPayload(payload);
  const nameById: Record<string, string> = {};
  for (const participant of hydrated.universe.participants) {
    nameById[participant.id] = participant.name;
  }

  const seasonYear = hydrated.universe.seasonYear;
  const clubs = hydrated.universe.participants.map((participant) => {
    const savedSlots = hydrated.lineupByClubId?.[participant.id];
    const hasCustomLineup = Boolean(savedSlots && savedSlots.length === 11);
    const preferredLineup = (
      hasCustomLineup
        ? savedSlots!
        : preferredSlotsFromAutoXi(participant, hydrated.universe.athletes)
    ).map((slot) => ({ athleteId: slot.athleteId, position: slot.position }));
    const startingIds = new Set(preferredLineup.map((slot) => slot.athleteId));
    const savedBench = hydrated.benchByClubId?.[participant.id];
    const hasCustomBench = Boolean(savedBench);
    const preferredBench = hasCustomBench
      ? savedBench!.filter((id) => !startingIds.has(id))
      : defaultBenchAthleteIds(participant, hydrated.universe.athletes, startingIds);

    const lineup = resolveStartingEleven(participant, hydrated.universe.athletes, savedSlots).map(
      (player) => {
        const athlete = hydrated.universe.athletes[player.athleteId];
        return {
          athleteId: player.athleteId,
          name: athlete?.name ?? player.athleteId,
          position: player.position,
          currentAbility: athlete?.currentAbility ?? 0,
          form: player.form ?? 1,
          attributes: { ...(athlete?.attributes ?? player.attributes) },
        };
      },
    );

    const squad = participant.squad.map((athleteId) => {
      const athlete = hydrated.universe.athletes[athleteId];
      return {
        athleteId,
        name: athlete?.name ?? athleteId,
        position: athlete?.positions[0] ?? "mf",
        currentAbility: athlete?.currentAbility ?? 0,
        potentialAbility: athlete?.potentialAbility ?? athlete?.currentAbility ?? 0,
        age: athlete ? athleteAge(athlete, seasonYear) : 0,
        form: athlete?.form ?? 1,
        fatigue: athlete?.fatigue ?? 0,
        marketValue: athlete ? manualFootballTransferFee(athlete, seasonYear) : 0,
        wage: athlete?.contract?.wage ?? 0,
      };
    });

    const strategyId = participant.defaultStrategyId ?? "balanced";
    const resolved = resolveClubTactics(strategyId, hydrated.tacticsAxesByClubId?.[participant.id]);

    return {
      id: participant.id,
      name: participant.name,
      ...(participant.shortName === undefined ? {} : { shortName: participant.shortName }),
      ...(participant.code === undefined ? {} : { code: participant.code }),
      reputation: participant.reputation,
      strategyId,
      tacticsAxes: {
        mentality: resolved.mentality,
        pressing: resolved.pressing,
        defensiveLine: resolved.defensiveLine,
        width: resolved.width,
        verticalSpread: resolved.verticalSpread,
      },
      lineup,
      preferredLineup,
      hasCustomLineup,
      preferredBench,
      hasCustomBench,
      squad,
      balance: participant.finances.balance,
      transferBudget: participant.finances.transferBudget,
      wageBudget: participant.finances.wageBudget,
      wageBill: squad.reduce((sum, player) => sum + player.wage, 0),
      squadValue: squad.reduce((sum, player) => sum + player.marketValue, 0),
      graphics: clubGraphicsView(participant.id, participant.name),
    } satisfies ClubView;
  });

  const competitionNameById: Record<string, string> = {};
  for (const competition of hydrated.universe.competitions) {
    competitionNameById[competition.id] = competition.name;
  }

  const fixtures = hydrated.fixtures.map((fixture) => {
    const homeId = fixture.participantIds[0] ?? "";
    const awayId = fixture.participantIds[1] ?? "";
    return {
      id: fixture.id,
      competitionId: fixture.competitionId,
      competitionName: resolveCompetitionDisplayName(fixture.competitionId, competitionNameById),
      round: fixture.round,
      homeId,
      awayId,
      homeName: nameById[homeId] ?? homeId,
      awayName: nameById[awayId] ?? awayId,
      homeScore: fixture.result?.scores[homeId] ?? null,
      awayScore: fixture.result?.scores[awayId] ?? null,
      ...(fixture.scheduledOn === undefined ? {} : { scheduledOn: fixture.scheduledOn }),
    };
  });

  const standingsByCompetitionId: Record<string, StandingView[]> = {};
  for (const [competitionId, rows] of Object.entries(hydrated.standingsByCompetitionId ?? {})) {
    standingsByCompetitionId[competitionId] = toStandingViews(rows, nameById);
  }
  if (Object.keys(standingsByCompetitionId).length === 0 && hydrated.universe.competitions[0]) {
    standingsByCompetitionId[hydrated.universe.competitions[0].id] = toStandingViews(
      hydrated.standings,
      nameById,
    );
  }

  const primary =
    hydrated.universe.competitions.find((c) => c.format.kind === "roundRobin") ??
    hydrated.universe.competitions[0];
  const standings =
    (primary && standingsByCompetitionId[primary.id]) ||
    toStandingViews(hydrated.standings, nameById);

  const totalRounds = Math.max(...hydrated.fixtures.map((fixture) => fixture.round), 0);
  const year = hydrated.universe.seasonYear;
  const seasonStartDate = hydrated.seasonStartDate ?? `${year}-08-10`;
  const currentDate = hydrated.currentDate ?? seasonStartDate;
  const winterDate = hydrated.winterDate ?? seasonStartDate;

  const { countries, byId: countryById } = buildCountryViews(hydrated.universe);

  return {
    season: {
      seed,
      teams,
      seasonYear: year,
      competitions: hydrated.universe.competitions.map((competition) => {
        const logo = crestAssetToView(competition.logo);
        const country = competition.countryId ? countryById.get(competition.countryId) : undefined;

        return {
          id: competition.id,
          name: competition.name,
          ...(competition.shortName === undefined ? {} : { shortName: competition.shortName }),
          ...(competition.code === undefined ? {} : { code: competition.code }),
          kind: competition.format.kind,
          reputation: competitionReputation(competition, hydrated.universe.participants),
          participantIds: competition.participantIds.map(String),
          ...(competition.tier === undefined ? {} : { tier: competition.tier }),
          ...(logo === undefined ? {} : { logo }),
          ...(competition.countryId === undefined ? {} : { countryId: competition.countryId }),
          ...(country === undefined ? {} : { country }),
        };
      }),
      ...(countries === undefined ? {} : { countries }),
      standings,
      standingsByCompetitionId,
      clubs,
      fixtures,
      marketEvents: toMarketEventViews(hydrated.marketEvents),
      financeLedger: (hydrated.financeLedger ?? []).map((entry) => ({
        id: entry.id,
        date: entry.date,
        clubId: entry.clubId,
        kind: entry.kind,
        amount: entry.amount,
        balanceAfter: entry.balanceAfter,
        label: entry.label,
      })),
      phase: "ended",
      nextRound: totalRounds + 1,
      totalRounds,
      lastPlayedRound: lastPlayedRound(hydrated.fixtures),
      currentDate,
      seasonStartDate,
      winterDate,
      transferWindowOpen: false,
      ...(hydrated.managedClubId === undefined ? {} : { managedClubId: hydrated.managedClubId }),
      ...(hydrated.packId === undefined ? {} : { packId: hydrated.packId }),
      ...(hydrated.packName === undefined ? {} : { packName: hydrated.packName }),
    },
    savePayload: {
      ...hydrated,
      phase: hydrated.phase ?? "ended",
    },
  };
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const message = event.data;
  try {
    if (message.type === "resolvePacks") {
      const builtinIds = message.builtinPackIds ?? [];
      let builtinPacks: typeof message.packs = [];
      if (builtinIds.length > 0) {
        const onMaterialize: MaterializeProgress = (info) => {
          const msg: WorkerResponse = {
            type: "resolveProgress",
            progress: {
              phase: "materializing_builtin",
              packId: info.packId,
              current: info.completed,
              total: Math.max(info.total, 1),
              message: `Materializing ${info.packId}`,
            },
          };
          self.postMessage(msg);
        };
        builtinPacks = materializeDefaultWorldPacks(
          builtinIds,
          typeof message.saveSeed === "number" ? message.saveSeed : Number(message.saveSeed) || 1,
          onMaterialize,
        );
      }
      const packs = [...message.packs, ...builtinPacks];
      const result = resolveDataPacks(packs, {
        autoGenerateMissing: message.autoGenerateMissing,
        saveSeed: message.saveSeed,
        ...(message.seasonYear !== undefined ? { seasonYear: message.seasonYear } : {}),
        scopeGenerator: (opts) => generateScopePack(opts),
        onProgress: (progress) => {
          const msg: WorkerResponse = { type: "resolveProgress", progress };
          self.postMessage(msg);
        },
      });
      const response: WorkerResponse = { type: "packsResolved", result };
      self.postMessage(response);
      return;
    }

    if (message.type === "startCampaign") {
      const onProgress = (progress: CampaignInitProgressEvent) => {
        const msg: WorkerResponse = { type: "startProgress", progress };
        self.postMessage(msg);
      };

      if (message.resolvedPacks?.ok && message.resolvedPacks.mergedPack) {
        const mergedPack = message.resolvedPacks.mergedPack;
        if (mergedPack.manifest.sport !== "football") {
          throw new Error(
            `Desktop observer supports football packs only (got "${mergedPack.manifest.sport}")`,
          );
        }
        activePackMeta = {
          id: mergedPack.manifest.id,
          name: mergedPack.manifest.name,
        };
        activeWorldManifest = {
          packSnapshots: message.packSnapshots ?? [],
          generatedScopes: message.resolvedPacks.generatedScopes,
          linkBindings: message.resolvedPacks.linkBindings,
          worldSeed: message.worldSeed ?? message.seed,
        };
        activeGraphicsOverrides = packGraphicsToOverrides(mergedPack.graphics);
        const campaign = createFootballCampaignFromResolvedPacks(message.resolvedPacks, {
          seed: message.seed,
          onProgress,
          ...(message.strategyByClubId ? { strategyByClubId: message.strategyByClubId } : {}),
          ...(message.managedClubId === undefined ? {} : { managedClubId: message.managedClubId }),
        });
        self.postMessage(respondCampaign(campaign));
        return;
      }

      if (message.pack) {
        if (message.pack.manifest.sport !== "football") {
          throw new Error(
            `Desktop observer supports football packs only (got "${message.pack.manifest.sport}")`,
          );
        }
        activePackMeta = {
          id: message.pack.manifest.id,
          name: message.pack.manifest.name,
        };
        activeWorldManifest =
          message.packSnapshots && message.packSnapshots.length > 0
            ? {
                packSnapshots: message.packSnapshots,
                generatedScopes: [],
                linkBindings: [],
                worldSeed: message.worldSeed ?? message.seed,
              }
            : null;
        activeGraphicsOverrides = packGraphicsToOverrides(message.pack.graphics);
        const campaign = createFootballCampaignFromDataPack(message.pack, {
          seed: message.seed,
          onProgress,
          ...(message.strategyByClubId ? { strategyByClubId: message.strategyByClubId } : {}),
          ...(message.managedClubId === undefined ? {} : { managedClubId: message.managedClubId }),
        });
        self.postMessage(respondCampaign(campaign));
        return;
      }

      activePackMeta = null;
      activeWorldManifest = null;
      activeGraphicsOverrides = new Map();
      const campaign = createFootballCampaign({
        seed: message.seed,
        teams: message.teams,
        onProgress,
        ...(message.strategyByClubId ? { strategyByClubId: message.strategyByClubId } : {}),
        ...(message.managedClubId === undefined ? {} : { managedClubId: message.managedClubId }),
      });
      self.postMessage(respondCampaign(campaign));
      return;
    }

    if (message.type === "advanceDay") {
      if (!activeCampaign) {
        throw new Error("No active campaign — start or load one first");
      }
      advanceFootballDay(activeCampaign);
      self.postMessage(respondCampaign(activeCampaign));
      return;
    }

    if (message.type === "advanceDays") {
      if (!activeCampaign) {
        throw new Error("No active campaign — start or load one first");
      }
      if (message.count >= activeCampaign.totalRounds * 7 + 14) {
        playFootballCampaignToEndByDay(activeCampaign);
      } else {
        advanceFootballDays(activeCampaign, message.count);
      }
      self.postMessage(respondCampaign(activeCampaign));
      return;
    }

    if (message.type === "advanceMatchday") {
      if (!activeCampaign) {
        throw new Error("No active campaign — start or load one first");
      }
      advanceFootballMatchday(activeCampaign);
      self.postMessage(respondCampaign(activeCampaign));
      return;
    }

    if (message.type === "advanceMatchdays") {
      if (!activeCampaign) {
        throw new Error("No active campaign — start or load one first");
      }
      if (message.count >= activeCampaign.totalRounds * 2) {
        playFootballCampaignToEnd(activeCampaign);
      } else {
        advanceFootballMatchdays(activeCampaign, message.count);
      }
      self.postMessage(respondCampaign(activeCampaign));
      return;
    }

    if (message.type === "setClubTactics") {
      if (!activeCampaign) {
        throw new Error("No active campaign — start or load one first");
      }
      assertManagedClubAction(activeCampaign, message.clubId);
      const result = setFootballClubTactics(
        activeCampaign,
        message.clubId,
        message.strategyId,
        message.tactics,
      );
      if (!result.ok) {
        throw new Error(result.reason);
      }
      self.postMessage(respondCampaign(activeCampaign));
      return;
    }

    if (message.type === "setClubLineup") {
      if (!activeCampaign) {
        throw new Error("No active campaign — start or load one first");
      }
      assertManagedClubAction(activeCampaign, message.clubId);
      const slots: FootballLineupSlot[] = message.slots.map((slot) => ({
        athleteId: slot.athleteId,
        position: slot.position as FootballPosition,
      }));
      const result = setFootballClubLineup(activeCampaign, message.clubId, slots);
      if (!result.ok) {
        throw new Error(result.reason);
      }
      self.postMessage(respondCampaign(activeCampaign));
      return;
    }

    if (message.type === "setClubBench") {
      if (!activeCampaign) {
        throw new Error("No active campaign — start or load one first");
      }
      assertManagedClubAction(activeCampaign, message.clubId);
      const result = setFootballClubBench(activeCampaign, message.clubId, message.athleteIds);
      if (!result.ok) {
        throw new Error(result.reason);
      }
      self.postMessage(respondCampaign(activeCampaign));
      return;
    }

    if (message.type === "setClubMatchdaySquad") {
      if (!activeCampaign) {
        throw new Error("No active campaign — start or load one first");
      }
      assertManagedClubAction(activeCampaign, message.clubId);
      const slots: FootballLineupSlot[] = message.slots.map((slot) => ({
        athleteId: slot.athleteId,
        position: slot.position as FootballPosition,
      }));
      const lineupResult = setFootballClubLineup(activeCampaign, message.clubId, slots);
      if (!lineupResult.ok) {
        throw new Error(lineupResult.reason);
      }
      const benchResult = setFootballClubBench(
        activeCampaign,
        message.clubId,
        message.benchAthleteIds,
      );
      if (!benchResult.ok) {
        throw new Error(benchResult.reason);
      }
      self.postMessage(respondCampaign(activeCampaign));
      return;
    }

    if (message.type === "advanceToManagedMatchday") {
      if (!activeCampaign) {
        throw new Error("No active campaign — start or load one first");
      }
      advanceToManagedMatchday(activeCampaign);
      self.postMessage(respondCampaign(activeCampaign));
      return;
    }

    if (message.type === "startNextSeason") {
      if (!activeCampaign) {
        throw new Error("No active campaign — start or load one first");
      }
      if (activeCampaign.phase !== "ended") {
        throw new Error("Season is still in progress");
      }
      startNextFootballSeason(activeCampaign);
      self.postMessage(respondCampaign(activeCampaign));
      return;
    }

    if (message.type === "buyAthlete") {
      if (!activeCampaign) {
        throw new Error("No active campaign — start or load one first");
      }
      assertManagedClubAction(activeCampaign, message.buyerId);
      const result = buyFootballAthlete(activeCampaign, {
        buyerId: message.buyerId,
        athleteId: message.athleteId,
      });
      if (!result.ok) {
        throw new Error(result.reason);
      }
      self.postMessage(respondCampaign(activeCampaign));
      return;
    }

    if (message.type === "sellAthlete") {
      if (!activeCampaign) {
        throw new Error("No active campaign — start or load one first");
      }
      assertManagedClubAction(activeCampaign, message.sellerId);
      const result = sellFootballAthlete(activeCampaign, {
        sellerId: message.sellerId,
        athleteId: message.athleteId,
      });
      if (!result.ok) {
        throw new Error(result.reason);
      }
      self.postMessage(respondCampaign(activeCampaign));
      return;
    }

    if (message.type === "simulate") {
      activePackMeta = null;
      activeWorldManifest = null;
      activeGraphicsOverrides = new Map();
      const campaign = createFootballCampaign({
        seed: message.seed,
        teams: message.teams,
        ...(message.strategyByClubId ? { strategyByClubId: message.strategyByClubId } : {}),
      });
      playFootballCampaignToEnd(campaign);
      self.postMessage(respondCampaign(campaign));
      return;
    }

    if (message.type === "load") {
      restoreGraphicsFromSave(message.payload);
      const resumed = footballCampaignFromSavePayload(message.payload, message.seed);
      if (resumed) {
        self.postMessage(respondCampaign(resumed));
        return;
      }
      // Legacy completed snapshots without campaign fields — view only.
      activeCampaign = null;
      const { season, savePayload } = seasonViewFromEndedPayload(
        message.payload,
        message.seed,
        message.teams,
      );
      const response: WorkerResponse = { type: "ok", season, savePayload };
      self.postMessage(response);
      return;
    }

    throw new Error(`unknown worker message: ${(message as { type: string }).type}`);
  } catch (error) {
    const response: WorkerResponse = {
      type: "error",
      message: error instanceof Error ? error.message : String(error),
    };
    self.postMessage(response);
  }
};

export {};
