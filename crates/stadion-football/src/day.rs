//! Advance calendar days and simulate due fixtures.

use crate::match_engine::{simulate_level1, Level1Params, TeamStrength};
use crate::strength::{compute_team_strength, FootballAttributes, FootballPosition, LineupPlayer};
use crate::world::{StandingRow, WorldState};
use serde::{Deserialize, Serialize};
use stadion_core::{AthleteId, ClubId, Rng};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AdvanceSummary {
    pub day_index: u32,
    pub season_year: u16,
    pub matches_played: u32,
}

fn club_lineup(world: &WorldState, club: ClubId) -> Vec<LineupPlayer> {
    let mut squad: Vec<_> = world
        .athletes
        .iter()
        .filter(|a| a.club_id == club)
        .collect();
    squad.sort_by_key(|a| std::cmp::Reverse(a.ability));
    let positions = [
        FootballPosition::Gk,
        FootballPosition::Df,
        FootballPosition::Df,
        FootballPosition::Df,
        FootballPosition::Df,
        FootballPosition::Mf,
        FootballPosition::Mf,
        FootballPosition::Mf,
        FootballPosition::Fw,
        FootballPosition::Fw,
        FootballPosition::Fw,
    ];
    if squad.is_empty() {
        // Synthetic XI from club ability proxy when pack has no athletes for the club.
        let rep = world
            .clubs
            .get(club.index())
            .map(|c| c.reputation)
            .unwrap_or(5000);
        let level = ((f64::from(rep) / 500.0).round() as u8).clamp(6, 18);
        return positions
            .into_iter()
            .enumerate()
            .map(|(i, position)| LineupPlayer {
                athlete_id: AthleteId::from_raw(i as u32),
                position,
                attributes: FootballAttributes::flat(f64::from(level)),
                form: 1.0,
                fatigue: 0.0,
                consistency: 50.0,
                big_game: 50.0,
            })
            .collect();
    }

    let mut lineup = Vec::with_capacity(11);
    for (i, position) in positions.into_iter().enumerate() {
        let athlete = squad.get(i % squad.len()).expect("non-empty");
        lineup.push(LineupPlayer {
            athlete_id: athlete.id,
            position,
            attributes: FootballAttributes {
                finishing: f64::from(athlete.finishing),
                shooting: f64::from(athlete.shooting),
                passing: f64::from(athlete.passing),
                tackling: f64::from(athlete.tackling),
                positioning: f64::from(athlete.positioning),
                pace: f64::from(athlete.pace),
                stamina: f64::from(athlete.stamina),
            },
            form: 1.0,
            fatigue: f64::from(athlete.fatigue),
            consistency: 50.0,
            big_game: 50.0,
        });
    }
    lineup
}

fn apply_result(rows: &mut [StandingRow], home: ClubId, away: ClubId, hg: u32, ag: u32) {
    let update = |row: &mut StandingRow, gf: u32, ga: u32| {
        row.played = row.played.saturating_add(1);
        row.goals_for = row.goals_for.saturating_add(gf as u16);
        row.goals_against = row.goals_against.saturating_add(ga as u16);
        match gf.cmp(&ga) {
            std::cmp::Ordering::Greater => {
                row.won = row.won.saturating_add(1);
                row.points = row.points.saturating_add(3);
            }
            std::cmp::Ordering::Equal => {
                row.drawn = row.drawn.saturating_add(1);
                row.points = row.points.saturating_add(1);
            }
            std::cmp::Ordering::Less => {
                row.lost = row.lost.saturating_add(1);
            }
        }
    };
    if let Some(row) = rows.iter_mut().find(|r| r.club_id == home) {
        update(row, hg, ag);
    }
    if let Some(row) = rows.iter_mut().find(|r| r.club_id == away) {
        update(row, ag, hg);
    }
}

fn strength_for(world: &WorldState, club: ClubId) -> TeamStrength {
    compute_team_strength(&club_lineup(world, club), 0.0)
}

/// Advance `n` days, simulating every unplayed fixture scheduled on each day.
pub fn advance_days(world: &mut WorldState, n: u32) -> AdvanceSummary {
    let mut matches_played = 0_u32;
    for _ in 0..n {
        let day = world.day_index;
        // Collect indices first so we can mutate fixtures + standings.
        let due: Vec<usize> = world
            .fixtures
            .iter()
            .enumerate()
            .filter(|(_, f)| !f.played && f.day_index == day)
            .map(|(i, _)| i)
            .collect();

        for idx in due {
            let (home, away, comp, serial) = {
                let f = &world.fixtures[idx];
                (f.home, f.away, f.competition_id, f.id.raw())
            };
            let home_s = strength_for(world, home);
            let away_s = strength_for(world, away);
            // Per-match RNG derived from campaign seed + fixture id + day.
            let mut rng = Rng::new(
                world
                    .seed
                    .wrapping_add(serial)
                    .wrapping_mul(0x9E37_79B9)
                    .wrapping_add(day),
            );
            let result = simulate_level1(
                home,
                away,
                home_s,
                away_s,
                &mut rng,
                Level1Params::default(),
            );
            {
                let f = &mut world.fixtures[idx];
                f.played = true;
                f.home_goals = result.home_goals;
                f.away_goals = result.away_goals;
            }
            if let Some(rows) = world.standings_mut(comp) {
                apply_result(rows, home, away, result.home_goals, result.away_goals);
            }
            matches_played = matches_played.saturating_add(1);
        }
        world.day_index = world.day_index.saturating_add(1);
    }

    AdvanceSummary {
        day_index: world.day_index,
        season_year: world.season_year,
        matches_played,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pack::world_from_pack_value;
    use serde_json::json;

    #[test]
    fn advancing_plays_round_one() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [
                { "id": "a", "name": "A", "reputation": 6000, "balance": 1 },
                { "id": "b", "name": "B", "reputation": 5500, "balance": 1 },
                { "id": "c", "name": "C", "reputation": 5000, "balance": 1 },
                { "id": "d", "name": "D", "reputation": 4800, "balance": 1 }
            ],
            "athletes": [],
            "competitions": [{
                "id": "league",
                "format": "league_round_robin",
                "legs": 1,
                "tier": 1,
                "teamIds": ["a", "b", "c", "d"]
            }]
        });
        let mut world = world_from_pack_value(pack, 42, 2026).unwrap();
        let summary = advance_days(&mut world, 1);
        assert_eq!(summary.matches_played, 2); // 4 teams → 2 matches / round
        assert!(world.fixtures.iter().filter(|f| f.played).count() >= 2);
        let table = world.standings(world.competitions[0].id).unwrap();
        assert!(table.iter().any(|r| r.played > 0));
    }
}
