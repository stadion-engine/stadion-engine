//! Coarse Tauri IPC for the Rust sim (v0.10).
//! View DTOs only — never ship the full world over the bridge.

use crate::AppSim;
use serde::Serialize;
use stadion_core::{AthleteId, ClubId};
use stadion_football::{
    advance_days, buy_athlete, decode_save, encode_save, managed_overview, standings_view,
    start_campaign, start_next_season, AdvanceSummary, ManagedOverview, MarketEvent,
    NextSeasonSummary, StandingsView, StartCampaignRequest,
};
use std::fs;
use std::path::PathBuf;
use tauri::State;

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
pub fn sim_start_campaign(
    state: State<'_, AppSim>,
    request: StartCampaignRequest,
) -> Result<ManagedOverview, String> {
    let world = start_campaign(request).map_err(|e| e.to_string())?;
    let overview = managed_overview(&world);
    *state.world.lock().map_err(|e| e.to_string())? = Some(world);
    Ok(overview)
}

#[tauri::command]
pub fn sim_advance_days(state: State<'_, AppSim>, days: u32) -> Result<AdvanceSummary, String> {
    let mut guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_mut()
        .ok_or_else(|| "no active campaign".to_string())?;
    Ok(advance_days(world, days))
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
pub fn sim_start_next_season(state: State<'_, AppSim>) -> Result<NextSeasonSummary, String> {
    let mut guard = state.world.lock().map_err(|e| e.to_string())?;
    let world = guard
        .as_mut()
        .ok_or_else(|| "no active campaign".to_string())?;
    start_next_season(world).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn sim_save_campaign(state: State<'_, AppSim>, path: String) -> Result<(), String> {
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
pub fn sim_load_campaign(
    state: State<'_, AppSim>,
    path: String,
) -> Result<ManagedOverview, String> {
    let bytes = fs::read(path).map_err(|e| e.to_string())?;
    let world = decode_save(&bytes).map_err(|e| e.to_string())?;
    let overview = managed_overview(&world);
    *state.world.lock().map_err(|e| e.to_string())? = Some(world);
    Ok(overview)
}
