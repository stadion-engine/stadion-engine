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
use stadion_core::{AthleteId, ClubId, CompetitionId, Rng};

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

/// Athlete positions grouped by club, in the order athletes appear in the world.
struct DayIndex {
    athletes_by_club: Vec<Vec<usize>>,
    division_by_club: Vec<Option<u8>>,
}

impl DayIndex {
    fn build(world: &WorldState) -> Self {
        let mut size = world.clubs.len();
        for athlete in &world.athletes {
            size = size.max(athlete.club_id.index() + 1);
        }
        for comp in &world.competitions {
            for club in &comp.club_ids {
                size = size.max(club.index() + 1);
            }
        }
        let mut athletes_by_club = vec![Vec::new(); size];
        for (index, athlete) in world.athletes.iter().enumerate() {
            athletes_by_club[athlete.club_id.index()].push(index);
        }

        let mut division_by_club = vec![None; size];
        for comp in &world.competitions {
            if !crate::world::format_is_league(&comp.format) {
                continue;
            }
            if comp.tier == 0 {
                continue;
            }
            for club in &comp.club_ids {
                if let Some(slot) = division_by_club.get_mut(club.index()) {
                    *slot = Some(slot.map_or(comp.tier, |tier: u8| tier.min(comp.tier)));
                }
            }
        }
        Self {
            athletes_by_club,
            division_by_club,
        }
    }

    fn squad(&self, club: ClubId) -> &[usize] {
        self.athletes_by_club
            .get(club.index())
            .map(Vec::as_slice)
            .unwrap_or(&[])
    }

    fn division(&self, club: ClubId) -> Option<u8> {
        self.division_by_club.get(club.index()).copied().flatten()
    }
}

fn club_lineup(world: &WorldState, club: ClubId, index: &DayIndex) -> Vec<LineupPlayer> {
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

    let mut squad: Vec<_> = index
        .squad(club)
        .iter()
        .map(|&position| &world.athletes[position])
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

fn match_other_weight(index: &DayIndex, home: ClubId, away: ClubId) -> f64 {
    other_match_weight(index.division(home), index.division(away))
}

fn strength_for(
    world: &WorldState,
    club: ClubId,
    other_weight: f64,
    index: &DayIndex,
) -> TeamStrength {
    let base = compute_team_strength_weighted(&club_lineup(world, club, index), 0.0, other_weight);
    let club_row = world.clubs.get(club.index());
    let tactics = club_row.map(|c| c.tactics).unwrap_or_default();
    let with_tactics = apply_tactics_to_strength(base, tactics, 0.0);
    let reputation = club_row.map(|c| c.reputation).unwrap_or(5000);
    let division = index.division(club).unwrap_or(3);
    apply_club_context_weighted(with_tactics, reputation, division, other_weight)
}

fn params_for(other_weight: f64) -> Level1Params {
    let mut params = Level1Params::default();
    params.home_advantage = dampen_toward_neutral(params.home_advantage, other_weight);
    params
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

fn simulate_due_fixture(
    world: &WorldState,
    idx: usize,
    day: u32,
    index: &DayIndex,
) -> PendingResult {
    let f = &world.fixtures[idx];
    let other_weight = match_other_weight(index, f.home, f.away);
    let (home_s, away_s) = if uses_quick_simulation(world, f.home, f.away) {
        (quick_strength(world, f.home), quick_strength(world, f.away))
    } else {
        (
            strength_for(world, f.home, other_weight, index),
            strength_for(world, f.away, other_weight, index),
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

fn apply_pending(world: &mut WorldState, mut pending: Vec<PendingResult>, index: &DayIndex) -> u32 {
    use crate::progression::{apply_match_fatigue, recover_between_matchdays};

    // Deterministic apply order regardless of parallel scheduling.
    pending.sort_by_key(|p| world.fixtures[p.fixture_index].id.raw());
    let mut matches_played = 0_u32;
    let mut played_clubs = std::collections::HashSet::new();
    let parent_leagues = parent_league_ids(world);
    let mut standing_positions: std::collections::HashMap<CompetitionId, usize> =
        std::collections::HashMap::new();
    for (position, (id, _)) in world.standings.iter().enumerate() {
        standing_positions.entry(*id).or_insert(position);
    }
    for p in pending {
        {
            let f = &mut world.fixtures[p.fixture_index];
            f.played = true;
            f.home_goals = p.result.home_goals;
            f.away_goals = p.result.away_goals;
        }
        if let Some(&position) = standing_positions.get(&p.competition_id) {
            apply_result(
                &mut world.standings[position].1,
                p.home,
                p.away,
                p.result.home_goals,
                p.result.away_goals,
            );
        }
        // Group and later league phases keep their own tables. The parent league
        // also accumulates those results so its annual table can be consulted.
        if let Some(&parent_id) = parent_leagues.get(&p.competition_id) {
            if let Some(&position) = standing_positions.get(&parent_id) {
                apply_result(
                    &mut world.standings[position].1,
                    p.home,
                    p.away,
                    p.result.home_goals,
                    p.result.away_goals,
                );
            }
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
        squad_indices.extend(index.squad(p.home).iter().copied());
        if p.away != p.home {
            squad_indices.extend(index.squad(p.away).iter().copied());
        }
        squad_indices.sort_unstable();
        for index in squad_indices {
            apply_match_fatigue(&mut world.athletes[index], true, &mut rng);
        }
        matches_played = matches_played.saturating_add(1);
    }
    decide_knockout_penalties(world, index);
    for athlete in &mut world.athletes {
        if !played_clubs.contains(&athlete.club_id) {
            recover_between_matchdays(athlete);
        }
    }
    matches_played
}

/// Parent league that also accumulates the results of each group or later league phase.
fn parent_league_ids(
    world: &WorldState,
) -> std::collections::HashMap<CompetitionId, CompetitionId> {
    let mut slug_positions: std::collections::HashMap<&str, usize> =
        std::collections::HashMap::new();
    for (position, slug) in world.competition_slugs.iter().enumerate() {
        slug_positions.entry(slug.as_str()).or_insert(position);
    }
    let mut league_parents = std::collections::HashSet::new();
    for parent in &world.competitions {
        if crate::world::format_is_league(&parent.format)
            && !parent.pyramid_id.starts_with("continental:")
        {
            league_parents.insert(parent.id);
        }
    }
    let mut parents = std::collections::HashMap::new();
    let mut seen = std::collections::HashSet::new();
    for comp in &world.competitions {
        // The original lookup used the first competition with this id.
        if !seen.insert(comp.id) {
            continue;
        }
        if comp.parent_slug.is_empty() || crate::world::format_is_cup(&comp.format) {
            continue;
        }
        let Some(&position) = slug_positions.get(comp.parent_slug.as_str()) else {
            continue;
        };
        let parent_id = CompetitionId::from_raw(position as u32);
        if league_parents.contains(&parent_id) {
            parents.insert(comp.id, parent_id);
        }
    }
    parents
}

fn pair_key(fixture: &crate::world::Fixture) -> (u32, u16, u32, u32) {
    (
        fixture.competition_id.raw(),
        fixture.round,
        fixture.home.raw().min(fixture.away.raw()),
        fixture.home.raw().max(fixture.away.raw()),
    )
}

/// Decide shoot-outs for played knockout fixtures. Competitions and the legs of
/// each tie are indexed once, so each candidate is checked without scanning the
/// fixture list again.
fn decide_knockout_penalties(world: &mut WorldState, index: &DayIndex) {
    let eligible = |fixture: &crate::world::Fixture| {
        fixture.played && fixture.home_pens.is_none() && fixture.day_index <= world.day_index
    };
    let competitions = crate::daily_cache::competition_positions(world);
    let penalty_competition = |competition_id: CompetitionId| {
        competitions
            .get(&competition_id)
            .and_then(|&position| world.competitions.get(position))
            .is_some_and(|comp| {
                crate::world::format_is_cup(&comp.format) && comp.cup_draw.penalties_on_draw
            })
    };
    let indices: Vec<usize> = world
        .fixtures
        .iter()
        .enumerate()
        .filter(|(_, fixture)| eligible(fixture) && penalty_competition(fixture.competition_id))
        .map(|(fixture_index, _)| fixture_index)
        .collect();
    if indices.is_empty() {
        return;
    }

    let touched: std::collections::HashSet<(u32, u16, u32, u32)> = indices
        .iter()
        .map(|&fixture_index| pair_key(&world.fixtures[fixture_index]))
        .collect();
    let mut pairs: std::collections::HashMap<(u32, u16, u32, u32), Vec<usize>> =
        std::collections::HashMap::new();
    for (fixture_index, fixture) in world.fixtures.iter().enumerate() {
        let key = pair_key(fixture);
        if touched.contains(&key) {
            pairs.entry(key).or_default().push(fixture_index);
        }
    }
    for fixture_index in indices {
        let pair = pairs
            .get(&pair_key(&world.fixtures[fixture_index]))
            .cloned()
            .unwrap_or_default();
        maybe_shootout(world, fixture_index, &pair, &competitions, index);
    }
}

fn maybe_shootout(
    world: &mut WorldState,
    index: usize,
    pair: &[usize],
    competitions: &std::collections::HashMap<CompetitionId, usize>,
    day_index: &DayIndex,
) {
    let fixture = world.fixtures[index].clone();
    let Some(comp) = competitions
        .get(&fixture.competition_id)
        .and_then(|&position| world.competitions.get(position))
    else {
        return;
    };
    if !crate::world::format_is_cup(&comp.format) || !comp.cup_draw.penalties_on_draw {
        return;
    }
    let pair = pair.to_vec();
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

    let other_weight = match_other_weight(day_index, fixture.home, fixture.away);
    let home_s = strength_for(world, fixture.home, other_weight, day_index);
    let away_s = strength_for(world, fixture.away, other_weight, day_index);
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
    // Correct unplayed super cups before today's matches are simulated.
    crate::next_season::refresh_super_cups_after_carried(world);
    let day = world.day_index;
    let awaiting_draw: std::collections::HashSet<(u32, u16)> = world
        .cup_draws
        .iter()
        .filter(|slot| !slot.done)
        .map(|slot| (slot.competition_id.raw(), slot.round))
        .collect();
    // Fixtures are grouped by day, so only those scheduled up to today are visited.
    let due: Vec<usize> = crate::fixture_index::with_fixture_index(world, |index| {
        index
            .unplayed_through(world, day)
            .into_iter()
            .filter(|&i| {
                let f = &world.fixtures[i];
                !awaiting_draw.contains(&(f.competition_id.raw(), f.round))
            })
            .collect()
    });

    let index = DayIndex::build(world);
    // Each fixture only reads the world and seeds its own generator from its id,
    // so fixtures of different nations can be simulated together. Results are
    // applied afterwards in fixture-id order.
    // Small days stay sequential because scheduling parallel work costs more
    // than simulating a handful of fixtures.
    let use_parallel = parallel && due.len() >= 256;
    let pending: Vec<PendingResult> = if use_parallel {
        due.into_par_iter()
            .map(|idx| simulate_due_fixture(world, idx, day, &index))
            .collect()
    } else {
        due.into_iter()
            .map(|idx| simulate_due_fixture(world, idx, day, &index))
            .collect()
    };

    let played = apply_pending(world, pending, &index);
    world.day_index = world.day_index.saturating_add(1);
    // After the day rolls forward, generate the next knockout round when the
    // previous one just completed (national cups and other pure cups).
    run_daily_stages(world);
    (played, use_parallel)
}

fn run_daily_stages(world: &mut WorldState) {
    use crate::daily_cache::{run_if_changed, Stage};
    crate::carried::keep_carried_dates(world);
    let defined_dates = crate::definition::snapshot_defined_dates(world);
    crate::preliminary::maybe_advance_preliminaries(world);
    crate::na_feeders::maybe_advance(world);
    run_if_changed(
        world,
        Stage::LeaguePhases,
        crate::league_phase::maybe_advance_league_phases,
    );
    crate::na_feeders::maybe_advance(world);
    run_if_changed(
        world,
        Stage::Knockouts,
        crate::knockout::maybe_advance_knockouts,
    );
    let draw_due = !world.live_cup_draws
        && world
            .cup_draws
            .iter()
            .any(|slot| !slot.done && slot.day_index <= world.day_index);
    if draw_due {
        crate::cup_schedule::maybe_run_due_cup_draws(world);
    }
    crate::world_competitions::maybe_advance_intercontinental(world);
    crate::continental_calendar::apply_continental_calendar(world);
    crate::world_competitions::apply_world_calendar(world);
    crate::continental_calendar::place_new_rounds_defined_ahead(world, &defined_dates);
    crate::daily_cache::run_phase_calendar_if_changed(
        world,
        crate::league_phase::fit_multiphase_calendar,
    );
    run_if_changed(
        world,
        Stage::Honours,
        crate::history::record_decided_honours,
    );
    crate::world_competitions::record_continental_ranking(world);
    crate::world_competitions::keep_active_club_world_cup(world);
    crate::carried::keep_carried_dates(world);
    if !world.carried_competitions.is_empty() {
        crate::carried::finish_carried_competitions(world);
    }
    crate::definition::restore_defined_dates(world, &defined_dates);
    crate::coefficients::snapshot_due_rollovers(world);
    crate::definition::define_due_editions(world);
    crate::next_season::refresh_super_cups_after_carried(world);
    crate::definition::restore_defined_dates(world, &defined_dates);
}

/// Advance `n` days. Fixtures of the same day can be simulated in parallel with rayon.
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

    fn many_nation_pack() -> serde_json::Value {
        let countries: Vec<String> = (0..40).map(|index| format!("N{index:02}")).collect();
        let mut teams = Vec::new();
        let mut competitions = Vec::new();
        for country in &countries {
            let ids: Vec<String> = (0..16)
                .map(|index| format!("{}-{index}", country.to_lowercase()))
                .collect();
            for (index, id) in ids.iter().enumerate() {
                teams.push(json!({
                    "id": id,
                    "name": format!("{country} {index}"),
                    "reputation": 6000 - index * 50,
                    "balance": 1,
                    "countryId": country
                }));
            }
            competitions.push(json!({
                "id": format!("{}_league", country.to_lowercase()),
                "format": "league_round_robin",
                "legs": 1,
                "tier": 1,
                "teamIds": ids
            }));
        }
        json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": teams,
            "athletes": [],
            "competitions": competitions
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
        let mut a = world_from_pack_value(many_nation_pack(), 99, 2026).unwrap();
        schedule_world_competitions(&mut a);
        for fixture in &mut a.fixtures {
            fixture.day_index = 0;
        }
        let mut b = a.clone();
        let busy_day = a
            .fixtures
            .iter()
            .map(|fixture| fixture.day_index)
            .max_by_key(|day| {
                a.fixtures
                    .iter()
                    .filter(|fixture| fixture.day_index == *day)
                    .count()
            })
            .expect("a day with fixtures");
        let scheduled = a
            .fixtures
            .iter()
            .filter(|fixture| fixture.day_index == busy_day)
            .count();
        assert!(scheduled >= 256, "busy day has {scheduled} fixtures");
        advance_days_with_parallelism(&mut a, busy_day, false);
        advance_days_with_parallelism(&mut b, busy_day, false);
        let seq = advance_days_with_parallelism(&mut a, 1, false);
        let par = advance_days_with_parallelism(&mut b, 1, true);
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
        let index = DayIndex::build(&world);
        let other_weight = match_other_weight(&index, strong, weak);
        assert_eq!(other_weight, 1.0);
        let strong_s = strength_for(&world, strong, other_weight, &index);
        let weak_s = strength_for(&world, weak, other_weight, &index);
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
