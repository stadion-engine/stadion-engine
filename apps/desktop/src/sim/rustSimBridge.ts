// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Coarse IPC bridge to the in-process Rust sim (v0.10).
 * Default inside Tauri; set `VITE_STADION_SIM=ts` to force the Worker.
 */

import type { FootballSavePayload } from "@stadion-engine/football";
import { resolveClubGraphics } from "@stadion-engine/graphics";
import type { ClubGraphicsView, ClubView, SeasonView } from "../worker/messages";

export type RustSimBackend = "rust" | "ts";

function readSimEnv(): string | undefined {
  if (typeof import.meta === "undefined") return undefined;
  return (import.meta as ImportMeta & { env?: Record<string, string> }).env?.VITE_STADION_SIM;
}

function isTauriWindow(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export function resolveSimBackend(): RustSimBackend {
  const fromEnv = readSimEnv()?.trim().toLowerCase();
  if (fromEnv === "ts") return "ts";
  if (fromEnv === "rust") return "rust";
  // v0.10: prefer Rust whenever we are inside the Tauri webview.
  if (isTauriWindow()) return "rust";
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

type PackTeam = { id?: string; name?: string; countryId?: string; [k: string]: unknown };
type PackAthlete = {
  id?: string;
  teamId?: string;
  name?: string;
  currentAbility?: number;
  potentialAbility?: number;
  attributes?: Record<string, number>;
  [k: string]: unknown;
};
type PackCompetition = {
  id?: string;
  name?: string;
  format?: string;
  legs?: number;
  tier?: number;
  teamIds?: string[];
  [k: string]: unknown;
};

function nationKey(raw: unknown): string {
  return String(raw ?? "")
    .trim()
    .toLowerCase();
}

/** Project only the fields Rust pack ingest needs — drop crests/calendars/graphics. */
function slimTeam(team: PackTeam): Record<string, unknown> {
  return {
    id: team.id,
    name: team.name ?? team.id ?? "Club",
    reputation: typeof team.reputation === "number" ? team.reputation : 5000,
    balance: typeof team.balance === "number" ? team.balance : 0,
    ...(team.countryId !== undefined ? { countryId: team.countryId } : {}),
  };
}

function slimAthlete(athlete: PackAthlete): Record<string, unknown> {
  const attrs = athlete.attributes ?? {};
  return {
    id: athlete.id,
    teamId: athlete.teamId,
    ...(athlete.name !== undefined ? { name: athlete.name } : {}),
    currentAbility: athlete.currentAbility ?? 10,
    potentialAbility: athlete.potentialAbility ?? athlete.currentAbility ?? 10,
    attributes: {
      finishing: attrs.finishing ?? 10,
      shooting: attrs.shooting ?? 10,
      passing: attrs.passing ?? 10,
      tackling: attrs.tackling ?? 10,
      positioning: attrs.positioning ?? 10,
      pace: attrs.pace ?? 10,
      stamina: attrs.stamina ?? 10,
    },
  };
}

function slimCompetition(comp: PackCompetition, teamIds: string[]): Record<string, unknown> {
  return {
    id: comp.id,
    ...(comp.name !== undefined ? { name: comp.name } : {}),
    format: comp.format ?? "league_round_robin",
    legs: typeof comp.legs === "number" ? comp.legs : 2,
    tier: typeof comp.tier === "number" ? comp.tier : 1,
    teamIds,
  };
}

/**
 * Keep only domestic competitions for the selected playable nations.
 * Continental cups that pull foreign clubs are dropped so IPC/ingest stay small.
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

  const playable = new Set(playableNationSlugs.map(nationKey).filter(Boolean));

  let teams = allTeams;
  if (playable.size > 0) {
    const seedTeamIds = new Set<string>();
    for (const team of allTeams) {
      const nation = nationKey(team.countryId ?? fallbackNation);
      if (team.id && playable.has(nation)) seedTeamIds.add(team.id);
    }
    // Domestic only: clubs from selected nations (continental cups dropped below).
    teams = allTeams.filter((team) => team.id !== undefined && seedTeamIds.has(team.id));
  }

  const teamIds = new Set(teams.map((t) => t.id).filter(Boolean) as string[]);
  const athletes = allAthletes
    .filter((a) => a.teamId !== undefined && teamIds.has(a.teamId))
    .map(slimAthlete);
  const competitions = (
    playable.size > 0
      ? allCompetitions.filter((comp) => {
          const ids = comp.teamIds ?? [];
          return ids.length > 0 && ids.every((id) => teamIds.has(id));
        })
      : allCompetitions
  ).map((comp) =>
    slimCompetition(
      comp,
      (comp.teamIds ?? []).filter((id) => teamIds.has(id)),
    ),
  );

  return {
    manifest: {
      sport: manifest.sport ?? "football",
      scope:
        scope.countryCode || scope.code
          ? { countryCode: scope.countryCode ?? scope.code }
          : undefined,
    },
    teams: teams.map(slimTeam),
    athletes,
    competitions,
  };
}

export async function rustStartCampaign(
  request: RustStartCampaignRequest,
): Promise<RustManagedOverview> {
  const playable = request.playable_nation_slugs ?? [];
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const slimmedPack =
    request.merged_pack !== undefined ? slimPackForRust(request.merged_pack, playable) : undefined;
  const slimmed = slimmedPack !== undefined ? { ...request, merged_pack: slimmedPack } : request;

  if (typeof console !== "undefined") {
    const pack = slimmedPack as
      { teams?: unknown[]; athletes?: unknown[]; competitions?: unknown[] } | undefined;
    console.info("[stadion-sim] rust start", {
      backend: resolveSimBackend(),
      playable,
      teams: pack?.teams?.length ?? 0,
      athletes: pack?.athletes?.length ?? 0,
      competitions: pack?.competitions?.length ?? 0,
      slimMs: Math.round(
        (typeof performance !== "undefined" ? performance.now() : Date.now()) - t0,
      ),
    });
  }

  const overview = await invoke<RustManagedOverview>("sim_start_campaign", {
    request: slimmed,
  });

  if (typeof console !== "undefined") {
    console.info("[stadion-sim] rust start done", {
      ms: Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
      clubs: overview.club_count,
      athletes: overview.athlete_count,
      fixtures: overview.fixture_count,
    });
  }

  return overview;
}

export async function rustAdvanceDays(days: number): Promise<RustAdvanceSummary> {
  return invoke("sim_advance_days", { days });
}

function clubGraphicsView(teamId: string, name: string): ClubGraphicsView {
  const resolved = resolveClubGraphics({ id: teamId, name });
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

type RustClubWire = Omit<ClubView, "graphics"> & { graphics?: ClubGraphicsView };
type RustSeasonWire = Omit<SeasonView, "clubs"> & { clubs: RustClubWire[] };

/**
 * Rust SeasonView omits procedural branding; the shell crashes without `graphics`.
 */
export function hydrateRustSeasonView(season: RustSeasonWire | SeasonView): SeasonView {
  const clubs: ClubView[] = season.clubs.map((club) => {
    if (club.graphics?.crest) {
      return { ...club, graphics: club.graphics };
    }
    return {
      ...club,
      graphics: clubGraphicsView(club.id, club.name),
    };
  });
  return { ...season, clubs };
}

export async function rustGetSeasonView(): Promise<SeasonView> {
  const season = await invoke<RustSeasonWire>("sim_get_season_view");
  return hydrateRustSeasonView(season);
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
