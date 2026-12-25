//! Coarse Tauri IPC for the Rust sim (v0.10).
//! View DTOs only — never ship the full world over the bridge.

use crate::AppSim;
use serde::Serialize;
use stadion_core::{AthleteId, ClubId};
use stadion_football::{
    advance_days, build_season_shell, buy_athlete, complete_background_cup_draws,
    complete_due_cup_draws, decode_save, encode_save, list_nation_clubs, managed_overview,
    query_all_visible_fixtures, query_club, query_competition_standings,
    query_fixtures_for_rounds_on, query_fixtures_on, query_honours, query_market_board,
    sell_athlete, set_club_matchday_squad_by_slug, set_club_tactics_by_slug,
    set_playable_nations_by_slug, standings_view, start_campaign_with_progress, start_next_season,
    AdvanceSummary, ClubViewDto, HonourViewDto, ManagedOverview, MarketBoardDto, MarketEvent,
    NationLobbyCatalog, NextSeasonSummary, SeasonViewDto, SetClubMatchdaySquadRequest,
    SetClubTacticsRequest, StandingsView, StartCampaignRequest,
};
use std::fs;
use std::path::{Path, PathBuf};
use tauri::{Emitter, Manager, State};

/// Event carrying the month and year reached while history seasons are simulated.
pub const CAMPAIGN_HISTORY_PROGRESS_EVENT: &str = "campaign-history-progress";

#[derive(Debug, Serialize)]
pub struct EngineInfo {
    pub backend: &'static str,
    pub schema_version: u16,
}

#[tauri::command]
pub fn sim_engine_info() -> EngineInfo {
    EngineInfo {
        backend: "rust",
        schema_version: stadion_football::SAVE_SCHEMA_VERSION,
    }
}

#[tauri::command]
pub fn sim_list_nation_clubs(nation_codes: Vec<String>) -> NationLobbyCatalog {
    list_nation_clubs(&nation_codes)
}

#[tauri::command]
pub async fn sim_start_campaign(
    app: tauri::AppHandle,
    state: State<'_, AppSim>,
    request: StartCampaignRequest,
) -> Result<ManagedOverview, String> {
    let profile = if cfg!(debug_assertions) {
        "debug"
    } else {
        "release"
    };
    let configuration = format!(
        "seed={} ano={} jogáveis={} países no mundo={} continentais={} modo={} histórico={} {:?} referência={}",
        request.seed,
        request.season_year,
        request.playable_nation_slugs.join(","),
        request.generate_nation_codes.len(),
        if request.continental_codes.is_empty() {
            "nenhuma".to_string()
        } else {
            request.continental_codes.join(",")
        },
        request
            .managed_club_slug
            .as_ref()
            .map(|club| format!("clube {club}"))
            .unwrap_or_else(|| "observador".to_string()),
        request.history_years,
        request.history_direction,
        request
            .history_reference_nation
            .clone()
            .unwrap_or_else(|| "automática".to_string()),
    );
    let started = std::time::Instant::now();
    let world = tauri::async_runtime::spawn_blocking(move || {
        start_campaign_with_progress(request, &mut |progress| {
            let _ = app.emit(CAMPAIGN_HISTORY_PROGRESS_EVENT, progress);
        })
    })
    .await
    .map_err(|e| e.to_string())?
    .map_err(|e| e.to_string())?;
    let overview = managed_overview(&world);
    eprintln!("[stadion-bench] aplicativo perfil de compilação: {profile}");
    eprintln!("[stadion-bench] aplicativo configuração: {configuration}");
    eprintln!(
        "[stadion-bench] aplicativo geração em {:.3}s",
        started.elapsed().as_secs_f64()
    );
    eprintln!(
        "[stadion-bench] aplicativo estado: temporada {} dia {} clubes {} atletas {} jogos {} arquivos de temporadas {}",
        world.season_year,
        world.day_index,
        overview.club_count,
        overview.athlete_count,
        overview.fixture_count,
        world.season_archives.len(),
    );
    *state.world.lock().map_err(|e| e.to_string())? = Some(world);
    Ok(overview)
}

#[tauri::command]
pub async fn sim_advance_days(app: tauri::AppHandle, days: u32) -> Result<AdvanceSummary, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppSim>();
        let mut guard = state.world.lock().map_err(|e| e.to_string())?;
        let world = guard
            .as_mut()
            .ok_or_else(|| "no active campaign".to_string())?;
        Ok(advance_days(world, days))
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn sim_complete_cup_draws(
    app: tauri::AppHandle,
    background_for_club: Option<String>,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppSim>();
        let mut guard = state.world.lock().map_err(|e| e.to_string())?;
        let world = guard
            .as_mut()
            .ok_or_else(|| "no active campaign".to_string())?;
        if background_for_club.is_some() {
            complete_background_cup_draws(world, background_for_club.as_deref());
        } else {
            complete_due_cup_draws(world);
        }
        Ok(())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub fn sim_get_managed_overview(state: State<'_, AppSim>) -> Result<ManagedOverview, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    Ok(managed_overview(world))
}

#[tauri::command]
pub fn sim_get_standings(
    state: State<'_, AppSim>,
    competition_slug: String,
) -> Result<StandingsView, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    standings_view(world, &competition_slug)
        .ok_or_else(|| format!("unknown competition: {competition_slug}"))
}

#[tauri::command]
pub fn sim_buy_athlete(
    state: State<'_, AppSim>,
    buyer_club_id: u32,
    athlete_id: u32,
) -> Result<MarketEvent, String> {
    let mut guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_mut()
        .ok_or_else(|| "no active campaign".to_string())?;
    buy_athlete(
        world,
        ClubId::from_raw(buyer_club_id),
        AthleteId::from_raw(athlete_id),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn sim_start_next_season(app: tauri::AppHandle) -> Result<NextSeasonSummary, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppSim>();
        let mut guard = state.world.lock().map_err(|e| e.to_string())?;
        let world = guard
            .as_mut()
            .ok_or_else(|| "no active campaign".to_string())?;
        start_next_season(world).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn sim_save_campaign(app: tauri::AppHandle, path: String) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppSim>();
        save_campaign(&state, path)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn save_campaign(state: &AppSim, path: String) -> Result<(), String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    let bytes = encode_save(world).map_err(|e| e.to_string())?;
    let path = PathBuf::from(path);
    if let Some(parent) = path.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    fs::write(&path, bytes).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn sim_load_campaign(
    app: tauri::AppHandle,
    path: String,
) -> Result<ManagedOverview, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppSim>();
        let bytes = fs::read(path).map_err(|e| e.to_string())?;
        install_world(&state, &bytes)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn install_world(state: &AppSim, bytes: &[u8]) -> Result<ManagedOverview, String> {
    let mut world = decode_save(bytes).map_err(|e| e.to_string())?;
    stadion_football::apply_continental_competition_names(&mut world);
    stadion_football::repair_unfilled_preliminaries(&mut world);
    stadion_football::repair_preliminary_legs(&mut world);
    stadion_football::repair_unplayed_north_america(&mut world);
    stadion_football::add_world_competitions(&mut world);
    stadion_football::align_continental_super_cup_format(&mut world);
    stadion_football::prepare_pending_cup_draws(&mut world);
    // Align unplayed national super cups with the previous season in memory.
    // Loading does not write the save file.
    stadion_football::refresh_super_cups_after_carried(&mut world);
    // Put unplayed fixtures of carried competitions back on their saved dates in memory.
    // Loading does not write the save file.
    stadion_football::keep_carried_dates(&mut world);
    let overview = managed_overview(&world);
    *state.world.lock().map_err(|e| e.to_string())? = Some(world);
    Ok(overview)
}

#[tauri::command]
pub async fn sim_encode_save(app: tauri::AppHandle) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppSim>();
        let guard = state.world.lock().map_err(|e| e.to_string())?;
        let world = guard
            .as_ref()
            .ok_or_else(|| "no active campaign".to_string())?;
        encode_save(world)
            .map(tauri::ipc::Response::new)
            .map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn sim_load_campaign_bytes(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<ManagedOverview, String> {
    let bytes = raw_body(&request)?;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppSim>();
        install_world(&state, &bytes)
    })
    .await
    .map_err(|e| e.to_string())?
}

fn raw_body(request: &tauri::ipc::Request<'_>) -> Result<Vec<u8>, String> {
    match request.body() {
        tauri::ipc::InvokeBody::Raw(bytes) => Ok(bytes.clone()),
        tauri::ipc::InvokeBody::Json(value) => serde_json::from_value::<Vec<u8>>(value.clone())
            .map_err(|_| "expected campaign bytes".to_string()),
    }
}

fn encode_current(state: &AppSim) -> Result<Vec<u8>, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    encode_save(world).map_err(|e| e.to_string())
}

/// Write the campaign container, including its lobby header, directly to disk.
#[tauri::command]
pub async fn sim_save_campaign_file(
    app: tauri::AppHandle,
    path: String,
    meta_json: String,
) -> Result<(), String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppSim>();
        let world = encode_current(&state)?;
        let bytes = crate::campaign_file::encode(&meta_json, &world);
        let path = PathBuf::from(path);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        fs::write(&path, bytes).map_err(|e| e.to_string())
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LoadedCampaignFile {
    pub meta_json: String,
    pub overview: ManagedOverview,
}

/// Read a campaign container from disk and load its world.
#[tauri::command]
pub async fn sim_load_campaign_file(
    app: tauri::AppHandle,
    path: String,
) -> Result<LoadedCampaignFile, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppSim>();
        let bytes = fs::read(path).map_err(|e| e.to_string())?;
        let (meta_json, world) = crate::campaign_file::split(&bytes)?;
        if !crate::campaign_file::is_rust_binary_save(world) {
            return Err("Legacy TypeScript saves are no longer supported".into());
        }
        let overview = install_world(&state, world)?;
        Ok(LoadedCampaignFile {
            meta_json,
            overview,
        })
    })
    .await
    .map_err(|e| e.to_string())?
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CampaignFileMeta {
    pub file_name: String,
    pub meta_json: String,
}

/// List the lobby headers of the campaign files in a folder.
#[tauri::command]
pub async fn sim_list_campaign_files(dir: String) -> Result<Vec<CampaignFileMeta>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        crate::campaign_file::list_meta(Path::new(&dir))
            .into_iter()
            .map(|(file_name, meta_json)| CampaignFileMeta {
                file_name,
                meta_json,
            })
            .collect()
    })
    .await
    .map_err(|e| e.to_string())
}

/// Campaign container for export, returned as raw bytes.
#[tauri::command]
pub async fn sim_encode_campaign_file(
    app: tauri::AppHandle,
    meta_json: String,
) -> Result<tauri::ipc::Response, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppSim>();
        let world = encode_current(&state)?;
        Ok(tauri::ipc::Response::new(crate::campaign_file::encode(
            &meta_json, &world,
        )))
    })
    .await
    .map_err(|e| e.to_string())?
}

/// Load an imported campaign file sent as raw bytes.
#[tauri::command]
pub async fn sim_import_campaign_file(
    app: tauri::AppHandle,
    request: tauri::ipc::Request<'_>,
) -> Result<ManagedOverview, String> {
    let bytes = raw_body(&request)?;
    tauri::async_runtime::spawn_blocking(move || {
        let state = app.state::<AppSim>();
        let world = if bytes.len() >= 10 && &bytes[..4] == b"STDM" {
            crate::campaign_file::split(&bytes)?.1.to_vec()
        } else {
            bytes
        };
        if !crate::campaign_file::is_rust_binary_save(&world) {
            return Err("Legacy TypeScript saves are no longer supported".into());
        }
        install_world(&state, &world)
    })
    .await
    .map_err(|e| e.to_string())?
}

#[tauri::command]
pub async fn sim_get_season_view(state: State<'_, AppSim>) -> Result<SeasonViewDto, String> {
    // Build under the lock — cloning WorldState just to move into spawn_blocking
    // doubled peak memory and stalled the UI on large playable sets.
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    Ok(build_season_shell(world))
}

#[tauri::command]
pub async fn sim_query_standings(
    state: State<'_, AppSim>,
    competition_slug: String,
) -> Result<std::collections::BTreeMap<String, Vec<stadion_football::StandingViewDto>>, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    query_competition_standings(world, &competition_slug)
        .ok_or_else(|| format!("unknown competition: {competition_slug}"))
}

/// Standings for several competitions in one call, keyed by the requested competition.
#[tauri::command]
pub async fn sim_query_standings_many(
    state: State<'_, AppSim>,
    competition_slugs: Vec<String>,
) -> Result<
    std::collections::BTreeMap<
        String,
        std::collections::BTreeMap<String, Vec<stadion_football::StandingViewDto>>,
    >,
    String,
> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    let mut result = std::collections::BTreeMap::new();
    for slug in competition_slugs {
        if let Some(tables) = query_competition_standings(world, &slug) {
            result.insert(slug, tables);
        }
    }
    Ok(result)
}

#[tauri::command]
pub async fn sim_query_club(
    state: State<'_, AppSim>,
    club_slug: String,
) -> Result<ClubViewDto, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    query_club(world, &club_slug).ok_or_else(|| format!("unknown club: {club_slug}"))
}

#[tauri::command]
pub async fn sim_query_fixtures(
    state: State<'_, AppSim>,
    date: String,
) -> Result<Vec<stadion_football::FixtureViewDto>, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    Ok(query_fixtures_on(world, &date))
}

#[tauri::command]
pub async fn sim_query_all_fixtures(
    state: State<'_, AppSim>,
) -> Result<Vec<stadion_football::FixtureViewDto>, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    Ok(query_all_visible_fixtures(world))
}

#[tauri::command]
pub async fn sim_query_fixtures_round(
    state: State<'_, AppSim>,
    date: String,
) -> Result<Vec<stadion_football::FixtureViewDto>, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    Ok(query_fixtures_for_rounds_on(world, &date))
}

#[tauri::command]
pub async fn sim_query_coefficient_ranking(
    state: State<'_, AppSim>,
) -> Result<stadion_football::CoefficientRankingView, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    Ok(stadion_football::query_coefficient_ranking(world))
}

#[tauri::command]
pub async fn sim_query_world_club_ranking(
    state: State<'_, AppSim>,
) -> Result<stadion_football::WorldClubRankingView, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    Ok(stadion_football::query_world_club_ranking(world))
}

#[tauri::command]
pub async fn sim_query_season_history(
    state: State<'_, AppSim>,
    season_year: u16,
    competition_id: String,
) -> Result<stadion_football::SeasonHistoryDto, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    Ok(stadion_football::query_season_history(
        world,
        season_year,
        &competition_id,
    ))
}

#[tauri::command]
pub async fn sim_query_honours(state: State<'_, AppSim>) -> Result<Vec<HonourViewDto>, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    Ok(query_honours(world))
}

#[tauri::command]
pub fn sim_query_market(
    state: State<'_, AppSim>,
    club_slug: String,
) -> Result<MarketBoardDto, String> {
    let guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_ref()
        .ok_or_else(|| "no active campaign".to_string())?;
    query_market_board(world, &club_slug).ok_or_else(|| format!("unknown club: {club_slug}"))
}

#[tauri::command]
pub fn sim_buy_athlete_by_slug(
    state: State<'_, AppSim>,
    buyer_club_slug: String,
    athlete_slug: String,
) -> Result<MarketEvent, String> {
    let mut guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_mut()
        .ok_or_else(|| "no active campaign".to_string())?;
    let buyer = world
        .club_slugs
        .iter()
        .position(|s| s == &buyer_club_slug)
        .ok_or_else(|| format!("unknown club: {buyer_club_slug}"))?;
    let athlete = world
        .athlete_slugs
        .iter()
        .position(|s| s == &athlete_slug)
        .ok_or_else(|| format!("unknown athlete: {athlete_slug}"))?;
    buy_athlete(
        world,
        ClubId::from_raw(buyer as u32),
        AthleteId::from_raw(athlete as u32),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn sim_sell_athlete_by_slug(
    state: State<'_, AppSim>,
    seller_club_slug: String,
    athlete_slug: String,
) -> Result<MarketEvent, String> {
    let mut guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_mut()
        .ok_or_else(|| "no active campaign".to_string())?;
    let seller = world
        .club_slugs
        .iter()
        .position(|s| s == &seller_club_slug)
        .ok_or_else(|| format!("unknown club: {seller_club_slug}"))?;
    let athlete = world
        .athlete_slugs
        .iter()
        .position(|s| s == &athlete_slug)
        .ok_or_else(|| format!("unknown athlete: {athlete_slug}"))?;
    sell_athlete(
        world,
        ClubId::from_raw(seller as u32),
        AthleteId::from_raw(athlete as u32),
    )
    .map_err(|e| e.to_string())
}

#[tauri::command]
pub fn sim_set_club_tactics(
    state: State<'_, AppSim>,
    request: SetClubTacticsRequest,
) -> Result<(), String> {
    let mut guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_mut()
        .ok_or_else(|| "no active campaign".to_string())?;
    set_club_tactics_by_slug(world, request).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn sim_set_club_matchday_squad(
    state: State<'_, AppSim>,
    request: SetClubMatchdaySquadRequest,
) -> Result<(), String> {
    let mut guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_mut()
        .ok_or_else(|| "no active campaign".to_string())?;
    set_club_matchday_squad_by_slug(world, request).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn sim_set_playable_nations(
    state: State<'_, AppSim>,
    nation_slugs: Vec<String>,
) -> Result<Vec<String>, String> {
    let mut guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_mut()
        .ok_or_else(|| "no active campaign".to_string())?;
    set_playable_nations_by_slug(world, &nation_slugs).map_err(|e| e.to_string())
}
