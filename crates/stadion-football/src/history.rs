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
}

/// Record a champion for every visible competition that already has a winner.
pub fn record_decided_honours(world: &mut WorldState) {
    let year = world.season_year;
    let decided: Vec<(CompetitionId, ClubId)> = world
        .competitions
        .iter()
        .filter(|competition| competition.parent_slug.is_empty())
        .filter(|competition| competition_in_view(world, competition))
        .filter_map(|competition| {
            competition_champion(world, competition.id).map(|champion| (competition.id, champion))
        })
        .collect();
    for (competition_id, champion) in decided {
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
    if years == 0 {
        return Ok(());
    }
    world.live_cup_draws = false;
    for _ in 0..years {
        play_out_current_season(world)?;
        crate::next_season::start_next_season(world)
            .map_err(|_| HistorySimError::Stuck(world.season_year))?;
    }
    if restore_live_draws {
        reopen_live_season(world);
    }
    Ok(())
}

fn play_out_current_season(world: &mut WorldState) -> Result<(), HistorySimError> {
    for _ in 0..1200 {
        if crate::next_season::season_ended(world) {
            record_decided_honours(world);
            return Ok(());
        }
        let played_before = played_count(world);
        let fixtures_before = world.fixtures.len();
        let draws_before = done_draw_count(world);
        match next_event_day(world) {
            Some(next) if next >= world.day_index => {
                let days = next.saturating_sub(world.day_index).saturating_add(1);
                crate::day::advance_days(world, days);
            }
            _ => {
                crate::day::advance_days(world, 1);
            }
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
    let competition = world
        .competitions
        .iter()
        .find(|competition| competition.id == competition_id)?;
    if format_is_cup(&competition.format) {
        return cup_champion(world, competition_id);
    }
    if !competition.phases.is_empty() {
        let parent_slug = competition_slug(world, competition_id);
        let knockout = world.competitions.iter().find(|child| {
            child.parent_slug == parent_slug
                && format_is_cup(&child.format)
                && world
                    .competition_slugs
                    .get(child.id.index())
                    .is_some_and(|slug| !slug.contains("__GROUP__"))
        });
        if let Some(knockout) = knockout {
            return cup_champion(world, knockout.id);
        }
    }
    league_champion(world, competition_id)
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
    }
}

fn honour_visible(world: &WorldState, competition_id: CompetitionId) -> bool {
    world
        .competitions
        .iter()
        .find(|competition| competition.id == competition_id)
        .is_some_and(|competition| competition_in_view(world, competition))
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
}
