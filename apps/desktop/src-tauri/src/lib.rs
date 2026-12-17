use std::sync::Mutex;
use stadion_football::WorldState;

/// In-process campaign world (v0.10). Coarse Tauri commands will mutate this;
/// the frontend Worker is no longer the source of truth once the Rust path is on.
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
        .run(tauri::generate_context!())
        .expect("error while running Stadion Engine");
}
