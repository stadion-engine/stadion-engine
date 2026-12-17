//! Football simulation engine (v0.10).
//!
//! Owns the full [`WorldState`] in process memory. TypeScript talks to Tauri
//! via coarse commands (`advance_days`, `get_standings`, …) and never ships
//! the universe JSON on every tick.

#![forbid(unsafe_code)]

mod campaign;
mod day;
mod match_engine;
mod pack;
mod save;
mod strength;
mod tactics;
mod world;

pub use campaign::{
    advance_days, managed_overview, standings_view, start_campaign, start_campaign_stub,
    AdvanceSummary, CampaignError, ManagedOverview, StandingViewRow, StandingsView,
    StartCampaignRequest,
};
pub use match_engine::{
    compute_expected_goals, simulate_level1, simulate_match, ExpectedGoals, Level1Params,
    MatchResult, MatchSimulateInput, MatchWinner, SimulateOptions, TeamStrength,
};
pub use pack::{world_from_pack_json, world_from_pack_value, PackError, PackJson};
pub use save::{decode_save, encode_save, SaveError};
pub use strength::{
    apply_tactics_to_strength, compute_team_strength, FootballAttributes, FootballPosition,
    LineupPlayer,
};
pub use tactics::{
    clamp_tactic_axis, compute_tactical_modifiers, normalize_tactics, FootballTactics,
    TacticalStrengthModifiers,
};
pub use world::{
    Athlete, Club, Competition, Fixture, StandingRow, WorldState, SAVE_MAGIC, SAVE_SCHEMA_VERSION,
};

#[allow(dead_code)]
fn _rayon_linked() {
    let _ = rayon::current_num_threads();
}
