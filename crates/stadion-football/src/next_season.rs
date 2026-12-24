//! Season rollover: develop squads, AI market, rebuild league schedules.

use crate::market::run_transfer_window;
use crate::progression::develop_athlete;
use crate::world::{StandingRow, WorldState};
use serde::{Deserialize, Serialize};
use stadion_core::Rng;
use thiserror::Error;

#[derive(Debug, Error, PartialEq, Eq)]
pub enum NextSeasonError {
    #[error("season still has unplayed fixtures")]
    SeasonNotEnded,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct NextSeasonSummary {
    pub season_year: u16,
    pub fixture_count: usize,
    pub market_deals: usize,
}

fn belongs_to_defined_ahead(
    world: &WorldState,
    competition_id: stadion_core::CompetitionId,
) -> bool {
    if world.defined_editions.is_empty() {
        return false;
    }
    world
        .competitions
        .iter()
        .find(|competition| competition.id == competition_id)
        .is_some_and(|competition| {
            let slug = world
                .competition_slugs
                .get(competition.id.index())
                .map(String::as_str)
                .unwrap_or("");
            let root = if competition.parent_slug.is_empty() {
                slug
            } else {
                competition
                    .parent_slug
                    .split("__PHASE__")
                    .next()
                    .unwrap_or(&competition.parent_slug)
            };
            crate::definition::is_defined_ahead(world, root)
        })
}

pub(crate) fn season_ended(world: &WorldState) -> bool {
    if crate::world_competitions::active_world_squads_block_rollover(world) {
        return false;
    }
    !world.fixtures.is_empty()
        && world
            .fixtures
            .iter()
            .all(|f| f.played || belongs_to_defined_ahead(world, f.competition_id))
        && world
            .cup_draws
            .iter()
            .all(|slot| slot.done || belongs_to_defined_ahead(world, slot.competition_id))
}

/// Start the next season after all fixtures are played.
pub fn start_next_season(world: &mut WorldState) -> Result<NextSeasonSummary, NextSeasonError> {
    let defined = crate::definition::snapshot_defined(world);
    let summary = start_next_season_inner(world, false)?;
    crate::definition::restore_defined(world, defined, true);
    crate::definition::define_due_editions(world);
    Ok(summary)
}

/// Open the next season while competitions that are still running stay unfinished.
pub(crate) fn start_next_season_with_carry(
    world: &mut WorldState,
) -> Result<NextSeasonSummary, NextSeasonError> {
    let defined = crate::definition::snapshot_defined(world);
    let snapshot = crate::carried::snapshot_unfinished(world);
    if snapshot.is_empty() {
        let summary = start_next_season_inner(world, false)?;
        crate::definition::restore_defined(world, defined, true);
        crate::definition::define_due_editions(world);
        return Ok(summary);
    }
    crate::carried::mark_carried_before_rollover(world, &snapshot);
    let summary = start_next_season_inner(world, true)?;
    crate::carried::restore_after_rollover(world, snapshot);
    crate::postponed::postpone_after_rollover(world);
    crate::definition::restore_defined(world, defined, true);
    crate::definition::define_due_editions(world);
    Ok(summary)
}

fn start_next_season_inner(
    world: &mut WorldState,
    allow_carried: bool,
) -> Result<NextSeasonSummary, NextSeasonError> {
    let ended = if allow_carried {
        !world.fixtures.is_empty()
            && world.fixtures.iter().all(|fixture| {
                fixture.played
                    || crate::carried::is_carried_id(world, fixture.competition_id)
                    || belongs_to_defined_ahead(world, fixture.competition_id)
            })
            && world.cup_draws.iter().all(|slot| {
                slot.done
                    || crate::carried::is_carried_id(world, slot.competition_id)
                    || belongs_to_defined_ahead(world, slot.competition_id)
            })
    } else {
        season_ended(world)
    };
    if !ended {
        return Err(NextSeasonError::SeasonNotEnded);
    }

    crate::history::record_decided_honours(world);
    crate::coefficients::record_season_coefficients(world);
    crate::season_archive::archive_finished_season(world);

    world.season_year = world.season_year.saturating_add(1);
    world.day_index = 0;
    world.seed = world.seed.wrapping_add(1_000_003);
    world.market_events.clear();

    let mut rng = Rng::new(world.seed);
    for athlete in &mut world.athletes {
        develop_athlete(athlete, &mut rng);
    }
    crate::progression::renew_retired_athletes(world, &mut rng);

    let market_deals = run_transfer_window(world, &mut rng, 24).len();

    // Continental preliminaries read the access list of the new season year.
    // Campaign start already freezes that list; the season change must do the same.
    crate::coefficients::open_season_access_lists(world);
    crate::continental::refresh_continental_qualifiers(world);
    crate::world_competitions::add_world_competitions(world);
    crate::world_competitions::record_continental_ranking(world);
    let defined_pyramids = crate::definition::pyramids_defined_ahead(world);
    if defined_pyramids.is_empty() {
        apply_promotion_relegation(world);
    } else {
        let remaining: std::collections::HashSet<String> = world
            .competitions
            .iter()
            .filter(|competition| {
                competition.parent_slug.is_empty() && is_league(&competition.format)
            })
            .map(pyramid_key)
            .filter(|pyramid| !defined_pyramids.contains(pyramid))
            .collect();
        apply_promotion_for_pyramids(world, &remaining);
    }
    refresh_super_cups(world);
    crate::continental::refresh_continental_super_cups(world);
    drop_phase_children(world);

    // Reset standings shells, then schedule only in-scope (playable) competitions.
    let mut standings = Vec::new();
    for comp in &world.competitions {
        let rows: Vec<_> = comp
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
        standings.push((comp.id, rows));
    }
    world.standings = standings;
    crate::pack::schedule_world_competitions(world);
    if !allow_carried {
        crate::postponed::postpone_after_rollover(world);
    }

    Ok(NextSeasonSummary {
        season_year: world.season_year,
        fixture_count: world.fixtures.len(),
        market_deals,
    })
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DivisionOutcome {
    pub competition_id: stadion_core::CompetitionId,
    pub champion: stadion_core::ClubId,
    pub champion_points: u16,
    pub promoted: Vec<stadion_core::ClubId>,
    pub relegated: Vec<stadion_core::ClubId>,
}

struct Exchange {
    upper: usize,
    lower: usize,
    promoted: Vec<stadion_core::ClubId>,
    relegated: Vec<stadion_core::ClubId>,
}

/// Champion, promoted and relegated clubs for each played league, in pyramid and tier order.
pub fn division_outcomes(world: &WorldState) -> Vec<DivisionOutcome> {
    let leagues = league_indexes(world);
    let exchanges = planned_exchanges(world, &leagues);
    let mut outcomes = Vec::new();
    for index in leagues {
        let competition = &world.competitions[index];
        let Some(rows) = sorted_table(world, competition.id) else {
            continue;
        };
        if rows.iter().all(|row| row.played == 0) {
            continue;
        }
        let final_order = crate::league_phase::multiphase_final_order(world, competition);
        let champion_id = final_order
            .as_ref()
            .and_then(|order| order.first().copied())
            .unwrap_or(rows[0].club_id);
        let champion = rows
            .iter()
            .find(|row| row.club_id == champion_id)
            .unwrap_or(&rows[0]);
        let promoted = exchanges
            .iter()
            .find(|movement| movement.lower == index)
            .map(|movement| movement.promoted.clone())
            .unwrap_or_default();
        let relegated = exchanges
            .iter()
            .find(|movement| movement.upper == index)
            .map(|movement| movement.relegated.clone())
            .unwrap_or_default();
        outcomes.push(DivisionOutcome {
            competition_id: competition.id,
            champion: champion_id,
            champion_points: champion.points,
            promoted,
            relegated,
        });
    }
    outcomes
}

fn apply_promotion_relegation(world: &mut WorldState) {
    let leagues = league_indexes(world);
    for movement in planned_exchanges(world, &leagues) {
        move_clubs(
            &mut world.competitions[movement.upper].club_ids,
            &movement.relegated,
            &movement.promoted,
        );
        move_clubs(
            &mut world.competitions[movement.lower].club_ids,
            &movement.promoted,
            &movement.relegated,
        );
    }
}

/// Apply promotion and relegation only inside the given pyramids.
pub(crate) fn apply_promotion_for_pyramids(
    world: &mut WorldState,
    pyramids: &std::collections::HashSet<String>,
) {
    if pyramids.is_empty() {
        return;
    }
    let leagues: Vec<usize> = league_indexes(world)
        .into_iter()
        .filter(|&index| pyramids.contains(&pyramid_key(&world.competitions[index])))
        .collect();
    for movement in planned_exchanges(world, &leagues) {
        move_clubs(
            &mut world.competitions[movement.upper].club_ids,
            &movement.relegated,
            &movement.promoted,
        );
        move_clubs(
            &mut world.competitions[movement.lower].club_ids,
            &movement.promoted,
            &movement.relegated,
        );
    }
}

pub(crate) fn cup_champion(
    world: &WorldState,
    competition_id: stadion_core::CompetitionId,
) -> Option<stadion_core::ClubId> {
    let last_round = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == competition_id)
        .map(|fixture| fixture.round)
        .max()?;
    let round_fixtures: Vec<&crate::world::Fixture> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == competition_id && fixture.round == last_round)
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

/// Recalculate national super cup participants from the previous season.
/// Call this when a saved campaign is loaded so unplayed fixtures show those clubs
/// before the next day is simulated. The save file on disk is left unchanged.
pub fn refresh_super_cups_after_carried(world: &mut WorldState) {
    if super_cup_state_unchanged(world) {
        return;
    }
    refresh_super_cups(world);
    sync_unplayed_super_cup_fixtures(world);
    remember_super_cup_state(world);
}

// Fingerprint of the state left by the previous super cup refresh on this thread.
//
// The refresh reads these fields and writes participants into the super cups,
// their fixtures, and their standings. When the fingerprint is still equal to
// the one recorded after the previous refresh, running it again cannot change
// anything, so repeated calls on the same day are skipped. Two independent
// 64-bit hashes are kept instead of a copy of the state.
thread_local! {
    static SUPER_CUP_STATE: std::cell::Cell<Option<(u64, u64)>> = const { std::cell::Cell::new(None) };
}

fn super_cup_fingerprint(world: &WorldState) -> (u64, u64) {
    use std::hash::{Hash, Hasher};

    let hash = |seed: u64| {
        let mut hasher = std::collections::hash_map::DefaultHasher::new();
        seed.hash(&mut hasher);
        world.season_year.hash(&mut hasher);
        world.fixtures.len().hash(&mut hasher);
        for fixture in &world.fixtures {
            (
                fixture.id.raw(),
                fixture.competition_id.raw(),
                fixture.round,
                fixture.home.raw(),
                fixture.away.raw(),
                fixture.played,
                fixture.home_goals,
                fixture.away_goals,
                fixture.home_pens,
                fixture.away_pens,
            )
                .hash(&mut hasher);
        }
        world.competitions.len().hash(&mut hasher);
        for competition in &world.competitions {
            competition.id.raw().hash(&mut hasher);
            competition
                .nation_id
                .map(|nation| nation.raw())
                .hash(&mut hasher);
            competition.tier.hash(&mut hasher);
            competition.format.hash(&mut hasher);
            competition.parent_slug.hash(&mut hasher);
            competition.pyramid_id.hash(&mut hasher);
            competition.phases.len().hash(&mut hasher);
            for phase in &competition.phases {
                phase.name.hash(&mut hasher);
                phase.order.hash(&mut hasher);
                phase.format.hash(&mut hasher);
            }
            competition.legs.hash(&mut hasher);
            competition.club_ids.len().hash(&mut hasher);
            for club in &competition.club_ids {
                club.raw().hash(&mut hasher);
            }
        }
        world.competition_slugs.hash(&mut hasher);
        world.standings.len().hash(&mut hasher);
        for (competition, rows) in &world.standings {
            competition.raw().hash(&mut hasher);
            rows.len().hash(&mut hasher);
            for row in rows {
                (
                    row.club_id.raw(),
                    row.played,
                    row.won,
                    row.drawn,
                    row.lost,
                    row.goals_for,
                    row.goals_against,
                    row.points,
                )
                    .hash(&mut hasher);
            }
        }
        for honour in &world.honours {
            (
                honour.competition_id.raw(),
                honour.season_year,
                honour.champion.raw(),
            )
                .hash(&mut hasher);
        }
        world.honours.len().hash(&mut hasher);
        for podium in &world.podiums {
            podium.season_year.hash(&mut hasher);
            podium.competition_slug.hash(&mut hasher);
            for club in &podium.places {
                club.raw().hash(&mut hasher);
            }
        }
        world.podiums.len().hash(&mut hasher);
        for carried in &world.carried_competitions {
            carried.slug.hash(&mut hasher);
            carried.season_year.hash(&mut hasher);
        }
        world.carried_competitions.len().hash(&mut hasher);
        world.postponed_editions.hash(&mut hasher);
        hasher.finish()
    };
    (hash(0x9E37_79B9_7F4A_7C15), hash(0xC2B2_AE3D_27D4_EB4F))
}

fn super_cup_state_unchanged(world: &WorldState) -> bool {
    let current = super_cup_fingerprint(world);
    SUPER_CUP_STATE.with(|state| state.get() == Some(current))
}

fn remember_super_cup_state(world: &WorldState) {
    let current = super_cup_fingerprint(world);
    SUPER_CUP_STATE.with(|state| state.set(Some(current)));
}

/// Put the participants chosen for each national super cup into its unplayed fixtures.
pub(crate) fn sync_defined_super_cups(world: &mut WorldState) {
    sync_unplayed_super_cup_fixtures(world);
}

/// Put the participants chosen for each national super cup into its unplayed fixtures.
fn sync_unplayed_super_cup_fixtures(world: &mut WorldState) {
    let by_competition = crate::fixture_index::with_fixture_index(world, |index| {
        world
            .competitions
            .iter()
            .filter(|competition| {
                competition.format == "super_cup"
                    && !competition.pyramid_id.starts_with("continental:")
            })
            .map(|competition| (competition.id, index.competition(competition.id).to_vec()))
            .collect::<std::collections::HashMap<_, _>>()
    });
    let super_cups: Vec<(stadion_core::CompetitionId, Vec<stadion_core::ClubId>)> = world
        .competitions
        .iter()
        .filter(|competition| {
            competition.format == "super_cup" && !competition.pyramid_id.starts_with("continental:")
        })
        .filter(|competition| competition.club_ids.len() == 2)
        .filter(|competition| {
            let slug = world
                .competition_slugs
                .get(competition.id.index())
                .map(String::as_str)
                .unwrap_or("");
            !world
                .carried_competitions
                .iter()
                .any(|item| item.slug == slug)
                && !world
                    .postponed_editions
                    .iter()
                    .any(|(postponed, _)| postponed == slug)
        })
        .map(|competition| (competition.id, competition.club_ids.clone()))
        .collect();

    for (competition_id, mut clubs) in super_cups {
        let positions = by_competition
            .get(&competition_id)
            .map(Vec::as_slice)
            .unwrap_or(&[]);
        let played: Vec<_> = positions
            .iter()
            .map(|&position| &world.fixtures[position])
            .filter(|fixture| fixture.played)
            .collect();
        if !played.is_empty() {
            // A played leg stays as it was. An unplayed return leg must use the same clubs.
            let mut played_clubs = Vec::new();
            for fixture in &played {
                for club in [fixture.home, fixture.away] {
                    if !played_clubs.contains(&club) {
                        played_clubs.push(club);
                    }
                }
            }
            if played_clubs.len() != 2 {
                continue;
            }
            clubs = played_clubs;
            if let Some(competition) = world
                .competitions
                .iter_mut()
                .find(|competition| competition.id == competition_id)
            {
                let same = competition.club_ids.len() == 2
                    && competition.club_ids.iter().all(|club| clubs.contains(club));
                if !same {
                    competition.club_ids = clubs.clone();
                }
            }
        }
        for &position in positions {
            let fixture = &mut world.fixtures[position];
            if fixture.played {
                continue;
            }
            let same = (fixture.home == clubs[0] && fixture.away == clubs[1])
                || (fixture.home == clubs[1] && fixture.away == clubs[0]);
            if same {
                continue;
            }
            if fixture.away == clubs[0] || fixture.home == clubs[1] {
                fixture.home = clubs[1];
                fixture.away = clubs[0];
            } else {
                fixture.home = clubs[0];
                fixture.away = clubs[1];
            }
        }
        if let Some((_, rows)) = world
            .standings
            .iter_mut()
            .find(|(id, _)| *id == competition_id)
        {
            let matches = rows.len() == 2 && rows.iter().all(|row| clubs.contains(&row.club_id));
            if !matches {
                for (row, club) in rows.iter_mut().zip(clubs.iter()) {
                    row.club_id = *club;
                }
            }
        }
    }
}

fn refresh_super_cups(world: &mut WorldState) {
    let by_competition = crate::fixture_index::with_fixture_index(world, |index| {
        world
            .competitions
            .iter()
            .map(|competition| (competition.id, index.competition(competition.id).to_vec()))
            .collect::<std::collections::HashMap<_, _>>()
    });
    let fixtures_of = |competition_id: stadion_core::CompetitionId| -> &[usize] {
        by_competition
            .get(&competition_id)
            .map(Vec::as_slice)
            .unwrap_or(&[])
    };
    let indexes: Vec<usize> = world
        .competitions
        .iter()
        .enumerate()
        .filter(|(_, competition)| {
            competition.format == "super_cup" && !competition.pyramid_id.starts_with("continental:")
        })
        .map(|(index, _)| index)
        .collect();
    for index in indexes {
        let nation_id = world.competitions[index].nation_id;
        let league = world.competitions.iter().find(|competition| {
            competition.nation_id == nation_id
                && competition.parent_slug.is_empty()
                && competition.tier == 1
                && crate::world::format_is_league(&competition.format)
        });
        let cup = world
            .competitions
            .iter()
            .filter(|competition| {
                competition.nation_id == nation_id
                    && competition.parent_slug.is_empty()
                    && crate::world::format_is_cup(&competition.format)
                    && competition.format != "super_cup"
            })
            .max_by_key(|competition| competition.club_ids.len());
        let Some(league) = league else {
            continue;
        };
        let super_cup_id = world.competitions[index].id;
        let super_cup_slug = world
            .competition_slugs
            .get(super_cup_id.index())
            .cloned()
            .unwrap_or_default();
        if world
            .carried_competitions
            .iter()
            .any(|item| item.slug == super_cup_slug)
            || fixtures_of(super_cup_id)
                .iter()
                .any(|&position| world.fixtures[position].played)
        {
            continue;
        }
        let edition_year = world
            .defined_editions
            .iter()
            .chain(world.postponed_editions.iter())
            .find(|(slug, _)| slug == &super_cup_slug)
            .map(|(_, year)| *year)
            .unwrap_or(world.season_year);
        let league_slug = world
            .competition_slugs
            .get(league.id.index())
            .cloned()
            .unwrap_or_default();

        let recorded_league = previous_honour(world, league.id, edition_year);
        let (champion, runner_up) = if let Some((year, champion)) = recorded_league {
            let podium = crate::season_archive::podium_places(world, year, &league_slug);
            let runner_up = podium
                .iter()
                .copied()
                .find(|club| *club != champion)
                .or_else(|| {
                    if !indexed_competition_fixtures_finished(world, league.id, &by_competition) {
                        return world.competitions[index]
                            .club_ids
                            .iter()
                            .copied()
                            .find(|club| *club != champion);
                    }
                    sorted_table(world, league.id).and_then(|table| {
                        table
                            .iter()
                            .map(|row| row.club_id)
                            .find(|club| *club != champion)
                    })
                });
            let Some(runner_up) = runner_up else {
                continue;
            };
            (champion, runner_up)
        } else {
            if !indexed_competition_fixtures_finished(world, league.id, &by_competition) {
                continue;
            }
            let Some(table) = sorted_table(world, league.id) else {
                continue;
            };
            if table.len() < 2 {
                continue;
            }
            (table[0].club_id, table[1].club_id)
        };

        let cup_winner = match cup {
            Some(competition) => {
                if let Some((_, champion)) = previous_honour(world, competition.id, edition_year) {
                    champion
                } else if indexed_competition_fixtures_finished(
                    world,
                    competition.id,
                    &by_competition,
                ) {
                    indexed_super_cup_champion(world, competition.id, &by_competition)
                        .unwrap_or(runner_up)
                } else if world.competitions[index].club_ids.len() == 2 {
                    continue;
                } else {
                    runner_up
                }
            }
            None => runner_up,
        };
        let opponent = if cup_winner == champion {
            runner_up
        } else {
            cup_winner
        };
        if opponent != champion {
            world.competitions[index].club_ids = vec![champion, opponent];
        }
    }
}

fn previous_honour(
    world: &WorldState,
    competition_id: stadion_core::CompetitionId,
    edition_year: u16,
) -> Option<(u16, stadion_core::ClubId)> {
    world
        .honours
        .iter()
        .filter(|honour| {
            honour.competition_id == competition_id && honour.season_year < edition_year
        })
        .max_by_key(|honour| honour.season_year)
        .map(|honour| (honour.season_year, honour.champion))
}

/// Checks whether every fixture of a competition and its phases has been played,
/// reading fixture positions grouped by competition.
fn indexed_competition_fixtures_finished(
    world: &WorldState,
    competition_id: stadion_core::CompetitionId,
    by_competition: &std::collections::HashMap<stadion_core::CompetitionId, Vec<usize>>,
) -> bool {
    let slug = world
        .competition_slugs
        .get(competition_id.index())
        .map(String::as_str)
        .unwrap_or("");
    if world
        .carried_competitions
        .iter()
        .any(|item| item.slug == slug)
    {
        return false;
    }
    let prefix = format!("{slug}__");
    let mut any = false;
    for competition in &world.competitions {
        let own = world
            .competition_slugs
            .get(competition.id.index())
            .map(String::as_str)
            .unwrap_or("");
        let related = competition.id == competition_id
            || competition.parent_slug == slug
            || competition.parent_slug.starts_with(&prefix)
            || own.starts_with(&prefix);
        if !related {
            continue;
        }
        if let Some(positions) = by_competition.get(&competition.id) {
            for &position in positions {
                any = true;
                if !world.fixtures[position].played {
                    return false;
                }
            }
        }
    }
    any
}

/// Same result as [`cup_champion`], reading fixture positions grouped by competition.
fn indexed_super_cup_champion(
    world: &WorldState,
    competition_id: stadion_core::CompetitionId,
    by_competition: &std::collections::HashMap<stadion_core::CompetitionId, Vec<usize>>,
) -> Option<stadion_core::ClubId> {
    let fixtures: Vec<&crate::world::Fixture> = by_competition
        .get(&competition_id)
        .into_iter()
        .flatten()
        .map(|&position| &world.fixtures[position])
        .collect();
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

/// Remove group and knockout rows created during the season so the next schedule starts clean.
fn drop_phase_children(world: &mut WorldState) {
    if !world
        .competitions
        .iter()
        .any(|competition| !competition.parent_slug.is_empty())
    {
        return;
    }
    let mut kept_competitions = Vec::new();
    let mut kept_slugs = Vec::new();
    let mut remap = Vec::new();
    for (index, competition) in world.competitions.iter().enumerate() {
        if competition.parent_slug.is_empty() {
            remap.push(Some(kept_competitions.len() as u32));
            let mut copy = competition.clone();
            copy.id = stadion_core::CompetitionId::from_raw(kept_competitions.len() as u32);
            kept_competitions.push(copy);
            kept_slugs.push(
                world
                    .competition_slugs
                    .get(index)
                    .cloned()
                    .unwrap_or_default(),
            );
        } else {
            remap.push(None);
        }
    }
    world
        .standings
        .retain(|(id, _)| remap.get(id.index()).copied().flatten().is_some());
    for (id, _) in &mut world.standings {
        if let Some(Some(next)) = remap.get(id.index()) {
            *id = stadion_core::CompetitionId::from_raw(*next);
        }
    }
    world.honours.retain(|honour| {
        remap
            .get(honour.competition_id.index())
            .copied()
            .flatten()
            .is_some()
    });
    for honour in &mut world.honours {
        if let Some(Some(next)) = remap.get(honour.competition_id.index()) {
            honour.competition_id = stadion_core::CompetitionId::from_raw(*next);
        }
    }
    world.competitions = kept_competitions;
    world.competition_slugs = kept_slugs;
}

fn league_indexes(world: &WorldState) -> Vec<usize> {
    let mut leagues: Vec<usize> = world
        .competitions
        .iter()
        .enumerate()
        .filter(|(_, competition)| {
            competition.parent_slug.is_empty() && is_league(&competition.format)
        })
        .map(|(index, _)| index)
        .collect();
    leagues.sort_by_key(|&index| {
        let competition = &world.competitions[index];
        (pyramid_key(competition), competition.tier, index)
    });
    leagues
}

fn planned_exchanges(world: &WorldState, leagues: &[usize]) -> Vec<Exchange> {
    let mut exchanges = Vec::new();
    for pair in leagues.windows(2) {
        let upper = pair[0];
        let lower = pair[1];
        let same_ladder = same_pyramid(&world.competitions[upper], &world.competitions[lower]);
        let adjacent =
            world.competitions[lower].tier == world.competitions[upper].tier.saturating_add(1);
        if !same_ladder || !adjacent {
            continue;
        }
        let slots = exchange_slots(&world.competitions[upper], &world.competitions[lower]);
        if slots == 0 {
            continue;
        }
        let upper_id = world.competitions[upper].id;
        let lower_id = world.competitions[lower].id;
        let Some(relegated) = table_edge(world, upper_id, slots, false) else {
            continue;
        };
        let Some(promoted) = table_edge(world, lower_id, slots, true) else {
            continue;
        };
        if relegated.iter().any(|club| promoted.contains(club)) {
            continue;
        }
        exchanges.push(Exchange {
            upper,
            lower,
            promoted,
            relegated,
        });
    }
    exchanges
}

fn is_league(format: &str) -> bool {
    let format = format.to_ascii_lowercase();
    crate::world::format_is_league(&format)
}

fn pyramid_key(competition: &crate::world::Competition) -> String {
    if competition.pyramid_id.is_empty() {
        competition
            .nation_id
            .map(|nation| format!("nation:{}", nation.raw()))
            .unwrap_or_else(|| "nation:none".into())
    } else {
        competition.pyramid_id.clone()
    }
}

fn same_pyramid(upper: &crate::world::Competition, lower: &crate::world::Competition) -> bool {
    pyramid_key(upper) == pyramid_key(lower)
}

fn exchange_slots(upper: &crate::world::Competition, lower: &crate::world::Competition) -> usize {
    let configured = if upper.relegation_slots > 0 {
        upper.relegation_slots
    } else {
        lower.promotion_slots
    };
    let cap = upper.club_ids.len().min(lower.club_ids.len()) / 2;
    usize::from(configured).min(cap)
}

fn sorted_table(
    world: &WorldState,
    competition_id: stadion_core::CompetitionId,
) -> Option<Vec<StandingRow>> {
    let mut rows = world.standings(competition_id)?.to_vec();
    rows.sort_by(|left, right| {
        right
            .points
            .cmp(&left.points)
            .then_with(|| goal_diff(right).cmp(&goal_diff(left)))
            .then(right.goals_for.cmp(&left.goals_for))
    });
    Some(rows)
}

fn table_edge(
    world: &WorldState,
    competition_id: stadion_core::CompetitionId,
    slots: usize,
    top: bool,
) -> Option<Vec<stadion_core::ClubId>> {
    let rows = sorted_table(world, competition_id)?;
    if rows.len() < slots.saturating_mul(2) {
        return None;
    }
    let final_order = world
        .competitions
        .iter()
        .find(|competition| competition.id == competition_id)
        .and_then(|competition| crate::league_phase::multiphase_final_order(world, competition));
    let order: Vec<stadion_core::ClubId> = final_order
        .filter(|order| order.len() == rows.len())
        .unwrap_or_else(|| rows.iter().map(|row| row.club_id).collect());
    let picked = if top {
        order.iter().take(slots).copied().collect()
    } else {
        let start = order.len() - slots;
        order.iter().skip(start).copied().collect()
    };
    Some(picked)
}

fn goal_diff(row: &StandingRow) -> i32 {
    i32::from(row.goals_for) - i32::from(row.goals_against)
}

fn move_clubs(
    clubs: &mut Vec<stadion_core::ClubId>,
    leaving: &[stadion_core::ClubId],
    arriving: &[stadion_core::ClubId],
) {
    clubs.retain(|club| !leaving.contains(club));
    for club in arriving {
        if !clubs.contains(club) {
            clubs.push(*club);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::day::advance_days;
    use crate::pack::{schedule_world_competitions, world_from_pack_value};
    use serde_json::json;

    #[test]
    fn next_season_after_all_played() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [
                { "id": "a", "name": "A", "reputation": 6000, "balance": 500000 },
                { "id": "b", "name": "B", "reputation": 5500, "balance": 500000 },
                { "id": "c", "name": "C", "reputation": 5000, "balance": 500000 },
                { "id": "d", "name": "D", "reputation": 4800, "balance": 500000 }
            ],
            "athletes": [
                { "id": "a1", "teamId": "a", "currentAbility": 12, "potentialAbility": 15,
                  "attributes": { "finishing": 12, "shooting": 11, "passing": 10, "tackling": 9, "positioning": 10, "pace": 11, "stamina": 12 } },
                { "id": "b1", "teamId": "b", "currentAbility": 11, "potentialAbility": 14,
                  "attributes": { "finishing": 11, "shooting": 10, "passing": 10, "tackling": 10, "positioning": 10, "pace": 10, "stamina": 11 } }
            ],
            "competitions": [{
                "id": "league", "format": "league_round_robin", "legs": 1, "tier": 1,
                "teamIds": ["a", "b", "c", "d"]
            }]
        });
        let mut world = world_from_pack_value(pack, 7, 2026).unwrap();
        schedule_world_competitions(&mut world);
        let days = world
            .fixtures
            .iter()
            .map(|f| f.day_index)
            .max()
            .unwrap_or(0)
            + 1;
        advance_days(&mut world, days);
        assert!(world.fixtures.iter().all(|f| f.played));
        let summary = start_next_season(&mut world).unwrap();
        assert_eq!(summary.season_year, 2027);
        assert!(summary.fixture_count > 0);
        assert!(world.fixtures.iter().all(|f| !f.played));
    }

    #[test]
    fn promotion_swaps_the_configured_slots() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [
                { "id": "a", "name": "A", "reputation": 6000, "balance": 1, "countryId": "FIC" },
                { "id": "b", "name": "B", "reputation": 5000, "balance": 1, "countryId": "FIC" },
                { "id": "c", "name": "C", "reputation": 4000, "balance": 1, "countryId": "FIC" },
                { "id": "d", "name": "D", "reputation": 3000, "balance": 1, "countryId": "FIC" },
                { "id": "e", "name": "E", "reputation": 2000, "balance": 1, "countryId": "FIC" },
                { "id": "f", "name": "F", "reputation": 1500, "balance": 1, "countryId": "FIC" },
                { "id": "g", "name": "G", "reputation": 1200, "balance": 1, "countryId": "FIC" },
                { "id": "h", "name": "H", "reputation": 1000, "balance": 1, "countryId": "FIC" }
            ],
            "athletes": [],
            "competitions": [
                {
                    "id": "div1",
                    "format": "league_round_robin",
                    "tier": 1,
                    "teamIds": ["a", "b", "c", "d"],
                    "relegationSlots": 1,
                    "pyramidId": "country:FIC"
                },
                {
                    "id": "div2",
                    "format": "league_round_robin",
                    "tier": 2,
                    "teamIds": ["e", "f", "g", "h"],
                    "promotionSlots": 1,
                    "pyramidId": "country:FIC"
                }
            ]
        });
        let mut world = world_from_pack_value(pack, 1, 2026).unwrap();
        write_table(&mut world, 0, &[(0, 9), (1, 6), (2, 3), (3, 0)]);
        write_table(&mut world, 1, &[(4, 9), (5, 6), (6, 3), (7, 0)]);
        let outcomes = division_outcomes(&world);
        assert_eq!(outcomes[0].champion, stadion_core::ClubId::from_raw(0));
        assert_eq!(outcomes[0].champion_points, 9);
        assert!(outcomes[0].promoted.is_empty());
        assert_eq!(
            outcomes[0].relegated,
            vec![stadion_core::ClubId::from_raw(3)]
        );
        assert_eq!(
            outcomes[1].promoted,
            vec![stadion_core::ClubId::from_raw(4)]
        );
        assert!(outcomes[1].relegated.is_empty());
        apply_promotion_relegation(&mut world);
        let div1 = &world.competitions[0].club_ids;
        let div2 = &world.competitions[1].club_ids;
        assert!(div1.contains(&stadion_core::ClubId::from_raw(4)));
        assert!(!div1.contains(&stadion_core::ClubId::from_raw(3)));
        assert!(div2.contains(&stadion_core::ClubId::from_raw(3)));
        assert!(!div2.contains(&stadion_core::ClubId::from_raw(4)));
    }

    fn write_table(world: &mut WorldState, competition_index: usize, rows: &[(u32, u16)]) {
        let competition_id = world.competitions[competition_index].id;
        let table = world.standings_mut(competition_id).unwrap();
        for (index, (club, points)) in rows.iter().enumerate() {
            table[index] = StandingRow {
                club_id: stadion_core::ClubId::from_raw(*club),
                played: 3,
                won: *points / 3,
                drawn: 0,
                lost: 3 - (*points / 3),
                goals_for: *points,
                goals_against: 0,
                points: *points,
            };
        }
    }
}
