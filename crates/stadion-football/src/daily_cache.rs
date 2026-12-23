//! Remember the state each daily post-processing step last saw, so days that
//! did not change the relevant data can skip that step.

use crate::world::{Competition, Fixture, WorldState};
use stadion_core::CompetitionId;
use std::cell::RefCell;

/// The fixture fields compared by the daily stages, stored without copying the
/// rest of each fixture.
type FixtureKey = (
    u32,
    u32,
    u16,
    u32,
    u32,
    u32,
    bool,
    u32,
    u32,
    Option<u32>,
    Option<u32>,
);

fn fixture_key(fixture: &Fixture, ignore_dates: bool) -> FixtureKey {
    (
        fixture.id.raw(),
        fixture.competition_id.raw(),
        fixture.round,
        if ignore_dates { 0 } else { fixture.day_index },
        fixture.home.raw(),
        fixture.away.raw(),
        fixture.played,
        fixture.home_goals,
        fixture.away_goals,
        fixture.home_pens,
        fixture.away_pens,
    )
}

#[derive(Clone, PartialEq)]
struct Snapshot {
    season_year: u16,
    seed: u32,
    live_cup_draws: bool,
    fixtures: Vec<FixtureKey>,
    competitions: Vec<Competition>,
    competition_slugs: Vec<String>,
    nation_slugs: Vec<String>,
    draws: Vec<crate::world::CupDrawSlot>,
    standings: Vec<(CompetitionId, Vec<crate::world::StandingRow>)>,
    honours: Vec<crate::world::HonourRecord>,
    playable: Vec<u32>,
    clubs: Vec<(u32, u32)>,
}

fn matches_snapshot(
    seen: &Snapshot,
    world: &WorldState,
    with_standings: bool,
    ignore_dates: bool,
) -> bool {
    if seen.season_year != world.season_year
        || seen.seed != world.seed
        || seen.live_cup_draws != world.live_cup_draws
        || seen.fixtures.len() != world.fixtures.len()
        || seen.competitions != world.competitions
        || seen.competition_slugs != world.competition_slugs
        || seen.nation_slugs != world.nation_slugs
        || seen.draws != world.cup_draws
        || seen.playable.len() != world.playable_nation_ids.len()
        || seen
            .playable
            .iter()
            .zip(&world.playable_nation_ids)
            .any(|(left, right)| *left != right.raw())
    {
        return false;
    }
    let fixtures_equal = seen
        .fixtures
        .iter()
        .zip(&world.fixtures)
        .all(|(left, right)| *left == fixture_key(right, ignore_dates));
    if !fixtures_equal {
        return false;
    }
    if with_standings
        && (seen.standings != world.standings
            || seen.honours != world.honours
            || seen.clubs.len() != world.clubs.len()
            || seen
                .clubs
                .iter()
                .zip(&world.clubs)
                .any(|(left, club)| *left != (club.id.raw(), club.nation_id.raw())))
    {
        return false;
    }
    true
}

fn snapshot(world: &WorldState, with_standings: bool, ignore_dates: bool) -> Snapshot {
    let fixtures = world
        .fixtures
        .iter()
        .map(|fixture| fixture_key(fixture, ignore_dates))
        .collect();
    Snapshot {
        season_year: world.season_year,
        seed: world.seed,
        live_cup_draws: world.live_cup_draws,
        fixtures,
        competitions: world.competitions.clone(),
        competition_slugs: world.competition_slugs.clone(),
        nation_slugs: world.nation_slugs.clone(),
        draws: world.cup_draws.clone(),
        standings: if with_standings {
            world.standings.clone()
        } else {
            Vec::new()
        },
        honours: if with_standings {
            world.honours.clone()
        } else {
            Vec::new()
        },
        playable: world
            .playable_nation_ids
            .iter()
            .map(|nation| nation.raw())
            .collect(),
        clubs: if with_standings {
            world
                .clubs
                .iter()
                .map(|club| (club.id.raw(), club.nation_id.raw()))
                .collect()
        } else {
            Vec::new()
        },
    }
}

#[derive(Default)]
struct Seen {
    calendar: Option<Snapshot>,
    knockouts: Option<Snapshot>,
    league_phases: Option<Snapshot>,
    honours: Option<Snapshot>,
}

thread_local! {
    static SEEN: RefCell<Seen> = RefCell::new(Seen::default());
}

#[derive(Clone, Copy)]
pub enum Stage {
    Calendar,
    Knockouts,
    LeaguePhases,
    Honours,
}

fn slot(seen: &mut Seen, stage: Stage) -> &mut Option<Snapshot> {
    match stage {
        Stage::Calendar => &mut seen.calendar,
        Stage::Knockouts => &mut seen.knockouts,
        Stage::LeaguePhases => &mut seen.league_phases,
        Stage::Honours => &mut seen.honours,
    }
}

/// Run `step` unless the world is unchanged since the previous run of this stage.
///
/// The stored state is the input of the previous run. When that run changed the
/// world, the next input differs and the step runs again, so a step that keeps
/// changing the same input is never skipped.
pub fn run_if_changed(world: &mut WorldState, stage: Stage, step: impl FnOnce(&mut WorldState)) {
    let with_standings = matches!(stage, Stage::Honours | Stage::LeaguePhases);
    let ignore_dates = !matches!(stage, Stage::Calendar);
    let unchanged = SEEN.with(|seen| {
        slot(&mut seen.borrow_mut(), stage)
            .as_ref()
            .is_some_and(|previous| matches_snapshot(previous, world, with_standings, ignore_dates))
    });
    if unchanged {
        return;
    }
    let before = snapshot(world, with_standings, ignore_dates);
    SEEN.with(|seen| {
        *slot(&mut seen.borrow_mut(), stage) = Some(before);
    });
    step(world);
}

#[derive(Clone, PartialEq)]
struct PhaseCalendarState {
    season_year: u16,
    fixtures: Vec<(u32, u32, u16, u32, u32, u32)>,
    competitions: Vec<Competition>,
    competition_slugs: Vec<String>,
    nation_slugs: Vec<String>,
    draws: Vec<(u32, u16, u32, bool)>,
}

/// Compare the stored state with the current world without building another copy.
fn phase_calendar_matches(previous: &PhaseCalendarState, world: &WorldState) -> bool {
    previous.season_year == world.season_year
        && previous.fixtures.len() == world.fixtures.len()
        && previous
            .fixtures
            .iter()
            .zip(&world.fixtures)
            .all(|(left, fixture)| {
                *left
                    == (
                        fixture.id.raw(),
                        fixture.competition_id.raw(),
                        fixture.round,
                        fixture.day_index,
                        fixture.home.raw(),
                        fixture.away.raw(),
                    )
            })
        && previous.competitions == world.competitions
        && previous.competition_slugs == world.competition_slugs
        && previous.nation_slugs == world.nation_slugs
        && previous.draws.len() == world.cup_draws.len()
        && previous
            .draws
            .iter()
            .zip(&world.cup_draws)
            .all(|(left, slot)| {
                *left
                    == (
                        slot.competition_id.raw(),
                        slot.round,
                        slot.day_index,
                        slot.done,
                    )
            })
}

fn phase_calendar_state(world: &WorldState) -> PhaseCalendarState {
    PhaseCalendarState {
        season_year: world.season_year,
        fixtures: world
            .fixtures
            .iter()
            .map(|fixture| {
                (
                    fixture.id.raw(),
                    fixture.competition_id.raw(),
                    fixture.round,
                    fixture.day_index,
                    fixture.home.raw(),
                    fixture.away.raw(),
                )
            })
            .collect(),
        competitions: world.competitions.clone(),
        competition_slugs: world.competition_slugs.clone(),
        nation_slugs: world.nation_slugs.clone(),
        draws: world
            .cup_draws
            .iter()
            .map(|slot| {
                (
                    slot.competition_id.raw(),
                    slot.round,
                    slot.day_index,
                    slot.done,
                )
            })
            .collect(),
    }
}

thread_local! {
    static PHASE_CALENDAR_OUTPUT: RefCell<Option<PhaseCalendarState>> = const { RefCell::new(None) };
}

/// Fit the multi-phase calendar unless its inputs are the same as after the previous fit.
///
/// The stored state is the result of the previous fit. Match results do not move
/// these dates, so days that only record results can skip the fit.
pub fn run_phase_calendar_if_changed(world: &mut WorldState, step: impl FnOnce(&mut WorldState)) {
    let unchanged = PHASE_CALENDAR_OUTPUT.with(|seen| {
        seen.borrow()
            .as_ref()
            .is_some_and(|previous| phase_calendar_matches(previous, world))
    });
    if unchanged {
        return;
    }
    step(world);
    let after = phase_calendar_state(world);
    PHASE_CALENDAR_OUTPUT.with(|seen| {
        *seen.borrow_mut() = Some(after);
    });
}

pub fn competition_positions(
    world: &WorldState,
) -> std::collections::HashMap<CompetitionId, usize> {
    let mut positions = std::collections::HashMap::with_capacity(world.competitions.len());
    for (index, competition) in world.competitions.iter().enumerate() {
        positions.entry(competition.id).or_insert(index);
    }
    positions
}
