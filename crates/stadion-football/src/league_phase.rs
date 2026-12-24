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
    matches!(
        phase.format.as_str(),
        "knockout"
            | "single_match"
            | "playoff_range"
            | "merge_knockout"
            | "preliminary_knockout"
            | "seeded_knockout"
    )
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
    matches!(
        phase.format.as_str(),
        "groups" | "split_groups" | "all_groups" | "regional_leagues"
    )
}

/// Keep only enough rounds for each club to play `matches_per_team` matches.
fn limit_matches_per_team(
    fixtures: Vec<ScheduledFixture>,
    matches_per_team: usize,
) -> Vec<ScheduledFixture> {
    if matches_per_team == 0 {
        return fixtures;
    }
    let max_round = fixtures
        .iter()
        .map(|fixture| fixture.round)
        .max()
        .unwrap_or(0);
    if usize::from(max_round) <= matches_per_team {
        return fixtures;
    }
    fixtures
        .into_iter()
        .filter(|fixture| usize::from(fixture.round) <= matches_per_team)
        .collect()
}

fn league_phase_matches(phase: &CompetitionPhase) -> usize {
    if phase.format == "league_phase" || phase.format == "regional_leagues" {
        usize::from(phase.knockout_rounds).max(1)
    } else {
        0
    }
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

fn club_nation(world: &WorldState, club: ClubId) -> usize {
    world
        .clubs
        .get(club.index())
        .map(|club| club.nation_id.index())
        .unwrap_or(usize::MAX)
}

fn club_reputation(world: &WorldState, club: ClubId) -> u16 {
    world
        .clubs
        .get(club.index())
        .map(|club| club.reputation)
        .unwrap_or(0)
}

/// Draw groups from strength pots and keep clubs from the same country apart when possible.
fn potted_groups(
    world: &WorldState,
    clubs: &[ClubId],
    group_count: usize,
    seed: u32,
) -> Vec<Vec<ClubId>> {
    let group_count = group_count.max(1);
    let mut seeded = clubs.to_vec();
    seeded.sort_by(|left, right| {
        club_reputation(world, *right)
            .cmp(&club_reputation(world, *left))
            .then(left.raw().cmp(&right.raw()))
    });
    let capacity = seeded.len().div_ceil(group_count).max(1);
    let mut groups: Vec<Vec<ClubId>> = vec![Vec::new(); group_count];
    let mut rng = Rng::new(seed);

    for pot in seeded.chunks(group_count) {
        let mut pot = pot.to_vec();
        shuffle_clubs(&mut pot, rng.next_f64().to_bits() as u32);
        let mut order: Vec<usize> = (0..group_count).collect();
        shuffle_clubs_indices(&mut order, &mut rng);
        let mut used = vec![false; group_count];
        let mut assignment = vec![None; pot.len()];
        if assign_pot(
            world,
            &pot,
            0,
            &order,
            capacity,
            &mut groups,
            &mut used,
            &mut assignment,
        ) {
            for (club, group) in pot.iter().zip(assignment) {
                if let Some(group) = group {
                    groups[group].push(*club);
                }
            }
            continue;
        }

        for club in pot {
            let nation = club_nation(world, club);
            let best = (0..group_count)
                .filter(|&group| groups[group].len() < capacity)
                .min_by_key(|&group| {
                    let same_country = groups[group]
                        .iter()
                        .filter(|member| club_nation(world, **member) == nation)
                        .count();
                    (same_country, groups[group].len(), group)
                });
            if let Some(group) = best {
                groups[group].push(club);
            }
        }
    }
    groups
}

fn assign_pot(
    world: &WorldState,
    pot: &[ClubId],
    index: usize,
    order: &[usize],
    capacity: usize,
    groups: &mut [Vec<ClubId>],
    used: &mut [bool],
    assignment: &mut [Option<usize>],
) -> bool {
    if index == pot.len() {
        return true;
    }
    let nation = club_nation(world, pot[index]);
    for &group in order {
        if used[group] || groups[group].len() >= capacity {
            continue;
        }
        if groups[group]
            .iter()
            .any(|member| club_nation(world, *member) == nation)
        {
            continue;
        }
        used[group] = true;
        assignment[index] = Some(group);
        groups[group].push(pot[index]);
        if assign_pot(
            world,
            pot,
            index + 1,
            order,
            capacity,
            groups,
            used,
            assignment,
        ) {
            groups[group].pop();
            used[group] = false;
            return true;
        }
        groups[group].pop();
        used[group] = false;
        assignment[index] = None;
    }
    false
}

fn shuffle_clubs_indices(indices: &mut [usize], rng: &mut Rng) {
    for i in (1..indices.len()).rev() {
        let j = (rng.next_f64() * (i as f64 + 1.0)).floor() as usize;
        indices.swap(i, j.min(i));
    }
}

fn club_nation_code(world: &WorldState, club: ClubId) -> &str {
    world
        .clubs
        .get(club.index())
        .and_then(|item| world.nation_slugs.get(item.nation_id.index()))
        .map(String::as_str)
        .unwrap_or("")
}

fn club_asian_zone(world: &WorldState, club: ClubId) -> &'static str {
    crate::coefficients::zone_of(club_nation_code(world, club))
}

/// Groups of an Asian competition, split between the West and East regions.
fn asian_regional_groups(
    world: &WorldState,
    clubs: &[ClubId],
    west_groups: usize,
    east_groups: usize,
) -> Vec<Vec<ClubId>> {
    let regions = asian_regions_unbalanced(world, clubs);
    let west = &regions[0];
    let east = &regions[1];
    let west_target = clubs.len() * west_groups / (west_groups + east_groups).max(1);
    let mut west = west.clone();
    let mut east = east.clone();
    while west.len() > west_target && east.len() < clubs.len() - west_target {
        if let Some(club) = west.pop() {
            east.push(club);
        }
    }
    while east.len() > clubs.len() - west_target && west.len() < west_target {
        if let Some(club) = east.pop() {
            west.push(club);
        }
    }
    let mut groups = snake_groups(&west, west_groups);
    groups.extend(snake_groups(&east, east_groups));
    groups
}

/// Trophy groups: one group of 4 and two groups of 3 in each zone.
fn asian_trophy_groups(world: &WorldState, clubs: &[ClubId]) -> Vec<Vec<ClubId>> {
    let regions = asian_regions_unbalanced(world, clubs);
    let mut groups = snake_groups(&regions[0], 3);
    groups.extend(snake_groups(&regions[1], 3));
    groups
}

fn asian_regions_unbalanced(world: &WorldState, clubs: &[ClubId]) -> Vec<Vec<ClubId>> {
    let mut west = Vec::new();
    let mut east = Vec::new();
    for &club in clubs {
        if club_asian_zone(world, club) == "west" {
            west.push(club);
        } else {
            east.push(club);
        }
    }
    vec![west, east]
}

fn asian_regions(world: &WorldState, clubs: &[ClubId]) -> Vec<Vec<ClubId>> {
    let mut regions = asian_regions_unbalanced(world, clubs);
    // Keep both regional leagues at 12 clubs when qualification is uneven.
    while regions[0].len() > 12 && regions[1].len() < 12 {
        if let Some(club) = regions[0].pop() {
            regions[1].push(club);
        }
    }
    while regions[1].len() > 12 && regions[0].len() < 12 {
        if let Some(club) = regions[1].pop() {
            regions[0].push(club);
        }
    }
    regions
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
    if crate::preliminary::defers_main_phase(world, parent_slug)
        || crate::na_feeders::defers_opening(world, parent_slug)
    {
        if crate::na_feeders::defers_opening(world, parent_slug) {
            return OpeningPlan {
                fixtures: Vec::new(),
                children: Vec::new(),
            };
        }
        return crate::preliminary::opening_plan(world, parent, parent_slug, next_id);
    }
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
        let group_seed = seed ^ parent.id.raw().wrapping_mul(0x9E37);
        shuffle_clubs(&mut clubs, group_seed);
        let group_count = first.group_count.max(1) as usize;
        let groups = if parent.pyramid_id == crate::world_competitions::WORLD_PYRAMID
            && crate::world_competitions::is_world_slug(
                world
                    .competition_slugs
                    .get(parent.id.index())
                    .map(String::as_str)
                    .unwrap_or(""),
            )
        {
            match crate::world_competitions::club_world_cup_groups(world, &clubs, group_seed) {
                Ok(groups) => groups,
                Err(_) => Vec::new(),
            }
        } else if parent.pyramid_id == "continental:SA" {
            potted_groups(world, &clubs, group_count, group_seed)
        } else if parent.pyramid_id == "continental:AS" && first.format == "regional_leagues" {
            asian_regions(world, &clubs)
        } else if parent.pyramid_id == "continental:AS" && group_count == 8 {
            asian_regional_groups(world, &clubs, 4, 4)
        } else if parent.pyramid_id == "continental:AS" && group_count == 6 {
            asian_trophy_groups(world, &clubs)
        } else {
            snake_groups(&clubs, group_count)
        };
        let mut fixtures = Vec::new();
        let mut children = Vec::new();
        for (index, group) in groups.into_iter().enumerate() {
            if group.len() < 2 {
                continue;
            }
            let id = CompetitionId::from_raw(*next_id);
            *next_id = next_id.saturating_add(1);
            let slug = format!("{parent_slug}__PHASE__{}__GROUP__{}", first.name, index + 1);
            let mut scheduled = generate_round_robin(id, &group, legs.max(1));
            if phase_is_groups(first) && first.format == "regional_leagues" {
                scheduled = limit_matches_per_team(scheduled, league_phase_matches(first));
            }
            fixtures.extend(scheduled);
            let standings = empty_table(&group);
            children.push(PhaseChild {
                slug,
                competition: child_shell(
                    id,
                    parent,
                    parent_slug,
                    format!("{} · Grupo {}", parent.name, index + 1),
                    "league_round_robin",
                    group,
                    legs,
                ),
                standings: Some(standings),
            });
        }
        return OpeningPlan { fixtures, children };
    }

    if phase_is_knockout(first) || first.format == "preliminary_knockout" {
        let id = CompetitionId::from_raw(*next_id);
        *next_id = next_id.saturating_add(1);
        let legs = if first.two_legged { 2 } else { 1 };
        let opening_clubs = if first.format == "preliminary_knockout" {
            parent.club_ids.iter().copied().skip(5).collect::<Vec<_>>()
        } else {
            parent.club_ids.clone()
        };
        let slug = format!("{parent_slug}__PHASE__{}", first.name);
        let mut child = child_shell(
            id,
            parent,
            parent_slug,
            format!("{} · {}", parent.name, first.name),
            "knockout",
            opening_clubs.clone(),
            legs,
        );
        if !first.round_legs.is_empty() {
            child.round_legs = first.round_legs.clone();
        }
        let fixtures = if crate::cup_schedule::competition_uses_calendar_draws(&child) {
            Vec::new()
        } else {
            draw_cup_round(world, &child, &opening_clubs, 1)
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

    let mut fixtures = generate_round_robin(parent.id, &parent.club_ids, legs);
    if first.format == "league_phase" {
        fixtures = limit_matches_per_team(fixtures, league_phase_matches(first));
    }
    OpeningPlan {
        fixtures,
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
                if parent_slug == crate::world_competitions::CLUB_WORLD_CUP_ID {
                    crate::world_competitions::sort_club_world_cup_table(world, *id, &mut rows);
                } else {
                    sort_rows(&mut rows);
                }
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
        if parent_slug == "as_continental_trophy" {
            return asian_trophy_qualifiers(world, &groups, &tables, advance);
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

fn child_id_for_phase(
    world: &WorldState,
    parent_slug: &str,
    phase: &CompetitionPhase,
) -> Option<CompetitionId> {
    let slug = format!("{parent_slug}__PHASE__{}", phase.name);
    world
        .competition_slugs
        .iter()
        .position(|item| item == &slug)
        .map(|index| CompetitionId::from_raw(index as u32))
}

fn knockout_phase_winner(
    world: &WorldState,
    parent_slug: &str,
    phase: &CompetitionPhase,
) -> Option<ClubId> {
    let id = child_id_for_phase(world, parent_slug, phase)?;
    let fixtures: Vec<&Fixture> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == id)
        .collect();
    let last_round = fixtures.iter().map(|fixture| fixture.round).max()?;
    let round: Vec<&Fixture> = fixtures
        .iter()
        .copied()
        .filter(|fixture| fixture.round == last_round)
        .collect();
    if round.is_empty() || round.iter().any(|fixture| !fixture.played) {
        return None;
    }
    let legs = knockout_round_legs(world, parent_slug, phase, last_round, round.len());
    knockout_round_winners(&round, legs).into_iter().next()
}

fn previous_knockout_winners(
    world: &WorldState,
    parent_slug: &str,
    phases: &[CompetitionPhase],
    before_order: u16,
) -> Vec<ClubId> {
    let mut winners = Vec::new();
    for phase in phases {
        if phase.order >= before_order || !phase_is_knockout(phase) {
            continue;
        }
        if phase.name == "Final" {
            continue;
        }
        if let Some(winner) = knockout_phase_winner(world, parent_slug, phase) {
            if !winners.contains(&winner) {
                winners.push(winner);
            }
        }
    }
    winners
}

fn table_order(world: &WorldState, parent_id: CompetitionId) -> Vec<ClubId> {
    let mut rows = world.standings(parent_id).unwrap_or(&[]).to_vec();
    sort_rows(&mut rows);
    rows.into_iter().map(|row| row.club_id).collect()
}

fn asian_trophy_qualifiers(
    world: &WorldState,
    groups: &[(u32, CompetitionId)],
    tables: &[Vec<StandingRow>],
    advance: usize,
) -> Vec<ClubId> {
    let mut out = Vec::new();
    for zone_groups in [0..3, 3..6] {
        let mut winners = Vec::new();
        let mut runners = Vec::new();
        for (index, _) in groups.iter().enumerate() {
            let number = groups[index].0 as usize;
            if !zone_groups.contains(&(number.saturating_sub(1))) {
                continue;
            }
            if let Some(row) = tables.get(index).and_then(|table| table.first()).cloned() {
                winners.push(row);
            }
            if let Some(row) = tables
                .get(index)
                .and_then(|table| table.get(advance))
                .cloned()
            {
                runners.push(row);
            }
        }
        sort_rows(&mut winners);
        sort_rows(&mut runners);
        out.extend(winners.into_iter().map(|row| row.club_id));
        if let Some(best) = runners.into_iter().next() {
            out.push(best.club_id);
        }
    }
    let _ = world;
    out
}

fn entrant_limit(current: &CompetitionPhase, next: &CompetitionPhase, available: usize) -> usize {
    let mut count = available;
    if current.teams_qualify > 0 {
        count = count.min(current.teams_qualify as usize);
    }
    if phase_is_groups(next) {
        let slots = if next.group_count == 6 && next.teams_per_group == 4 {
            20
        } else {
            next.group_count as usize * next.teams_per_group as usize
        };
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
    let calendar_years = crate::definition::cup_calendar_years(world);
    crate::calendar::schedule_new_cup_fixtures_with_slugs(
        &mut new_fixtures,
        &mut world.fixtures,
        &competitions,
        &world.competition_slugs,
        world.season_year,
        world.seed,
        world.day_index,
        &ScheduleConstraints::default(),
        &calendar_years,
    );
    world.fixtures.extend(new_fixtures);
}

pub(crate) fn spawn_next_phase(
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
        let groups = if next.format == "split_groups" {
            let size = entrants.len().div_ceil(group_count).max(1);
            entrants.chunks(size).map(|chunk| chunk.to_vec()).collect()
        } else {
            snake_groups(&entrants, group_count)
        };
        let carried = if next.format == "split_groups" {
            world.standings(parent.id).unwrap_or(&[]).to_vec()
        } else {
            Vec::new()
        };
        for (index, group) in groups.into_iter().enumerate() {
            if group.len() < 2 {
                continue;
            }
            let mut standings = empty_table(&group);
            if next.format == "split_groups" {
                for row in &mut standings {
                    if let Some(previous) = carried.iter().find(|item| item.club_id == row.club_id)
                    {
                        *row = previous.clone();
                    }
                }
            }
            let group_name = if next.format == "split_groups" {
                let label = match index {
                    0 => "Grupo do Título",
                    1 if group_count == 2 => "Grupo do Rebaixamento",
                    1 => "Grupo Intermediário",
                    _ => "Grupo do Rebaixamento",
                };
                format!("{} · {label}", parent.name)
            } else {
                format!("{} · Grupo {}", parent.name, index + 1)
            };
            let id = push_child(
                world,
                format!("{parent_slug}__PHASE__{}__GROUP__{}", next.name, index + 1),
                child_shell(
                    CompetitionId::from_raw(0),
                    parent,
                    parent_slug,
                    group_name,
                    "league_round_robin",
                    group.clone(),
                    if next.format == "split_groups" {
                        1
                    } else {
                        legs
                    },
                ),
                Some(standings),
            );
            let mut fixtures = generate_round_robin(
                id,
                &group,
                if next.format == "split_groups" {
                    1
                } else {
                    legs
                },
            );
            if next.format == "regional_leagues" {
                fixtures = limit_matches_per_team(fixtures, league_phase_matches(next));
            }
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
    let mut fixtures = generate_round_robin(id, &entrants, legs);
    if next.format == "league_phase" {
        fixtures = limit_matches_per_team(fixtures, league_phase_matches(next));
    }
    materialize_fixtures(world, id, fixtures, None);
}

/// Open the main phase of a continental competition after its preliminaries.
pub fn open_prepared_phase(world: &mut WorldState, parent_slug: &str) {
    let Some(parent) = world
        .competitions
        .iter()
        .find(|comp| {
            comp.parent_slug.is_empty()
                && world
                    .competition_slugs
                    .get(comp.id.index())
                    .is_some_and(|slug| slug == parent_slug)
        })
        .cloned()
    else {
        return;
    };
    let mut next_id = world.competitions.len() as u32;
    let plan = schedule_opening_phase(world, &parent, parent_slug, &mut next_id, world.seed);
    if parent.phases.iter().any(|phase| {
        phase.order == 1 && (phase.format == "league_phase" || phase.format == "regional_leagues")
    }) {
        let rows: Vec<StandingRow> = parent
            .club_ids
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
            .collect();
        if let Some((_, existing)) = world.standings.iter_mut().find(|(id, _)| *id == parent.id) {
            *existing = rows;
        } else {
            world.standings.push((parent.id, rows));
        }
    }
    for child in plan.children {
        if let Some(rows) = child.standings {
            world.standings.push((child.competition.id, rows));
        }
        world.competition_slugs.push(child.slug);
        world.competitions.push(child.competition);
    }
    let mut by_competition: Vec<(CompetitionId, Vec<ScheduledFixture>)> = Vec::new();
    for fixture in plan.fixtures {
        if let Some((_, fixtures)) = by_competition
            .iter_mut()
            .find(|(id, _)| *id == fixture.competition_id)
        {
            fixtures.push(fixture);
        } else {
            by_competition.push((fixture.competition_id, vec![fixture]));
        }
    }
    for (competition_id, fixtures) in by_competition {
        materialize_fixtures(world, competition_id, fixtures, None);
    }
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
        if crate::na_feeders::handles(&parent_slug) {
            continue;
        }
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
            if phase.format != "playoff_range" && in_round > legs as usize {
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
        match next.format.as_str() {
            "all_clubs" | "all_groups" | "split_groups" => {
                if next.format == "split_groups" {
                    let ordered = if phase_is_groups(phase) {
                        entrants.clone()
                    } else {
                        table_order(world, parent_id)
                    };
                    entrants = if ordered.is_empty() {
                        parent.club_ids.clone()
                    } else {
                        ordered
                    };
                } else {
                    entrants = parent.club_ids.clone();
                }
            }
            "playoff_range" => {
                // Places 9 through 24 of the league phase play the knockout play-off.
                let ordered = table_order(world, parent_id);
                entrants = ordered.into_iter().skip(8).take(16).collect();
                // A short field has nobody in places 9–24. The knockout then starts
                // from the clubs that finished the league phase, so the edition ends.
                if entrants.len() < 2 {
                    if let Some(knockout) = phases.get(current_index + 2) {
                        if knockout.format == "merge_knockout"
                            && !phase_started(world, parent_id, &parent_slug, knockout, false)
                        {
                            let mut merged: Vec<ClubId> =
                                table_order(world, parent_id).into_iter().take(8).collect();
                            if merged.len() < 2 {
                                merged = table_order(world, parent_id);
                            }
                            spawn_next_phase(world, &parent, &parent_slug, knockout, merged);
                        }
                    }
                    continue;
                }
            }
            "seeded_knockout" => {
                let winners = entrants;
                let mut merged: Vec<ClubId> = parent.club_ids.iter().copied().take(5).collect();
                for club in winners {
                    if !merged.contains(&club) {
                        merged.push(club);
                    }
                }
                entrants = merged;
            }
            "merge_knockout" => {
                // The top eight of the league phase join the winners of the play-off.
                let playoff_winners = entrants;
                let mut merged: Vec<ClubId> =
                    table_order(world, parent_id).into_iter().take(8).collect();
                for club in playoff_winners {
                    if !merged.contains(&club) {
                        merged.push(club);
                    }
                }
                entrants = merged;
            }
            _ if next.name == "Final" && next.format == "knockout" => {
                let mut winners =
                    previous_knockout_winners(world, &parent_slug, &phases, next.order);
                if phase_is_knockout(phase) {
                    for club in &entrants {
                        if !winners.contains(club) && winners.len() < 2 {
                            winners.push(*club);
                        }
                    }
                }
                if winners.len() < 2 {
                    for club in table_order(world, parent_id) {
                        if winners.len() >= 2 {
                            break;
                        }
                        if !winners.contains(&club) {
                            winners.push(club);
                        }
                    }
                }
                if next.teams_qualify > 2 {
                    for club in table_order(world, parent_id) {
                        if winners.len() >= usize::from(next.teams_qualify) {
                            break;
                        }
                        if !winners.contains(&club) {
                            winners.push(club);
                        }
                    }
                }
                entrants = winners;
            }
            _ => {
                let limit = entrant_limit(phase, next, entrants.len());
                entrants.truncate(limit);
            }
        }
        spawn_next_phase(world, &parent, &parent_slug, next, entrants);
    }
}

fn round_robin_matchdays(teams: usize, legs: u8) -> u32 {
    if teams < 2 {
        return 1;
    }
    let rounds = if teams % 2 == 0 { teams - 1 } else { teams };
    (rounds * usize::from(legs.max(1))) as u32
}

fn phase_matchdays(parent: &Competition, phase: &CompetitionPhase) -> u32 {
    let legs = if parent.legs == 0 { 2 } else { parent.legs };
    if phase_is_knockout(phase) {
        if !phase.round_legs.is_empty() {
            return phase
                .round_legs
                .iter()
                .map(|&legs| u32::from(legs.max(1)))
                .sum();
        }
        let rounds = u32::from(phase.knockout_rounds.max(1));
        let per_round = if phase.two_legged { 2 } else { 1 };
        return (rounds.saturating_sub(1) * per_round + 1).max(1);
    }
    if phase_is_groups(phase) {
        let group_legs = if phase.format == "split_groups" {
            1
        } else {
            legs
        };
        let per_group = if phase.teams_per_group > 0 {
            usize::from(phase.teams_per_group)
        } else {
            parent
                .club_ids
                .len()
                .div_ceil(usize::from(phase.group_count.max(1)))
        };
        return round_robin_matchdays(per_group, group_legs);
    }
    if phase.format == "league_phase" || phase.format == "regional_leagues" {
        return u32::from(phase.knockout_rounds.max(1));
    }
    round_robin_matchdays(parent.club_ids.len(), legs)
}

fn fixture_leg_number(fixtures: &[Fixture], index: usize) -> u8 {
    let fixture = &fixtures[index];
    let mut earlier = 0_u8;
    for (other_index, other) in fixtures.iter().enumerate() {
        if other_index == index
            || other.competition_id != fixture.competition_id
            || other.round != fixture.round
        {
            continue;
        }
        let same_pair = (other.home == fixture.home && other.away == fixture.away)
            || (other.home == fixture.away && other.away == fixture.home);
        if same_pair
            && (other.day_index < fixture.day_index
                || (other.day_index == fixture.day_index && other.id.raw() < fixture.id.raw()))
        {
            earlier = earlier.saturating_add(1);
        }
    }
    earlier.saturating_add(1)
}

fn child_ids_for_phase(
    world: &WorldState,
    parent_slug: &str,
    phase: &CompetitionPhase,
) -> Vec<CompetitionId> {
    let prefix = format!("{parent_slug}__PHASE__{}", phase.name);
    let group_prefix = format!("{prefix}__GROUP__");
    let mut groups: Vec<(u32, CompetitionId)> = Vec::new();
    let mut direct = Vec::new();
    for (index, slug) in world.competition_slugs.iter().enumerate() {
        if slug == &prefix {
            direct.push(CompetitionId::from_raw(index as u32));
        } else if let Some(rest) = slug.strip_prefix(&group_prefix) {
            if let Ok(number) = rest.parse::<u32>() {
                groups.push((number, CompetitionId::from_raw(index as u32)));
            }
        }
    }
    groups.sort_by_key(|(number, _)| *number);
    direct.extend(groups.into_iter().map(|(_, id)| id));
    direct
}

fn phase_fixtures_finished(world: &WorldState, ids: &[CompetitionId]) -> bool {
    let mut any = false;
    for fixture in &world.fixtures {
        if ids.contains(&fixture.competition_id) {
            any = true;
            if !fixture.played {
                return false;
            }
        }
    }
    any && !world
        .cup_draws
        .iter()
        .any(|slot| !slot.done && ids.contains(&slot.competition_id))
}

/// True when a multi-phase league has played its last phase.
pub fn multiphase_finished(world: &WorldState, parent: &Competition) -> bool {
    if parent.phases.len() <= 1 {
        return true;
    }
    let parent_slug = slug_of(world, parent.id);
    let phases = sorted_phases(parent);
    let Some(last) = phases.last() else {
        return true;
    };
    let mut ids = child_ids_for_phase(world, parent_slug, last);
    let first = &phases[0];
    if last.order == first.order && !phase_is_groups(first) && !phase_is_knockout(first) {
        ids.push(parent.id);
    }
    phase_fixtures_finished(world, &ids)
}

fn knockout_order(world: &WorldState, competition_id: CompetitionId) -> Vec<ClubId> {
    let fixtures: Vec<&Fixture> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == competition_id)
        .collect();
    if fixtures.is_empty() || fixtures.iter().any(|fixture| !fixture.played) {
        return Vec::new();
    }
    let mut rounds: Vec<u16> = fixtures.iter().map(|fixture| fixture.round).collect();
    rounds.sort_unstable();
    rounds.dedup();
    let mut order = Vec::new();
    for round in rounds.into_iter().rev() {
        let round_fixtures: Vec<&Fixture> = fixtures
            .iter()
            .copied()
            .filter(|fixture| fixture.round == round)
            .collect();
        let mut ties: Vec<(ClubId, ClubId, Vec<usize>)> = Vec::new();
        for (index, fixture) in round_fixtures.iter().enumerate() {
            let a = fixture.home.raw().min(fixture.away.raw());
            let b = fixture.home.raw().max(fixture.away.raw());
            if let Some(tie) = ties.iter_mut().find(|(home, away, _)| {
                home.raw().min(away.raw()) == a && home.raw().max(away.raw()) == b
            }) {
                tie.2.push(index);
            } else {
                ties.push((fixture.home, fixture.away, vec![index]));
            }
        }
        let mut winners = Vec::new();
        let mut losers = Vec::new();
        for (home, away, indices) in &ties {
            let winner = tie_winner(&round_fixtures, *home, *away, indices);
            let loser = if winner == *home { *away } else { *home };
            winners.push(winner);
            losers.push(loser);
        }
        if order.is_empty() {
            if winners.len() == 1 {
                order.extend(winners);
                order.extend(losers);
            } else {
                winners.sort_by_key(|club| club.raw());
                losers.sort_by_key(|club| club.raw());
                order.extend(winners);
                order.extend(losers);
            }
        } else {
            losers.sort_by_key(|club| club.raw());
            for club in losers {
                if !order.contains(&club) {
                    order.push(club);
                }
            }
        }
    }
    order
}

fn sorted_child_table(world: &WorldState, id: CompetitionId) -> Vec<ClubId> {
    let mut rows = world.standings(id).unwrap_or(&[]).to_vec();
    sort_rows(&mut rows);
    rows.into_iter().map(|row| row.club_id).collect()
}

/// Final order of a domestic league that is decided by later phases.
/// Returns `None` for ordinary leagues, whose order is the league table.
pub fn multiphase_final_order(world: &WorldState, parent: &Competition) -> Option<Vec<ClubId>> {
    if parent.phases.len() <= 1
        || !parent.parent_slug.is_empty()
        || parent.pyramid_id.starts_with("continental:")
        || !crate::world::format_is_league(&parent.format)
    {
        return None;
    }
    if !multiphase_finished(world, parent) {
        return None;
    }
    let parent_slug = slug_of(world, parent.id);
    let phases = sorted_phases(parent);
    let mut order: Vec<ClubId> = Vec::new();

    if let Some(last) = phases.last() {
        if phase_is_knockout(last) {
            for id in child_ids_for_phase(world, parent_slug, last) {
                for club in knockout_order(world, id) {
                    if !order.contains(&club) {
                        order.push(club);
                    }
                }
            }
            // Earlier knockout phases, such as the Apertura playoffs, place their
            // remaining clubs after the clubs of the decisive final.
            for phase in phases
                .iter()
                .rev()
                .skip(1)
                .filter(|phase| phase_is_knockout(phase))
            {
                for id in child_ids_for_phase(world, parent_slug, phase) {
                    for club in knockout_order(world, id) {
                        if !order.contains(&club) {
                            order.push(club);
                        }
                    }
                }
            }
        } else if last.format == "split_groups" {
            for id in child_ids_for_phase(world, parent_slug, last) {
                for club in sorted_child_table(world, id) {
                    if !order.contains(&club) {
                        order.push(club);
                    }
                }
            }
        }
    }

    if order.is_empty() {
        return None;
    }
    for club in table_order(world, parent.id) {
        if !order.contains(&club) {
            order.push(club);
        }
    }
    for &club in &parent.club_ids {
        if !order.contains(&club) {
            order.push(club);
        }
    }
    Some(order)
}

fn calendar_bit(bits: &[u64], day: u32) -> bool {
    bits.get(day as usize / 64)
        .is_some_and(|word| word & (1_u64 << (day % 64)) != 0)
}

fn set_calendar_bit(bits: &mut Vec<u64>, day: u32, value: bool) {
    let word = day as usize / 64;
    if bits.len() <= word {
        bits.resize(word + 1, 0);
    }
    let mask = 1_u64 << (day % 64);
    if value {
        bits[word] |= mask;
    } else {
        bits[word] &= !mask;
    }
}

fn calendar_bit_near(bits: &[u64], day: u32) -> bool {
    (day.saturating_sub(2)..=day.saturating_add(2)).any(|nearby| calendar_bit(bits, nearby))
}

fn club_calendar_bits(bits: &[Vec<u64>], club: ClubId) -> &[u64] {
    bits.get(club.index()).map(Vec::as_slice).unwrap_or(&[])
}

/// Keep every phase of a domestic multi-phase league inside that league's season window.
/// The window is divided among the phases in proportion to the matchdays each one needs.
/// Every matchday of a phase is placed on one allowed weekday inside its part of the window.
pub fn fit_multiphase_calendar(world: &mut WorldState) {
    let defined_dates = crate::definition::snapshot_defined_dates(world);
    fit_multiphase_calendar_now(world);
    crate::definition::restore_defined_dates(world, &defined_dates);
}

fn fit_multiphase_calendar_now(world: &mut WorldState) {
    let parents: Vec<(CompetitionId, String, Competition)> = world
        .competitions
        .iter()
        .filter(|comp| {
            comp.phases.len() > 1
                && comp.parent_slug.is_empty()
                && !comp.pyramid_id.starts_with("continental:")
                && crate::world::format_is_league(&comp.format)
        })
        .map(|comp| (comp.id, slug_of(world, comp.id).to_string(), comp.clone()))
        .collect();
    if parents.is_empty() {
        return;
    }

    let continental_limits = crate::continental_calendar::continental_limits_by_nation(world);
    let season_year = world.season_year;

    // Fixtures grouped by competition, so phase lookups do not scan every fixture.
    let mut fixtures_by_competition: std::collections::HashMap<CompetitionId, Vec<usize>> =
        std::collections::HashMap::new();
    for (index, fixture) in world.fixtures.iter().enumerate() {
        fixtures_by_competition
            .entry(fixture.competition_id)
            .or_default()
            .push(index);
    }
    let mut ids_by_slug: std::collections::HashMap<&str, CompetitionId> =
        std::collections::HashMap::new();
    for (index, slug) in world.competition_slugs.iter().enumerate() {
        ids_by_slug.insert(slug.as_str(), CompetitionId::from_raw(index as u32));
    }
    let slug_list: Vec<String> = world.competition_slugs.clone();

    // Continental matches that require rest for the clubs involved.
    let continental_ids: std::collections::HashSet<CompetitionId> = world
        .competitions
        .iter()
        .filter(|comp| comp.pyramid_id.starts_with("continental:"))
        .map(|comp| comp.id)
        .collect();
    // Number of fixtures of each club on each day. Phase fitting removes the
    // fixtures of the phase being placed from these counts instead of scanning
    // every fixture again for each phase.
    let mut occupancy_counts: std::collections::HashMap<
        ClubId,
        std::collections::HashMap<u32, u32>,
    > = std::collections::HashMap::new();
    for fixture in &world.fixtures {
        *occupancy_counts
            .entry(fixture.home)
            .or_default()
            .entry(fixture.day_index)
            .or_default() += 1;
        *occupancy_counts
            .entry(fixture.away)
            .or_default()
            .entry(fixture.day_index)
            .or_default() += 1;
    }
    // Days used by continental fixtures, collected once for every league that reserves them.
    let mut continental_fixture_days: std::collections::HashSet<u32> =
        std::collections::HashSet::new();
    let club_count = world
        .fixtures
        .iter()
        .flat_map(|fixture| [fixture.home.index(), fixture.away.index()])
        .max()
        .map_or(world.clubs.len(), |index| world.clubs.len().max(index + 1));
    // One bit per day of each club, so a conflict within two days is a few bit tests.
    let mut occupancy_bits: Vec<Vec<u64>> = vec![Vec::new(); club_count];
    for (club, days) in &occupancy_counts {
        if let Some(bits) = occupancy_bits.get_mut(club.index()) {
            for (&day, &count) in days {
                if count > 0 {
                    set_calendar_bit(bits, day, true);
                }
            }
        }
    }
    let mut continental_bits: Vec<Vec<u64>> = vec![Vec::new(); club_count];
    if !continental_ids.is_empty() {
        for fixture in &world.fixtures {
            if continental_ids.contains(&fixture.competition_id) {
                continental_fixture_days.insert(fixture.day_index);
                for club in [fixture.home, fixture.away] {
                    if let Some(bits) = continental_bits.get_mut(club.index()) {
                        set_calendar_bit(bits, fixture.day_index, true);
                    }
                }
            }
        }
    }
    let mut placed_bits: Vec<Vec<u64>> = vec![Vec::new(); club_count];
    let mut placed_clubs: Vec<usize> = Vec::new();

    for (parent_id, parent_slug, parent) in parents {
        let phases = sorted_phases(&parent);
        let (window_start, mut window_end) = crate::calendar::resolved_season_window(
            &parent,
            &world.competitions,
            &world.competition_slugs,
            world.season_year,
        );
        let nation = parent
            .nation_id
            .and_then(|id| world.nation_slugs.get(id.index()))
            .map(|code| code.to_ascii_uppercase());
        let limits = nation
            .as_ref()
            .and_then(|code| continental_limits.get(code));
        if let Some(final_day) = limits.and_then(|limits| limits.final_near(window_end)) {
            // A division finishes one week before the continental final when that final
            // is played near its natural end. Any other division keeps its own window.
            window_end = window_end.min(final_day.saturating_sub(7));
        }
        if window_end <= window_start || phases.len() < 2 {
            continue;
        }
        let mut reserved: std::collections::HashSet<u32> = if parent.tier <= 2 {
            limits
                .map(|limits| limits.reserved.clone())
                .unwrap_or_default()
        } else {
            std::collections::HashSet::new()
        };
        if parent.tier <= 2 && limits.is_some() {
            // The dates actually used by continental fixtures are reserved as well.
            reserved.extend(continental_fixture_days.iter().copied());
        }

        let preferred = if matches!(parent.preferred_weekday, 2 | 3) || parent.preferred_weekday > 6
        {
            0
        } else {
            parent.preferred_weekday
        };
        let mut weekday_order = vec![preferred];
        for weekday in [0_u8, 6, 4, 5, 1] {
            if !weekday_order.contains(&weekday) {
                weekday_order.push(weekday);
            }
        }

        let weights: Vec<u32> = phases
            .iter()
            .map(|phase| phase_matchdays(&parent, phase).max(1))
            .collect();
        let total_weight: u32 = weights.iter().sum::<u32>().max(1);
        let span = window_end - window_start;
        let mut boundaries = vec![window_start];
        let mut cumulative = 0_u32;
        for weight in &weights {
            cumulative += weight;
            boundaries.push(
                window_start
                    + (u64::from(span) * u64::from(cumulative) / u64::from(total_weight)) as u32,
            );
        }
        if let Some(last) = boundaries.last_mut() {
            *last = window_end;
        }
        let mut previous_phase_end: Option<u32> = None;
        for (phase_index, phase) in phases.iter().enumerate() {
            let first_rr = phase_index == 0 && !phase_is_groups(phase) && !phase_is_knockout(phase);
            let mut indexes: Vec<usize> = Vec::new();
            if first_rr {
                if let Some(list) = fixtures_by_competition.get(&parent_id) {
                    indexes.extend(list.iter().copied());
                }
            }
            let prefix = format!("{parent_slug}__PHASE__{}", phase.name);
            let group_prefix = format!("{prefix}__GROUP__");
            for slug in &slug_list {
                if slug == &prefix || slug.starts_with(&group_prefix) {
                    if let Some(id) = ids_by_slug.get(slug.as_str()) {
                        if let Some(list) = fixtures_by_competition.get(id) {
                            indexes.extend(list.iter().copied());
                        }
                    }
                }
            }
            indexes.sort_unstable();
            indexes.dedup();
            if indexes.is_empty() {
                continue;
            }

            let mut phase_start = boundaries[phase_index];
            if let Some(previous) = previous_phase_end {
                phase_start = phase_start.max(previous.saturating_add(3));
            }
            let phase_end = boundaries[phase_index + 1].max(phase_start);
            let gap = if phase_index == 0 { 0 } else { 3 };
            let slot_start = (phase_start + gap).min(phase_end);

            // Matchdays are one round, or one leg of a two-legged knockout round.
            let mut slots: std::collections::BTreeMap<(u16, u8), Vec<usize>> =
                std::collections::BTreeMap::new();
            let knockout = phase_is_knockout(phase);
            for &index in &indexes {
                let leg = if knockout {
                    fixture_leg_number(&world.fixtures, index)
                } else {
                    1
                };
                slots
                    .entry((world.fixtures[index].round, leg))
                    .or_default()
                    .push(index);
            }

            let expected_slots = if knockout {
                phase_matchdays(&parent, phase) as usize
            } else {
                slots.len()
            }
            .max(slots.len())
            .max(1);

            for &index in &indexes {
                let fixture = &world.fixtures[index];
                for club in [fixture.home, fixture.away] {
                    if let Some(count) = occupancy_counts
                        .get_mut(&club)
                        .and_then(|days| days.get_mut(&fixture.day_index))
                    {
                        *count = count.saturating_sub(1);
                        if *count == 0 {
                            if let Some(bits) = occupancy_bits.get_mut(club.index()) {
                                set_calendar_bit(bits, fixture.day_index, false);
                            }
                        }
                    }
                }
            }
            // Days occupied by fixtures placed while this phase is fitted.
            for &club in &placed_clubs {
                placed_bits[club].fill(0);
            }
            placed_clubs.clear();

            // Days available for the matchdays of this phase.
            let allowed_day = |day: u32| -> bool {
                let weekday = crate::calendar::weekday_of(season_year, day);
                weekday_order.contains(&weekday) && !reserved.contains(&day)
            };
            let candidates: Vec<u32> = (slot_start..=phase_end)
                .filter(|&day| allowed_day(day))
                .collect();
            let mut previous_slot_day: Option<u32> = None;
            let slot_keys: Vec<(u16, u8)> = slots.keys().copied().collect();
            let mut phase_latest = phase_start;
            for (position, key) in slot_keys.iter().enumerate() {
                let slot = &slots[key];
                if slot.iter().all(|&index| world.fixtures[index].played) {
                    let latest = slot
                        .iter()
                        .map(|&index| world.fixtures[index].day_index)
                        .max()
                        .unwrap_or(slot_start);
                    previous_slot_day = Some(latest);
                    phase_latest = phase_latest.max(latest);
                    for &index in slot {
                        let fixture = &world.fixtures[index];
                        for club in [fixture.home, fixture.away] {
                            if let Some(bits) = placed_bits.get_mut(club.index()) {
                                if bits.iter().all(|word| *word == 0) {
                                    placed_clubs.push(club.index());
                                }
                                set_calendar_bit(bits, fixture.day_index, true);
                            }
                        }
                    }
                    continue;
                }

                let slot_position = if knockout {
                    let round_index = usize::from(key.0.saturating_sub(1));
                    let legs_before: usize = phase
                        .round_legs
                        .iter()
                        .take(round_index)
                        .map(|&legs| usize::from(legs.max(1)))
                        .sum();
                    let before = if phase.round_legs.is_empty() {
                        round_index * if phase.two_legged { 2 } else { 1 }
                    } else {
                        legs_before
                    };
                    before + usize::from(key.1.saturating_sub(1))
                } else {
                    position
                };

                let denominator = expected_slots.saturating_sub(1).max(1) as u64;
                let usable = phase_end.saturating_sub(slot_start);
                let mut desired = if expected_slots <= 1 {
                    phase_end
                } else {
                    slot_start
                        + (u64::from(usable) * slot_position.min(expected_slots - 1) as u64
                            / denominator) as u32
                };
                if phase_index + 1 == phases.len() && slot_position + 1 >= expected_slots {
                    desired = phase_end;
                }

                let remaining_after = expected_slots
                    .saturating_sub(slot_position + 1)
                    .min(slot_keys.len().saturating_sub(position + 1));

                let mut lower = slot_start;
                let mut spacing = 3_u32;
                if let Some(previous) = previous_slot_day {
                    lower = lower.max(previous.saturating_add(1));
                }
                // Leave room for the matchdays that still follow in this phase.
                let upper_limit =
                    phase_end.saturating_sub((remaining_after as u32).saturating_mul(3));
                let available_after_lower = phase_end.saturating_sub(lower);
                if available_after_lower < (remaining_after as u32 + 1).saturating_mul(3) {
                    spacing = 1;
                }
                if let Some(previous) = previous_slot_day {
                    lower = lower.max(previous.saturating_add(spacing));
                }
                let upper = if spacing == 3 {
                    upper_limit.max(lower).min(phase_end)
                } else {
                    phase_end
                        .saturating_sub(remaining_after as u32)
                        .max(lower)
                        .min(phase_end)
                };

                let conflicts = |day: u32| -> usize {
                    slot.iter()
                        .filter(|&&index| {
                            let fixture = &world.fixtures[index];
                            [fixture.home, fixture.away].iter().any(|club| {
                                calendar_bit_near(club_calendar_bits(&occupancy_bits, *club), day)
                                    || calendar_bit_near(
                                        club_calendar_bits(&placed_bits, *club),
                                        day,
                                    )
                                    || (parent.tier <= 2
                                        && calendar_bit_near(
                                            club_calendar_bits(&continental_bits, *club),
                                            day,
                                        ))
                            })
                        })
                        .count()
                };

                let pool: &[u32] = &candidates;

                let mut chosen: Option<u32> = None;
                let mut best_key: Option<(bool, usize, usize, u32)> = None;
                for &day in pool {
                    if day < lower || day > upper {
                        continue;
                    }
                    let weekday_rank = weekday_order
                        .iter()
                        .position(|&weekday| {
                            weekday == crate::calendar::weekday_of(season_year, day)
                        })
                        .unwrap_or(weekday_order.len());
                    let conflict_count = conflicts(day);
                    let key = (
                        conflict_count > 0,
                        weekday_rank,
                        conflict_count,
                        day.abs_diff(desired),
                    );
                    if best_key.map_or(true, |best| key < best) {
                        best_key = Some(key);
                        chosen = Some(day);
                    }
                }
                if chosen.is_none() {
                    // Fall back to any allowed day after the previous matchday.
                    chosen = candidates
                        .iter()
                        .copied()
                        .filter(|&day| day >= lower && day <= phase_end)
                        .min_by_key(|&day| (conflicts(day), day.abs_diff(desired)));
                }
                let chosen = chosen.unwrap_or_else(|| {
                    let target = desired.clamp(lower.min(phase_end), phase_end);
                    (slot_start..=phase_end)
                        .filter(|&day| allowed_day(day))
                        .min_by_key(|&day| day.abs_diff(target))
                        .unwrap_or(target)
                });
                let chosen = if !knockout && parent.monday_matches > 0 {
                    // Rounds with a Monday match are anchored on Sunday.
                    (slot_start..=phase_end)
                        .filter(|&day| {
                            allowed_day(day)
                                && crate::calendar::weekday_of(season_year, day) == 0
                                && day >= lower
                                && day <= upper.max(lower)
                                && day.saturating_sub(1) >= window_start
                        })
                        .min_by_key(|&day| day.abs_diff(chosen))
                        .unwrap_or(chosen)
                } else {
                    chosen
                };
                // The last matchday stays inside the final week of the season when a
                // preferred weekend is taken by another match of the same clubs.
                let chosen = if phase_index + 1 == phases.len()
                    && slot_position + 1 >= expected_slots
                    && chosen.saturating_add(7) < phase_end
                {
                    pool.iter()
                        .copied()
                        .filter(|&day| {
                            day >= lower
                                && day <= phase_end
                                && day.saturating_add(7) >= phase_end
                                && conflicts(day) == 0
                        })
                        .max()
                        .unwrap_or(chosen)
                } else {
                    chosen
                };

                if let Some(played_day) = slot
                    .iter()
                    .filter(|&&index| world.fixtures[index].played)
                    .map(|&index| world.fixtures[index].day_index)
                    .max()
                {
                    // A matchday that has already started keeps the dates of its
                    // remaining matches, so a round spread over the weekend stays spread.
                    let _ = played_day;
                } else if !knockout
                    && parent.monday_matches > 0
                    && slot.len() > 1
                    && position + 1 < slot_keys.len()
                    && crate::calendar::weekday_of(season_year, chosen) == 0
                {
                    // Brazilian league rounds keep one Monday match and spread the
                    // rest over the weekend around Sunday.
                    // Each group of the round gets its own Monday match.
                    let mut by_competition: std::collections::BTreeMap<u32, Vec<usize>> =
                        std::collections::BTreeMap::new();
                    for &index in slot {
                        by_competition
                            .entry(world.fixtures[index].competition_id.raw())
                            .or_default()
                            .push(index);
                    }
                    for ordered in by_competition.values_mut() {
                        ordered.sort_by_key(|&index| world.fixtures[index].id.raw());
                        let count = ordered.len();
                        if count < 2 {
                            for &index in ordered.iter() {
                                world.fixtures[index].day_index = chosen;
                            }
                            continue;
                        }
                        // Sunday should lead Saturday by one or two matches.
                        let weekend = count.saturating_sub(1);
                        let saturday_count = weekend.saturating_sub(1) / 2;
                        for (position_in_slot, &index) in ordered.iter().enumerate() {
                            let offset: i64 = if position_in_slot == 0 {
                                1
                            } else if position_in_slot <= saturday_count {
                                -1
                            } else {
                                0
                            };
                            let mut day = (i64::from(chosen) + offset).max(0) as u32;
                            if day > phase_end || reserved.contains(&day) || day < window_start {
                                day = chosen;
                            }
                            world.fixtures[index].day_index = day;
                        }
                        // The Monday match must remain the only Monday match of the round.
                        let monday = chosen + 1;
                        if monday > phase_end || reserved.contains(&monday) {
                            if let Some(&index) = ordered.first() {
                                world.fixtures[index].day_index = chosen;
                            }
                        }
                    }
                } else {
                    for &index in slot {
                        world.fixtures[index].day_index = chosen;
                    }
                }
                let latest = slot
                    .iter()
                    .map(|&index| world.fixtures[index].day_index)
                    .max()
                    .unwrap_or(chosen);
                for &index in slot {
                    let fixture = &world.fixtures[index];
                    for club in [fixture.home, fixture.away] {
                        if let Some(bits) = placed_bits.get_mut(club.index()) {
                            if bits.iter().all(|word| *word == 0) {
                                placed_clubs.push(club.index());
                            }
                            set_calendar_bit(bits, fixture.day_index, true);
                        }
                    }
                }
                previous_slot_day = Some(latest);
                phase_latest = phase_latest.max(latest);
            }
            previous_phase_end = Some(phase_latest);
            // The fixtures of this phase were removed from the counts above.
            // Put them back on the days they have now.
            for &index in &indexes {
                let fixture = &world.fixtures[index];
                for club in [fixture.home, fixture.away] {
                    *occupancy_counts
                        .entry(club)
                        .or_default()
                        .entry(fixture.day_index)
                        .or_default() += 1;
                    if let Some(bits) = occupancy_bits.get_mut(club.index()) {
                        set_calendar_bit(bits, fixture.day_index, true);
                    }
                }
            }
        }
    }
}
