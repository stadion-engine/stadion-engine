//! Calendar dates for cup draws: a draw lands a few days after the previous phase closes.

use crate::calendar::ScheduleConstraints;
use crate::cup_draw::draw_cup_round_by_id;
use crate::knockout::{opening_bye_clubs, tie_winner};
use crate::world::{Competition, CupDrawSlot, Fixture, WorldState};
use stadion_core::{ClubId, CompetitionId, FixtureId};
use std::collections::HashSet;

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
    }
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

fn materialize_round(
    world: &mut WorldState,
    competition_id: CompetitionId,
    round: u16,
    draw_day: u32,
) {
    if world
        .fixtures
        .iter()
        .any(|fixture| fixture.competition_id == competition_id && fixture.round == round)
    {
        return;
    }
    let entrants = entrants_for_round(world, competition_id, round);
    if entrants.len() < 2 {
        return;
    }
    let scheduled = draw_cup_round_by_id(world, competition_id, &entrants, round);
    if scheduled.is_empty() {
        return;
    }
    let mut serial = next_fixture_serial(world);
    let mut new_fixtures: Vec<Fixture> = scheduled
        .into_iter()
        .map(|fixture| {
            let id = FixtureId::from_raw(serial);
            serial = serial.saturating_add(1);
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
        .collect();
    let not_before = draw_day.saturating_add(1).max(world.day_index);
    let competitions = world.competitions.clone();
    crate::calendar::schedule_new_cup_fixtures_with_slugs(
        &mut new_fixtures,
        &mut world.fixtures,
        &competitions,
        &world.competition_slugs,
        world.season_year,
        world.seed,
        not_before,
        &ScheduleConstraints::default(),
    );
    world.fixtures.extend(new_fixtures);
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

/// Draw every cup whose calendar date has arrived.
pub fn run_due_cup_draws(world: &mut WorldState) {
    let due: Vec<(CompetitionId, u16, u32)> = world
        .cup_draws
        .iter()
        .filter(|slot| !slot.done && slot.day_index <= world.day_index)
        .map(|slot| (slot.competition_id, slot.round, slot.day_index))
        .collect();
    for (competition_id, round, day_index) in due {
        materialize_round(world, competition_id, round, day_index);
        if let Some(slot) = world
            .cup_draws
            .iter_mut()
            .find(|slot| slot.competition_id == competition_id && slot.round == round && !slot.done)
        {
            slot.done = true;
        }
    }
}

pub fn competition_uses_calendar_draws(comp: &Competition) -> bool {
    format_is_knockout(&comp.format) && draw_delay_days(comp) > 0
}
