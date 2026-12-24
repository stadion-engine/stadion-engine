//! Football simulation engine (v0.11).
//!
//! Owns the full [`WorldState`] in process memory. TypeScript talks to Tauri
//! via coarse commands (`advance_days`, `get_standings`, …) and never ships
//! the universe JSON on every tick. `stadion sim` runs the same campaign loop
//! with a fixed seed.

#![forbid(unsafe_code)]

mod calendar;
pub mod calendar_stack;
mod campaign;
mod carried;
mod club_orders;
mod coefficients;
mod continental;
mod continental_calendar;
#[cfg(test)]
mod continental_entrants_tests;
#[cfg(test)]
mod continental_revision_tests;
mod cup_draw;
mod cup_schedule;
mod daily_cache;
mod day;
mod definition;
mod depth;
mod fixture_index;
mod history;
mod knockout;
mod league_phase;
mod market;
mod match_engine;
mod na_feeders;
mod next_season;
mod pack;
mod postponed;
mod preliminary;
mod progression;
mod report;
mod save;
mod season_archive;
mod strength;
mod tactics;
mod universe;
mod view;
mod world;
mod world_competitions;
#[cfg(test)]
mod world_competitions_tests;

pub use calendar::{
    assign_fixture_days, calendar_date, schedule_new_cup_fixtures, ScheduleConstraints,
};
pub use campaign::{
    advance_days, managed_overview, set_playable_nations_by_slug, standings_view, start_campaign,
    start_campaign_stub, start_campaign_with_progress, AdvanceSummary, CampaignError,
    HistoryDirection, ManagedOverview, StandingViewRow, StandingsView, StartCampaignRequest,
    MAX_HISTORY_YEARS,
};
pub use carried::keep_carried_dates;
pub use club_orders::{
    set_club_matchday_squad, set_club_matchday_squad_by_slug, set_club_tactics,
    set_club_tactics_by_slug, ClubOrderError, SetClubMatchdaySquadRequest, SetClubTacticsRequest,
};
pub use coefficients::{
    query_coefficient_ranking, ClubCoefficientView, CoefficientRankingView, NationCoefficientView,
};
pub use continental::{align_continental_super_cup_format, apply_continental_competition_names};
pub use cup_schedule::{
    complete_background_cup_draws, complete_due_cup_draws, prepare_pending_cup_draws,
};
pub use day::advance_days_with_parallelism;
pub use history::{
    query_honours, record_decided_honours, repair_honours_and_podiums, simulate_opening_history,
    simulate_opening_history_with_progress, HistoryProgress, HonourViewDto,
};
pub use knockout::maybe_advance_knockouts;
pub use league_phase::maybe_advance_league_phases;
pub use market::{
    buy_athlete, estimate_market_value, execute_transfer, run_transfer_window, sell_athlete,
    MarketError, MarketEvent, MIN_SQUAD_FOR_SALE,
};
pub use match_engine::{
    compute_expected_goals, simulate_level1, simulate_match, ExpectedGoals, Level1Params,
    MatchResult, MatchSimulateInput, MatchWinner, SimulateOptions, TeamStrength,
};
pub use na_feeders::repair_unplayed as repair_unplayed_north_america;
pub use next_season::{
    refresh_super_cups_after_carried, start_next_season, NextSeasonError, NextSeasonSummary,
};
pub use pack::{
    overlay_pack_json, schedule_world_competitions, world_from_pack_json, world_from_pack_value,
    PackError, PackJson,
};
pub use preliminary::{repair_preliminary_legs, repair_unfilled_preliminaries};
pub use progression::{
    apply_match_fatigue, athlete_age_years, develop_athlete, recover_between_matchdays,
};
pub use report::{run_report, ReportError, ReportMode, ReportRequest, SimulationReport};
pub use save::{decode_save, encode_save, SaveError};
pub use season_archive::{query_season_history, SeasonHistoryDto};
pub use strength::{
    apply_club_context, apply_club_context_weighted, apply_tactics_to_strength,
    compute_team_strength, compute_team_strength_weighted, dampen_toward_neutral, division_factor,
    other_match_weight, reputation_factor, FootballAttributes, FootballPosition, LineupPlayer,
    SAME_DIVISION_OTHER_WEIGHT,
};
pub use tactics::{
    clamp_tactic_axis, compute_tactical_modifiers, normalize_tactics, FootballTactics,
    TacticalStrengthModifiers,
};
pub use universe::{
    build_nations, catalog_nation_codes, list_nation_clubs, nation_code_for_club,
    overlay_user_packs, NationClubPreview, NationCompetitionPreview, NationLobbyCatalog,
};
pub use view::{
    build_season_shell, build_season_view, query_all_visible_fixtures, query_club,
    query_competition_standings, query_fixtures_for_rounds_on, query_fixtures_on,
    query_market_board, ClubViewDto, FixtureViewDto, MarketBoardDto, SeasonViewDto,
    StandingViewDto,
};
pub use world::{
    Athlete, Club, Competition, CupDrawRules, Fixture, HonourRecord, MarketEventRecord,
    PreferredLineupSlot, StandingRow, WorldState, SAVE_MAGIC, SAVE_SCHEMA_VERSION,
};
pub use world_competitions::{
    add_world_competitions, maybe_advance_intercontinental, query_world_club_ranking,
    WorldClubRankingRow, WorldClubRankingView,
};
