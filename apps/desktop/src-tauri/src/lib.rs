mod campaign_file;
mod commands;

use stadion_football::WorldState;
use std::sync::Mutex;

/// In-process campaign world (v0.11). Nation generation and the sim both live here.
pub struct AppSim {
    pub world: Mutex<Option<WorldState>>,
}

impl Default for AppSim {
    fn default() -> Self {
        Self {
            world: Mutex::new(None),
        }
    }
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_fs::init())
        .plugin(tauri_plugin_opener::init())
        .manage(AppSim::default())
        .invoke_handler(tauri::generate_handler![
            commands::sim_engine_info,
            commands::sim_list_nation_clubs,
            commands::sim_start_campaign,
            commands::sim_advance_days,
            commands::sim_complete_cup_draws,
            commands::sim_get_managed_overview,
            commands::sim_get_standings,
            commands::sim_buy_athlete,
            commands::sim_buy_athlete_by_slug,
            commands::sim_sell_athlete_by_slug,
            commands::sim_set_club_tactics,
            commands::sim_set_club_matchday_squad,
            commands::sim_set_playable_nations,
            commands::sim_start_next_season,
            commands::sim_save_campaign,
            commands::sim_load_campaign,
            commands::sim_encode_save,
            commands::sim_load_campaign_bytes,
            commands::sim_save_campaign_file,
            commands::sim_load_campaign_file,
            commands::sim_list_campaign_files,
            commands::sim_encode_campaign_file,
            commands::sim_import_campaign_file,
            commands::sim_get_season_view,
            commands::sim_query_standings,
            commands::sim_query_standings_many,
            commands::sim_query_club,
            commands::sim_query_fixtures,
            commands::sim_query_all_fixtures,
            commands::sim_query_fixtures_round,
            commands::sim_query_honours,
            commands::sim_query_season_history,
            commands::sim_query_coefficient_ranking,
            commands::sim_query_world_club_ranking,
            commands::sim_query_market,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Stadion Engine");
}
