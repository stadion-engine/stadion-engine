//! Runtime advance of multi-phase leagues (group stage → knockout, league → playoffs).
//!
//! Only the opening phase is scheduled up front. Later phases are emitted once the
//! previous one has been played, from the real qualifiers.

use crate::calendar::ScheduleConstraints;
use crate::cup_draw::draw_cup_round;
use crate::knockout::tie_winner;
use crate::world::{Competition, CompetitionPhase, Fixture, StandingRow, WorldState};
use stadion_core::{generate_round_robin, ClubId, CompetitionId, FixtureId, Rng, ScheduledFixture};

pub struct PhaseChild {
    pub slug: String,
    pub competition: Competition,
    pub standings: Option<Vec<StandingRow>>,
}

pub struct OpeningPlan {
    pub fixtures: Vec<ScheduledFixture>,
    pub children: Vec<PhaseChild>,
}

fn phase_is_knockout(phase: &CompetitionPhase) -> bool {
    phase.format == "knockout" || phase.format == "single_match"
}

fn knockout_round_legs(
    world: &WorldState,
    parent_slug: &str,
    phase: &CompetitionPhase,
    round: u16,
    fixture_count: usize,
) -> u8 {
    let slug = format!("{parent_slug}__PHASE__{}", phase.name);
    if let Some(index) = world
        .competition_slugs
        .iter()
        .position(|entry| entry == &slug)
    {
        if let Some(comp) = world
            .competitions
            .iter()
            .find(|comp| comp.id.raw() == index as u32)
        {
            let field = if fixture_count <= 2 { 2 } else { 32 };
            return comp.knockout_legs_for(round, field);
        }
    }
    if let Some(&legs) = phase.round_legs.get(round.saturating_sub(1) as usize) {
        return legs.max(1);
    }
    if phase.two_legged {
        2
    } else {
        1
    }
}

fn knockout_round_winners(round: &[&Fixture], legs: u8) -> Vec<ClubId> {
    if legs <= 1 {
        return round
            .iter()
            .enumerate()
            .map(|(index, fixture)| tie_winner(round, fixture.home, fixture.away, &[index]))
            .collect();
    }
    let mut ties: std::collections::HashMap<(u32, u32), (ClubId, ClubId, Vec<usize>)> =
        std::collections::HashMap::new();
    for (index, fixture) in round.iter().enumerate() {
        let a = fixture.home.raw().min(fixture.away.raw());
        let b = fixture.home.raw().max(fixture.away.raw());
        let entry = ties
            .entry((a, b))
            .or_insert((fixture.home, fixture.away, Vec::new()));
        entry.2.push(index);
    }
    ties.into_values()
        .map(|(home, away, indices)| tie_winner(round, home, away, &indices))
        .collect()
}

fn phase_is_groups(phase: &CompetitionPhase) -> bool {
    phase.format == "groups"
}

fn sorted_phases(comp: &Competition) -> Vec<CompetitionPhase> {
    let mut phases = comp.phases.clone();
    phases.sort_by_key(|phase| phase.order);
    phases
}

fn empty_table(clubs: &[ClubId]) -> Vec<StandingRow> {
    clubs
        .iter()
        .map(|&club_id| StandingRow {
            club_id,
            played: 0,
            won: 0,
            drawn: 0,
            lost: 0,
            goals_for: 0,
            goals_against: 0,
            points: 0,
        })
        .collect()
}

fn shuffle_clubs(clubs: &mut [ClubId], seed: u32) {
    let mut rng = Rng::new(seed);
    for i in (1..clubs.len()).rev() {
        let j = (rng.next_f64() * (i as f64 + 1.0)).floor() as usize;
        clubs.swap(i, j.min(i));
    }
}

fn snake_groups(clubs: &[ClubId], group_count: usize) -> Vec<Vec<ClubId>> {
    let mut groups = vec![Vec::new(); group_count.max(1)];
    for (index, club) in clubs.iter().enumerate() {
        let pass = index / group_count.max(1);
        let offset = index % group_count.max(1);
        let group = if pass % 2 == 0 {
            offset
        } else {
            group_count - 1 - offset
        };
        groups[group].push(*club);
    }
    groups
}

fn child_shell(
    id: CompetitionId,
    parent: &Competition,
    parent_slug: &str,
    name: String,
    format: &str,
    clubs: Vec<ClubId>,
    legs: u8,
) -> Competition {
    Competition {
        id,
        nation_id: parent.nation_id,
        tier: parent.tier,
        legs,
        club_ids: clubs,
        name,
        format: format.into(),
        phases: Vec::new(),
        parent_slug: parent_slug.into(),
        promotion_slots: 0,
        relegation_slots: 0,
        pyramid_id: parent.pyramid_id.clone(),
        start_month: parent.start_month,
        end_month: parent.end_month,
        preferred_weekday: parent.preferred_weekday,
        weekday_spread: parent.weekday_spread,
        max_matches_per_week: parent.max_matches_per_week,
        cup_draw: parent.cup_draw.clone(),
        round_legs: parent.round_legs.clone(),
        start_day: parent.start_day,
        start_weekday: parent.start_weekday,
        start_after: parent.start_after.clone(),
        start_offset_days: parent.start_offset_days,
        end_week_last: parent.end_week_last,
        end_weekday: parent.end_weekday,
        end_offset_days: parent.end_offset_days,
        round_months: parent.round_months.clone(),
        monday_matches: parent.monday_matches,
        sunday_lead_min: parent.sunday_lead_min,
        sunday_lead_max: parent.sunday_lead_max,
        friday_overflow_max: parent.friday_overflow_max,
        last_round_same_day: parent.last_round_same_day,
    }
}

/// Fixtures (and any group rows) that open a multi-phase competition.
pub fn schedule_opening_phase(
    world: &WorldState,
    parent: &Competition,
    parent_slug: &str,
    next_id: &mut u32,
    seed: u32,
) -> OpeningPlan {
    let phases = sorted_phases(parent);
    let Some(first) = phases.first() else {
        return OpeningPlan {
            fixtures: Vec::new(),
            children: Vec::new(),
        };
    };
    let legs = if parent.legs == 0 { 2 } else { parent.legs };

    if phase_is_groups(first) {
        let mut clubs = parent.club_ids.clone();
        shuffle_clubs(&mut clubs, seed ^ parent.id.raw().wrapping_mul(0x9E37));
        let group_count = first.group_count.max(1) as usize;
        let groups = snake_groups(&clubs, group_count);
        let mut fixtures = Vec::new();
        let mut children = Vec::new();
        for (index, group) in groups.into_iter().enumerate() {
            if group.len() < 2 {
                continue;
            }
            let id = CompetitionId::from_raw(*next_id);
            *next_id = next_id.saturating_add(1);
            let slug = format!("{parent_slug}__PHASE__{}__GROUP__{}", first.name, index + 1);
            let scheduled = generate_round_robin(id, &group, legs.max(1));
            fixtures.extend(scheduled);
            let standings = empty_table(&group);
            children.push(PhaseChild {
                slug,
                competition: child_shell(
                    id,
                    parent,
                    parent_slug,
                    format!("{} · Group {}", parent.name, index + 1),
                    "league_round_robin",
                    group,
                    legs,
                ),
                standings: Some(standings),
            });
        }
        return OpeningPlan { fixtures, children };
    }

    if phase_is_knockout(first) {
        let id = CompetitionId::from_raw(*next_id);
        *next_id = next_id.saturating_add(1);
        let legs = if first.two_legged { 2 } else { 1 };
        let slug = format!("{parent_slug}__PHASE__{}", first.name);
        let mut child = child_shell(
            id,
            parent,
            parent_slug,
            format!("{} · {}", parent.name, first.name),
            "knockout",
            parent.club_ids.clone(),
            legs,
        );
        if !first.round_legs.is_empty() {
            child.round_legs = first.round_legs.clone();
        }
        let fixtures = if crate::cup_schedule::competition_uses_calendar_draws(&child) {
            Vec::new()
        } else {
            draw_cup_round(world, &child, &parent.club_ids, 1)
        };
        return OpeningPlan {
            fixtures,
            children: vec![PhaseChild {
                slug,
                competition: child,
                standings: None,
            }],
        };
    }

    OpeningPlan {
        fixtures: generate_round_robin(parent.id, &parent.club_ids, legs),
        children: Vec::new(),
    }
}

fn slug_of(world: &WorldState, id: CompetitionId) -> &str {
    world
        .competition_slugs
        .get(id.index())
        .map(String::as_str)
        .unwrap_or("")
}

fn phase_started(
    world: &WorldState,
    parent_id: CompetitionId,
    parent_slug: &str,
    phase: &CompetitionPhase,
    first_round_robin: bool,
) -> bool {
    if !fixtures_of_phase(world, parent_id, parent_slug, phase, first_round_robin).is_empty() {
        return true;
    }
    let prefix = format!("{parent_slug}__PHASE__{}", phase.name);
    let group_prefix = format!("{prefix}__GROUP__");
    world
        .competition_slugs
        .iter()
        .any(|slug| slug == &prefix || slug.starts_with(&group_prefix))
        || world.cup_draws.iter().any(|slot| {
            let slug = slug_of(world, slot.competition_id);
            slug == prefix || slug.starts_with(&group_prefix)
        })
}

fn fixtures_of_phase<'a>(
    world: &'a WorldState,
    parent_id: CompetitionId,
    parent_slug: &str,
    phase: &CompetitionPhase,
    first_round_robin: bool,
) -> Vec<&'a Fixture> {
    let prefix = format!("{parent_slug}__PHASE__{}", phase.name);
    let group_prefix = format!("{prefix}__GROUP__");
    world
        .fixtures
        .iter()
        .filter(|fixture| {
            let slug = slug_of(world, fixture.competition_id);
            if first_round_robin && fixture.competition_id == parent_id {
                return true;
            }
            slug == prefix || slug.starts_with(&group_prefix)
        })
        .collect()
}

fn sort_rows(rows: &mut [StandingRow]) {
    rows.sort_by(|a, b| {
        b.points.cmp(&a.points).then_with(|| {
            let gd_b = b.goals_for as i32 - b.goals_against as i32;
            let gd_a = a.goals_for as i32 - a.goals_against as i32;
            gd_b.cmp(&gd_a)
                .then(b.goals_for.cmp(&a.goals_for))
                .then(a.club_id.raw().cmp(&b.club_id.raw()))
        })
    });
}

fn qualifiers(
    world: &WorldState,
    parent_id: CompetitionId,
    parent_slug: &str,
    phase: &CompetitionPhase,
    first_round_robin: bool,
) -> Vec<ClubId> {
    if phase_is_groups(phase) {
        let prefix = format!("{parent_slug}__PHASE__{}__GROUP__", phase.name);
        let mut groups: Vec<(u32, CompetitionId)> = world
            .competition_slugs
            .iter()
            .enumerate()
            .filter_map(|(index, slug)| {
                let rest = slug.strip_prefix(&prefix)?;
                let n: u32 = rest.parse().ok()?;
                Some((n, CompetitionId::from_raw(index as u32)))
            })
            .collect();
        groups.sort_by_key(|(n, _)| *n);
        let advance = phase.advance_per_group.max(1) as usize;
        let tables: Vec<Vec<StandingRow>> = groups
            .iter()
            .map(|(_, id)| {
                let mut rows = world.standings(*id).unwrap_or(&[]).to_vec();
                sort_rows(&mut rows);
                rows
            })
            .collect();
        let mut out = Vec::new();
        for place in 0..advance {
            let mut at_place: Vec<StandingRow> = tables
                .iter()
                .filter_map(|table| table.get(place).cloned())
                .collect();
            sort_rows(&mut at_place);
            out.extend(at_place.into_iter().map(|row| row.club_id));
        }
        if phase.best_runners_up > 0 {
            let mut extra: Vec<StandingRow> = tables
                .iter()
                .filter_map(|table| table.get(advance).cloned())
                .collect();
            sort_rows(&mut extra);
            out.extend(
                extra
                    .into_iter()
                    .take(phase.best_runners_up as usize)
                    .map(|row| row.club_id),
            );
        }
        return out;
    }

    if phase_is_knockout(phase) {
        let fixtures = fixtures_of_phase(world, parent_id, parent_slug, phase, false);
        let max_round = fixtures.iter().map(|f| f.round).max().unwrap_or(0);
        let round: Vec<_> = fixtures
            .into_iter()
            .filter(|f| f.round == max_round)
            .collect();
        let legs = knockout_round_legs(world, parent_slug, phase, max_round, round.len());
        return knockout_round_winners(&round, legs);
    }

    let mut rows = world.standings(parent_id).unwrap_or(&[]).to_vec();
    if rows.is_empty() && !first_round_robin {
        let prefix = format!("{parent_slug}__PHASE__{}", phase.name);
        if let Some(id) = world
            .competition_slugs
            .iter()
            .position(|slug| slug == &prefix)
        {
            rows = world
                .standings(CompetitionId::from_raw(id as u32))
                .unwrap_or(&[])
                .to_vec();
        }
    }
    sort_rows(&mut rows);
    rows.into_iter().map(|row| row.club_id).collect()
}

fn entrant_limit(current: &CompetitionPhase, next: &CompetitionPhase, available: usize) -> usize {
    let mut count = available;
    if current.teams_qualify > 0 {
        count = count.min(current.teams_qualify as usize);
    }
    if phase_is_groups(next) {
        let slots = next.group_count as usize * next.teams_per_group as usize;
        if slots > 0 {
            count = count.min(slots);
        }
    }
    count
}

fn push_child(
    world: &mut WorldState,
    slug: String,
    mut competition: Competition,
    standings: Option<Vec<StandingRow>>,
) -> CompetitionId {
    let id = CompetitionId::from_raw(world.competitions.len() as u32);
    competition.id = id;
    if let Some(rows) = standings {
        world.standings.push((id, rows));
    }
    world.competition_slugs.push(slug);
    world.competitions.push(competition);
    id
}

fn materialize_fixtures(
    world: &mut WorldState,
    competition_id: CompetitionId,
    scheduled: Vec<ScheduledFixture>,
    round_override: Option<u16>,
) {
    if scheduled.is_empty() {
        return;
    }
    let mut serial = world
        .fixtures
        .iter()
        .map(|fixture| fixture.id.raw())
        .max()
        .unwrap_or(0)
        .saturating_add(1);
    let mut new_fixtures: Vec<Fixture> = scheduled
        .into_iter()
        .map(|fixture| {
            let id = FixtureId::from_raw(serial);
            serial = serial.saturating_add(1);
            Fixture {
                id,
                competition_id,
                round: round_override.unwrap_or(fixture.round),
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
    let competitions = world.competitions.clone();
    crate::calendar::schedule_new_cup_fixtures_with_slugs(
        &mut new_fixtures,
        &mut world.fixtures,
        &competitions,
        &world.competition_slugs,
        world.season_year,
        world.seed,
        world.day_index,
        &ScheduleConstraints::default(),
    );
    world.fixtures.extend(new_fixtures);
}

fn spawn_next_phase(
    world: &mut WorldState,
    parent: &Competition,
    parent_slug: &str,
    next: &CompetitionPhase,
    entrants: Vec<ClubId>,
) {
    if entrants.len() < 2 {
        return;
    }
    let legs = if parent.legs == 0 { 2 } else { parent.legs };
    if phase_is_knockout(next) {
        let ko_legs = if next.two_legged { 2 } else { 1 };
        let mut child = child_shell(
            CompetitionId::from_raw(0),
            parent,
            parent_slug,
            format!("{} · {}", parent.name, next.name),
            "knockout",
            entrants.clone(),
            ko_legs,
        );
        if !next.round_legs.is_empty() {
            child.round_legs = next.round_legs.clone();
        }
        let id = push_child(
            world,
            format!("{parent_slug}__PHASE__{}", next.name),
            child,
            None,
        );
        let child_comp = world
            .competitions
            .iter()
            .find(|comp| comp.id == id)
            .cloned();
        let delayed = child_comp
            .as_ref()
            .is_some_and(crate::cup_schedule::competition_uses_calendar_draws);
        if delayed {
            let closed_on = world
                .fixtures
                .iter()
                .filter(|fixture| fixture.played)
                .map(|fixture| fixture.day_index)
                .max()
                .unwrap_or_else(|| world.day_index.saturating_sub(1));
            crate::cup_schedule::queue_cup_draw(world, id, 1, closed_on);
            return;
        }
        let fixtures = child_comp
            .as_ref()
            .map(|comp| draw_cup_round(world, comp, &entrants, 1))
            .unwrap_or_default();
        materialize_fixtures(world, id, fixtures, None);
        return;
    }
    if phase_is_groups(next) {
        let group_count = next.group_count.max(1) as usize;
        let groups = snake_groups(&entrants, group_count);
        for (index, group) in groups.into_iter().enumerate() {
            if group.len() < 2 {
                continue;
            }
            let id = push_child(
                world,
                format!("{parent_slug}__PHASE__{}__GROUP__{}", next.name, index + 1),
                child_shell(
                    CompetitionId::from_raw(0),
                    parent,
                    parent_slug,
                    format!("{} · Group {}", parent.name, index + 1),
                    "league_round_robin",
                    group.clone(),
                    legs,
                ),
                Some(empty_table(&group)),
            );
            let fixtures = generate_round_robin(id, &group, legs);
            materialize_fixtures(world, id, fixtures, None);
        }
        return;
    }
    let id = push_child(
        world,
        format!("{parent_slug}__PHASE__{}", next.name),
        child_shell(
            CompetitionId::from_raw(0),
            parent,
            parent_slug,
            format!("{} · {}", parent.name, next.name),
            "league_round_robin",
            entrants.clone(),
            legs,
        ),
        Some(empty_table(&entrants)),
    );
    let fixtures = generate_round_robin(id, &entrants, legs);
    materialize_fixtures(world, id, fixtures, None);
}

/// When the current phase of a multi-stage competition is finished, schedule the next one.
pub fn maybe_advance_league_phases(world: &mut WorldState) {
    let parents: Vec<CompetitionId> = world
        .competitions
        .iter()
        .filter(|comp| comp.phases.len() > 1 && comp.parent_slug.is_empty())
        .map(|comp| comp.id)
        .collect();

    for parent_id in parents {
        let Some(parent) = world
            .competitions
            .iter()
            .find(|comp| comp.id == parent_id)
            .cloned()
        else {
            continue;
        };
        let parent_slug = slug_of(world, parent_id).to_string();
        let phases = sorted_phases(&parent);
        if phases.is_empty() {
            continue;
        }

        let mut current = None;
        for (index, phase) in phases.iter().enumerate().rev() {
            let first_rr = index == 0 && !phase_is_groups(phase) && !phase_is_knockout(phase);
            if phase_started(world, parent_id, &parent_slug, phase, first_rr) {
                current = Some(index);
                break;
            }
        }
        let Some(current_index) = current else {
            continue;
        };
        let phase = &phases[current_index];
        let first_rr = current_index == 0 && !phase_is_groups(phase) && !phase_is_knockout(phase);
        let fixtures = fixtures_of_phase(world, parent_id, &parent_slug, phase, first_rr);
        if fixtures.is_empty() || fixtures.iter().any(|fixture| !fixture.played) {
            continue;
        }
        if phase_is_knockout(phase) {
            let max_round = fixtures
                .iter()
                .map(|fixture| fixture.round)
                .max()
                .unwrap_or(0);
            let in_round = fixtures
                .iter()
                .filter(|fixture| fixture.round == max_round)
                .count();
            let legs = knockout_round_legs(world, &parent_slug, phase, max_round, in_round);
            if in_round > legs as usize {
                continue;
            }
        }
        let Some(next) = phases.get(current_index + 1) else {
            continue;
        };
        if phase_started(world, parent_id, &parent_slug, next, false) {
            continue;
        }
        let mut entrants = qualifiers(world, parent_id, &parent_slug, phase, first_rr);
        let limit = entrant_limit(phase, next, entrants.len());
        entrants.truncate(limit);
        spawn_next_phase(world, &parent, &parent_slug, next, entrants);
    }
}
