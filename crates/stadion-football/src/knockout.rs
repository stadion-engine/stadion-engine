//! Advance knockout cups after a round completes (Copa-style).

use crate::calendar::{schedule_new_cup_fixtures, ScheduleConstraints};
use crate::world::{Competition, Fixture, WorldState};
use stadion_core::{generate_knockout_round, ClubId, CompetitionId, FixtureId};
use std::collections::{HashMap, HashSet};

fn format_is_knockout(format: &str) -> bool {
    format.contains("knockout")
}

fn competition_fixtures<'a>(
    fixtures: &'a [Fixture],
    competition_id: CompetitionId,
) -> Vec<&'a Fixture> {
    fixtures
        .iter()
        .filter(|f| f.competition_id == competition_id)
        .collect()
}

fn opening_bye_clubs(comp: &Competition, round1: &[&Fixture]) -> Vec<ClubId> {
    let mut playing = HashSet::new();
    for f in round1 {
        playing.insert(f.home);
        playing.insert(f.away);
    }
    comp.club_ids
        .iter()
        .copied()
        .filter(|id| !playing.contains(id))
        .collect()
}

fn group_ties(round_fixtures: &[&Fixture], legs: u8) -> Vec<(ClubId, ClubId, Vec<usize>)> {
    // Returns (home_seed, away_seed, fixture indices into round_fixtures)
    if legs <= 1 {
        return round_fixtures
            .iter()
            .enumerate()
            .map(|(i, f)| (f.home, f.away, vec![i]))
            .collect();
    }

    let mut ties: HashMap<(u32, u32), (ClubId, ClubId, Vec<usize>)> = HashMap::new();
    for (i, f) in round_fixtures.iter().enumerate() {
        let a = f.home.raw().min(f.away.raw());
        let b = f.home.raw().max(f.away.raw());
        let entry = ties.entry((a, b)).or_insert((f.home, f.away, Vec::new()));
        entry.2.push(i);
    }
    ties.into_values().collect()
}

fn tie_complete(round_fixtures: &[&Fixture], indices: &[usize], legs: u8) -> bool {
    if indices.len() < legs as usize {
        return false;
    }
    indices.iter().all(|&i| round_fixtures[i].played)
}

fn tie_winner(
    round_fixtures: &[&Fixture],
    home: ClubId,
    away: ClubId,
    indices: &[usize],
) -> ClubId {
    let mut goals_home = 0_u32;
    let mut goals_away = 0_u32;
    for &i in indices {
        let f = round_fixtures[i];
        if f.home == home {
            goals_home = goals_home.saturating_add(f.home_goals);
            goals_away = goals_away.saturating_add(f.away_goals);
        } else {
            goals_home = goals_home.saturating_add(f.away_goals);
            goals_away = goals_away.saturating_add(f.home_goals);
        }
    }
    if goals_home > goals_away {
        home
    } else if goals_away > goals_home {
        away
    } else if home.raw() < away.raw() {
        home
    } else {
        away
    }
}

fn next_fixture_serial(world: &WorldState) -> u32 {
    world
        .fixtures
        .iter()
        .map(|f| f.id.raw())
        .max()
        .unwrap_or(0)
        .saturating_add(1)
}

/// When the latest knockout round is fully played, emit and date the next round.
pub fn maybe_advance_knockouts(world: &mut WorldState) {
    let constraints = ScheduleConstraints::default();
    let competition_ids: Vec<_> = world
        .competitions
        .iter()
        .filter(|c| format_is_knockout(&c.format))
        .map(|c| c.id)
        .collect();

    for competition_id in competition_ids {
        advance_one_cup(world, competition_id, &constraints);
    }
}

fn advance_one_cup(
    world: &mut WorldState,
    competition_id: CompetitionId,
    constraints: &ScheduleConstraints,
) {
    let cup: Vec<&Fixture> = competition_fixtures(&world.fixtures, competition_id);
    if cup.is_empty() {
        return;
    }

    let max_round = cup.iter().map(|f| f.round).max().unwrap_or(0);
    let round_fixtures: Vec<&Fixture> = cup
        .iter()
        .copied()
        .filter(|f| f.round == max_round)
        .collect();
    if round_fixtures.is_empty() {
        return;
    }

    let legs = world
        .competitions
        .iter()
        .find(|c| c.id == competition_id)
        .map(|c| if c.legs == 0 { 1 } else { c.legs })
        .unwrap_or(1);

    let ties = group_ties(&round_fixtures, legs);
    if ties.is_empty()
        || !ties
            .iter()
            .all(|(_, _, idxs)| tie_complete(&round_fixtures, idxs, legs))
    {
        return;
    }

    if cup.iter().any(|f| f.round == max_round.saturating_add(1)) {
        return;
    }

    let mut winners: Vec<ClubId> = ties
        .iter()
        .map(|(home, away, idxs)| tie_winner(&round_fixtures, *home, *away, idxs))
        .collect();

    if max_round == 1 {
        if let Some(comp) = world.competitions.iter().find(|c| c.id == competition_id) {
            winners.extend(opening_bye_clubs(comp, &round_fixtures));
        }
    }

    winners.sort_by_key(|c| c.raw());
    winners.dedup();

    if winners.len() < 2 {
        return;
    }

    let next_round = max_round.saturating_add(1);
    let scheduled = generate_knockout_round(competition_id, &winners, legs, next_round);
    if scheduled.is_empty() {
        return;
    }

    let mut serial = next_fixture_serial(world);
    let mut new_fixtures: Vec<Fixture> = scheduled
        .into_iter()
        .map(|f| {
            let id = FixtureId::from_raw(serial);
            serial = serial.saturating_add(1);
            Fixture {
                id,
                competition_id: f.competition_id,
                round: f.round,
                day_index: 0,
                home: f.home,
                away: f.away,
                played: false,
                home_goals: 0,
                away_goals: 0,
            }
        })
        .collect();

    let not_before = world.day_index;
    schedule_new_cup_fixtures(
        &mut new_fixtures,
        &world.fixtures,
        world.season_year,
        not_before,
        constraints,
    );
    world.fixtures.extend(new_fixtures);
}

#[cfg(test)]
mod tests {
    use crate::day::advance_days;
    use crate::pack::{schedule_world_competitions, world_from_pack_value};
    use serde_json::json;

    #[test]
    fn advances_cup_to_next_round_after_results() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": [
                { "id": "a", "name": "A", "countryId": "BRA", "reputation": 6000 },
                { "id": "b", "name": "B", "countryId": "BRA", "reputation": 5500 },
                { "id": "c", "name": "C", "countryId": "BRA", "reputation": 5200 },
                { "id": "d", "name": "D", "countryId": "BRA", "reputation": 5000 },
                { "id": "e", "name": "E", "countryId": "BRA", "reputation": 4800 },
                { "id": "f", "name": "F", "countryId": "BRA", "reputation": 4600 },
                { "id": "g", "name": "G", "countryId": "BRA", "reputation": 4400 },
                { "id": "h", "name": "H", "countryId": "BRA", "reputation": 4200 }
            ],
            "athletes": [],
            "competitions": [{
                "id": "bra_copa",
                "name": "Copa do Brasil",
                "format": "pure_knockout",
                "legs": 1,
                "tier": 1,
                "teamIds": ["a", "b", "c", "d", "e", "f", "g", "h"]
            }]
        });
        let mut world = world_from_pack_value(pack, 11, 2026).unwrap();
        schedule_world_competitions(&mut world);
        assert_eq!(world.fixtures.len(), 4);
        assert!(world.fixtures.iter().all(|f| f.round == 1));

        let first = world
            .fixtures
            .iter()
            .map(|f| f.day_index)
            .min()
            .unwrap_or(0);
        let last_r1 = world
            .fixtures
            .iter()
            .map(|f| f.day_index)
            .max()
            .unwrap_or(0);
        advance_days(&mut world, last_r1 + 1);

        assert!(world
            .fixtures
            .iter()
            .filter(|f| f.round == 1)
            .all(|f| f.played));
        let round2: Vec<_> = world.fixtures.iter().filter(|f| f.round == 2).collect();
        assert_eq!(round2.len(), 2, "quarter-final field of 4 → 2 ties");
        assert!(round2.iter().all(|f| !f.played));
        assert!(round2.iter().all(|f| f.day_index >= first));
        assert!(round2.iter().all(|f| f.day_index > last_r1));

        let last_r2 = round2.iter().map(|f| f.day_index).max().unwrap_or(0);
        let days_to_r2 = last_r2.saturating_sub(world.day_index) + 1;
        advance_days(&mut world, days_to_r2);
        let round3: Vec<_> = world.fixtures.iter().filter(|f| f.round == 3).collect();
        assert_eq!(round3.len(), 1, "semi of 2 → final");
        assert!(round3.iter().all(|f| f.day_index > last_r2));
    }
}
