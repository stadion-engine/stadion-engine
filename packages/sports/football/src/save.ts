// SPDX-License-Identifier: AGPL-3.0-or-later
import type { DataPackType } from "@stadion-engine/data";
import {
  athleteId,
  competitionId,
  fixtureId,
  participantId,
  type Athlete,
  type Competition,
  type Country,
  type Fixture,
  type Participant,
  type ParticipantId,
  type SaveGame,
  type SavePackSnapshotMeta,
  type StandingRow,
  type Territory,
} from "@stadion-engine/kernel";
import type { GeneratedScopeRecord, LinkBinding } from "@stadion-engine/pack-resolver";
import type { FootballAttributes } from "./attributes.js";
import type { FootballUniverse } from "./generate.js";
import type { FinanceLedgerEntry } from "./finance-ledger.js";
import type { MarketEvent } from "./market-ai.js";
import type { FootballLineupSlot } from "./lineup.js";
import { pruneUnstartedLeaguePhases } from "./league-phases.js";
import { isFixtureOfCompetition } from "./schedule.js";
import {
  primaryPhaseStandingsIdFor,
  primaryStandings,
  restrictPhaseStandingsToFixtures,
  type CampaignPhase,
  type FootballCampaign,
  type SeasonResult,
} from "./season.js";
import { createFootballSportPack } from "./sport-pack.js";

export const FOOTBALL_ENGINE_VERSION = "0.0.0-dev";

function cloneTacticsAxes(axes: {
  mentality?: number;
  pressing?: number;
  defensiveLine?: number;
  width?: number;
  verticalSpread?: number;
}) {
  return {
    ...(axes.mentality === undefined ? {} : { mentality: axes.mentality }),
    ...(axes.pressing === undefined ? {} : { pressing: axes.pressing }),
    ...(axes.defensiveLine === undefined ? {} : { defensiveLine: axes.defensiveLine }),
    ...(axes.width === undefined ? {} : { width: axes.width }),
    ...(axes.verticalSpread === undefined ? {} : { verticalSpread: axes.verticalSpread }),
  };
}

/** Serializable Data Pack integrity snapshot saved alongside a campaign. */
export interface SavePackSnapshot {
  id: string;
  name: string;
  version: string;
  type: DataPackType;
  scopeCode: string;
  fileHash: string;
}

/** Deterministic metadata of a procedurally generated missing scope saved in the manifest. */
export type SaveGeneratedScopeSnapshot = GeneratedScopeRecord;

/** Reproducibility manifest capturing loaded pack hashes, generated scopes, and links. */
export interface CampaignWorldManifest {
  packSnapshots: SavePackSnapshot[];
  generatedScopes: SaveGeneratedScopeSnapshot[];
  linkBindings: LinkBinding[];
  worldSeed: number | string;
}

/** Mid-season fields — present when a campaign can still be advanced. */
export interface FootballCampaignSaveFields {
  seasonSeed: number;
  teams: number;
  nextRound: number;
  totalRounds: number;
  winterRound: number;
  winterDone: boolean;
  phase: CampaignPhase;
  rngState: number;
  rounds: number[];
  currentDate: string;
  seasonStartDate: string;
  winterDate: string;
  managedClubId?: string;
  lineupByClubId?: Record<string, FootballLineupSlot[]>;
  benchByClubId?: Record<string, string[]>;
  tacticsAxesByClubId?: Record<
    string,
    {
      mentality?: number;
      pressing?: number;
      defensiveLine?: number;
      width?: number;
      verticalSpread?: number;
    }
  >;
  knockoutByeIdsByCompetition?: Record<string, ParticipantId[]>;
  linkBindings?: LinkBinding[];
}

/** Serializable crest from a datapack (SVG markup or image data URL). */
export type FootballSaveCrest = { kind: "svg"; markup: string } | { kind: "image"; src: string };

/** Club branding snapshot so UI can restore pack logos/colors without the folder. */
export interface FootballSaveGraphicsOverride {
  teamId: string;
  colors?: { primary?: string; secondary?: string; accent?: string };
  crest?: FootballSaveCrest;
  kits?: {
    home?: {
      style?: string;
      shirt?: string;
      shorts?: string;
      socks?: string;
      trim?: string;
      markup?: string;
    };
    away?: {
      style?: string;
      shirt?: string;
      shorts?: string;
      socks?: string;
      trim?: string;
      markup?: string;
    };
  };
}

/** Legacy single-competition universe shape. */
interface LegacyUniverse {
  seasonYear: number;
  participants: Participant[];
  athletes: FootballUniverse["athletes"];
  competition?: Competition;
  competitions?: Competition[];
  countries?: Country[];
  territories?: Territory[];
}

export interface FootballSavePayload {
  universe: FootballUniverse;
  /** @deprecated Prefer standingsByCompetitionId; kept for primary-league / legacy saves. */
  standings: StandingRow[];
  standingsByCompetitionId?: Record<string, StandingRow[]>;
  fixtures: Fixture[];
  /** Transfer window log from the season that produced this save. */
  marketEvents?: MarketEvent[];
  /** Club cash ledger (matchday / wages / transfers). */
  financeLedger?: FinanceLedgerEntry[];
  /** Observer/manager campaign progress. Absent or `ended` = completed snapshot. */
  seasonSeed?: number;
  teams?: number;
  nextRound?: number;
  totalRounds?: number;
  winterRound?: number;
  winterDone?: boolean;
  phase?: CampaignPhase;
  rngState?: number;
  rounds?: number[];
  currentDate?: string;
  seasonStartDate?: string;
  winterDate?: string;
  managedClubId?: string;
  lineupByClubId?: Record<string, FootballLineupSlot[]>;
  benchByClubId?: Record<string, string[]>;
  tacticsAxesByClubId?: Record<
    string,
    {
      mentality?: number;
      pressing?: number;
      defensiveLine?: number;
      width?: number;
      verticalSpread?: number;
    }
  >;
  knockoutByeIdsByCompetition?: Record<string, ParticipantId[]>;
  /** Inter-module qualification/bridge bindings carried across seasons. */
  linkBindings?: LinkBinding[];
  /** Modular world composition snapshot (pack SHA-256 hashes, generated scopes, links, seed). */
  worldManifest?: CampaignWorldManifest;
  /** Datapack id/name for UI context after load. */
  packId?: string;
  packName?: string;
  /** Resolved branding overrides (crests as svg/image) captured at save time. */
  graphicsOverrides?: FootballSaveGraphicsOverride[];
}

function cloneLinkBindings(bindings: readonly LinkBinding[]): LinkBinding[] {
  return bindings.map((binding) => ({
    parentPackId: binding.parentPackId,
    competitionId: binding.competitionId,
    ...(binding.phaseName === undefined ? {} : { phaseName: binding.phaseName }),
    ...(binding.targetType === undefined ? {} : { targetType: binding.targetType }),
    targetScope: binding.targetScope,
    slots: binding.slots,
    mode: binding.mode,
    source: { ...binding.source },
    resolution: binding.resolution,
    resolvedTeamIds: [...binding.resolvedTeamIds],
  }));
}

function cloneWorldManifest(manifest: CampaignWorldManifest): CampaignWorldManifest {
  return {
    packSnapshots: manifest.packSnapshots.map((snap) => ({ ...snap })),
    generatedScopes: manifest.generatedScopes.map((scope) => ({
      scopeType: scope.scopeType,
      scopeCode: scope.scopeCode,
      ...(scope.parentScopeCode === undefined ? {} : { parentScopeCode: scope.parentScopeCode }),
      seed: scope.seed,
      requestedSlots: scope.requestedSlots,
      detailLevel: scope.detailLevel,
    })),
    linkBindings: cloneLinkBindings(manifest.linkBindings),
    worldSeed: manifest.worldSeed,
  };
}

function rehydrateParticipant(raw: Participant): Participant {
  return {
    id: participantId(raw.id),
    name: raw.name,
    ...(raw.shortName === undefined ? {} : { shortName: raw.shortName }),
    ...(raw.code === undefined ? {} : { code: raw.code }),
    reputation: raw.reputation,
    squad: raw.squad.map((id) => athleteId(id)),
    finances: { ...raw.finances },
    ...(raw.defaultStrategyId === undefined ? {} : { defaultStrategyId: raw.defaultStrategyId }),
    ...(raw.territoryId === undefined ? {} : { territoryId: raw.territoryId }),
    ...(raw.canonicalId === undefined ? {} : { canonicalId: raw.canonicalId }),
  };
}

function rehydrateAthlete(raw: Athlete<FootballAttributes>): Athlete<FootballAttributes> {
  return {
    ...raw,
    id: athleteId(raw.id),
    attributes: { ...raw.attributes },
    ...(raw.contract
      ? {
          contract: {
            ...raw.contract,
            participantId: participantId(raw.contract.participantId),
          },
        }
      : {}),
  };
}

function rehydrateCompetition(raw: Competition): Competition {
  return {
    ...raw,
    id: competitionId(raw.id),
    participantIds: raw.participantIds.map((id) => participantId(id)),
    format: { ...raw.format },
    tieBreakers: [...raw.tieBreakers],
  };
}

function rehydrateFixture(raw: Fixture): Fixture {
  return {
    ...raw,
    id: fixtureId(raw.id),
    competitionId: competitionId(raw.competitionId),
    participantIds: raw.participantIds.map((id) => participantId(id)),
    ...(raw.result === undefined ? {} : { result: raw.result }),
    ...(raw.scheduledOn === undefined ? {} : { scheduledOn: raw.scheduledOn }),
  };
}

function rehydrateStanding(raw: StandingRow): StandingRow {
  return {
    ...raw,
    participantId: participantId(raw.participantId),
  };
}

function normalizeUniverse(raw: LegacyUniverse): FootballUniverse {
  const competitions =
    raw.competitions && raw.competitions.length > 0
      ? raw.competitions.map(rehydrateCompetition)
      : raw.competition
        ? [rehydrateCompetition(raw.competition)]
        : [];
  return {
    seasonYear: raw.seasonYear,
    participants: raw.participants.map(rehydrateParticipant),
    athletes: raw.athletes,
    competitions,
    ...(raw.countries === undefined ? {} : { countries: raw.countries.map((c) => ({ ...c })) }),
    ...(raw.territories === undefined
      ? {}
      : { territories: raw.territories.map((t) => ({ ...t })) }),
  };
}

function normalizeStandingsMap(payload: {
  standings: StandingRow[];
  standingsByCompetitionId?: Record<string, StandingRow[]>;
  universe: FootballUniverse;
}): Record<string, StandingRow[]> {
  if (
    payload.standingsByCompetitionId &&
    Object.keys(payload.standingsByCompetitionId).length > 0
  ) {
    const map: Record<string, StandingRow[]> = {};
    for (const [id, rows] of Object.entries(payload.standingsByCompetitionId)) {
      map[id] = rows.map(rehydrateStanding);
    }
    return map;
  }
  const primary = payload.universe.competitions[0];
  if (!primary) return {};
  return { [primary.id]: payload.standings.map(rehydrateStanding) };
}

function synthesizeCalendarFields(
  payload: FootballSavePayload,
): Pick<FootballCampaignSaveFields, "currentDate" | "seasonStartDate" | "winterDate"> {
  const year = payload.universe.seasonYear;
  const seasonStartDate = payload.seasonStartDate ?? `${year}-08-10`;
  const winterRound = payload.winterRound ?? 0;
  const rounds = payload.rounds ?? [];
  const winterIndex = Math.max(0, rounds.indexOf(winterRound));
  const winterDate =
    payload.winterDate ??
    (() => {
      const d = new Date(`${seasonStartDate}T12:00:00.000Z`);
      d.setUTCDate(d.getUTCDate() + winterIndex * 7);
      return d.toISOString().slice(0, 10);
    })();
  const currentDate = payload.currentDate ?? seasonStartDate;
  return { currentDate, seasonStartDate, winterDate };
}

function campaignFieldsFromPayload(
  payload: FootballSavePayload,
): FootballCampaignSaveFields | undefined {
  if (
    payload.phase === undefined ||
    payload.seasonSeed === undefined ||
    payload.teams === undefined ||
    payload.nextRound === undefined ||
    payload.totalRounds === undefined ||
    payload.winterRound === undefined ||
    payload.winterDone === undefined ||
    payload.rngState === undefined ||
    payload.rounds === undefined
  ) {
    return undefined;
  }
  const calendar = synthesizeCalendarFields(payload);
  return {
    seasonSeed: payload.seasonSeed,
    teams: payload.teams,
    nextRound: payload.nextRound,
    totalRounds: payload.totalRounds,
    winterRound: payload.winterRound,
    winterDone: payload.winterDone,
    phase: payload.phase,
    rngState: payload.rngState,
    rounds: [...payload.rounds],
    ...calendar,
    ...(payload.managedClubId === undefined ? {} : { managedClubId: payload.managedClubId }),
    ...(payload.lineupByClubId === undefined
      ? {}
      : {
          lineupByClubId: Object.fromEntries(
            Object.entries(payload.lineupByClubId).map(([clubId, slots]) => [
              clubId,
              slots.map((slot) => ({ ...slot })),
            ]),
          ),
        }),
    ...(payload.benchByClubId === undefined
      ? {}
      : {
          benchByClubId: Object.fromEntries(
            Object.entries(payload.benchByClubId).map(([clubId, ids]) => [clubId, [...ids]]),
          ),
        }),
    ...(payload.tacticsAxesByClubId === undefined
      ? {}
      : {
          tacticsAxesByClubId: Object.fromEntries(
            Object.entries(payload.tacticsAxesByClubId).map(([clubId, axes]) => [
              clubId,
              cloneTacticsAxes(axes),
            ]),
          ),
        }),
    ...(payload.knockoutByeIdsByCompetition === undefined
      ? {}
      : {
          knockoutByeIdsByCompetition: Object.fromEntries(
            Object.entries(payload.knockoutByeIdsByCompetition).map(([id, byes]) => [
              id,
              byes.map((bye) => participantId(bye)),
            ]),
          ),
        }),
    ...(payload.linkBindings !== undefined
      ? { linkBindings: cloneLinkBindings(payload.linkBindings) }
      : payload.worldManifest?.linkBindings !== undefined
        ? { linkBindings: cloneLinkBindings(payload.worldManifest.linkBindings) }
        : {}),
  };
}

/** Rebuild branded ids after JSON deserialization. */
export function rehydrateFootballPayload(payload: FootballSavePayload): FootballSavePayload {
  const athletes: FootballUniverse["athletes"] = {};
  for (const [key, athlete] of Object.entries(payload.universe.athletes)) {
    athletes[key] = rehydrateAthlete(athlete);
  }

  const universe = normalizeUniverse({
    ...payload.universe,
    athletes,
  } as LegacyUniverse);
  const rawFixtures = payload.fixtures.map(rehydrateFixture);
  const normalizedStandings = restrictPhaseStandingsToFixtures(
    normalizeStandingsMap({
      standings: payload.standings,
      universe,
      ...(payload.standingsByCompetitionId === undefined
        ? {}
        : { standingsByCompetitionId: payload.standingsByCompetitionId }),
    }),
    rawFixtures,
  );
  const { fixtures, standingsByCompetitionId, pruned } = pruneUnstartedLeaguePhases(
    universe.competitions,
    rawFixtures,
    normalizedStandings,
  );
  // Ensure base league competition keys mirror their primary round-robin phase table
  // when loading saves created before base-table syncing was added.
  for (const competition of universe.competitions) {
    if (competition.format.kind !== "roundRobin") continue;
    const phaseKey = primaryPhaseStandingsIdFor(competition, standingsByCompetitionId);
    if (phaseKey !== competition.id && standingsByCompetitionId[phaseKey]) {
      const baseRows = standingsByCompetitionId[competition.id];
      const baseEmpty = !baseRows || baseRows.every((r) => r.played === 0);
      const phasePlayed = standingsByCompetitionId[phaseKey].some((r) => r.played > 0);
      if (baseEmpty && phasePlayed) {
        standingsByCompetitionId[competition.id] = standingsByCompetitionId[phaseKey].map((r) => ({
          ...r,
        }));
      }
    }
  }
  const primary = universe.competitions[0];
  const primaryKey = primary
    ? primaryPhaseStandingsIdFor(primary, standingsByCompetitionId)
    : undefined;
  const standings =
    (primaryKey && standingsByCompetitionId[primaryKey]) ||
    (primary && standingsByCompetitionId[primary.id]) ||
    payload.standings.map(rehydrateStanding);

  const campaign = campaignFieldsFromPayload({
    ...payload,
    universe,
    standings,
    standingsByCompetitionId,
    fixtures,
  });
  if (campaign && pruned > 0) {
    const leagueRounds = new Set<number>();
    for (const fixture of fixtures) {
      if (
        universe.competitions.some(
          (c) =>
            c.format.kind === "roundRobin" && isFixtureOfCompetition(fixture.competitionId, c.id),
        )
      ) {
        leagueRounds.add(fixture.round);
      }
    }
    campaign.rounds = [...leagueRounds].sort((a, b) => a - b);
    campaign.totalRounds = campaign.rounds.length;
  }

  return {
    universe,
    standings,
    standingsByCompetitionId,
    fixtures,
    ...(payload.marketEvents === undefined
      ? {}
      : {
          marketEvents: payload.marketEvents.map((event) => ({
            ...event,
            ...(event.fromName === undefined ? {} : { fromName: event.fromName }),
            ...(event.toName === undefined ? {} : { toName: event.toName }),
          })),
        }),
    ...(payload.financeLedger === undefined
      ? {}
      : { financeLedger: payload.financeLedger.map((entry) => ({ ...entry })) }),
    ...(payload.packId === undefined ? {} : { packId: payload.packId }),
    ...(payload.packName === undefined ? {} : { packName: payload.packName }),
    ...(payload.worldManifest === undefined
      ? {}
      : { worldManifest: cloneWorldManifest(payload.worldManifest) }),
    ...(payload.graphicsOverrides === undefined
      ? {}
      : {
          graphicsOverrides: payload.graphicsOverrides.map((entry) => ({
            ...entry,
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
          })),
        }),
    ...(campaign === undefined
      ? {}
      : {
          seasonSeed: campaign.seasonSeed,
          teams: campaign.teams,
          nextRound: campaign.nextRound,
          totalRounds: campaign.totalRounds,
          winterRound: campaign.winterRound,
          winterDone: campaign.winterDone,
          phase: campaign.phase,
          rngState: campaign.rngState,
          rounds: campaign.rounds,
          currentDate: campaign.currentDate,
          seasonStartDate: campaign.seasonStartDate,
          winterDate: campaign.winterDate,
          ...(campaign.managedClubId === undefined
            ? {}
            : { managedClubId: campaign.managedClubId }),
          ...(campaign.lineupByClubId === undefined
            ? {}
            : { lineupByClubId: campaign.lineupByClubId }),
          ...(campaign.benchByClubId === undefined
            ? {}
            : { benchByClubId: campaign.benchByClubId }),
          ...(campaign.tacticsAxesByClubId === undefined
            ? {}
            : { tacticsAxesByClubId: campaign.tacticsAxesByClubId }),
          ...(campaign.knockoutByeIdsByCompetition === undefined
            ? {}
            : { knockoutByeIdsByCompetition: campaign.knockoutByeIdsByCompetition }),
          ...(campaign.linkBindings === undefined
            ? {}
            : { linkBindings: cloneLinkBindings(campaign.linkBindings) }),
        }),
  };
}

export function footballSavePayloadFromCampaign(campaign: FootballCampaign): FootballSavePayload {
  return {
    universe: campaign.universe,
    standings: primaryStandings(campaign).map((row) => ({ ...row })),
    standingsByCompetitionId: Object.fromEntries(
      Object.entries(campaign.standingsByCompetitionId).map(([id, rows]) => [
        id,
        rows.map((row) => ({ ...row })),
      ]),
    ),
    fixtures: campaign.fixtures,
    marketEvents: campaign.marketEvents.map((event) => ({ ...event })),
    financeLedger: campaign.financeLedger.map((entry) => ({ ...entry })),
    seasonSeed: campaign.seasonSeed,
    teams: campaign.teams,
    nextRound: campaign.nextRound,
    totalRounds: campaign.totalRounds,
    winterRound: campaign.winterRound,
    winterDone: campaign.winterDone,
    phase: campaign.phase,
    rngState: campaign.rngState,
    rounds: [...campaign.rounds],
    currentDate: campaign.currentDate,
    seasonStartDate: campaign.seasonStartDate,
    winterDate: campaign.winterDate,
    ...(campaign.managedClubId === undefined ? {} : { managedClubId: campaign.managedClubId }),
    ...(campaign.lineupByClubId === undefined
      ? {}
      : {
          lineupByClubId: Object.fromEntries(
            Object.entries(campaign.lineupByClubId).map(([clubId, slots]) => [
              clubId,
              slots.map((slot) => ({ ...slot })),
            ]),
          ),
        }),
    ...(campaign.benchByClubId === undefined
      ? {}
      : {
          benchByClubId: Object.fromEntries(
            Object.entries(campaign.benchByClubId).map(([clubId, ids]) => [clubId, [...ids]]),
          ),
        }),
    ...(campaign.tacticsAxesByClubId === undefined
      ? {}
      : {
          tacticsAxesByClubId: Object.fromEntries(
            Object.entries(campaign.tacticsAxesByClubId).map(([clubId, axes]) => [
              clubId,
              cloneTacticsAxes(axes),
            ]),
          ),
        }),
    ...(campaign.knockoutByeIdsByCompetition === undefined
      ? {}
      : { knockoutByeIdsByCompetition: campaign.knockoutByeIdsByCompetition }),
    ...(campaign.linkBindings === undefined
      ? {}
      : { linkBindings: cloneLinkBindings(campaign.linkBindings) }),
  };
}

/** Restore a pausable campaign from a save payload, or null if the save is a completed snapshot only. */
export function footballCampaignFromSavePayload(
  payload: FootballSavePayload,
  seed: number,
): FootballCampaign | null {
  const hydrated = rehydrateFootballPayload(payload);
  const fields = campaignFieldsFromPayload(hydrated);
  // Snapshots without mid-season fields cannot resume or roll into a new season.
  if (!fields) return null;

  return {
    universe: hydrated.universe,
    fixtures: hydrated.fixtures,
    standingsByCompetitionId: hydrated.standingsByCompetitionId ?? {
      [hydrated.universe.competitions[0]?.id ?? "league"]: hydrated.standings,
    },
    marketEvents: hydrated.marketEvents ?? [],
    financeLedger: hydrated.financeLedger?.map((entry) => ({ ...entry })) ?? [],
    seed,
    seasonSeed: fields.seasonSeed,
    teams: fields.teams,
    nextRound: fields.nextRound,
    totalRounds: fields.totalRounds,
    winterRound: fields.winterRound,
    winterDone: fields.winterDone,
    phase: fields.phase,
    rngState: fields.rngState,
    rounds: fields.rounds,
    currentDate: fields.currentDate,
    seasonStartDate: fields.seasonStartDate,
    winterDate: fields.winterDate,
    ...(hydrated.managedClubId === undefined ? {} : { managedClubId: hydrated.managedClubId }),
    ...(hydrated.lineupByClubId === undefined
      ? {}
      : {
          lineupByClubId: Object.fromEntries(
            Object.entries(hydrated.lineupByClubId).map(([clubId, slots]) => [
              clubId,
              slots.map((slot) => ({ ...slot })),
            ]),
          ),
        }),
    ...(hydrated.benchByClubId === undefined
      ? {}
      : {
          benchByClubId: Object.fromEntries(
            Object.entries(hydrated.benchByClubId).map(([clubId, ids]) => [clubId, [...ids]]),
          ),
        }),
    ...(hydrated.tacticsAxesByClubId === undefined
      ? {}
      : {
          tacticsAxesByClubId: Object.fromEntries(
            Object.entries(hydrated.tacticsAxesByClubId).map(([clubId, axes]) => [
              clubId,
              cloneTacticsAxes(axes),
            ]),
          ),
        }),
    ...(fields.knockoutByeIdsByCompetition === undefined
      ? {}
      : { knockoutByeIdsByCompetition: fields.knockoutByeIdsByCompetition }),
    ...(fields.linkBindings === undefined
      ? {}
      : { linkBindings: cloneLinkBindings(fields.linkBindings) }),
  };
}

export function createFootballSaveGame(options: {
  id: string;
  seed: number;
  label?: string;
  createdAt?: string;
  /** Completed (or partial) season snapshot. Required unless `payload` / `campaign` is set. */
  result?: SeasonResult;
  /** When set, persists observer mid-campaign fields for resume. */
  campaign?: FootballCampaign;
  /** Raw payload (e.g. from the desktop worker). */
  payload?: FootballSavePayload;
}): SaveGame<FootballSavePayload> {
  const pack = createFootballSportPack();
  const packSnapshots: SavePackSnapshotMeta[] | undefined =
    options.payload?.worldManifest?.packSnapshots &&
    options.payload.worldManifest.packSnapshots.length > 0
      ? options.payload.worldManifest.packSnapshots.map((snap) => ({
          id: snap.id,
          name: snap.name,
          version: snap.version,
          type: snap.type,
          scopeCode: snap.scopeCode,
          fileHash: snap.fileHash,
        }))
      : undefined;
  const meta = {
    id: options.id,
    createdAt: options.createdAt ?? new Date().toISOString(),
    engineVersion: FOOTBALL_ENGINE_VERSION,
    sportId: pack.id,
    sportVersion: pack.version,
    seed: options.seed,
    ...(options.label === undefined ? {} : { label: options.label }),
    ...(packSnapshots === undefined ? {} : { packSnapshots }),
  };

  if (options.payload) {
    return { meta, payload: options.payload };
  }

  if (options.campaign) {
    return {
      meta,
      payload: footballSavePayloadFromCampaign(options.campaign),
    };
  }

  if (!options.result) {
    throw new Error("createFootballSaveGame requires result, campaign, or payload");
  }

  return {
    meta,
    payload: {
      universe: options.result.universe,
      standings: options.result.standings,
      standingsByCompetitionId: options.result.standingsByCompetitionId,
      fixtures: options.result.fixtures,
      marketEvents: options.result.marketEvents.map((event) => ({ ...event })),
      phase: "ended",
    },
  };
}
