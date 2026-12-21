//! Advance calendar days and simulate due fixtures (rayon by nation when domestic).

use crate::cup_draw::simulate_penalties;
use crate::match_engine::{simulate_level1, Level1Params, MatchResult, TeamStrength};
use crate::strength::{
    apply_club_context_weighted, apply_tactics_to_strength, compute_team_strength_weighted,
    dampen_toward_neutral, other_match_weight, FootballAttributes, FootballPosition, LineupPlayer,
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
        ability: f64::from(athlete.ability),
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
                ability: f64::from(level),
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

fn match_other_weight(world: &WorldState, home: ClubId, away: ClubId) -> f64 {
    other_match_weight(world.club_division(home), world.club_division(away))
}

fn strength_for(world: &WorldState, club: ClubId, other_weight: f64) -> TeamStrength {
    let base = compute_team_strength_weighted(&club_lineup(world, club), 0.0, other_weight);
    let club_row = world.clubs.get(club.index());
    let tactics = club_row.map(|c| c.tactics).unwrap_or_default();
    let with_tactics = apply_tactics_to_strength(base, tactics, 0.0);
    let reputation = club_row.map(|c| c.reputation).unwrap_or(5000);
    let division = world.club_division(club).unwrap_or(3);
    apply_club_context_weighted(with_tactics, reputation, division, other_weight)
}

fn params_for(other_weight: f64) -> Level1Params {
    let mut params = Level1Params::default();
    params.home_advantage = dampen_toward_neutral(params.home_advantage, other_weight);
    params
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

fn quick_strength(world: &WorldState, club: ClubId) -> TeamStrength {
    let reputation = world
        .clubs
        .get(club.index())
        .map(|club| club.reputation)
        .unwrap_or(5000);
    let level = 30.0 + f64::from(reputation) / 180.0;
    TeamStrength {
        atk: level,
        def: level,
    }
}

/// Matches between clubs from view-only nations use reputation, like a quick match engine.
fn uses_quick_simulation(world: &WorldState, home: ClubId, away: ClubId) -> bool {
    !world.playable_nation_ids.is_empty()
        && !crate::depth::club_is_playable(world, home)
        && !crate::depth::club_is_playable(world, away)
}

fn simulate_due_fixture(world: &WorldState, idx: usize, day: u32) -> PendingResult {
    let f = &world.fixtures[idx];
    let other_weight = match_other_weight(world, f.home, f.away);
    let (home_s, away_s) = if uses_quick_simulation(world, f.home, f.away) {
        (quick_strength(world, f.home), quick_strength(world, f.away))
    } else {
        (
            strength_for(world, f.home, other_weight),
            strength_for(world, f.away, other_weight),
        )
    };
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
        params_for(other_weight),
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
    let mut athletes_by_club: std::collections::HashMap<ClubId, Vec<usize>> =
        std::collections::HashMap::new();
    for (index, athlete) in world.athletes.iter().enumerate() {
        athletes_by_club
            .entry(athlete.club_id)
            .or_default()
            .push(index);
    }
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
        let mut squad_indices = Vec::new();
        if let Some(indices) = athletes_by_club.get(&p.home) {
            squad_indices.extend(indices.iter().copied());
        }
        if p.away != p.home {
            if let Some(indices) = athletes_by_club.get(&p.away) {
                squad_indices.extend(indices.iter().copied());
            }
        }
        squad_indices.sort_unstable();
        for index in squad_indices {
            apply_match_fatigue(&mut world.athletes[index], true, &mut rng);
        }
        matches_played = matches_played.saturating_add(1);
    }
    decide_knockout_penalties(world);
    for athlete in &mut world.athletes {
        if !played_clubs.contains(&athlete.club_id) {
            recover_between_matchdays(athlete);
        }
    }
    matches_played
}

fn decide_knockout_penalties(world: &mut WorldState) {
    let indices: Vec<usize> = world
        .fixtures
        .iter()
        .enumerate()
        .filter(|(_, fixture)| {
            fixture.played && fixture.home_pens.is_none() && fixture.day_index <= world.day_index
        })
        .map(|(index, _)| index)
        .collect();
    for index in indices {
        maybe_shootout(world, index);
    }
}

fn maybe_shootout(world: &mut WorldState, index: usize) {
    let fixture = world.fixtures[index].clone();
    let Some(comp) = world
        .competitions
        .iter()
        .find(|comp| comp.id == fixture.competition_id)
        .cloned()
    else {
        return;
    };
    if !crate::world::format_is_cup(&comp.format) || !comp.cup_draw.penalties_on_draw {
        return;
    }
    let pair: Vec<usize> = world
        .fixtures
        .iter()
        .enumerate()
        .filter(|(_, other)| {
            other.competition_id == fixture.competition_id
                && other.round == fixture.round
                && ((other.home == fixture.home && other.away == fixture.away)
                    || (other.home == fixture.away && other.away == fixture.home))
        })
        .map(|(i, _)| i)
        .collect();
    let field = pair.len().max(1);
    let legs = comp.knockout_legs_for(fixture.round, if field >= 2 { 32 } else { 2 });
    if legs <= 1 {
        if fixture.home_goals != fixture.away_goals {
            return;
        }
    } else {
        if pair.len() < 2 || pair.iter().any(|&i| !world.fixtures[i].played) {
            return;
        }
        let deciding = pair
            .iter()
            .copied()
            .max_by_key(|&i| (world.fixtures[i].day_index, world.fixtures[i].id.raw()))
            .unwrap_or(index);
        if deciding != index {
            return;
        }
        let mut goals_home = 0_u32;
        let mut goals_away = 0_u32;
        let seed_home = fixture.home;
        let seed_away = fixture.away;
        for &i in &pair {
            let other = &world.fixtures[i];
            if other.home == seed_home {
                goals_home = goals_home.saturating_add(other.home_goals);
                goals_away = goals_away.saturating_add(other.away_goals);
            } else {
                goals_home = goals_home.saturating_add(other.away_goals);
                goals_away = goals_away.saturating_add(other.home_goals);
            }
        }
        if goals_home != goals_away {
            return;
        }
        let _ = (seed_home, seed_away);
    }

    let other_weight = match_other_weight(world, fixture.home, fixture.away);
    let home_s = strength_for(world, fixture.home, other_weight);
    let away_s = strength_for(world, fixture.away, other_weight);
    let mut rng = Rng::new(
        world
            .seed
            .wrapping_add(fixture.id.raw())
            .wrapping_mul(0xA24B_9E37)
            .wrapping_add(0x00C0_FFEE),
    );
    let (home_pens, away_pens) = simulate_penalties(home_s, away_s, &mut rng);
    if let Some(row) = world.fixtures.get_mut(index) {
        row.home_pens = Some(home_pens);
        row.away_pens = Some(away_pens);
    }
}

fn simulate_day(world: &mut WorldState, parallel: bool) -> (u32, bool) {
    let day = world.day_index;
    let due: Vec<usize> = world
        .fixtures
        .iter()
        .enumerate()
        .filter(|(_, f)| {
            !f.played && f.day_index <= day && !crate::cup_schedule::fixture_awaits_draw(world, f)
        })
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
    crate::league_phase::maybe_advance_league_phases(world);
    crate::knockout::maybe_advance_knockouts(world);
    crate::cup_schedule::maybe_run_due_cup_draws(world);
    crate::continental_calendar::apply_continental_calendar(world);
    crate::history::record_decided_honours(world);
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
        let last_round_one = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.round == 1)
            .map(|fixture| fixture.day_index)
            .max()
            .unwrap_or(0);
        let summary = advance_days(&mut world, last_round_one + 1);
        assert_eq!(summary.matches_played, 2);
        assert!(world.fixtures.iter().filter(|f| f.played).count() >= 2);
    }

    #[test]
    fn parallel_matches_sequential_results() {
        let mut a = world_from_pack_value(two_nation_pack(), 99, 2026).unwrap();
        schedule_world_competitions(&mut a);
        let mut b = a.clone();
        let busy_day = a
            .fixtures
            .iter()
            .map(|fixture| fixture.day_index)
            .find(|day| {
                a.fixtures
                    .iter()
                    .filter(|fixture| fixture.day_index == *day)
                    .count()
                    > 1
            })
            .expect("a day with more than one fixture");
        let days = busy_day + 1;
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

    #[test]
    fn stronger_side_wins_more_often_than_weaker_side() {
        let athletes: Vec<_> = ["a", "b"]
            .into_iter()
            .flat_map(|club| {
                let ability = if club == "a" { 16 } else { 8 };
                (1..=14).map(move |n| {
                    json!({
                        "id": format!("{club}{n}"),
                        "teamId": club,
                        "currentAbility": ability,
                        "potentialAbility": ability,
                        "attributes": {
                            "finishing": ability,
                            "shooting": ability,
                            "passing": ability,
                            "tackling": ability,
                            "positioning": ability,
                            "pace": ability,
                            "stamina": ability
                        }
                    })
                })
            })
            .collect();
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [
                { "id": "a", "name": "A", "reputation": 8200, "balance": 1 },
                { "id": "b", "name": "B", "reputation": 2800, "balance": 1 },
                { "id": "c", "name": "C", "reputation": 5000, "balance": 1 },
                { "id": "d", "name": "D", "reputation": 5000, "balance": 1 }
            ],
            "athletes": athletes,
            "competitions": [
                {
                    "id": "top",
                    "format": "league_round_robin",
                    "legs": 1,
                    "tier": 1,
                    "teamIds": ["a", "c"]
                },
                {
                    "id": "low",
                    "format": "league_round_robin",
                    "legs": 1,
                    "tier": 4,
                    "teamIds": ["b", "d"]
                }
            ]
        });
        let world = world_from_pack_value(pack, 7, 2026).unwrap();
        let strong = world.clubs.iter().find(|club| club.name == "A").unwrap().id;
        let weak = world.clubs.iter().find(|club| club.name == "B").unwrap().id;
        let other_weight = match_other_weight(&world, strong, weak);
        assert_eq!(other_weight, 1.0);
        let strong_s = strength_for(&world, strong, other_weight);
        let weak_s = strength_for(&world, weak, other_weight);
        assert!(strong_s.atk > weak_s.atk);
        let mut strong_wins = 0_u32;
        let mut weak_wins = 0_u32;
        for seed in 1..301 {
            let result = simulate_level1(
                strong,
                weak,
                strong_s,
                weak_s,
                &mut Rng::new(seed),
                Level1Params::default(),
            );
            if result.home_goals > result.away_goals {
                strong_wins += 1;
            } else if result.away_goals > result.home_goals {
                weak_wins += 1;
            }
        }
        assert!(
            strong_wins > weak_wins * 2,
            "stronger club should win clearly more often: {strong_wins} vs {weak_wins}"
        );
    }
}
