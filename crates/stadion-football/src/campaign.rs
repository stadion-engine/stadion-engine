//! Minimal campaign bootstrap and day advance (Phase 2 skeleton).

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
    Intern(#[from] stadion_core::InternError),
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct StartCampaignRequest {
    pub seed: u32,
    pub season_year: u16,
    /// Datapack club slug; becomes managed club and seeds playable nation.
    pub managed_club_slug: Option<String>,
    /// Optional multi-nation playable set (slugs). Empty → derive from managed club.
    pub playable_nation_slugs: Vec<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AdvanceSummary {
    pub day_index: u32,
    pub season_year: u16,
    pub matches_played: u32,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct ManagedOverview {
    pub day_index: u32,
    pub season_year: u16,
    pub managed_club_slug: Option<String>,
    pub playable_nation_slugs: Vec<String>,
    pub club_count: usize,
    pub athlete_count: usize,
}

/// Build a sparse stub world for IPC smoke tests until pack ingest lands.
pub fn start_campaign_stub(req: StartCampaignRequest) -> Result<WorldState, CampaignError> {
    let mut world = WorldState::empty(req.seed, req.season_year);
    let mut nations = IdInterner::new();
    let mut clubs = IdInterner::new();

    // Placeholder entities so managed-club / playable-nation wiring is exercisable.
    let bra = nations.intern_nation("BRA")?;
    let arg = nations.intern_nation("ARG")?;
    world.nation_slugs = nations.slugs().to_vec();

    let porto = clubs.intern_club("bra-porto-alegre-fc")?;
    let buenos = clubs.intern_club("arg-buenos-aires-fc")?;
    world.club_slugs = clubs.slugs().to_vec();
    world.clubs = vec![
        crate::world::Club {
            id: porto,
            nation_id: bra,
            reputation: 5500,
            balance: 5_000_000,
        },
        crate::world::Club {
            id: buenos,
            nation_id: arg,
            reputation: 5200,
            balance: 4_000_000,
        },
    ];

    if !req.playable_nation_slugs.is_empty() {
        for slug in &req.playable_nation_slugs {
            let id = nations.require(slug)?;
            let nation = NationId::from_raw(id);
            if !world.playable_nation_ids.contains(&nation) {
                world.playable_nation_ids.push(nation);
            }
        }
    }

    if let Some(slug) = req.managed_club_slug {
        let club = clubs
            .club(&slug)
            .map_err(|_| CampaignError::UnknownClub(slug))?;
        world.set_managed_club(club);
    }

    Ok(world)
}

pub fn advance_days(world: &mut WorldState, n: u32) -> AdvanceSummary {
    world.day_index = world.day_index.saturating_add(n);
    AdvanceSummary {
        day_index: world.day_index,
        season_year: world.season_year,
        matches_played: 0,
    }
}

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
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn start_seeds_playable_from_managed_club() {
        let world = start_campaign_stub(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            managed_club_slug: Some("bra-porto-alegre-fc".into()),
            playable_nation_slugs: vec![],
        })
        .unwrap();
        assert_eq!(world.playable_nation_ids.len(), 1);
        let overview = managed_overview(&world);
        assert_eq!(
            overview.managed_club_slug.as_deref(),
            Some("bra-porto-alegre-fc")
        );
        assert_eq!(overview.playable_nation_slugs, vec!["BRA".to_string()]);
    }

    #[test]
    fn advance_moves_calendar() {
        let mut world = start_campaign_stub(StartCampaignRequest {
            seed: 1,
            season_year: 2026,
            managed_club_slug: None,
            playable_nation_slugs: vec![],
        })
        .unwrap();
        let summary = advance_days(&mut world, 3);
        assert_eq!(summary.day_index, 3);
    }
}
