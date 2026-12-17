//! Advance calendar days and simulate due fixtures (rayon by nation when domestic).

use crate::match_engine::{simulate_level1, Level1Params, MatchResult, TeamStrength};
use crate::strength::{
    apply_tactics_to_strength, compute_team_strength, FootballAttributes, FootballPosition,
    LineupPlayer,
};
use crate::world::{StandingRow, WorldState};
use rayon::prelude::*;
use serde::{Deserialize, Serialize};
use stadion_core::{AthleteId, ClubId, CompetitionId, NationId, Rng};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AdvanceSummary {
    pub day_index: u32,
    pub season_year: u16,
    pub matches_played: u32,
    /// True when the last advanced day used the parallel domestic path.
    pub parallel_domestic: bool,
}

fn parse_position(raw: &str) -> FootballPosition {
    match raw.to_ascii_lowercase().as_str() {
        "gk" | "goalkeeper" => FootballPosition::Gk,
        "df" | "defender" | "cb" | "fb" | "wb" => FootballPosition::Df,
        "mf" | "midfielder" | "cm" | "dm" | "am" | "wm" => FootballPosition::Mf,
        "fw" | "forward" | "st" | "winger" => FootballPosition::Fw,
        _ => FootballPosition::Mf,
    }
}

fn athlete_as_lineup_player(
    athlete: &crate::world::Athlete,
    position: FootballPosition,
) -> LineupPlayer {
    LineupPlayer {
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
    }
}

fn club_lineup(world: &WorldState, club: ClubId) -> Vec<LineupPlayer> {
    if let Some(club_row) = world.clubs.get(club.index()) {
        if club_row.has_custom_lineup && club_row.preferred_lineup.len() == 11 {
            let mut lineup = Vec::with_capacity(11);
            for slot in &club_row.preferred_lineup {
                if let Some(athlete) = world.athletes.get(slot.athlete_id.index()) {
                    if athlete.club_id == club {
                        lineup.push(athlete_as_lineup_player(
                            athlete,
                            parse_position(&slot.position),
                        ));
                    }
                }
            }
            if lineup.len() == 11 {
                return lineup;
            }
        }
    }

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
        lineup.push(athlete_as_lineup_player(athlete, position));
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
    let base = compute_team_strength(&club_lineup(world, club), 0.0);
    let tactics = world
        .clubs
        .get(club.index())
        .map(|c| c.tactics)
        .unwrap_or_default();
    apply_tactics_to_strength(base, tactics, 0.0)
}

fn club_nation(world: &WorldState, club: ClubId) -> Option<NationId> {
    world.clubs.get(club.index()).map(|c| c.nation_id)
}

fn competition_nation(world: &WorldState, comp: CompetitionId) -> Option<NationId> {
    world
        .competitions
        .iter()
        .find(|c| c.id == comp)
        .and_then(|c| c.nation_id)
}

/// Domestic day: every due fixture is within one nation (home, away, competition).
fn day_is_domestic(world: &WorldState, due: &[usize]) -> bool {
    if due.is_empty() {
        return true;
    }
    due.iter().all(|&idx| {
        let f = &world.fixtures[idx];
        match (
            club_nation(world, f.home),
            club_nation(world, f.away),
            competition_nation(world, f.competition_id),
        ) {
            (Some(h), Some(a), Some(c)) => h == a && a == c,
            _ => false,
        }
    })
}

struct PendingResult {
    fixture_index: usize,
    competition_id: CompetitionId,
    home: ClubId,
    away: ClubId,
    result: MatchResult,
}

fn simulate_due_fixture(world: &WorldState, idx: usize, day: u32) -> PendingResult {
    let f = &world.fixtures[idx];
    let home_s = strength_for(world, f.home);
    let away_s = strength_for(world, f.away);
    let mut rng = Rng::new(
        world
            .seed
            .wrapping_add(f.id.raw())
            .wrapping_mul(0x9E37_79B9)
            .wrapping_add(day),
    );
    let result = simulate_level1(
        f.home,
        f.away,
        home_s,
        away_s,
        &mut rng,
        Level1Params::default(),
    );
    PendingResult {
        fixture_index: idx,
        competition_id: f.competition_id,
        home: f.home,
        away: f.away,
        result,
    }
}

fn apply_pending(world: &mut WorldState, mut pending: Vec<PendingResult>) -> u32 {
    use crate::progression::{apply_match_fatigue, recover_between_matchdays};

    // Deterministic apply order regardless of parallel scheduling.
    pending.sort_by_key(|p| world.fixtures[p.fixture_index].id.raw());
    let mut matches_played = 0_u32;
    let mut played_clubs = std::collections::HashSet::new();
    for p in pending {
        {
            let f = &mut world.fixtures[p.fixture_index];
            f.played = true;
            f.home_goals = p.result.home_goals;
            f.away_goals = p.result.away_goals;
        }
        if let Some(rows) = world.standings_mut(p.competition_id) {
            apply_result(
                rows,
                p.home,
                p.away,
                p.result.home_goals,
                p.result.away_goals,
            );
        }
        played_clubs.insert(p.home);
        played_clubs.insert(p.away);
        let mut rng = Rng::new(
            world
                .seed
                .wrapping_add(p.result.home_goals)
                .wrapping_add(p.result.away_goals.wrapping_mul(17)),
        );
        for athlete in &mut world.athletes {
            if athlete.club_id == p.home || athlete.club_id == p.away {
                apply_match_fatigue(athlete, true, &mut rng);
            }
        }
        matches_played = matches_played.saturating_add(1);
    }
    for athlete in &mut world.athletes {
        if !played_clubs.contains(&athlete.club_id) {
            recover_between_matchdays(athlete);
        }
    }
    matches_played
}

fn simulate_day(world: &mut WorldState, parallel: bool) -> (u32, bool) {
    let day = world.day_index;
    let due: Vec<usize> = world
        .fixtures
        .iter()
        .enumerate()
        .filter(|(_, f)| !f.played && f.day_index == day)
        .map(|(i, _)| i)
        .collect();

    let use_parallel = parallel && day_is_domestic(world, &due) && due.len() > 1;
    let pending: Vec<PendingResult> = if use_parallel {
        // Group by nation, then flat-map parallel over groups (and fixtures inside).
        let mut by_nation: Vec<(NationId, Vec<usize>)> = Vec::new();
        for idx in due {
            let nation = club_nation(world, world.fixtures[idx].home).expect("domestic checked");
            if let Some((_, bucket)) = by_nation.iter_mut().find(|(n, _)| *n == nation) {
                bucket.push(idx);
            } else {
                by_nation.push((nation, vec![idx]));
            }
        }
        by_nation
            .into_par_iter()
            .flat_map_iter(|(_, indices)| {
                indices
                    .into_iter()
                    .map(|idx| simulate_due_fixture(world, idx, day))
            })
            .collect()
    } else {
        due.into_iter()
            .map(|idx| simulate_due_fixture(world, idx, day))
            .collect()
    };

    let played = apply_pending(world, pending);
    world.day_index = world.day_index.saturating_add(1);
    // After the day rolls forward, generate the next knockout round when the
    // previous one just completed (Copa do Brasil and other pure cups).
    crate::knockout::maybe_advance_knockouts(world);
    (played, use_parallel)
}

/// Advance `n` days. Domestic days fan out with rayon; cross-nation days stay sequential.
pub fn advance_days(world: &mut WorldState, n: u32) -> AdvanceSummary {
    advance_days_with_parallelism(world, n, true)
}

pub fn advance_days_with_parallelism(
    world: &mut WorldState,
    n: u32,
    parallel: bool,
) -> AdvanceSummary {
    let mut matches_played = 0_u32;
    let mut parallel_domestic = false;
    for _ in 0..n {
        let (played, used_parallel) = simulate_day(world, parallel);
        matches_played = matches_played.saturating_add(played);
        parallel_domestic = used_parallel;
    }
    AdvanceSummary {
        day_index: world.day_index,
        season_year: world.season_year,
        matches_played,
        parallel_domestic,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pack::{schedule_world_competitions, world_from_pack_value};
    use serde_json::json;

    fn two_nation_pack() -> serde_json::Value {
        json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": [
                { "id": "bra-a", "name": "BRA A", "reputation": 6000, "balance": 1, "countryId": "BRA" },
                { "id": "bra-b", "name": "BRA B", "reputation": 5500, "balance": 1, "countryId": "BRA" },
                { "id": "bra-c", "name": "BRA C", "reputation": 5000, "balance": 1, "countryId": "BRA" },
                { "id": "bra-d", "name": "BRA D", "reputation": 4800, "balance": 1, "countryId": "BRA" },
                { "id": "arg-a", "name": "ARG A", "reputation": 6100, "balance": 1, "countryId": "ARG" },
                { "id": "arg-b", "name": "ARG B", "reputation": 5400, "balance": 1, "countryId": "ARG" },
                { "id": "arg-c", "name": "ARG C", "reputation": 5200, "balance": 1, "countryId": "ARG" },
                { "id": "arg-d", "name": "ARG D", "reputation": 5000, "balance": 1, "countryId": "ARG" }
            ],
            "athletes": [],
            "competitions": [
                {
                    "id": "bra_league",
                    "format": "league_round_robin",
                    "legs": 1,
                    "tier": 1,
                    "teamIds": ["bra-a", "bra-b", "bra-c", "bra-d"]
                },
                {
                    "id": "arg_league",
                    "format": "league_round_robin",
                    "legs": 1,
                    "tier": 1,
                    "teamIds": ["arg-a", "arg-b", "arg-c", "arg-d"]
                }
            ]
        })
    }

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
        schedule_world_competitions(&mut world);
        let first_day = world
            .fixtures
            .iter()
            .map(|f| f.day_index)
            .min()
            .unwrap_or(0);
        let summary = advance_days(&mut world, first_day + 1);
        assert_eq!(summary.matches_played, 2);
        assert!(world.fixtures.iter().filter(|f| f.played).count() >= 2);
    }

    #[test]
    fn parallel_matches_sequential_results() {
        let mut a = world_from_pack_value(two_nation_pack(), 99, 2026).unwrap();
        schedule_world_competitions(&mut a);
        let mut b = a.clone();
        let first_day = a
            .fixtures
            .iter()
            .map(|f| f.day_index)
            .min()
            .unwrap_or(0);
        let days = first_day + 1;
        let seq = advance_days_with_parallelism(&mut a, days, false);
        let par = advance_days_with_parallelism(&mut b, days, true);
        assert_eq!(seq.matches_played, par.matches_played);
        assert!(par.parallel_domestic);
        for (fa, fb) in a.fixtures.iter().zip(b.fixtures.iter()) {
            assert_eq!(fa.played, fb.played);
            assert_eq!(fa.home_goals, fb.home_goals);
            assert_eq!(fa.away_goals, fb.away_goals);
        }
    }
}
