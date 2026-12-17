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
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StartCampaignRequest {
    pub seed: u32,
    pub season_year: u16,
    /// Resolved datapack JSON (merged pack from TS). Optional for stub smoke tests.
    #[serde(default)]
    pub merged_pack: Option<serde_json::Value>,
    /// Datapack club slug; becomes managed club and seeds playable nation.
    pub managed_club_slug: Option<String>,
    /// Optional multi-nation playable set (slugs). Empty → derive from managed club.
    #[serde(default)]
    pub playable_nation_slugs: Vec<String>,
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
    let pack = req.merged_pack.unwrap_or_else(stub_pack);
    let mut world = world_from_pack_value(pack, req.seed, req.season_year)?;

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

    if let Some(slug) = req.managed_club_slug {
        let idx = world
            .club_slugs
            .iter()
            .position(|s| s == &slug)
            .ok_or(CampaignError::UnknownClub(slug))?;
        world.set_managed_club(stadion_core::ClubId::from_raw(idx as u32));
    }

    // Schedule after playable nations are known so we don't build the full-world calendar.
    schedule_world_competitions(&mut world);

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
}
