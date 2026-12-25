//! Calendar dates for cup draws: a draw lands a few days after the previous phase closes.

use crate::calendar::ScheduleConstraints;
use crate::cup_draw::draw_cup_round_by_id;
use crate::knockout::{opening_bye_clubs, tie_winner};
use crate::world::{Competition, CupDrawSlot, Fixture, WorldState};
use stadion_core::{ClubId, CompetitionId, FixtureId};
use std::collections::{HashMap, HashSet};

fn format_is_knockout(format: &str) -> bool {
    crate::world::format_is_cup(format)
}

pub fn draw_delay_days(comp: &Competition) -> u32 {
    u32::from(comp.cup_draw.draw_delay_days)
}

/// Cup draws stay on weekdays. Saturday and Sunday move to Monday.
fn skip_weekend_draw_day(season_year: u16, day_index: u32) -> u32 {
    let mut day = day_index;
    for _ in 0..2 {
        let weekday = crate::calendar::weekday_of(season_year, day);
        if weekday != 0 && weekday != 6 {
            return day;
        }
        day = day.saturating_add(1);
    }
    day
}

fn already_queued(world: &WorldState, competition_id: CompetitionId, round: u16) -> bool {
    world
        .cup_draws
        .iter()
        .any(|slot| slot.competition_id == competition_id && slot.round == round)
}

/// Place a draw `delay` days after `closed_on`. Delay `0` draws on the current day.
pub fn queue_cup_draw(
    world: &mut WorldState,
    competition_id: CompetitionId,
    round: u16,
    closed_on: u32,
) {
    if already_queued(world, competition_id, round) {
        return;
    }
    let delay = world
        .competitions
        .iter()
        .find(|comp| comp.id == competition_id)
        .map(draw_delay_days)
        .unwrap_or(0);
    let day_index = if delay == 0 {
        world.day_index
    } else {
        skip_weekend_draw_day(world.season_year, closed_on.saturating_add(delay))
    };
    world.cup_draws.push(CupDrawSlot {
        competition_id,
        round,
        day_index,
        done: false,
    });
    if delay == 0 {
        run_due_cup_draws(world);
    } else {
        // The daily stages fit the multi-phase calendar after the knockout stage,
        // so fitting it here for every queued draw would repeat that work.
        prepare_pending_cup_draws_with(world, false);
    }
}

/// Create the pairings of queued draws ahead of their calendar date.
/// The draw stays unfinished, so the ceremony can reveal those pairings later
/// and the fixtures stay hidden until then.
pub fn prepare_pending_cup_draws(world: &mut WorldState) {
    prepare_pending_cup_draws_with(world, true);
}

fn prepare_pending_cup_draws_with(world: &mut WorldState, fit_multiphase: bool) {
    if world.cup_draws.iter().all(|slot| slot.done) {
        return;
    }
    // Rounds that already have fixtures, collected once instead of scanning
    // every fixture for each pending draw.
    let rounds_with_fixtures: HashSet<(u32, u16)> = world
        .fixtures
        .iter()
        .map(|fixture| (fixture.competition_id.raw(), fixture.round))
        .collect();
    let pending: Vec<(CompetitionId, u16, u32)> = world
        .cup_draws
        .iter()
        .filter(|slot| !slot.done)
        .filter(|slot| !rounds_with_fixtures.contains(&(slot.competition_id.raw(), slot.round)))
        .map(|slot| (slot.competition_id, slot.round, slot.day_index))
        .collect();
    if pending.is_empty() {
        return;
    }
    let mut serial = next_fixture_serial(world);
    let mut new_fixtures = Vec::new();
    let mut earliest_by_fixture = HashMap::new();
    for &(competition_id, round, day_index) in &pending {
        let drawn = draw_round_fixtures(world, competition_id, round, &mut serial, &new_fixtures);
        let not_before = day_index.saturating_add(1);
        for fixture in &drawn {
            earliest_by_fixture.insert(fixture.id.raw(), not_before);
        }
        new_fixtures.extend(drawn);
    }
    if new_fixtures.is_empty() {
        return;
    }
    let competitions = world.competitions.clone();
    let league_competitions: HashSet<CompetitionId> = competitions
        .iter()
        .filter(|competition| crate::world::format_is_league(&competition.format))
        .map(|competition| competition.id)
        .collect();
    let league_days: Vec<(u32, u32)> = world
        .fixtures
        .iter()
        .filter(|fixture| league_competitions.contains(&fixture.competition_id))
        .map(|fixture| (fixture.id.raw(), fixture.day_index))
        .collect();
    let calendar_years = crate::definition::cup_calendar_years(world);
    crate::calendar::schedule_drawn_cup_fixtures(
        &mut new_fixtures,
        &mut world.fixtures,
        &competitions,
        &world.competition_slugs,
        world.season_year,
        world.seed,
        &earliest_by_fixture,
        &ScheduleConstraints::default(),
        &calendar_years,
    );
    world.fixtures.extend(new_fixtures);
    // Keep the league calendar that was already planned. Restore a moved league
    // match when doing so does not put either club on the same day as another match.
    let mut position_by_id: HashMap<u32, usize> = HashMap::with_capacity(world.fixtures.len());
    let mut occupancy: HashMap<(u32, ClubId), u32> = HashMap::new();
    for (index, fixture) in world.fixtures.iter().enumerate() {
        position_by_id.entry(fixture.id.raw()).or_insert(index);
        *occupancy
            .entry((fixture.day_index, fixture.home))
            .or_default() += 1;
        if fixture.away != fixture.home {
            *occupancy
                .entry((fixture.day_index, fixture.away))
                .or_default() += 1;
        }
    }
    for (id, day) in league_days {
        let Some(&index) = position_by_id.get(&id) else {
            continue;
        };
        let previous = world.fixtures[index].day_index;
        if previous == day || world.fixtures[index].played {
            continue;
        }
        let home = world.fixtures[index].home;
        let away = world.fixtures[index].away;
        let busy = |club: ClubId| occupancy.get(&(day, club)).copied().unwrap_or(0) > 0;
        let conflict = busy(home) || busy(away);
        if !conflict {
            world.fixtures[index].day_index = day;
            for club in [home, away] {
                if club == away && away == home {
                    continue;
                }
                if let Some(count) = occupancy.get_mut(&(previous, club)) {
                    *count = count.saturating_sub(1);
                }
                *occupancy.entry((day, club)).or_default() += 1;
            }
        }
    }
    crate::continental_calendar::apply_continental_calendar(world);
    if fit_multiphase {
        crate::league_phase::fit_multiphase_calendar(world);
    }
}

/// Fixtures of a draw that has been prepared but not yet revealed.
pub fn fixture_awaits_draw(world: &WorldState, fixture: &Fixture) -> bool {
    world.cup_draws.iter().any(|slot| {
        !slot.done && slot.competition_id == fixture.competition_id && slot.round == fixture.round
    })
}

/// Opening draw of a cup that waits for a calendar date.
pub fn queue_opening_draw(world: &mut WorldState, competition_id: CompetitionId) {
    queue_cup_draw(world, competition_id, 1, world.day_index);
}

fn next_fixture_serial(world: &WorldState) -> u32 {
    world
        .fixtures
        .iter()
        .map(|fixture| fixture.id.raw())
        .max()
        .unwrap_or(0)
        .saturating_add(1)
}

fn competition_fixtures(world: &WorldState, competition_id: CompetitionId) -> Vec<&Fixture> {
    world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == competition_id)
        .collect()
}

pub(crate) fn entrants_for_round(
    world: &WorldState,
    competition_id: CompetitionId,
    round: u16,
) -> Vec<ClubId> {
    let Some(comp) = world
        .competitions
        .iter()
        .find(|comp| comp.id == competition_id)
    else {
        return Vec::new();
    };
    if round <= 1 {
        return comp.club_ids.clone();
    }
    let previous = round.saturating_sub(1);
    let cup = competition_fixtures(world, competition_id);
    let round_fixtures: Vec<&Fixture> = cup
        .iter()
        .copied()
        .filter(|fixture| fixture.round == previous)
        .collect();
    if round_fixtures.is_empty() || round_fixtures.iter().any(|fixture| !fixture.played) {
        return Vec::new();
    }
    let legs = comp.knockout_legs_for(previous, round_fixtures.len());
    let mut winners = Vec::new();
    let mut seen = HashSet::new();
    let mut ties: Vec<(ClubId, ClubId)> = Vec::new();
    for fixture in &round_fixtures {
        let pair = if legs <= 1 || fixture.home.raw() < fixture.away.raw() {
            (fixture.home, fixture.away)
        } else {
            (fixture.away, fixture.home)
        };
        if legs <= 1 || !ties.contains(&pair) {
            ties.push(pair);
        }
    }
    for (home, away) in ties {
        let indices: Vec<usize> = round_fixtures
            .iter()
            .enumerate()
            .filter(|(_, fixture)| {
                (fixture.home == home && fixture.away == away)
                    || (legs > 1 && fixture.home == away && fixture.away == home)
            })
            .map(|(index, _)| index)
            .collect();
        let winner = tie_winner(&round_fixtures, home, away, &indices);
        if seen.insert(winner) {
            winners.push(winner);
        }
    }
    if previous == 1 {
        for club in opening_bye_clubs(comp, &round_fixtures) {
            if seen.insert(club) {
                winners.push(club);
            }
        }
    }
    winners.sort_by_key(|club| club.raw());
    winners
}

fn draw_round_fixtures(
    world: &WorldState,
    competition_id: CompetitionId,
    round: u16,
    serial: &mut u32,
    pending: &[Fixture],
) -> Vec<Fixture> {
    let already =
        |fixture: &Fixture| fixture.competition_id == competition_id && fixture.round == round;
    if world.fixtures.iter().any(already) || pending.iter().any(already) {
        return Vec::new();
    }
    let entrants = entrants_for_round(world, competition_id, round);
    if entrants.len() < 2 {
        return Vec::new();
    }
    let scheduled = draw_cup_round_by_id(world, competition_id, &entrants, round);
    scheduled
        .into_iter()
        .map(|fixture| {
            let id = FixtureId::from_raw(*serial);
            *serial = serial.saturating_add(1);
            Fixture {
                id,
                competition_id: fixture.competition_id,
                round: fixture.round,
                day_index: 0,
                home: fixture.home,
                away: fixture.away,
                played: false,
                home_goals: 0,
                away_goals: 0,
                home_pens: None,
                away_pens: None,
            }
        })
        .collect()
}
/// Live campaigns wait for the desktop ceremony. Reports and tests draw at once.
pub fn maybe_run_due_cup_draws(world: &mut WorldState) {
    if world.live_cup_draws {
        return;
    }
    run_due_cup_draws(world);
}

/// Materialize every cup draw whose calendar date has arrived.
pub fn complete_due_cup_draws(world: &mut WorldState) {
    run_due_cup_draws(world);
}

/// Complete due draws in the background, leaving draws that include `club_slug` for the ceremony.
pub fn complete_background_cup_draws(world: &mut WorldState, club_slug: Option<&str>) {
    let Some(club) = club_slug.and_then(|slug| {
        world
            .club_slugs
            .iter()
            .position(|item| item == slug)
            .map(|index| ClubId::from_raw(index as u32))
    }) else {
        run_due_cup_draws(world);
        return;
    };
    run_due_cup_draws_except(world, Some(club));
}

/// Draw every cup whose calendar date has arrived.
pub fn run_due_cup_draws(world: &mut WorldState) {
    run_due_cup_draws_except(world, None);
}

fn run_due_cup_draws_except(world: &mut WorldState, keep_club: Option<ClubId>) {
    let due: Vec<(CompetitionId, u16, u32)> = world
        .cup_draws
        .iter()
        .filter(|slot| !slot.done && slot.day_index <= world.day_index)
        .filter(|slot| {
            keep_club.map_or(true, |club| {
                let entrants = entrants_for_round(world, slot.competition_id, slot.round);
                if !entrants.is_empty() {
                    return !entrants.contains(&club);
                }
                !world.competitions.iter().any(|competition| {
                    competition.id == slot.competition_id && competition.club_ids.contains(&club)
                })
            })
        })
        .map(|slot| (slot.competition_id, slot.round, slot.day_index))
        .collect();
    let mut serial = next_fixture_serial(world);
    let mut new_fixtures = Vec::new();
    let mut earliest_by_fixture = HashMap::new();
    for &(competition_id, round, day_index) in &due {
        let drawn = draw_round_fixtures(world, competition_id, round, &mut serial, &new_fixtures);
        let not_before = day_index.saturating_add(1).max(world.day_index);
        for fixture in &drawn {
            earliest_by_fixture.insert(fixture.id.raw(), not_before);
        }
        new_fixtures.extend(drawn);
        if let Some(slot) = world
            .cup_draws
            .iter_mut()
            .find(|slot| slot.competition_id == competition_id && slot.round == round && !slot.done)
        {
            slot.done = true;
        }
    }
    if new_fixtures.is_empty() {
        crate::continental_calendar::apply_continental_calendar(world);
        return;
    }
    let competitions = world.competitions.clone();
    let calendar_years = crate::definition::cup_calendar_years(world);
    crate::calendar::schedule_drawn_cup_fixtures(
        &mut new_fixtures,
        &mut world.fixtures,
        &competitions,
        &world.competition_slugs,
        world.season_year,
        world.seed,
        &earliest_by_fixture,
        &ScheduleConstraints::default(),
        &calendar_years,
    );
    world.fixtures.extend(new_fixtures);
    crate::continental_calendar::apply_continental_calendar(world);
    crate::league_phase::fit_multiphase_calendar(world);
}

pub fn competition_uses_calendar_draws(comp: &Competition) -> bool {
    format_is_knockout(&comp.format) && draw_delay_days(comp) > 0
}
