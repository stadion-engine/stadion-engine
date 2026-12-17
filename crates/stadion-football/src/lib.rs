//! Football simulation engine (v0.10).
//!
//! Owns the full [`WorldState`] in process memory. TypeScript talks to Tauri
//! via coarse commands (`advance_days`, `get_standings`, …) and never ships
//! the universe JSON on every tick.

#![forbid(unsafe_code)]

mod match_engine;
mod save;
mod world;

pub use match_engine::{
    compute_expected_goals, simulate_level1, ExpectedGoals, Level1Params, MatchResult, MatchWinner,
    TeamStrength,
};
pub use save::{decode_save, encode_save, SaveError};
pub use world::{Athlete, Club, Competition, WorldState, SAVE_MAGIC, SAVE_SCHEMA_VERSION};

// Rayon is reserved for the domestic day-loop (Phase 3). Keep the dependency
// so CI and desktop link the parallel runtime early.
#[allow(dead_code)]
fn _rayon_linked() {
    let _ = rayon::current_num_threads();
}
