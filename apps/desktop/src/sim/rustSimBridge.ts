// SPDX-License-Identifier: AGPL-3.0-or-later
/**
 * Coarse IPC bridge to the in-process Rust sim (v0.10).
 * Opt-in via `STADION_SIM=rust` (Vite: `import.meta.env.VITE_STADION_SIM`).
 * Until cutover, the TS Worker remains the default path.
 */

export type RustSimBackend = "rust" | "ts";

export function resolveSimBackend(): RustSimBackend {
  const fromEnv =
    (typeof import.meta !== "undefined" &&
      (import.meta as ImportMeta & { env?: Record<string, string> }).env?.VITE_STADION_SIM) ||
    undefined;
  if (fromEnv === "rust") return "rust";
  return "ts";
}

export interface RustEngineInfo {
  backend: string;
  schema_version: number;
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

/** Dynamic import keeps Vite builds working when not on Tauri. */
async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke: tauriInvoke } = await import("@tauri-apps/api/core");
  return tauriInvoke<T>(cmd, args);
}

export async function rustEngineInfo(): Promise<RustEngineInfo> {
  return invoke("sim_engine_info");
}

export async function rustStartCampaign(
  request: RustStartCampaignRequest,
): Promise<RustManagedOverview> {
  return invoke("sim_start_campaign", { request });
}

export async function rustAdvanceDays(days: number): Promise<RustAdvanceSummary> {
  return invoke("sim_advance_days", { days });
}

export async function rustGetManagedOverview(): Promise<RustManagedOverview> {
  return invoke("sim_get_managed_overview");
}

export async function rustGetStandings(competitionSlug: string) {
  return invoke("sim_get_standings", { competitionSlug });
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
