// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Coarse IPC bridge to the in-process Rust sim (v0.10).
 * Desktop campaign simulation is Rust-only; the TS Worker only resolves packs.
 */

import {
  generateClubColors,
  generateCrestSvg,
  hashSeed,
  resolveClubGraphics,
} from "@stadion-engine/graphics";
import type {
  ClubCrestView,
  ClubGraphicsView,
  ClubView,
  CoefficientRankingView,
  WorldClubRankingView,
  FixtureView,
  HonourView,
  SeasonHistoryView,
  SeasonView,
  SquadPlayerView,
  StandingView,
} from "../worker/messages";
import { currentFlagSrc } from "../components/flagSrc";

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
  /** Builtin nations Rust materializes. Skips the merged-pack athlete JSON. */
  generate_nation_codes?: string[];
  /** Authored datapacks folded onto the generated nations. */
  user_packs?: unknown[];
  /** Full seasons to auto-play before the player enters. */
  history_years?: number;
  /** Past lands on `season_year`. Future starts on `season_year` and jumps ahead. */
  history_direction?: "past" | "future";
  /** Continental club competitions built from the loaded national leagues. */
  continental_codes?: string[];
  /** Nation whose season start ends the history simulation and opens the playable season. */
  history_reference_nation?: string | null;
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

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame === "function") {
      requestAnimationFrame(() => resolve());
      return;
    }
    setTimeout(resolve, 0);
  });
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

const ATHLETE_CHUNK = 25_000;

/**
 * Keep the loaded competitions of the merged pack, including continental cups
 * and countries that are only viewable.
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

  void playableNationSlugs;
  void fallbackNation;

  const teams = allTeams.filter((team) => team.id !== undefined);

  const teamIds = new Set(teams.map((t) => t.id).filter(Boolean) as string[]);
  const athletes = allAthletes
    .filter((a) => a.teamId !== undefined && teamIds.has(a.teamId))
    .map(slimAthlete);
  const competitions = allCompetitions.map((comp) =>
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

/**
 * Same as slimPackForRust but yields between phases / athlete chunks so the
 * progress modal can paint while large default-world packs are filtered.
 */
export async function slimPackForRustAsync(
  pack: unknown,
  playableNationSlugs: readonly string[] = [],
): Promise<unknown> {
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

  void playableNationSlugs;
  void fallbackNation;
  await yieldToMain();

  const teams = allTeams.filter((team) => team.id !== undefined);
  await yieldToMain();

  const teamIds = new Set(teams.map((t) => t.id).filter(Boolean) as string[]);
  const athletes: ReturnType<typeof slimAthlete>[] = [];
  for (let i = 0; i < allAthletes.length; i += ATHLETE_CHUNK) {
    const chunk = allAthletes.slice(i, i + ATHLETE_CHUNK);
    for (const athlete of chunk) {
      if (athlete.teamId !== undefined && teamIds.has(athlete.teamId)) {
        athletes.push(slimAthlete(athlete));
      }
    }
    if (i + ATHLETE_CHUNK < allAthletes.length) await yieldToMain();
  }

  const competitions = allCompetitions.map((comp) =>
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

export async function rustListNationClubs(nationCodes: string[]): Promise<{
  clubs: Array<{
    id: string;
    name: string;
    nationCode: string;
    nationName: string;
    reputation: number;
    crestSrc?: string;
  }>;
  competitions: Array<{
    id: string;
    name: string;
    format: string;
    tier: number;
    teamIds: string[];
    nationCode: string;
  }>;
}> {
  return invoke("sim_list_nation_clubs", { nationCodes });
}

export interface HistoryProgressEvent {
  date: string;
  month: number;
  year: number;
  seasonYear: number;
  seasonIndex: number;
  seasonCount: number;
  fraction: number;
}

/** Listen to the month reached while the opening history is simulated. */
export async function listenHistoryProgress(
  onProgress: (progress: HistoryProgressEvent) => void,
): Promise<() => void> {
  if (typeof window === "undefined" || !("__TAURI_INTERNALS__" in window)) {
    return () => {};
  }
  try {
    const { listen } = await import("@tauri-apps/api/event");
    return await listen<HistoryProgressEvent>("campaign-history-progress", (event) => {
      onProgress(event.payload);
    });
  } catch {
    return () => {};
  }
}

export async function rustStartCampaign(
  request: RustStartCampaignRequest,
  options?: {
    /** Already-slimmed pack from a background warm; skips another full filter. */ preSlimmedPack?: unknown;
  },
): Promise<RustManagedOverview> {
  const playable = request.playable_nation_slugs ?? [];
  const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
  const buildsInRust =
    (request.generate_nation_codes?.length ?? 0) > 0 || (request.user_packs?.length ?? 0) > 0;
  const slimmedPack = buildsInRust
    ? undefined
    : options?.preSlimmedPack !== undefined
      ? options.preSlimmedPack
      : request.merged_pack !== undefined
        ? await slimPackForRustAsync(request.merged_pack, playable)
        : undefined;
  const slimmed = buildsInRust
    ? { ...request, merged_pack: undefined }
    : slimmedPack !== undefined
      ? { ...request, merged_pack: slimmedPack }
      : request;

  if (typeof console !== "undefined") {
    const pack = slimmedPack as
      { teams?: unknown[]; athletes?: unknown[]; competitions?: unknown[] } | undefined;
    console.info("[stadion-sim] rust start", {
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

export async function rustCompleteCupDraws(backgroundForClub?: string | null): Promise<void> {
  return invoke("sim_complete_cup_draws", {
    backgroundForClub: backgroundForClub ?? null,
  });
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const EMPTY_KIT =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" aria-hidden="true"></svg>';

/** Fast branding: palette + monogram, no kit SVG generation. */
function lightweightClubGraphics(teamId: string, name: string): ClubGraphicsView {
  const colors = generateClubColors(hashSeed(teamId, name));
  const label = escapeXml((name.trim().slice(0, 3) || "?").toUpperCase());
  return {
    primary: colors.primary,
    secondary: colors.secondary,
    accent: colors.accent,
    crest: {
      kind: "svg",
      markup: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img"><rect width="64" height="64" rx="10" fill="${colors.primary}"/><text x="32" y="40" text-anchor="middle" fill="${colors.secondary}" font-size="20" font-family="system-ui,sans-serif" font-weight="700">${label}</text></svg>`,
    },
    homeKitMarkup: EMPTY_KIT,
    awayKitMarkup: EMPTY_KIT,
  };
}

function fullClubGraphics(teamId: string, name: string): ClubGraphicsView {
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

type RustGraphicsWire = Omit<ClubGraphicsView, "crest"> & { crest?: ClubCrestView };
type RustClubWire = Omit<ClubView, "graphics"> & { graphics?: RustGraphicsWire };

const generatedCrestCache = new Map<string, ClubCrestView>();

/** Rebuilds the procedural crest that the nation catalog no longer stores inline. */
function generatedCrest(
  clubId: string,
  name: string,
  colors: { primary: string; secondary: string; accent: string },
): ClubCrestView {
  const key = `${clubId}\0${name}\0${colors.primary}\0${colors.secondary}\0${colors.accent}`;
  const cached = generatedCrestCache.get(key);
  if (cached) return cached;
  const crest = generateCrestSvg(hashSeed(clubId, name), name, colors);
  const view: ClubCrestView = { kind: "svg", markup: crest.markup };
  generatedCrestCache.set(key, view);
  return view;
}
type RustSeasonWire = Omit<SeasonView, "clubs"> & { clubs: RustClubWire[] };

export interface HydrateRustSeasonOptions {
  /** Club ids that get full crest/kit generation (managed club by default). */
  fullGraphicsClubIds?: ReadonlySet<string>;
}

/**
 * Rust SeasonView omits procedural branding; the shell crashes without `graphics`.
 * Most clubs get a cheap monogram; managed (or opted-in) clubs get full kits.
 */
export function hydrateRustSeasonView(
  season: RustSeasonWire | SeasonView,
  options?: HydrateRustSeasonOptions,
): SeasonView {
  const fullIds = new Set(options?.fullGraphicsClubIds ?? []);
  if (season.managedClubId) fullIds.add(season.managedClubId);

  const clubs: ClubView[] = season.clubs.map((club) => {
    if (club.graphics) {
      const crest = club.graphics.crest ?? generatedCrest(club.id, club.name, club.graphics);
      return {
        ...club,
        graphics: {
          ...club.graphics,
          crest: crest.kind === "image" ? { kind: "image", src: currentFlagSrc(crest.src) } : crest,
          homeKitMarkup: club.graphics.homeKitMarkup || EMPTY_KIT,
          awayKitMarkup: club.graphics.awayKitMarkup || EMPTY_KIT,
        },
      };
    }
    const graphics = fullIds.has(club.id)
      ? fullClubGraphics(club.id, club.name)
      : lightweightClubGraphics(club.id, club.name);
    return { ...club, graphics };
  });
  return { ...season, clubs };
}

export async function rustGetSeasonView(): Promise<SeasonView> {
  const season = await invoke<RustSeasonWire>("sim_get_season_view");
  return hydrateRustSeasonView(season);
}

export async function rustQueryStandings(
  competitionId: string,
): Promise<Record<string, StandingView[]>> {
  return invoke("sim_query_standings", { competitionSlug: competitionId });
}

export async function rustQueryStandingsMany(
  competitionIds: readonly string[],
): Promise<Record<string, Record<string, StandingView[]>>> {
  return invoke("sim_query_standings_many", { competitionSlugs: competitionIds });
}

export async function rustQueryClub(clubId: string): Promise<ClubView> {
  const club = await invoke<ClubView>("sim_query_club", { clubSlug: clubId });
  return hydrateRustSeasonView({
    clubs: [club],
    standingsByCompetitionId: {},
  } as unknown as RustSeasonWire).clubs[0]!;
}

export async function rustQueryFixtures(date: string): Promise<FixtureView[]> {
  return invoke("sim_query_fixtures", { date });
}

export async function rustQueryAllFixtures(): Promise<FixtureView[]> {
  return invoke("sim_query_all_fixtures");
}

export async function rustQueryHonours(): Promise<HonourView[]> {
  return invoke("sim_query_honours");
}

export async function rustQuerySeasonHistory(
  seasonYear: number,
  competitionId: string,
): Promise<SeasonHistoryView> {
  return invoke("sim_query_season_history", { seasonYear, competitionId });
}

export async function rustQueryCoefficientRanking(): Promise<CoefficientRankingView> {
  return invoke("sim_query_coefficient_ranking");
}

export async function rustQueryWorldClubRanking(): Promise<WorldClubRankingView> {
  return invoke("sim_query_world_club_ranking");
}

export async function rustQueryFixturesRound(date: string): Promise<FixtureView[]> {
  return invoke("sim_query_fixtures_round", { date });
}

export interface RustMarketBoard {
  clubId: string;
  sell: SquadPlayerView[];
  buy: Array<SquadPlayerView & { clubId: string; clubName: string }>;
}

export async function rustQueryMarket(clubId: string): Promise<RustMarketBoard> {
  return invoke("sim_query_market", { clubSlug: clubId });
}

/** Upgrade one club to full crest/kits when the player focuses it. */
export function withFullClubGraphics(season: SeasonView, clubId: string): SeasonView {
  const clubs = season.clubs.map((club) => {
    if (club.id !== clubId) return club;
    if (club.graphics?.homeKitMarkup && club.graphics.homeKitMarkup !== EMPTY_KIT) {
      return club;
    }
    const full = fullClubGraphics(club.id, club.name);
    return {
      ...club,
      graphics: {
        ...full,
        primary: club.graphics?.primary ?? full.primary,
        secondary: club.graphics?.secondary ?? full.secondary,
        accent: club.graphics?.accent ?? full.accent,
        crest: club.graphics?.crest ?? full.crest,
      },
    };
  });
  return { ...season, clubs };
}

export async function rustSaveCampaign(path: string): Promise<void> {
  return invoke("sim_save_campaign", { path });
}

export async function rustLoadCampaign(path: string): Promise<RustManagedOverview> {
  return invoke("sim_load_campaign", { path });
}

export async function rustEncodeSave(): Promise<Uint8Array> {
  return new Uint8Array(await invoke<ArrayBuffer>("sim_encode_save"));
}

export async function rustLoadCampaignBytes(bytes: Uint8Array): Promise<RustManagedOverview> {
  return invoke("sim_load_campaign_bytes", bytes as unknown as Parameters<typeof invoke>[1]);
}

export async function rustSaveCampaignFile(path: string, metaJson: string): Promise<void> {
  return invoke("sim_save_campaign_file", { path, metaJson });
}

export async function rustLoadCampaignFile(
  path: string,
): Promise<{ metaJson: string; overview: RustManagedOverview }> {
  return invoke("sim_load_campaign_file", { path });
}

export interface CampaignFileMetaEntry {
  fileName: string;
  metaJson: string;
}

export async function rustListCampaignFiles(dir: string): Promise<CampaignFileMetaEntry[]> {
  return invoke("sim_list_campaign_files", { dir });
}

export async function rustEncodeCampaignFile(metaJson: string): Promise<Uint8Array> {
  return new Uint8Array(await invoke<ArrayBuffer>("sim_encode_campaign_file", { metaJson }));
}

export async function rustImportCampaignFile(bytes: Uint8Array): Promise<RustManagedOverview> {
  return invoke("sim_import_campaign_file", bytes as unknown as Parameters<typeof invoke>[1]);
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
