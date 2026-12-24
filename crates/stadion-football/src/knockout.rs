//! Advance knockout cups after a round completes (Copa-style).

use crate::calendar::ScheduleConstraints;
use crate::cup_draw::draw_cup_round_by_id;
use crate::world::{Competition, Fixture, WorldState};
use stadion_core::{ClubId, CompetitionId, FixtureId};
use std::collections::{HashMap, HashSet};

fn format_is_knockout(format: &str) -> bool {
    crate::world::format_is_cup(format)
}

pub(crate) fn opening_bye_clubs(comp: &Competition, round1: &[&Fixture]) -> Vec<ClubId> {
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

pub(crate) fn tie_winner(
    round_fixtures: &[&Fixture],
    home: ClubId,
    away: ClubId,
    indices: &[usize],
) -> ClubId {
    let mut goals_home = 0_u32;
    let mut goals_away = 0_u32;
    let mut pens_home = None;
    let mut pens_away = None;
    for &i in indices {
        let f = round_fixtures[i];
        if f.home == home {
            goals_home = goals_home.saturating_add(f.home_goals);
            goals_away = goals_away.saturating_add(f.away_goals);
            if f.home_pens.is_some() {
                pens_home = f.home_pens;
                pens_away = f.away_pens;
            }
        } else {
            goals_home = goals_home.saturating_add(f.away_goals);
            goals_away = goals_away.saturating_add(f.home_goals);
            if f.home_pens.is_some() {
                pens_home = f.away_pens;
                pens_away = f.home_pens;
            }
        }
    }
    if goals_home > goals_away {
        home
    } else if goals_away > goals_home {
        away
    } else if let (Some(hp), Some(ap)) = (pens_home, pens_away) {
        if hp >= ap {
            home
        } else {
            away
        }
    } else if home.raw() < away.raw() {
        home
    } else {
        away
    }
}

fn field_size(round_fixtures: &[&Fixture], byes: usize) -> usize {
    let mut clubs = HashSet::new();
    for fixture in round_fixtures {
        clubs.insert(fixture.home);
        clubs.insert(fixture.away);
    }
    clubs.len().saturating_add(byes)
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
    if competition_ids.is_empty() {
        return;
    }

    let mut by_competition: HashMap<CompetitionId, Vec<usize>> = HashMap::new();
    for (index, fixture) in world.fixtures.iter().enumerate() {
        by_competition
            .entry(fixture.competition_id)
            .or_default()
            .push(index);
    }
    let competitions = crate::daily_cache::competition_positions(world);
    let mut serial = next_fixture_serial(world);
    // Child competitions that are the knockout play-off of a multi-phase parent.
    let mut playoff_children: HashSet<String> = HashSet::new();
    for parent in &world.competitions {
        let Some(parent_slug) = world.competition_slugs.get(parent.id.index()) else {
            continue;
        };
        for phase in &parent.phases {
            if phase.format == "playoff_range" {
                playoff_children.insert(format!("{parent_slug}__PHASE__{}", phase.name));
            }
        }
    }

    for competition_id in competition_ids {
        let fixtures = by_competition
            .get(&competition_id)
            .cloned()
            .unwrap_or_default();
        let before = world.fixtures.len();
        advance_one_cup(
            world,
            competition_id,
            &constraints,
            &fixtures,
            &competitions,
            &mut serial,
            &playoff_children,
        );
        if world.fixtures.len() > before {
            for (index, fixture) in world.fixtures.iter().enumerate().skip(before) {
                by_competition
                    .entry(fixture.competition_id)
                    .or_default()
                    .push(index);
                serial = serial.max(fixture.id.raw().saturating_add(1));
            }
        }
    }
}

fn advance_one_cup(
    world: &mut WorldState,
    competition_id: CompetitionId,
    constraints: &ScheduleConstraints,
    fixture_indices: &[usize],
    competitions: &HashMap<CompetitionId, usize>,
    serial: &mut u32,
    playoff_children: &HashSet<String>,
) {
    let cup: Vec<&Fixture> = fixture_indices
        .iter()
        .map(|&index| &world.fixtures[index])
        .collect();
    if cup.is_empty() {
        return;
    }
    let competition = competitions
        .get(&competition_id)
        .and_then(|&position| world.competitions.get(position));
    if competition.is_some_and(|comp| {
        crate::world_competitions::is_world_slug(&comp.parent_slug)
            && comp.format == "intercontinental_knockout"
            || world
                .competition_slugs
                .get(comp.id.index())
                .is_some_and(|slug| slug == crate::world_competitions::INTERCONTINENTAL_ID)
    }) {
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

    let byes = if max_round == 1 {
        competition
            .map(|comp| opening_bye_clubs(comp, &round_fixtures).len())
            .unwrap_or(0)
    } else {
        0
    };
    let remaining = field_size(&round_fixtures, byes);
    let legs = competition
        .map(|c| c.knockout_legs_for(max_round, remaining))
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

    // The continental knockout play-off is a single two-legged round. Its winners
    // join the following knockout phase instead of playing another round here.
    if let Some(comp) = competition {
        if !comp.parent_slug.is_empty() {
            let slug = world
                .competition_slugs
                .get(competition_id.index())
                .map(String::as_str)
                .unwrap_or("");
            if slug.contains("__PHASE__Prelim__") {
                return;
            }
            if slug.contains("na_subreg_")
                && !comp.round_legs.is_empty()
                && usize::from(max_round) >= comp.round_legs.len()
            {
                return;
            }
            let playoff = playoff_children.contains(slug)
                && world.competitions.iter().any(|parent| {
                    world
                        .competition_slugs
                        .get(parent.id.index())
                        .is_some_and(|parent_slug| parent_slug == &comp.parent_slug)
                });
            if playoff
                && !comp.round_legs.is_empty()
                && usize::from(max_round) >= comp.round_legs.len()
            {
                return;
            }
        }
    }

    let mut winners: Vec<ClubId> = ties
        .iter()
        .map(|(home, away, idxs)| tie_winner(&round_fixtures, *home, *away, idxs))
        .collect();

    if max_round == 1 {
        if let Some(comp) = competition {
            winners.extend(opening_bye_clubs(comp, &round_fixtures));
        }
    }

    winners.sort_by_key(|c| c.raw());
    winners.dedup();

    if winners.len() < 2 {
        return;
    }

    let next_round = max_round.saturating_add(1);
    let closed_on = round_fixtures
        .iter()
        .map(|fixture| fixture.day_index)
        .max()
        .unwrap_or(world.day_index);
    let delay = competition
        .map(crate::cup_schedule::draw_delay_days)
        .unwrap_or(0);
    if delay > 0 {
        crate::cup_schedule::queue_cup_draw(world, competition_id, next_round, closed_on);
        return;
    }

    let scheduled = draw_cup_round_by_id(world, competition_id, &winners, next_round);
    if scheduled.is_empty() {
        return;
    }

    let mut new_fixtures: Vec<Fixture> = scheduled
        .into_iter()
        .map(|f| {
            let id = FixtureId::from_raw(*serial);
            *serial = serial.saturating_add(1);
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
                home_pens: None,
                away_pens: None,
            }
        })
        .collect();

    let not_before = world.day_index;
    let calendar_years = crate::definition::cup_calendar_years(world);
    crate::calendar::schedule_new_cup_fixtures_with_slugs(
        &mut new_fixtures,
        &mut world.fixtures,
        &world.competitions,
        &world.competition_slugs,
        world.season_year,
        world.seed,
        not_before,
        constraints,
        &calendar_years,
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
                "name": "Copa Nacional do Brasil",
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

    #[test]
    fn drawn_single_leg_tie_records_penalties() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": [
                { "id": "a", "name": "A", "countryId": "BRA", "reputation": 5000 },
                { "id": "b", "name": "B", "countryId": "BRA", "reputation": 5000 }
            ],
            "athletes": [],
            "competitions": [{
                "id": "bra_copa",
                "name": "Copa",
                "format": "pure_knockout",
                "legs": 1,
                "tier": 1,
                "teamIds": ["a", "b"]
            }]
        });
        let mut world = world_from_pack_value(pack, 4, 2026).unwrap();
        schedule_world_competitions(&mut world);
        let last = world
            .fixtures
            .iter()
            .map(|f| f.day_index)
            .max()
            .unwrap_or(0);
        advance_days(&mut world, last + 1);
        let fixture = world.fixtures.iter().find(|f| f.round == 1).unwrap();
        assert!(fixture.played);
        if fixture.home_goals == fixture.away_goals {
            assert!(fixture.home_pens.is_some());
            assert!(fixture.away_pens.is_some());
            assert_ne!(fixture.home_pens, fixture.away_pens);
        }
    }
}
