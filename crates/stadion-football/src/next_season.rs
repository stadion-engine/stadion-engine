//! Season rollover: develop squads, AI market, rebuild league schedules.

use crate::market::run_transfer_window;
use crate::progression::develop_athlete;
use crate::world::{Fixture, StandingRow, WorldState};
use serde::{Deserialize, Serialize};
use stadion_core::{generate_round_robin, Rng};
use thiserror::Error;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum NextSeasonError {
    #[error("season still has unplayed fixtures")]
    SeasonNotEnded,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct NextSeasonSummary {
    pub season_year: u16,
    pub fixture_count: usize,
    pub market_deals: usize,
}

fn season_ended(world: &WorldState) -> bool {
    !world.fixtures.is_empty() && world.fixtures.iter().all(|f| f.played)
}

/// Start the next season after all fixtures are played.
pub fn start_next_season(world: &mut WorldState) -> Result<NextSeasonSummary, NextSeasonError> {
    if !season_ended(world) {
        return Err(NextSeasonError::SeasonNotEnded);
    }

    world.season_year = world.season_year.saturating_add(1);
    world.day_index = 0;
    world.seed = world.seed.wrapping_add(1_000_003);
    world.market_events.clear();

    let mut rng = Rng::new(world.seed);
    for athlete in &mut world.athletes {
        develop_athlete(athlete, &mut rng);
    }

    let market_deals = run_transfer_window(world, &mut rng, 24).len();

    // Rebuild round-robin fixtures for every competition that has clubs.
    let mut fixtures = Vec::new();
    let mut standings = Vec::new();
    let mut serial_base = 0_u32;
    for comp in &world.competitions {
        let legs = if comp.legs == 0 { 2 } else { comp.legs };
        let scheduled = generate_round_robin(comp.id, &comp.club_ids, legs);
        for f in scheduled {
            fixtures.push(Fixture {
                id: stadion_core::FixtureId::from_raw(serial_base.wrapping_add(f.id.raw())),
                competition_id: f.competition_id,
                round: f.round,
                day_index: u32::from(f.round.saturating_sub(1)),
                home: f.home,
                away: f.away,
                played: false,
                home_goals: 0,
                away_goals: 0,
            });
        }
        serial_base = serial_base.wrapping_add(10_000);
        let rows: Vec<_> = comp
            .club_ids
            .iter()
            .map(|&club| StandingRow {
                club_id: club,
                played: 0,
                won: 0,
                drawn: 0,
                lost: 0,
                goals_for: 0,
                goals_against: 0,
                points: 0,
            })
            .collect();
        standings.push((comp.id, rows));
    }
    world.fixtures = fixtures;
    world.standings = standings;

    Ok(NextSeasonSummary {
        season_year: world.season_year,
        fixture_count: world.fixtures.len(),
        market_deals,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::day::advance_days;
    use crate::pack::world_from_pack_value;
    use serde_json::json;

    #[test]
    fn next_season_after_all_played() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [
                { "id": "a", "name": "A", "reputation": 6000, "balance": 500000 },
                { "id": "b", "name": "B", "reputation": 5500, "balance": 500000 },
                { "id": "c", "name": "C", "reputation": 5000, "balance": 500000 },
                { "id": "d", "name": "D", "reputation": 4800, "balance": 500000 }
            ],
            "athletes": [
                { "id": "a1", "teamId": "a", "currentAbility": 12, "potentialAbility": 15,
                  "attributes": { "finishing": 12, "shooting": 11, "passing": 10, "tackling": 9, "positioning": 10, "pace": 11, "stamina": 12 } },
                { "id": "b1", "teamId": "b", "currentAbility": 11, "potentialAbility": 14,
                  "attributes": { "finishing": 11, "shooting": 10, "passing": 10, "tackling": 10, "positioning": 10, "pace": 10, "stamina": 11 } }
            ],
            "competitions": [{
                "id": "league", "format": "league_round_robin", "legs": 1, "tier": 1,
                "teamIds": ["a", "b", "c", "d"]
            }]
        });
        let mut world = world_from_pack_value(pack, 7, 2026).unwrap();
        let days = world
            .fixtures
            .iter()
            .map(|f| f.day_index)
            .max()
            .unwrap_or(0)
            + 1;
        advance_days(&mut world, days);
        assert!(world.fixtures.iter().all(|f| f.played));
        let summary = start_next_season(&mut world).unwrap();
        assert_eq!(summary.season_year, 2027);
        assert!(summary.fixture_count > 0);
        assert!(world.fixtures.iter().all(|f| !f.played));
    }
}
