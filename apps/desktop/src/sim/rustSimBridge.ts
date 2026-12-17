// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Coarse IPC bridge to the in-process Rust sim (v0.10).
 * Opt-in via Vite `VITE_STADION_SIM=rust`. Until cutover, the TS Worker is default.
 */

import type { FootballSavePayload } from "@stadion-engine/football";
import type { SeasonView } from "../worker/messages";

export type RustSimBackend = "rust" | "ts";

export function resolveSimBackend(): RustSimBackend {
  const fromEnv =
    (typeof import.meta !== "undefined" &&
      (import.meta as ImportMeta & { env?: Record<string, string> }).env?.VITE_STADION_SIM) ||
    undefined;
  if (fromEnv === "rust") return "rust";
  return "ts";
}

export interface RustManagedOverview {
  day_index: number;
  season_year: number;
  managed_club_slug: string | null;
  playable_nation_slugs: string[];
  club_count: number;
  athlete_count: number;
  fixture_count: number;
}

export interface RustAdvanceSummary {
  day_index: number;
  season_year: number;
  matches_played: number;
  parallel_domestic: boolean;
}

export interface RustStartCampaignRequest {
  seed: number;
  season_year: number;
  merged_pack?: unknown;
  managed_club_slug?: string | null;
  playable_nation_slugs?: string[];
}

async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: tauriInvoke } = await import("@tauri-apps/api/core");
  return tauriInvoke<T>(cmd, args);
}

type PackTeam = { id?: string; countryId?: string; [k: string]: unknown };
type PackAthlete = { teamId?: string; [k: string]: unknown };
type PackCompetition = { teamIds?: string[]; [k: string]: unknown };

/**
 * Drop graphics/flags and keep only the playable-nation subgraph.
 * Full default-world packs freeze Tauri IPC / Rust ingest if sent whole.
 */
export function slimPackForRust(
  pack: unknown,
  playableNationSlugs: readonly string[] = [],
): unknown {
  if (!pack || typeof pack !== "object") return pack;
  const p = pack as Record<string, unknown>;
  const manifest = (p.manifest ?? {}) as Record<string, unknown>;
  const scope = (manifest.scope ?? {}) as Record<string, unknown>;
  const fallbackNation = String(
    scope.countryCode ?? scope.code ?? manifest.countryId ?? manifest.country ?? "",
  ).trim();

  const allTeams = Array.isArray(p.teams) ? (p.teams as PackTeam[]) : [];
  const allAthletes = Array.isArray(p.athletes) ? (p.athletes as PackAthlete[]) : [];
  const allCompetitions = Array.isArray(p.competitions)
    ? (p.competitions as PackCompetition[])
    : [];

  const playable = new Set(playableNationSlugs.map((s) => s.trim().toLowerCase()).filter(Boolean));

  let teams = allTeams;
  if (playable.size > 0) {
    const seedTeamIds = new Set<string>();
    for (const team of allTeams) {
      const nation = String(team.countryId ?? fallbackNation)
        .trim()
        .toLowerCase();
      if (team.id && playable.has(nation)) seedTeamIds.add(team.id);
    }
    // Pull competitions that touch playable clubs, then every club those comps need.
    const keepComp = allCompetitions.filter((comp) =>
      (comp.teamIds ?? []).some((id) => seedTeamIds.has(id)),
    );
    const keepTeamIds = new Set(seedTeamIds);
    for (const comp of keepComp) {
      for (const id of comp.teamIds ?? []) keepTeamIds.add(id);
    }
    teams = allTeams.filter((team) => team.id !== undefined && keepTeamIds.has(team.id));
    const teamIds = new Set(teams.map((t) => t.id).filter(Boolean) as string[]);
    const athletes = allAthletes.filter((a) => a.teamId !== undefined && teamIds.has(a.teamId));
    const competitions = keepComp.map((comp) => ({
      ...comp,
      teamIds: (comp.teamIds ?? []).filter((id) => teamIds.has(id)),
    }));
    return {
      manifest: {
        sport: manifest.sport ?? "football",
        scope:
          scope.countryCode || scope.code
            ? { countryCode: scope.countryCode ?? scope.code }
            : undefined,
      },
      teams,
      athletes,
      competitions,
    };
  }

  return {
    manifest: {
      sport: manifest.sport ?? "football",
      scope:
        scope.countryCode || scope.code
          ? { countryCode: scope.countryCode ?? scope.code }
          : undefined,
    },
    teams,
    athletes: allAthletes,
    competitions: allCompetitions,
  };
}

export async function rustStartCampaign(
  request: RustStartCampaignRequest,
): Promise<RustManagedOverview> {
  const playable = request.playable_nation_slugs ?? [];
  const slimmed =
    request.merged_pack !== undefined
      ? {
          ...request,
          merged_pack: slimPackForRust(request.merged_pack, playable),
        }
      : request;
  return invoke("sim_start_campaign", { request: slimmed });
}

export async function rustAdvanceDays(days: number): Promise<RustAdvanceSummary> {
  return invoke("sim_advance_days", { days });
}

export async function rustGetSeasonView(): Promise<SeasonView> {
  return invoke<SeasonView>("sim_get_season_view");
}

export async function rustSaveCampaign(path: string): Promise<void> {
  return invoke("sim_save_campaign", { path });
}

export async function rustLoadCampaign(path: string): Promise<RustManagedOverview> {
  return invoke("sim_load_campaign", { path });
}

export async function rustStartNextSeason() {
  return invoke("sim_start_next_season");
}

export async function rustBuyAthleteBySlug(buyerClubSlug: string, athleteSlug: string) {
  return invoke("sim_buy_athlete_by_slug", { buyerClubSlug, athleteSlug });
}

export async function rustSellAthleteBySlug(sellerClubSlug: string, athleteSlug: string) {
  return invoke("sim_sell_athlete_by_slug", { sellerClubSlug, athleteSlug });
}

export async function rustSetClubTactics(
  clubSlug: string,
  strategyId: string,
  tactics: {
    mentality: number;
    pressing: number;
    defensiveLine: number;
    width: number;
    verticalSpread: number;
  },
) {
  return invoke("sim_set_club_tactics", {
    request: {
      clubSlug,
      strategyId,
      tactics,
    },
  });
}

export async function rustSetClubMatchdaySquad(
  clubSlug: string,
  slots: { athleteId: string; position: string }[],
  benchAthleteIds: string[],
) {
  return invoke("sim_set_club_matchday_squad", {
    request: {
      clubSlug,
      slots,
      benchAthleteIds,
    },
  });
}

export async function rustSetPlayableNations(nationSlugs: string[]): Promise<string[]> {
  return invoke<string[]>("sim_set_playable_nations", { nationSlugs });
}

/** Minimal save blob so UI state stays typed until binary saves own the path. */
export function rustPlaceholderSave(season: SeasonView): FootballSavePayload {
  return {
    universe: {
      seasonYear: season.seasonYear,
      participants: [],
      athletes: {},
      competitions: [],
    },
    standings: [],
    fixtures: [],
    phase: season.phase,
    seasonSeed: season.seed,
    teams: season.teams,
    nextRound: season.nextRound,
    totalRounds: season.totalRounds,
    currentDate: season.currentDate,
    seasonStartDate: season.seasonStartDate,
    winterDate: season.winterDate,
    ...(season.managedClubId !== undefined ? { managedClubId: season.managedClubId } : {}),
  } as FootballSavePayload;
}
