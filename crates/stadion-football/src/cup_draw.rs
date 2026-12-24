//! Knockout draws: shuffle, regional and divisional constraints, opposite divisions.

use crate::world::{Competition, CupDrawRules, WorldState};
use stadion_core::{generate_knockout_round, ClubId, CompetitionId, Rng, ScheduledFixture};
use std::collections::hash_map::RandomState;
use std::collections::{BTreeMap, HashMap};
use std::hash::{BuildHasher, Hasher};
use std::time::{SystemTime, UNIX_EPOCH};

#[derive(Clone, Debug)]
struct Entrant {
    id: ClubId,
    region: String,
    division: Option<u8>,
}

/// Opening or later knockout round, honouring the competition draw rules.
pub fn draw_cup_round(
    world: &WorldState,
    comp: &Competition,
    clubs: &[ClubId],
    round: u16,
) -> Vec<ScheduledFixture> {
    let legs = comp.knockout_legs_for(round, clubs.len());
    let seed = draw_seed(world, comp, round);
    draw_cup_round_with_seed(world, comp, clubs, legs, round, seed)
}

pub fn draw_cup_round_by_id(
    world: &WorldState,
    competition_id: CompetitionId,
    clubs: &[ClubId],
    round: u16,
) -> Vec<ScheduledFixture> {
    let Some(comp) = world
        .competitions
        .iter()
        .find(|row| row.id == competition_id)
    else {
        return generate_knockout_round(competition_id, clubs, 1, round);
    };
    draw_cup_round(world, comp, clubs, round)
}

pub fn draw_cup_round_with_seed(
    world: &WorldState,
    comp: &Competition,
    clubs: &[ClubId],
    legs: u8,
    round: u16,
    seed: u32,
) -> Vec<ScheduledFixture> {
    if clubs.len() < 2 {
        return Vec::new();
    }
    let pairs = if asian_round_is_zonal(world, comp, round, clubs.len()) {
        asian_zonal_pairs(world, clubs, &comp.cup_draw, seed)
    } else {
        pair_clubs(world, clubs, &comp.cup_draw, seed)
    };
    fixtures_from_pairs(comp.id, &pairs, legs, round)
}

fn competition_slug<'a>(world: &'a WorldState, comp: &Competition) -> &'a str {
    world
        .competition_slugs
        .get(comp.id.index())
        .map(String::as_str)
        .unwrap_or("")
}

fn asian_parent_slug<'a>(world: &'a WorldState, comp: &'a Competition) -> Option<&'a str> {
    let slug = if comp.parent_slug.is_empty() {
        competition_slug(world, comp)
    } else {
        comp.parent_slug.as_str()
    };
    matches!(
        slug,
        "as_continental_cup" | "as_club_cup" | "as_continental_trophy"
    )
    .then_some(slug)
}

fn asian_round_is_zonal(world: &WorldState, comp: &Competition, round: u16, field: usize) -> bool {
    let Some(parent) = asian_parent_slug(world, comp) else {
        return false;
    };
    match parent {
        "as_continental_cup" => round == 1,
        "as_club_cup" | "as_continental_trophy" => field > 2,
        _ => false,
    }
}

fn club_zone(world: &WorldState, club: ClubId) -> &'static str {
    let code = world
        .clubs
        .get(club.index())
        .and_then(|item| world.nation_slugs.get(item.nation_id.index()))
        .map(String::as_str)
        .unwrap_or("");
    crate::coefficients::zone_of(code)
}

fn asian_zonal_pairs(
    world: &WorldState,
    clubs: &[ClubId],
    rules: &CupDrawRules,
    seed: u32,
) -> Vec<(ClubId, ClubId)> {
    let mut west = Vec::new();
    let mut east = Vec::new();
    for &club in clubs {
        if club_zone(world, club) == "west" {
            west.push(club);
        } else {
            east.push(club);
        }
    }
    let mut pairs = pair_clubs(world, &west, rules, seed);
    pairs.extend(pair_clubs(
        world,
        &east,
        rules,
        seed.wrapping_add(0x9E37_79B9),
    ));
    pairs
}

fn draw_seed(world: &WorldState, comp: &Competition, round: u16) -> u32 {
    let seeded = world.seed
        ^ comp.id.raw().wrapping_mul(0x9E37_79B9)
        ^ u32::from(round).wrapping_mul(0x85EB);
    if !comp.cup_draw.shuffle || !world.live_cup_draws {
        return seeded;
    }
    entropy_seed()
}

fn entropy_seed() -> u32 {
    let mut hasher = RandomState::new().build_hasher();
    let nanos = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|elapsed| elapsed.as_nanos())
        .unwrap_or(0);
    hasher.write_u128(nanos);
    hasher.finish() as u32
}

fn pair_clubs(
    world: &WorldState,
    clubs: &[ClubId],
    rules: &CupDrawRules,
    seed: u32,
) -> Vec<(ClubId, ClubId)> {
    let divisions = club_divisions(world);
    let mut entrants: Vec<Entrant> = clubs
        .iter()
        .copied()
        .map(|id| Entrant {
            id,
            region: world
                .clubs
                .get(id.index())
                .map(|club| club.region_id.clone())
                .unwrap_or_default(),
            division: divisions.get(&id).copied(),
        })
        .collect();

    let mut rng = Rng::new(seed);
    shuffle(&mut entrants, &mut rng);

    let field = entrants.len() as u16;
    let restrict_region =
        rules.avoid_same_region_until_teams > 0 && field >= rules.avoid_same_region_until_teams;
    let restrict_division =
        rules.avoid_same_division_until_teams > 0 && field >= rules.avoid_same_division_until_teams;

    if entrants.len() % 2 == 1 {
        // After the shuffle the last club sits out this round.
        entrants.pop();
    }

    let known: Vec<u8> = entrants.iter().filter_map(|row| row.division).collect();
    let min_div = known.iter().copied().min().unwrap_or(1);
    let max_div = known.iter().copied().max().unwrap_or(1);

    if rules.opposite_divisions
        && entrants.iter().all(|row| row.division.is_some())
        && min_div != max_div
    {
        return pair_cascading_pots(entrants, restrict_region, field, &mut rng);
    }

    // Stable sort keeps the shuffled order inside each division.
    entrants.sort_by(|a, b| {
        a.division
            .unwrap_or(u8::MAX)
            .cmp(&b.division.unwrap_or(u8::MAX))
    });

    let mut pairs = Vec::new();
    while entrants.len() >= 2 {
        let home_side = entrants.remove(0);
        let mut best_score = i32::MIN;
        let mut tied = Vec::new();
        for (index, candidate) in entrants.iter().enumerate() {
            let score = pair_score(
                &home_side,
                candidate,
                restrict_region,
                restrict_division,
                rules.opposite_divisions,
                min_div,
                max_div,
            );
            if score > best_score {
                best_score = score;
                tied.clear();
                tied.push(index);
            } else if score == best_score {
                tied.push(index);
            }
        }
        let pick = (rng.next_f64() * tied.len() as f64).floor() as usize;
        let best_idx = tied[pick.min(tied.len().saturating_sub(1))];
        let away_side = entrants.remove(best_idx);
        pairs.push(assign_home(home_side, away_side, field >= 32));
    }
    pairs
}

/// Pair the strongest remaining pot with the weakest. Leftovers meet the next pot.
fn pair_cascading_pots(
    entrants: Vec<Entrant>,
    restrict_region: bool,
    field: u16,
    rng: &mut Rng,
) -> Vec<(ClubId, ClubId)> {
    let mut pots: BTreeMap<u8, Vec<Entrant>> = BTreeMap::new();
    for entrant in entrants {
        pots.entry(entrant.division.unwrap_or(u8::MAX))
            .or_default()
            .push(entrant);
    }
    let keys: Vec<u8> = pots.keys().copied().collect();
    let mut pairs = Vec::new();
    let mut low = 0_usize;
    let mut high = keys.len().saturating_sub(1);
    while low < high {
        let strong = keys[low];
        let weak = keys[high];
        let mut strong_pot = pots.remove(&strong).unwrap_or_default();
        let mut weak_pot = pots.remove(&weak).unwrap_or_default();
        pair_between(
            &mut strong_pot,
            &mut weak_pot,
            restrict_region,
            field,
            rng,
            &mut pairs,
        );
        if strong_pot.is_empty() {
            low += 1;
        } else {
            pots.insert(strong, strong_pot);
        }
        if weak_pot.is_empty() {
            high = high.saturating_sub(1);
        } else {
            pots.insert(weak, weak_pot);
        }
    }
    if low == high {
        if let Some(key) = keys.get(low).copied() {
            let mut leftover = pots.remove(&key).unwrap_or_default();
            pair_within(&mut leftover, restrict_region, field, rng, &mut pairs);
        }
    }
    pairs
}

fn pair_between(
    strong_pot: &mut Vec<Entrant>,
    weak_pot: &mut Vec<Entrant>,
    restrict_region: bool,
    field: u16,
    rng: &mut Rng,
    pairs: &mut Vec<(ClubId, ClubId)>,
) {
    while !strong_pot.is_empty() && !weak_pot.is_empty() {
        let home_side = weak_pot.remove(0);
        let best_idx = pick_opponent(&home_side, strong_pot, restrict_region, false, rng);
        let away_side = strong_pot.remove(best_idx);
        pairs.push(assign_home(home_side, away_side, field >= 32));
    }
}

fn pair_within(
    pot: &mut Vec<Entrant>,
    restrict_region: bool,
    field: u16,
    rng: &mut Rng,
    pairs: &mut Vec<(ClubId, ClubId)>,
) {
    while pot.len() >= 2 {
        let home_side = pot.remove(0);
        let best_idx = pick_opponent(&home_side, pot, restrict_region, false, rng);
        let away_side = pot.remove(best_idx);
        pairs.push(assign_home(home_side, away_side, field >= 32));
    }
}

fn pick_opponent(
    club: &Entrant,
    pool: &[Entrant],
    restrict_region: bool,
    restrict_division: bool,
    rng: &mut Rng,
) -> usize {
    let mut best_score = i32::MIN;
    let mut tied = Vec::new();
    for (index, candidate) in pool.iter().enumerate() {
        let score = pair_score(
            club,
            candidate,
            restrict_region,
            restrict_division,
            false,
            1,
            1,
        );
        if score > best_score {
            best_score = score;
            tied.clear();
            tied.push(index);
        } else if score == best_score {
            tied.push(index);
        }
    }
    let pick = (rng.next_f64() * tied.len() as f64).floor() as usize;
    tied[pick.min(tied.len().saturating_sub(1))]
}

fn pair_score(
    a: &Entrant,
    b: &Entrant,
    restrict_region: bool,
    restrict_division: bool,
    opposite_divisions: bool,
    min_div: u8,
    max_div: u8,
) -> i32 {
    let mut score = 0;
    let same_region = !a.region.is_empty() && a.region == b.region;
    let same_division = a.division.is_some() && a.division == b.division;
    if restrict_region && same_region {
        score -= 1_000;
    }
    if restrict_division && same_division {
        score -= 1_000;
    }
    if opposite_divisions {
        if let (Some(da), Some(db)) = (a.division, b.division) {
            let opposite = min_div.saturating_add(max_div).saturating_sub(da);
            if db == opposite {
                score += 100;
            } else {
                score += i32::from(da.abs_diff(db)) * 5;
            }
        }
    }
    score
}

fn assign_home(a: Entrant, b: Entrant, lower_division_hosts: bool) -> (ClubId, ClubId) {
    if lower_division_hosts {
        match (a.division, b.division) {
            (Some(da), Some(db)) if da > db => (a.id, b.id),
            (Some(da), Some(db)) if db > da => (b.id, a.id),
            _ => (a.id, b.id),
        }
    } else {
        (a.id, b.id)
    }
}

fn shuffle(entrants: &mut [Entrant], rng: &mut Rng) {
    for i in (1..entrants.len()).rev() {
        let j = (rng.next_f64() * (i as f64 + 1.0)).floor() as usize;
        entrants.swap(i, j.min(i));
    }
}

pub(crate) fn club_divisions(world: &WorldState) -> HashMap<ClubId, u8> {
    let mut map = HashMap::new();
    for comp in &world.competitions {
        if !crate::world::format_is_league(&comp.format) {
            continue;
        }
        if comp.tier == 0 {
            continue;
        }
        for &club in &comp.club_ids {
            map.entry(club)
                .and_modify(|tier: &mut u8| *tier = (*tier).min(comp.tier))
                .or_insert(comp.tier);
        }
    }
    map
}

fn fixtures_from_pairs(
    competition_id: CompetitionId,
    pairs: &[(ClubId, ClubId)],
    legs: u8,
    round: u16,
) -> Vec<ScheduledFixture> {
    let legs = legs.max(1);
    let mut fixtures = Vec::new();
    let mut serial = 0_u32;
    for &(home, away) in pairs {
        serial = serial.saturating_add(1);
        fixtures.push(ScheduledFixture {
            id: stadion_core::FixtureId::from_raw(serial),
            competition_id,
            round,
            home,
            away,
        });
    }
    if legs >= 2 {
        for &(home, away) in pairs {
            serial = serial.saturating_add(1);
            fixtures.push(ScheduledFixture {
                id: stadion_core::FixtureId::from_raw(serial),
                competition_id,
                round,
                home: away,
                away: home,
            });
        }
    }
    fixtures
}

/// Penalty shoot-out. Always produces a winner.
pub fn simulate_penalties(
    home: crate::match_engine::TeamStrength,
    away: crate::match_engine::TeamStrength,
    rng: &mut Rng,
) -> (u32, u32) {
    let p_home = (0.75 + 0.04 * (home.atk - away.def)).clamp(0.55, 0.90);
    let p_away = (0.75 + 0.04 * (away.atk - home.def)).clamp(0.55, 0.90);
    let mut home_pens = 0_u32;
    let mut away_pens = 0_u32;
    for _ in 0..5 {
        if rng.next_f64() < p_home {
            home_pens = home_pens.saturating_add(1);
        }
        if rng.next_f64() < p_away {
            away_pens = away_pens.saturating_add(1);
        }
    }
    while home_pens == away_pens {
        if rng.next_f64() < p_home {
            home_pens = home_pens.saturating_add(1);
        }
        if rng.next_f64() < p_away {
            away_pens = away_pens.saturating_add(1);
        }
    }
    (home_pens, away_pens)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::pack::{schedule_world_competitions, world_from_pack_value};
    use serde_json::json;

    fn cup_world() -> WorldState {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": [
                { "id": "a1", "name": "A1", "countryId": "BRA", "regionId": "BRA-SP", "reputation": 7000 },
                { "id": "a2", "name": "A2", "countryId": "BRA", "regionId": "BRA-SP", "reputation": 6900 },
                { "id": "b1", "name": "B1", "countryId": "BRA", "regionId": "BRA-RJ", "reputation": 6800 },
                { "id": "b2", "name": "B2", "countryId": "BRA", "regionId": "BRA-RJ", "reputation": 6700 },
                { "id": "c1", "name": "C1", "countryId": "BRA", "regionId": "BRA-MG", "reputation": 5000 },
                { "id": "c2", "name": "C2", "countryId": "BRA", "regionId": "BRA-MG", "reputation": 4900 },
                { "id": "d1", "name": "D1", "countryId": "BRA", "regionId": "BRA-RS", "reputation": 4800 },
                { "id": "d2", "name": "D2", "countryId": "BRA", "regionId": "BRA-RS", "reputation": 4700 }
            ],
            "athletes": [],
            "competitions": [
                {
                    "id": "bra_serie_a",
                    "name": "Série A",
                    "format": "league_round_robin",
                    "legs": 2,
                    "tier": 1,
                    "teamIds": ["a1", "a2", "b1", "b2"]
                },
                {
                    "id": "bra_serie_b",
                    "name": "Série B",
                    "format": "league_round_robin",
                    "legs": 2,
                    "tier": 2,
                    "teamIds": ["c1", "c2", "d1", "d2"]
                },
                {
                    "id": "bra_copa",
                    "name": "Copa",
                    "format": "pure_knockout",
                    "legs": 1,
                    "tier": 1,
                    "teamIds": ["a1", "a2", "b1", "b2", "c1", "c2", "d1", "d2"],
                    "cupDraw": {
                        "shuffle": true,
                        "avoidSameRegionUntilTeams": 8,
                        "avoidSameDivisionUntilTeams": 8,
                        "oppositeDivisions": true,
                        "penaltiesOnDraw": true
                    }
                }
            ]
        });
        world_from_pack_value(pack, 3, 2026).unwrap()
    }

    #[test]
    fn seeded_draw_keeps_regions_and_divisions_apart() {
        let world = cup_world();
        let cup = world
            .competitions
            .iter()
            .find(|comp| world.competition_slugs.get(comp.id.index()) == Some(&"bra_copa".into()))
            .unwrap();
        let fixtures = draw_cup_round_with_seed(&world, cup, &cup.club_ids, 1, 1, 11);
        assert_eq!(fixtures.len(), 4);
        for fixture in &fixtures {
            let home = world.clubs.get(fixture.home.index()).unwrap();
            let away = world.clubs.get(fixture.away.index()).unwrap();
            assert_ne!(home.region_id, away.region_id);
            let home_div = if cup_is_top(&world, fixture.home) {
                1
            } else {
                2
            };
            let away_div = if cup_is_top(&world, fixture.away) {
                1
            } else {
                2
            };
            assert_ne!(home_div, away_div);
        }
    }

    fn opening_pairs(world: &WorldState, seed: u32) -> Vec<(u32, u32)> {
        let cup = world
            .competitions
            .iter()
            .find(|comp| world.competition_slugs.get(comp.id.index()) == Some(&"bra_copa".into()))
            .unwrap();
        let mut pairs: Vec<(u32, u32)> =
            draw_cup_round_with_seed(world, cup, &cup.club_ids, 1, 1, seed)
                .into_iter()
                .map(|fixture| {
                    let home = fixture.home.raw();
                    let away = fixture.away.raw();
                    if home < away {
                        (home, away)
                    } else {
                        (away, home)
                    }
                })
                .collect();
        pairs.sort_unstable();
        pairs
    }

    #[test]
    fn different_seeds_change_the_opening_draw() {
        let world = cup_world();
        let first = opening_pairs(&world, 11);
        let changed = (12..40).any(|seed| opening_pairs(&world, seed) != first);
        assert!(changed, "cup draw stayed identical across seeds");
        assert_eq!(opening_pairs(&world, 11), first);
    }

    fn cup_is_top(world: &WorldState, club: ClubId) -> bool {
        world.competitions.iter().any(|comp| {
            crate::world::format_is_league(&comp.format)
                && comp.tier == 1
                && comp.club_ids.contains(&club)
        })
    }

    #[test]
    fn two_legged_opening_emits_return_fixtures() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": [
                { "id": "a", "name": "A", "countryId": "BRA" },
                { "id": "b", "name": "B", "countryId": "BRA" },
                { "id": "c", "name": "C", "countryId": "BRA" },
                { "id": "d", "name": "D", "countryId": "BRA" }
            ],
            "athletes": [],
            "competitions": [{
                "id": "bra_copa",
                "name": "Copa",
                "format": "pure_knockout",
                "legs": 2,
                "tier": 1,
                "teamIds": ["a", "b", "c", "d"],
                "calendar": {
                    "phases": [{
                        "name": "Knockout",
                        "order": 1,
                        "format": "knockout",
                        "knockoutRounds": [
                            { "round": "semi", "teams": 4, "twoLegged": true },
                            { "round": "final", "teams": 2, "twoLegged": false }
                        ]
                    }]
                }
            }]
        });
        let mut world = world_from_pack_value(pack, 1, 2026).unwrap();
        schedule_world_competitions(&mut world);
        assert_eq!(world.fixtures.len(), 4, "two semis, home and away");
        assert!(world.fixtures.iter().all(|fixture| fixture.round == 1));
    }

    #[test]
    fn lower_division_hosts_first_leg_through_round_of_32() {
        let mut teams = Vec::new();
        let mut top = Vec::new();
        let mut lower = Vec::new();
        for i in 0..16 {
            let top_id = format!("t{i}");
            let low_id = format!("b{i}");
            teams.push(json!({
                "id": top_id,
                "name": top_id,
                "countryId": "BRA",
                "regionId": format!("BRA-{i:02}")
            }));
            teams.push(json!({
                "id": low_id,
                "name": low_id,
                "countryId": "BRA",
                "regionId": format!("BRA-{:02}", i + 16)
            }));
            top.push(format!("t{i}"));
            lower.push(format!("b{i}"));
        }
        let mut cup_ids = top.clone();
        cup_ids.extend(lower.clone());
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": teams,
            "athletes": [],
            "competitions": [
                {
                    "id": "bra_serie_a",
                    "name": "Série A",
                    "format": "league_round_robin",
                    "legs": 2,
                    "tier": 1,
                    "teamIds": top
                },
                {
                    "id": "bra_serie_b",
                    "name": "Série B",
                    "format": "league_round_robin",
                    "legs": 2,
                    "tier": 2,
                    "teamIds": lower
                },
                {
                    "id": "bra_copa",
                    "name": "Copa",
                    "format": "pure_knockout",
                    "legs": 2,
                    "tier": 1,
                    "teamIds": cup_ids
                }
            ]
        });
        let world = world_from_pack_value(pack, 5, 2026).unwrap();
        let cup = world
            .competitions
            .iter()
            .find(|comp| world.competition_slugs.get(comp.id.index()) == Some(&"bra_copa".into()))
            .unwrap();
        let fixtures = draw_cup_round_with_seed(&world, cup, &cup.club_ids, 2, 1, 21);
        let first_legs: Vec<_> = fixtures.iter().take(16).collect();
        assert_eq!(first_legs.len(), 16);
        assert_eq!(fixtures.len(), 32);
        for fixture in first_legs {
            let home_top = cup_is_top(&world, fixture.home);
            let away_top = cup_is_top(&world, fixture.away);
            assert_ne!(home_top, away_top);
            assert!(!home_top, "lower division hosts the first leg");
        }
    }

    #[test]
    fn leftover_clubs_from_the_weakest_pot_face_the_next_pot() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": [
                { "id": "a1", "name": "A1", "countryId": "BRA", "regionId": "BRA-01" },
                { "id": "a2", "name": "A2", "countryId": "BRA", "regionId": "BRA-02" },
                { "id": "b1", "name": "B1", "countryId": "BRA", "regionId": "BRA-03" },
                { "id": "b2", "name": "B2", "countryId": "BRA", "regionId": "BRA-04" },
                { "id": "c1", "name": "C1", "countryId": "BRA", "regionId": "BRA-05" },
                { "id": "c2", "name": "C2", "countryId": "BRA", "regionId": "BRA-06" },
                { "id": "c3", "name": "C3", "countryId": "BRA", "regionId": "BRA-07" },
                { "id": "c4", "name": "C4", "countryId": "BRA", "regionId": "BRA-08" }
            ],
            "athletes": [],
            "competitions": [
                {
                    "id": "bra_serie_a",
                    "name": "Série A",
                    "format": "league_round_robin",
                    "legs": 2,
                    "tier": 1,
                    "teamIds": ["a1", "a2"]
                },
                {
                    "id": "bra_serie_b",
                    "name": "Série B",
                    "format": "league_round_robin",
                    "legs": 2,
                    "tier": 2,
                    "teamIds": ["b1", "b2"]
                },
                {
                    "id": "bra_serie_c",
                    "name": "Série C",
                    "format": "league_round_robin",
                    "legs": 2,
                    "tier": 3,
                    "teamIds": ["c1", "c2", "c3", "c4"]
                },
                {
                    "id": "bra_copa",
                    "name": "Copa",
                    "format": "pure_knockout",
                    "legs": 1,
                    "tier": 1,
                    "teamIds": ["a1", "a2", "b1", "b2", "c1", "c2", "c3", "c4"],
                    "cupDraw": {
                        "shuffle": true,
                        "avoidSameRegionUntilTeams": 32,
                        "avoidSameDivisionUntilTeams": 32,
                        "oppositeDivisions": true,
                        "penaltiesOnDraw": true
                    }
                }
            ]
        });
        let world = world_from_pack_value(pack, 7, 2026).unwrap();
        let cup = world
            .competitions
            .iter()
            .find(|comp| world.competition_slugs.get(comp.id.index()) == Some(&"bra_copa".into()))
            .unwrap();
        let fixtures = draw_cup_round_with_seed(&world, cup, &cup.club_ids, 1, 1, 17);
        let divisions = club_divisions(&world);
        let mut pot1_vs_pot3 = 0;
        let mut pot2_vs_pot3 = 0;
        for fixture in &fixtures {
            let mut pair = [
                divisions.get(&fixture.home).copied().unwrap(),
                divisions.get(&fixture.away).copied().unwrap(),
            ];
            pair.sort_unstable();
            match pair {
                [1, 3] => pot1_vs_pot3 += 1,
                [2, 3] => pot2_vs_pot3 += 1,
                other => panic!("unexpected pot pairing {other:?}"),
            }
        }
        assert_eq!(pot1_vs_pot3, 2);
        assert_eq!(pot2_vs_pot3, 2);
    }

    #[test]
    fn penalties_always_produce_a_winner() {
        let mut rng = Rng::new(9);
        let (home, away) = simulate_penalties(
            crate::match_engine::TeamStrength { atk: 1.0, def: 1.0 },
            crate::match_engine::TeamStrength { atk: 1.0, def: 1.0 },
            &mut rng,
        );
        assert_ne!(home, away);
    }
}
