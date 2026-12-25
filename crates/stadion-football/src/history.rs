//! Season honours: champions recorded as competitions finish.

use crate::next_season::cup_champion;
use crate::world::{format_is_cup, HonourRecord, StandingRow, WorldState};
use serde::Serialize;
use stadion_core::{ClubId, CompetitionId};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum HistorySimError {
    #[error("history simulation stalled in {0}")]
    Stuck(u16),
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HonourViewDto {
    pub season_year: u16,
    pub competition_id: String,
    pub competition_name: String,
    pub champion_id: String,
    pub champion_name: String,
    /// Places 2, 3 and 4, when the season kept them.
    pub podium: Vec<crate::season_archive::HistoryClubDto>,
}

/// Record a champion for every visible competition that already has a winner.
pub fn record_decided_honours(world: &mut WorldState) {
    let mut fixtures_by_competition: std::collections::HashMap<
        CompetitionId,
        Vec<&crate::world::Fixture>,
    > = std::collections::HashMap::new();
    for fixture in &world.fixtures {
        fixtures_by_competition
            .entry(fixture.competition_id)
            .or_default()
            .push(fixture);
    }
    let positions = crate::daily_cache::competition_positions(world);
    let year_of = |competition_id: CompetitionId| live_edition_year(world, competition_id);
    let decided: Vec<(CompetitionId, ClubId, u16)> = world
        .competitions
        .iter()
        .filter(|competition| competition.parent_slug.is_empty())
        .filter(|competition| competition_finished_for_honour(world, competition.id))
        .filter(|competition| {
            let year = year_of(competition.id);
            !world
                .honours
                .iter()
                .any(|row| row.season_year == year && row.competition_id == competition.id)
        })
        .filter(|competition| competition_in_view(world, competition))
        .filter_map(|competition| {
            indexed_champion(world, competition.id, &fixtures_by_competition, &positions)
                .map(|champion| (competition.id, champion, year_of(competition.id)))
        })
        .collect();
    for (competition_id, champion, year) in decided {
        let already = world
            .honours
            .iter()
            .any(|row| row.season_year == year && row.competition_id == competition_id);
        if already {
            continue;
        }
        world.honours.push(HonourRecord {
            season_year: year,
            competition_id,
            champion,
        });
    }
}

pub(crate) fn competition_finished_for_honour(world: &WorldState, id: CompetitionId) -> bool {
    let Some(root) = world
        .competitions
        .iter()
        .find(|competition| competition.id == id)
    else {
        return false;
    };
    let slug = world
        .competition_slugs
        .get(id.index())
        .cloned()
        .unwrap_or_default();
    let ids: Vec<CompetitionId> = world
        .competitions
        .iter()
        .filter(|competition| {
            let own = world
                .competition_slugs
                .get(competition.id.index())
                .cloned()
                .unwrap_or_default();
            if competition.parent_slug.is_empty() {
                own == slug
            } else {
                competition.parent_slug == slug
                    || competition.parent_slug.starts_with(&format!("{slug}__"))
            }
        })
        .map(|competition| competition.id)
        .collect();
    let fixtures: Vec<_> = world
        .fixtures
        .iter()
        .filter(|fixture| ids.contains(&fixture.competition_id))
        .collect();
    if fixtures.is_empty() || fixtures.iter().any(|fixture| !fixture.played) {
        return false;
    }
    if world
        .cup_draws
        .iter()
        .any(|slot| ids.contains(&slot.competition_id) && !slot.done)
    {
        return false;
    }
    root.phases.len() <= 1 || crate::league_phase::multiphase_finished(world, root)
}

pub(crate) fn record_carried_honours(world: &mut WorldState) {
    record_decided_honours(world);
}

/// Calendar position reached while the opening history is simulated.
#[derive(Clone, Debug, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryProgress {
    /// Gregorian date, `YYYY-MM-DD`.
    pub date: String,
    pub month: u8,
    pub year: i32,
    /// Year in which the simulated season begins. A season that crosses the new year
    /// continues into the following calendar year.
    pub season_year: u16,
    /// Season being simulated, starting at 1.
    pub season_index: u16,
    pub season_count: u16,
    /// Completed share of the whole history simulation, from 0 to 1.
    pub fraction: f64,
}

/// Play `years` full seasons, then open the following season for the player.
///
/// Cup draws run automatically while history is generated. When
/// `restore_live_draws` is true, the playable season is scheduled again so the
/// desktop can present the draw ceremony.
pub fn simulate_opening_history(
    world: &mut WorldState,
    years: u16,
    restore_live_draws: bool,
) -> Result<(), HistorySimError> {
    simulate_opening_history_with_progress(world, years, restore_live_draws, &mut |_| {})
}

fn days_in_year(year: u16) -> u32 {
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    if leap {
        366
    } else {
        365
    }
}

/// Day index, counted from 1 January of `season_year`, of the opening day of the
/// reference nation's top division in the following season.
fn reference_next_start(world: &WorldState, reference: Option<&str>) -> Option<u32> {
    let reference = reference?;
    let nation = world
        .nation_slugs
        .iter()
        .position(|slug| slug.eq_ignore_ascii_case(reference))?;
    let competition = world.competitions.iter().find(|competition| {
        competition.parent_slug.is_empty()
            && competition.nation_id.is_some_and(|id| id.index() == nation)
            && competition.tier == 1
            && competition.format != "super_cup"
            && crate::world::format_is_league(&competition.format)
            && !competition.pyramid_id.starts_with("continental:")
            && !competition.pyramid_id.starts_with("region:")
    })?;
    let next_year = world.season_year.saturating_add(1);
    let (start, _) = crate::calendar::season_window(competition, next_year);
    Some(days_in_year(world.season_year) + start)
}

/// Opening day of the reference nation's top division in the current season.
fn reference_current_start(world: &WorldState, reference: Option<&str>) -> u32 {
    let Some(reference) = reference else {
        return 0;
    };
    let Some(nation) = world
        .nation_slugs
        .iter()
        .position(|slug| slug.eq_ignore_ascii_case(reference))
    else {
        return 0;
    };
    let Some(competition) = world.competitions.iter().find(|competition| {
        competition.parent_slug.is_empty()
            && competition.nation_id.is_some_and(|id| id.index() == nation)
            && competition.tier == 1
            && competition.format != "super_cup"
            && crate::world::format_is_league(&competition.format)
            && !competition.pyramid_id.starts_with("continental:")
            && !competition.pyramid_id.starts_with("region:")
    }) else {
        return 0;
    };
    crate::calendar::season_window(competition, world.season_year).0
}

/// Bring the newly opened season to the opening day of the reference nation.
fn reach_reference_start(world: &mut WorldState, start: u32) {
    while world.day_index < start {
        let remaining = start - world.day_index;
        crate::day::advance_days(world, remaining);
    }
    world.day_index = start;
}

/// Same as [`simulate_opening_history`], reporting the simulated month whenever it changes.
pub fn simulate_opening_history_with_progress(
    world: &mut WorldState,
    years: u16,
    restore_live_draws: bool,
    progress: &mut dyn FnMut(HistoryProgress),
) -> Result<(), HistorySimError> {
    simulate_opening_history_for_nation(world, years, restore_live_draws, None, progress)
}

/// Simulate history and stop each season at the opening of the next season of `reference`.
pub fn simulate_opening_history_for_nation(
    world: &mut WorldState,
    years: u16,
    restore_live_draws: bool,
    reference: Option<&str>,
    progress: &mut dyn FnMut(HistoryProgress),
) -> Result<(), HistorySimError> {
    if years == 0 {
        return Ok(());
    }
    world.live_cup_draws = false;
    let mut last_month: Option<(i32, u8)> = None;
    for season in 0..years {
        let mut report = |world: &WorldState| {
            let date = crate::calendar::calendar_date(world.season_year, world.day_index);
            let year: i32 = date[0..4].parse().unwrap_or(i32::from(world.season_year));
            let month: u8 = date[5..7].parse().unwrap_or(1);
            if last_month == Some((year, month)) {
                return;
            }
            last_month = Some((year, month));
            let crosses_year = world.competitions.iter().any(|competition| {
                competition.parent_slug.is_empty()
                    && competition.end_month < competition.start_month
            });
            let season_days = if crosses_year { 550.0 } else { 365.0 };
            let season_share = (f64::from(world.day_index) / season_days).clamp(0.0, 1.0);
            progress(HistoryProgress {
                date,
                month,
                year,
                season_year: world.season_year,
                season_index: season + 1,
                season_count: years,
                fraction: ((f64::from(season) + season_share) / f64::from(years)).clamp(0.0, 1.0),
            });
        };
        report(world);
        let cutoff = reference_next_start(world, reference);
        play_out_current_season(world, cutoff, &mut report)?;
        if cutoff.is_some() && !crate::next_season::season_ended(world) {
            crate::next_season::start_next_season_with_carry(world)
                .map_err(|_| HistorySimError::Stuck(world.season_year))?;
        } else {
            crate::next_season::start_next_season(world)
                .map_err(|_| HistorySimError::Stuck(world.season_year))?;
        }
    }
    if restore_live_draws {
        let defined = crate::definition::snapshot_defined(world);
        let carried = if world.carried_competitions.is_empty() {
            None
        } else {
            Some(crate::carried::snapshot_existing_carried(world))
        };
        reopen_live_season(world);
        if let Some(snapshot) = carried {
            crate::carried::restore_carried_after_reopen(world, snapshot);
        }
        crate::definition::restore_defined(world, defined, false);
        crate::postponed::hide_postponed_editions(world);
    }
    if reference.is_some() {
        let start = reference_current_start(world, reference);
        if start > 0 {
            let live = world.live_cup_draws;
            world.live_cup_draws = false;
            reach_reference_start(world, start);
            world.live_cup_draws = live;
        }
    }
    Ok(())
}

fn play_out_current_season(
    world: &mut WorldState,
    cutoff: Option<u32>,
    report: &mut dyn FnMut(&WorldState),
) -> Result<(), HistorySimError> {
    for _ in 0..1200 {
        report(world);
        if cutoff.is_some_and(|limit| world.day_index >= limit) {
            return Ok(());
        }
        if crate::next_season::season_ended(world) {
            record_decided_honours(world);
            return Ok(());
        }
        let played_before = played_count(world);
        let fixtures_before = world.fixtures.len();
        let draws_before = done_draw_count(world);
        match next_event_day(world) {
            Some(next) if next >= world.day_index => {
                let mut days = next.saturating_sub(world.day_index).saturating_add(1);
                if let Some(limit) = cutoff {
                    days = days.min(limit.saturating_sub(world.day_index));
                }
                crate::day::advance_days(world, days.max(1));
            }
            _ => {
                crate::day::advance_days(world, 1);
            }
        }
        if cutoff.is_some_and(|limit| world.day_index >= limit) {
            if let Some(limit) = cutoff {
                world.day_index = limit;
            }
            return Ok(());
        }
        if crate::next_season::season_ended(world) {
            record_decided_honours(world);
            return Ok(());
        }
        if played_count(world) == played_before
            && world.fixtures.len() == fixtures_before
            && done_draw_count(world) == draws_before
        {
            crate::day::advance_days(world, 1);
            if played_count(world) == played_before
                && world.fixtures.len() == fixtures_before
                && done_draw_count(world) == draws_before
                && !crate::next_season::season_ended(world)
            {
                return Err(HistorySimError::Stuck(world.season_year));
            }
        }
    }
    Err(HistorySimError::Stuck(world.season_year))
}

fn next_event_day(world: &WorldState) -> Option<u32> {
    let fixture = world
        .fixtures
        .iter()
        .filter(|fixture| !fixture.played)
        .map(|fixture| fixture.day_index)
        .min();
    let draw = world
        .cup_draws
        .iter()
        .filter(|slot| !slot.done)
        .map(|slot| slot.day_index)
        .min();
    match (fixture, draw) {
        (Some(left), Some(right)) => Some(left.min(right)),
        (Some(day), None) | (None, Some(day)) => Some(day),
        (None, None) => None,
    }
}

fn played_count(world: &WorldState) -> usize {
    world
        .fixtures
        .iter()
        .filter(|fixture| fixture.played)
        .count()
}

fn done_draw_count(world: &WorldState) -> usize {
    world.cup_draws.iter().filter(|slot| slot.done).count()
}

fn reopen_live_season(world: &mut WorldState) {
    drop_phase_children(world);
    world.live_cup_draws = true;
    world.day_index = 0;
    crate::coefficients::open_season_access_lists(world);
    let mut standings = Vec::new();
    for competition in &world.competitions {
        let rows: Vec<_> = competition
            .club_ids
            .iter()
            .map(|&club| StandingRow {
                club_id: club,
                played: 0,
                won: 0,
                drawn: 0,
                lost: 0,
                goals_for: 0,
                goals_against: 0,
                points: 0,
            })
            .collect();
        standings.push((competition.id, rows));
    }
    world.standings = standings;
    crate::pack::schedule_world_competitions(world);
}

fn drop_phase_children(world: &mut WorldState) {
    let mut competitions = Vec::new();
    let mut slugs = Vec::new();
    for (index, competition) in world.competitions.iter().enumerate() {
        if competition.parent_slug.is_empty() {
            competitions.push(competition.clone());
            slugs.push(
                world
                    .competition_slugs
                    .get(index)
                    .cloned()
                    .unwrap_or_default(),
            );
        }
    }
    let keep: Vec<_> = competitions
        .iter()
        .map(|competition| competition.id)
        .collect();
    world
        .standings
        .retain(|(competition_id, _)| keep.contains(competition_id));
    world.competitions = competitions;
    world.competition_slugs = slugs;
}

/// Honour roll for the desktop, newest season first.
pub fn query_honours(world: &WorldState) -> Vec<HonourViewDto> {
    let mut rows: Vec<HonourViewDto> = world
        .honours
        .iter()
        .filter(|row| honour_visible(world, row.competition_id))
        .filter(|row| {
            let live_year = live_edition_year(world, row.competition_id);
            row.season_year != live_year
                || competition_finished_for_honour(world, row.competition_id)
        })
        .map(|row| honour_view(world, row.season_year, row.competition_id, row.champion))
        .collect();

    for competition in &world.competitions {
        if !competition.parent_slug.is_empty() || !competition_in_view(world, competition) {
            continue;
        }
        let Some(champion) = competition_champion(world, competition.id) else {
            continue;
        };
        let already = rows.iter().any(|row| {
            row.season_year == world.season_year
                && row.competition_id == competition_slug(world, competition.id)
        });
        if already {
            continue;
        }
        rows.push(honour_view(
            world,
            world.season_year,
            competition.id,
            champion,
        ));
    }

    rows.sort_by(|left, right| {
        right
            .season_year
            .cmp(&left.season_year)
            .then(left.competition_name.cmp(&right.competition_name))
            .then(left.champion_name.cmp(&right.champion_name))
    });
    rows
}

fn competition_champion(world: &WorldState, competition_id: CompetitionId) -> Option<ClubId> {
    if !competition_finished_for_honour(world, competition_id) {
        return None;
    }
    let competition = world
        .competitions
        .iter()
        .find(|competition| competition.id == competition_id)?;
    if format_is_cup(&competition.format) {
        return cup_champion(world, competition_id);
    }
    if competition.phases.len() > 1
        && !competition.pyramid_id.starts_with("continental:")
        && !crate::depth::is_world_pyramid(&competition.pyramid_id)
    {
        if !crate::league_phase::multiphase_finished(world, competition) {
            return None;
        }
        if let Some(order) = crate::league_phase::multiphase_final_order(world, competition) {
            return order.first().copied();
        }
    }
    if !competition.phases.is_empty() {
        if let Some(knockout) = crate::season_archive::deciding_knockout_id(world, competition) {
            return cup_champion(world, knockout);
        }
    }
    league_champion(world, competition_id)
}

fn indexed_cup_champion(
    competition_id: CompetitionId,
    fixtures_by_competition: &std::collections::HashMap<CompetitionId, Vec<&crate::world::Fixture>>,
) -> Option<ClubId> {
    let fixtures = fixtures_by_competition.get(&competition_id)?;
    let last_round = fixtures.iter().map(|fixture| fixture.round).max()?;
    let round_fixtures: Vec<&crate::world::Fixture> = fixtures
        .iter()
        .copied()
        .filter(|fixture| fixture.round == last_round)
        .collect();
    if round_fixtures.is_empty() || round_fixtures.iter().any(|fixture| !fixture.played) {
        return None;
    }
    let first = round_fixtures[0];
    let indices: Vec<usize> = (0..round_fixtures.len()).collect();
    Some(crate::knockout::tie_winner(
        &round_fixtures,
        first.home,
        first.away,
        &indices,
    ))
}

fn indexed_champion(
    world: &WorldState,
    competition_id: CompetitionId,
    fixtures_by_competition: &std::collections::HashMap<CompetitionId, Vec<&crate::world::Fixture>>,
    positions: &std::collections::HashMap<CompetitionId, usize>,
) -> Option<ClubId> {
    let competition = positions
        .get(&competition_id)
        .and_then(|&position| world.competitions.get(position))?;
    if format_is_cup(&competition.format) {
        return indexed_cup_champion(competition_id, fixtures_by_competition);
    }
    if competition.phases.len() > 1
        && !competition.pyramid_id.starts_with("continental:")
        && !crate::depth::is_world_pyramid(&competition.pyramid_id)
    {
        if !crate::league_phase::multiphase_finished(world, competition) {
            return None;
        }
        if let Some(order) = crate::league_phase::multiphase_final_order(world, competition) {
            return order.first().copied();
        }
    }
    if !competition.phases.is_empty() {
        if let Some(knockout) = crate::season_archive::deciding_knockout_id(world, competition) {
            return indexed_cup_champion(knockout, fixtures_by_competition);
        }
    }
    let fixtures = fixtures_by_competition
        .get(&competition_id)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if fixtures.is_empty() || fixtures.iter().any(|fixture| !fixture.played) {
        return None;
    }
    let mut rows = world.standings(competition_id)?.to_vec();
    if rows.is_empty() || rows.iter().any(|row| row.played == 0) {
        return None;
    }
    rows.sort_by(|left, right| {
        right
            .points
            .cmp(&left.points)
            .then_with(|| goal_diff(right).cmp(&goal_diff(left)))
            .then(right.goals_for.cmp(&left.goals_for))
    });
    rows.first().map(|row| row.club_id)
}

fn league_champion(world: &WorldState, competition_id: CompetitionId) -> Option<ClubId> {
    let fixtures: Vec<_> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == competition_id)
        .collect();
    if fixtures.is_empty() || fixtures.iter().any(|fixture| !fixture.played) {
        return None;
    }
    let mut rows = world.standings(competition_id)?.to_vec();
    if rows.is_empty() || rows.iter().any(|row| row.played == 0) {
        return None;
    }
    rows.sort_by(|left, right| {
        right
            .points
            .cmp(&left.points)
            .then_with(|| goal_diff(right).cmp(&goal_diff(left)))
            .then(right.goals_for.cmp(&left.goals_for))
    });
    rows.first().map(|row| row.club_id)
}

fn goal_diff(row: &StandingRow) -> i16 {
    row.goals_for as i16 - row.goals_against as i16
}

fn honour_view(
    world: &WorldState,
    season_year: u16,
    competition_id: CompetitionId,
    champion: ClubId,
) -> HonourViewDto {
    HonourViewDto {
        season_year,
        competition_id: competition_slug(world, competition_id),
        competition_name: world
            .competitions
            .iter()
            .find(|competition| competition.id == competition_id)
            .map(|competition| competition.name.clone())
            .unwrap_or_default(),
        champion_id: club_slug(world, champion),
        champion_name: world
            .clubs
            .get(champion.index())
            .map(|club| club.name.clone())
            .unwrap_or_default(),
        podium: {
            let slug = competition_slug(world, competition_id);
            let mut places = crate::season_archive::podium_places(world, season_year, &slug);
            if let Some(position) = places.iter().position(|club| *club == champion) {
                places.remove(position);
            }
            places.insert(0, champion);
            places
                .into_iter()
                .skip(1)
                .take(3)
                .map(|club| crate::season_archive::history_club(world, club))
                .collect()
        },
    }
}

fn live_edition_year(world: &WorldState, competition_id: CompetitionId) -> u16 {
    if let Some(year) = crate::carried::carried_season_year(world, competition_id) {
        return year;
    }
    let slug = world
        .competition_slugs
        .get(competition_id.index())
        .map(String::as_str)
        .unwrap_or("");
    let root = slug.split("__PHASE__").next().unwrap_or(slug);
    if let Some((_, year)) = world
        .defined_editions
        .iter()
        .find(|(defined, _)| defined == root)
    {
        return *year;
    }
    if let Some((_, edition_year)) = world
        .postponed_editions
        .iter()
        .find(|(postponed, _)| postponed == root)
    {
        return edition_year.saturating_sub(1);
    }
    world.season_year
}

fn honour_visible(world: &WorldState, competition_id: CompetitionId) -> bool {
    world
        .competitions
        .iter()
        .find(|competition| competition.id == competition_id)
        .is_some_and(|competition| competition_in_view(world, competition))
}

/// Correct champions and podiums stored from preliminary ties or unfinished editions.
pub fn repair_honours_and_podiums(world: &mut WorldState) {
    let keep: Vec<bool> = world
        .honours
        .iter()
        .map(|honour| {
            let live_year = live_edition_year(world, honour.competition_id);
            honour.season_year != live_year
                || competition_finished_for_honour(world, honour.competition_id)
        })
        .collect();
    let mut index = 0;
    world.honours.retain(|_| {
        let kept = keep[index];
        index += 1;
        kept
    });

    let years: Vec<u16> = world
        .season_archives
        .iter()
        .map(|archive| archive.season_year)
        .collect();
    let parents: Vec<(CompetitionId, String)> = world
        .competitions
        .iter()
        .filter(|competition| competition.parent_slug.is_empty())
        .map(|competition| (competition.id, competition_slug(world, competition.id)))
        .collect();
    for year in years {
        for (competition_id, slug) in &parents {
            let places = crate::season_archive::archived_places(world, year, slug);
            if places.is_empty() {
                continue;
            }
            if let Some(record) = world
                .podiums
                .iter_mut()
                .find(|record| record.season_year == year && record.competition_slug == *slug)
            {
                let differs = record.places.first() != places.first()
                    || record.places.get(1) != places.get(1);
                if differs || record.places.len() < places.len() {
                    record.places = places.clone();
                }
            } else {
                world.podiums.push(crate::season_archive::PodiumRecord {
                    season_year: year,
                    competition_slug: slug.clone(),
                    places: places.clone(),
                });
            }
            if let Some(honour) = world.honours.iter_mut().find(|honour| {
                honour.season_year == year && honour.competition_id == *competition_id
            }) {
                honour.champion = places[0];
            }
        }
    }
}

fn competition_in_view(world: &WorldState, comp: &crate::world::Competition) -> bool {
    crate::depth::competition_visible(world, comp)
}

fn competition_slug(world: &WorldState, id: CompetitionId) -> String {
    world
        .competition_slugs
        .get(id.index())
        .cloned()
        .unwrap_or_else(|| id.to_string())
}

fn club_slug(world: &WorldState, id: ClubId) -> String {
    world
        .club_slugs
        .get(id.index())
        .cloned()
        .unwrap_or_else(|| id.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::day::advance_days;
    use crate::next_season::start_next_season;
    use crate::pack::{schedule_world_competitions, world_from_pack_value};
    use serde_json::json;

    fn league_pack() -> serde_json::Value {
        json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [
                { "id": "a", "name": "Alpha", "reputation": 6000, "balance": 1, "countryId": "FIC" },
                { "id": "b", "name": "Bravo", "reputation": 5000, "balance": 1, "countryId": "FIC" },
                { "id": "c", "name": "Charlie", "reputation": 4000, "balance": 1, "countryId": "FIC" },
                { "id": "d", "name": "Delta", "reputation": 3000, "balance": 1, "countryId": "FIC" }
            ],
            "athletes": [
                { "id": "a1", "teamId": "a", "currentAbility": 12, "potentialAbility": 15,
                  "attributes": { "finishing": 12, "shooting": 11, "passing": 10, "tackling": 9, "positioning": 10, "pace": 11, "stamina": 12 } },
                { "id": "b1", "teamId": "b", "currentAbility": 11, "potentialAbility": 14,
                  "attributes": { "finishing": 11, "shooting": 10, "passing": 10, "tackling": 10, "positioning": 10, "pace": 10, "stamina": 11 } }
            ],
            "competitions": [{
                "id": "league", "name": "Liga", "format": "league_round_robin", "legs": 1, "tier": 1,
                "teamIds": ["a", "b", "c", "d"]
            }]
        })
    }

    fn play_season(world: &mut WorldState) {
        let days = world
            .fixtures
            .iter()
            .map(|fixture| fixture.day_index)
            .max()
            .unwrap_or(0)
            + 1;
        advance_days(world, days);
    }

    #[test]
    fn finished_league_records_one_champion() {
        let mut world = world_from_pack_value(league_pack(), 7, 2026).unwrap();
        world.live_cup_draws = false;
        schedule_world_competitions(&mut world);
        play_season(&mut world);
        assert!(world.fixtures.iter().all(|fixture| fixture.played));
        assert_eq!(world.honours.len(), 1);
        assert_eq!(world.honours[0].season_year, 2026);
        let listed = query_honours(&world);
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].competition_id, "league");
        assert_eq!(listed[0].season_year, 2026);
        assert!(!listed[0].champion_name.is_empty());
    }

    #[test]
    fn next_season_keeps_the_previous_champion() {
        let mut world = world_from_pack_value(league_pack(), 7, 2026).unwrap();
        world.live_cup_draws = false;
        schedule_world_competitions(&mut world);
        play_season(&mut world);
        let champion = world.honours[0].champion;
        start_next_season(&mut world).unwrap();
        assert_eq!(world.season_year, 2027);
        assert_eq!(world.honours.len(), 1);
        assert_eq!(world.honours[0].champion, champion);
        let listed = query_honours(&world);
        assert_eq!(listed.len(), 1);
        assert_eq!(listed[0].season_year, 2026);
    }

    #[test]
    fn past_history_lands_on_the_requested_year() {
        let world = crate::campaign::start_campaign(crate::campaign::StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            merged_pack: Some(league_pack()),
            managed_club_slug: Some("a".into()),
            history_years: 2,
            history_direction: crate::campaign::HistoryDirection::Past,
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        assert_eq!(world.season_year, 2026);
        assert_eq!(world.day_index, 0);
        assert!(world.fixtures.iter().all(|fixture| !fixture.played));
        let years: Vec<u16> = world.honours.iter().map(|row| row.season_year).collect();
        assert_eq!(years, vec![2024, 2025]);
    }

    #[test]
    fn history_simulation_reports_each_month_it_reaches() {
        let mut progress = Vec::new();
        let world = crate::campaign::start_campaign_with_progress(
            crate::campaign::StartCampaignRequest {
                seed: 7,
                season_year: 2026,
                merged_pack: Some(league_pack()),
                managed_club_slug: Some("a".into()),
                history_years: 2,
                history_direction: crate::campaign::HistoryDirection::Past,
                live_cup_draws: false,
                ..Default::default()
            },
            &mut |event| progress.push(event),
        )
        .unwrap();
        assert_eq!(world.season_year, 2026);
        assert!(progress.len() >= 2, "reported {} updates", progress.len());
        assert!(progress.iter().all(|event| (1..=12).contains(&event.month)));
        assert!(progress.iter().any(|event| event.year == 2024));
        assert!(progress.iter().any(|event| event.year == 2025));
        assert!(progress
            .windows(2)
            .all(|pair| (pair[0].year, pair[0].month) != (pair[1].year, pair[1].month)));
        assert!(progress
            .windows(2)
            .all(|pair| pair[0].fraction <= pair[1].fraction));
        assert!(progress.iter().all(|event| event.season_count == 2));
    }

    #[test]
    fn future_history_opens_after_the_simulated_years() {
        let world = crate::campaign::start_campaign(crate::campaign::StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            merged_pack: Some(league_pack()),
            managed_club_slug: Some("a".into()),
            history_years: 2,
            history_direction: crate::campaign::HistoryDirection::Future,
            live_cup_draws: true,
            ..Default::default()
        })
        .unwrap();
        assert_eq!(world.season_year, 2028);
        assert_eq!(world.day_index, 0);
        assert!(world.live_cup_draws);
        assert!(world.fixtures.iter().all(|fixture| !fixture.played));
        let years: Vec<u16> = world.honours.iter().map(|row| row.season_year).collect();
        assert_eq!(years, vec![2026, 2027]);
    }

    fn campaign_with_reference(reference: &str, years: u16) -> WorldState {
        crate::campaign::start_campaign(crate::campaign::StartCampaignRequest {
            seed: 42,
            season_year: 2027,
            generate_nation_codes: vec!["BRA".into(), "ENG".into(), "ARG".into()],
            playable_nation_slugs: vec!["BRA".into(), "ENG".into()],
            continental_codes: vec!["SA".into(), "EU".into()],
            history_years: years,
            history_direction: crate::campaign::HistoryDirection::Past,
            history_reference_nation: Some(reference.into()),
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap()
    }

    #[test]
    fn brazil_reference_opens_in_january_and_keeps_unfinished_competitions() {
        let mut world = campaign_with_reference("BRA", 1);
        assert_eq!(world.season_year, 2027);
        assert_eq!(
            crate::calendar::calendar_date(world.season_year, world.day_index),
            "2027-01-01"
        );
        let carried: Vec<&str> = world
            .carried_competitions
            .iter()
            .map(|item| item.slug.as_str())
            .collect();
        assert!(carried.contains(&"eng_div_1"), "carried: {carried:?}");
        assert!(world
            .carried_competitions
            .iter()
            .all(|item| item.season_year == 2026));
        assert!(!world.honours.iter().any(|honour| {
            world
                .competition_slugs
                .get(honour.competition_id.index())
                .is_some_and(|slug| slug == "eng_div_1")
        }));

        for _ in 0..240 {
            crate::day::advance_days(&mut world, 1);
            if world.carried_competitions.is_empty() {
                break;
            }
        }
        assert!(world.carried_competitions.is_empty());
        assert!(world.honours.iter().any(|honour| {
            honour.season_year == 2026
                && world
                    .competition_slugs
                    .get(honour.competition_id.index())
                    .is_some_and(|slug| slug == "eng_div_1")
        }));
        let history = crate::season_archive::query_season_history(&world, 2026, "eng_div_1");
        assert_eq!(history.tables.len(), 1);
        assert_eq!(history.fixtures.len(), 240);
    }

    #[test]
    fn england_reference_opens_in_august() {
        let world = campaign_with_reference("ENG", 1);
        assert_eq!(world.season_year, 2027);
        assert_eq!(
            crate::calendar::calendar_date(world.season_year, world.day_index),
            "2027-08-01"
        );
    }

    #[test]
    fn live_history_reopens_pending_cup_draws() {
        let world = crate::campaign::start_campaign(crate::campaign::StartCampaignRequest {
            seed: 11,
            season_year: 2026,
            playable_nation_slugs: vec!["BRA".into()],
            generate_nation_codes: vec!["BRA".into()],
            history_years: 1,
            history_direction: crate::campaign::HistoryDirection::Past,
            live_cup_draws: true,
            ..Default::default()
        })
        .unwrap();
        assert_eq!(world.season_year, 2026);
        assert!(world.live_cup_draws);
        assert!(world.honours.iter().any(|row| row.season_year == 2025));
        assert!(
            world.cup_draws.iter().any(|slot| !slot.done),
            "playable season should wait for the cup draw ceremony"
        );
        assert!(world.fixtures.iter().all(|fixture| !fixture.played));
    }

    fn club_name(world: &WorldState, id: ClubId) -> String {
        world
            .clubs
            .get(id.index())
            .map(|club| club.name.clone())
            .unwrap_or_default()
    }

    #[test]
    fn continental_honour_waits_for_the_final_and_matches_it() {
        let mut world = crate::campaign::start_campaign(crate::campaign::StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            generate_nation_codes: vec![
                "ARG".into(),
                "BOL".into(),
                "BRA".into(),
                "CHI".into(),
                "COL".into(),
                "ECU".into(),
                "GUY".into(),
                "PAR".into(),
                "PER".into(),
                "SUR".into(),
                "URU".into(),
                "VEN".into(),
            ],
            playable_nation_slugs: vec!["BRA".into()],
            continental_codes: vec!["SA".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();

        for _ in 0..80 {
            let prelim_done = world
                .competition_slugs
                .iter()
                .enumerate()
                .any(|(index, slug)| {
                    slug == "sa_continental_cup__PHASE__Prelim__sa_t1_qr1"
                        && world
                            .fixtures
                            .iter()
                            .filter(|fixture| fixture.competition_id.index() == index)
                            .all(|fixture| fixture.played)
                        && world
                            .fixtures
                            .iter()
                            .any(|fixture| fixture.competition_id.index() == index)
                });
            if prelim_done {
                break;
            }
            crate::day::advance_days(&mut world, 1);
        }
        assert!(
            !query_honours(&world)
                .iter()
                .any(|row| row.competition_id == "sa_continental_cup"),
            "a finished preliminary round is not the continental title"
        );

        for _ in 0..400 {
            if crate::next_season::season_ended(&world) {
                break;
            }
            crate::day::advance_days(&mut world, 1);
        }
        assert!(crate::next_season::season_ended(&world));

        let knockout = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "sa_continental_cup__PHASE__Mata-mata")
            .expect("mata-mata");
        let last_round = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id.index() == knockout)
            .map(|fixture| fixture.round)
            .max()
            .expect("final round");
        let final_tie: Vec<_> = world
            .fixtures
            .iter()
            .filter(|fixture| {
                fixture.competition_id.index() == knockout && fixture.round == last_round
            })
            .collect();
        let first = final_tie[0];
        let indices: Vec<usize> = (0..final_tie.len()).collect();
        let champion = crate::knockout::tie_winner(&final_tie, first.home, first.away, &indices);
        let honour = query_honours(&world)
            .into_iter()
            .find(|row| row.competition_id == "sa_continental_cup" && row.season_year == 2026)
            .expect("continental honour");
        assert_eq!(honour.champion_name, club_name(&world, champion));
        assert_ne!(
            honour.podium.first().map(|club| club.name.as_str()),
            Some(honour.champion_name.as_str())
        );
    }

    #[test]
    fn carried_history_shows_the_live_edition() {
        let world = campaign_with_reference("BRA", 1);
        assert!(world
            .carried_competitions
            .iter()
            .any(|item| item.slug == "eng_div_1" && item.season_year == 2026));
        let history = crate::season_archive::query_season_history(&world, 2026, "eng_div_1");
        assert!(history.available);
        assert!(
            !history.tables.is_empty() || !history.fixtures.is_empty(),
            "carried 2026 results should still be visible"
        );
        assert!(!query_honours(&world)
            .iter()
            .any(|row| row.competition_id == "eng_div_1" && row.season_year == 2026));
    }
}
