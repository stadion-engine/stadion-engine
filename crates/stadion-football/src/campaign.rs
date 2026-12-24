//! Campaign bootstrap from pack JSON and managed-club playable scope.

use crate::day::advance_days as advance_days_inner;
use crate::pack::{schedule_world_competitions, world_from_pack_value, PackError};
use crate::world::WorldState;
use serde::{Deserialize, Serialize};
use stadion_core::{IdInterner, NationId};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum CampaignError {
    #[error("no active campaign")]
    NoCampaign,
    #[error("unknown managed club slug: {0}")]
    UnknownClub(String),
    #[error(transparent)]
    Pack(#[from] PackError),
    #[error(transparent)]
    Intern(#[from] stadion_core::InternError),
    #[error("{0}")]
    History(String),
}

/// How many seasons a new save may auto-play before the player takes over.
pub const MAX_HISTORY_YEARS: u16 = 40;

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum HistoryDirection {
    Past,
    #[default]
    Future,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StartCampaignRequest {
    pub seed: u32,
    pub season_year: u16,
    /// Resolved datapack JSON. Ignored when [`Self::generate_nation_codes`] is set.
    #[serde(default)]
    pub merged_pack: Option<serde_json::Value>,
    /// Datapack club slug; becomes managed club and seeds playable nation.
    pub managed_club_slug: Option<String>,
    /// Optional multi-nation playable set (slugs). Empty → derive from managed club.
    #[serde(default)]
    pub playable_nation_slugs: Vec<String>,
    /// Builtin nation codes. Rust materializes clubs, athletes, and domestic cups.
    #[serde(default)]
    pub generate_nation_codes: Vec<String>,
    /// Authored datapacks (teams the user brought). Folded after nation generation.
    #[serde(default)]
    pub user_packs: Vec<serde_json::Value>,
    /// When true, cup draws shuffle with OS entropy. Reports turn this off.
    #[serde(default = "default_live_cup_draws")]
    pub live_cup_draws: bool,
    /// Full seasons to auto-play before the player enters. `0` starts immediately.
    #[serde(default)]
    pub history_years: u16,
    /// Past starts earlier and lands on `season_year`. Future starts on `season_year`.
    #[serde(default)]
    pub history_direction: HistoryDirection,
    /// Continental club competitions to create from the loaded national leagues (`SA`, `EU`, ...).
    #[serde(default)]
    pub continental_codes: Vec<String>,
    /// Nation whose season start ends the history simulation and opens the playable season.
    #[serde(default)]
    pub history_reference_nation: Option<String>,
}

impl Default for StartCampaignRequest {
    fn default() -> Self {
        Self {
            seed: 1,
            season_year: 2027,
            merged_pack: None,
            managed_club_slug: None,
            playable_nation_slugs: Vec::new(),
            generate_nation_codes: Vec::new(),
            user_packs: Vec::new(),
            live_cup_draws: true,
            history_years: 0,
            history_direction: HistoryDirection::Future,
            continental_codes: Vec::new(),
            history_reference_nation: None,
        }
    }
}

fn default_live_cup_draws() -> bool {
    true
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ManagedOverview {
    pub day_index: u32,
    pub season_year: u16,
    pub managed_club_slug: Option<String>,
    pub playable_nation_slugs: Vec<String>,
    pub club_count: usize,
    pub athlete_count: usize,
    pub fixture_count: usize,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StandingViewRow {
    pub club_slug: String,
    pub played: u16,
    pub won: u16,
    pub drawn: u16,
    pub lost: u16,
    pub goals_for: u16,
    pub goals_against: u16,
    pub points: u16,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StandingsView {
    pub competition_slug: String,
    pub rows: Vec<StandingViewRow>,
}

fn stub_pack() -> serde_json::Value {
    serde_json::json!({
        "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
        "teams": [
            { "id": "bra-porto-alegre-fc", "name": "Porto Alegre FC", "reputation": 5500, "balance": 5000000, "countryId": "BRA" },
            { "id": "arg-buenos-aires-fc", "name": "Buenos Aires FC", "reputation": 5200, "balance": 4000000, "countryId": "ARG" },
            { "id": "bra-curitiba-fc", "name": "Curitiba FC", "reputation": 5100, "balance": 3500000, "countryId": "BRA" },
            { "id": "bra-caxias-fc", "name": "Caxias FC", "reputation": 4900, "balance": 3000000, "countryId": "BRA" }
        ],
        "athletes": [],
        "competitions": [{
            "id": "bra_serie_a",
            "format": "league_round_robin",
            "legs": 2,
            "tier": 1,
            "teamIds": ["bra-porto-alegre-fc", "arg-buenos-aires-fc", "bra-curitiba-fc", "bra-caxias-fc"]
        }]
    })
}

pub fn start_campaign(req: StartCampaignRequest) -> Result<WorldState, CampaignError> {
    start_campaign_with_progress(req, &mut |_| {})
}

/// Start a campaign and report the calendar position while history seasons are simulated.
pub fn start_campaign_with_progress(
    req: StartCampaignRequest,
    progress: &mut dyn FnMut(crate::history::HistoryProgress),
) -> Result<WorldState, CampaignError> {
    let history_years = req.history_years.min(MAX_HISTORY_YEARS);
    let play_year = req.season_year.max(1);
    let (build_year, simulate_years) = match (history_years, req.history_direction) {
        (0, _) => (play_year, 0),
        (years, HistoryDirection::Past) => {
            let start = play_year.saturating_sub(years).max(1);
            (start, play_year.saturating_sub(start))
        }
        (years, HistoryDirection::Future) => (play_year, years),
    };

    let mut depth_playable = req.playable_nation_slugs.clone();
    if let Some(slug) = req.managed_club_slug.as_deref() {
        if let Some(nation) = crate::universe::nation_code_for_club(slug) {
            if !depth_playable
                .iter()
                .any(|code| code.eq_ignore_ascii_case(&nation))
            {
                depth_playable.push(nation);
            }
        }
    }

    let mut world = if !req.generate_nation_codes.is_empty() {
        match crate::universe::build_nations_with_depth(
            req.seed,
            build_year,
            &req.generate_nation_codes,
            &depth_playable,
        ) {
            Ok(world) => world,
            Err(crate::pack::PackError::NoTeams | crate::pack::PackError::NoCompetitions)
                if !req.user_packs.is_empty() =>
            {
                WorldState::empty(req.seed, build_year)
            }
            Err(error) => return Err(error.into()),
        }
    } else if let Some(pack) = req.merged_pack.clone() {
        world_from_pack_value(pack, req.seed, build_year)?
    } else if req.user_packs.is_empty() {
        world_from_pack_value(stub_pack(), req.seed, build_year)?
    } else {
        WorldState::empty(req.seed, build_year)
    };
    if !req.user_packs.is_empty() {
        crate::universe::overlay_user_packs(&mut world, req.user_packs)?;
    }

    if !req.playable_nation_slugs.is_empty() {
        let mut nations = IdInterner::new();
        for slug in &world.nation_slugs {
            let _ = nations.intern(slug.clone())?;
        }
        world.playable_nation_ids.clear();
        for slug in &req.playable_nation_slugs {
            let id = nations.require(slug)?;
            let nation = NationId::from_raw(id);
            if !world.playable_nation_ids.contains(&nation) {
                world.playable_nation_ids.push(nation);
            }
        }
    }

    if let Some(slug) = req.managed_club_slug.clone() {
        let idx = world
            .club_slugs
            .iter()
            .position(|s| s == &slug)
            .ok_or(CampaignError::UnknownClub(slug))?;
        world.set_managed_club(stadion_core::ClubId::from_raw(idx as u32));
    }

    world.live_cup_draws = req.live_cup_draws;

    crate::coefficients::seed_coefficients(&mut world);
    crate::coefficients::open_season_access_lists(&mut world);
    crate::continental::add_continental_competitions(&mut world, &req.continental_codes);
    crate::world_competitions::add_world_competitions(&mut world);

    // Schedule after playable nations are known. View-only top divisions are scheduled too.
    schedule_world_competitions(&mut world);

    if simulate_years > 0 {
        let reference = req
            .history_reference_nation
            .as_deref()
            .map(str::trim)
            .filter(|code| !code.is_empty())
            .map(str::to_owned)
            .or_else(|| {
                req.managed_club_slug
                    .as_deref()
                    .and_then(crate::universe::nation_code_for_club)
            })
            .or_else(|| req.playable_nation_slugs.first().cloned());
        crate::history::simulate_opening_history_for_nation(
            &mut world,
            simulate_years,
            req.live_cup_draws,
            reference.as_deref(),
            progress,
        )
        .map_err(|error| CampaignError::History(error.to_string()))?;
    }

    Ok(world)
}

/// Backward-compatible name used by earlier stubs/tests.
pub fn start_campaign_stub(req: StartCampaignRequest) -> Result<WorldState, CampaignError> {
    start_campaign(req)
}

pub fn advance_days(world: &mut WorldState, n: u32) -> crate::day::AdvanceSummary {
    advance_days_inner(world, n)
}

pub use crate::day::AdvanceSummary;

pub fn managed_overview(world: &WorldState) -> ManagedOverview {
    let managed_club_slug = world
        .managed_club_id
        .and_then(|id| world.club_slugs.get(id.index()).cloned());
    let playable_nation_slugs = world
        .playable_nation_ids
        .iter()
        .filter_map(|id| world.nation_slugs.get(id.index()).cloned())
        .collect();
    ManagedOverview {
        day_index: world.day_index,
        season_year: world.season_year,
        managed_club_slug,
        playable_nation_slugs,
        club_count: world.clubs.len(),
        athlete_count: world.athletes.len(),
        fixture_count: world.fixtures.len(),
    }
}

/// Update playable nations by slug. Unknown slugs are ignored; managed club nation is kept.
pub fn set_playable_nations_by_slug(
    world: &mut WorldState,
    slugs: &[String],
) -> Result<Vec<String>, CampaignError> {
    let mut nations = Vec::new();
    for slug in slugs {
        if let Some(idx) = world.nation_slugs.iter().position(|s| s == slug) {
            let nation = NationId::from_raw(idx as u32);
            if !nations.contains(&nation) {
                nations.push(nation);
            }
        }
    }
    world.set_playable_nations(nations);
    crate::depth::expand_playable_nations(world);
    Ok(world
        .playable_nation_ids
        .iter()
        .filter_map(|id| world.nation_slugs.get(id.index()).cloned())
        .collect())
}

pub fn standings_view(world: &WorldState, competition_slug: &str) -> Option<StandingsView> {
    let comp_idx = world
        .competition_slugs
        .iter()
        .position(|s| s == competition_slug)?;
    let comp_id = world.competitions.get(comp_idx)?.id;
    let rows = world.standings(comp_id)?;
    let mut view_rows: Vec<_> = rows
        .iter()
        .map(|r| StandingViewRow {
            club_slug: world
                .club_slugs
                .get(r.club_id.index())
                .cloned()
                .unwrap_or_default(),
            played: r.played,
            won: r.won,
            drawn: r.drawn,
            lost: r.lost,
            goals_for: r.goals_for,
            goals_against: r.goals_against,
            points: r.points,
        })
        .collect();
    view_rows.sort_by(|a, b| {
        b.points
            .cmp(&a.points)
            .then(
                (b.goals_for as i32 - b.goals_against as i32)
                    .cmp(&(a.goals_for as i32 - a.goals_against as i32)),
            )
            .then(b.goals_for.cmp(&a.goals_for))
    });
    Some(StandingsView {
        competition_slug: competition_slug.to_owned(),
        rows: view_rows,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn start_seeds_playable_from_managed_club() {
        let world = start_campaign(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            merged_pack: None,
            managed_club_slug: Some("bra-porto-alegre-fc".into()),
            playable_nation_slugs: vec![],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        assert!(!world.playable_nation_ids.is_empty());
        let overview = managed_overview(&world);
        assert_eq!(
            overview.managed_club_slug.as_deref(),
            Some("bra-porto-alegre-fc")
        );
        assert!(overview.fixture_count > 0);
    }

    #[test]
    fn start_honors_explicit_playable_nations() {
        let world = start_campaign(StartCampaignRequest {
            seed: 3,
            season_year: 2026,
            merged_pack: None,
            managed_club_slug: Some("bra-porto-alegre-fc".into()),
            playable_nation_slugs: vec!["BRA".into(), "ARG".into()],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let overview = managed_overview(&world);
        assert!(overview.playable_nation_slugs.contains(&"BRA".into()));
        assert!(overview.playable_nation_slugs.contains(&"ARG".into()));
    }

    #[test]
    fn set_playable_keeps_managed_nation() {
        let mut world = start_campaign(StartCampaignRequest {
            seed: 4,
            season_year: 2026,
            merged_pack: None,
            managed_club_slug: Some("bra-porto-alegre-fc".into()),
            playable_nation_slugs: vec!["BRA".into(), "ARG".into()],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let next = set_playable_nations_by_slug(&mut world, &["ARG".into()]).unwrap();
        assert!(next.contains(&"ARG".into()));
        assert!(next.contains(&"BRA".into()));
    }

    #[test]
    fn advance_plays_matches() {
        let mut world = start_campaign(StartCampaignRequest {
            seed: 1,
            season_year: 2026,
            merged_pack: None,
            managed_club_slug: Some("bra-porto-alegre-fc".into()),
            playable_nation_slugs: vec![],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let first_day = world
            .fixtures
            .iter()
            .map(|f| f.day_index)
            .min()
            .unwrap_or(0);
        let summary = advance_days(&mut world, first_day + 1);
        assert!(summary.matches_played > 0);
        let table = standings_view(&world, "bra_serie_a").unwrap();
        assert!(table.rows.iter().any(|r| r.played > 0));
    }

    #[test]
    fn generated_nation_has_squads_and_crest() {
        let world = start_campaign(StartCampaignRequest {
            seed: 11,
            season_year: 2026,
            merged_pack: None,
            managed_club_slug: None,
            playable_nation_slugs: vec!["BRA".into()],
            generate_nation_codes: vec!["BRA".into()],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        assert!(world.clubs.len() > 20);
        assert!(world.athletes.len() > world.clubs.len());
        assert!(world.clubs.iter().any(|club| {
            club.branding.as_ref().is_some_and(|brand| {
                !brand.crest_markup.is_empty()
                    || !brand.crest_src.is_empty()
                    || !brand.primary.is_empty()
            })
        }));
        assert!(!world.fixtures.is_empty());
        let mut by_rep: Vec<_> = world
            .clubs
            .iter()
            .map(|club| {
                let squad: Vec<_> = world
                    .athletes
                    .iter()
                    .filter(|athlete| athlete.club_id == club.id)
                    .collect();
                let mean = squad
                    .iter()
                    .map(|athlete| f64::from(athlete.ability))
                    .sum::<f64>()
                    / squad.len().max(1) as f64;
                (club.reputation, mean)
            })
            .collect();
        by_rep.sort_by_key(|row| row.0);
        let weak = by_rep.first().map(|row| row.1).unwrap_or(0.0);
        let strong = by_rep.last().map(|row| row.1).unwrap_or(0.0);
        assert!(
            strong > weak + 1.0,
            "stronger clubs should field better players: {weak} vs {strong}"
        );
        assert!(world.athletes.iter().all(|athlete| athlete.ability <= 20));
        assert!(world
            .athletes
            .iter()
            .any(|athlete| athlete.ability < 18 && athlete.finishing < 18));
    }

    #[test]
    fn group_stage_opens_knockout_after_it_is_played() {
        let teams: Vec<_> = (0..8)
            .map(|i| {
                serde_json::json!({
                    "id": format!("t{i}"),
                    "name": format!("Team {i}"),
                    "reputation": 5000,
                    "balance": 1000,
                    "countryId": "BRA"
                })
            })
            .collect();
        let athletes: Vec<_> = (0..8)
            .map(|i| {
                serde_json::json!({
                    "id": format!("p{i}"),
                    "teamId": format!("t{i}"),
                    "name": format!("Player {i}"),
                    "currentAbility": 12,
                    "potentialAbility": 14
                })
            })
            .collect();
        let mut world = start_campaign(StartCampaignRequest {
            seed: 3,
            season_year: 2026,
            merged_pack: Some(serde_json::json!({
                "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
                "teams": teams,
                "athletes": athletes,
                "competitions": [{
                    "id": "groups-cup",
                    "name": "Groups Cup",
                    "format": "league_cup_hybrid",
                    "legs": 1,
                    "tier": 1,
                    "teamIds": ["t0","t1","t2","t3","t4","t5","t6","t7"],
                    "calendar": {
                        "phases": [
                            {
                                "name": "Group Stage",
                                "order": 1,
                                "format": "groups",
                                "teamsQualify": 4,
                                "groupStage": {
                                    "groupCount": 2,
                                    "teamsPerGroup": 4,
                                    "advancePerGroup": 2
                                }
                            },
                            {
                                "name": "Knockout",
                                "order": 2,
                                "format": "knockout",
                                "teamsQualify": 1,
                                "knockoutRounds": [
                                    { "round": "semi", "teams": 4, "twoLegged": false },
                                    { "round": "final", "teams": 2, "twoLegged": false }
                                ]
                            }
                        ]
                    }
                }]
            })),
            managed_club_slug: None,
            playable_nation_slugs: vec![],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let opening = world.fixtures.len();
        assert!(opening > 0);
        assert!(world
            .competition_slugs
            .iter()
            .any(|slug| slug.contains("__GROUP__")));
        advance_days(&mut world, 400);
        assert!(
            world
                .competition_slugs
                .iter()
                .any(|slug| slug.contains("__PHASE__Knockout")),
            "knockout phase should be generated after the groups"
        );
    }
}
