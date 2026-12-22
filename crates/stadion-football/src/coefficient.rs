//! South American club and nation coefficients.
//!
//! Points come from played matches across the seasons. Continental matches and
//! later knockout rounds weigh more than domestic matches. The nation
//! coefficient ranks the countries and decides how many places each country
//! receives in the continental competitions.

use crate::world::{Competition, WorldState};
use serde::{Deserialize, Serialize};
use stadion_core::ClubId;
use std::collections::{BTreeMap, BTreeSet, HashMap};

/// Club ranking window.
const WINDOW_SEASONS: u16 = 5;
/// Nation coefficients use the last ten seasons, with less weight for older seasons.
const NATION_WINDOW_SEASONS: u16 = 10;
const MAIN_CUP: &str = "sa_continental_cup";
const SECONDARY_CUP: &str = "sa_sudamericana";

pub const SOUTH_AMERICA: &[&str] = &[
    "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
];

/// Weighted points earned by one club in one season. Points are stored in thousandths.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CoefficientRecord {
    pub season_year: u16,
    pub club_slug: String,
    pub nation_slug: String,
    pub points_milli: u32,
    pub continental_points_milli: u32,
    pub played_continental: bool,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NationCoefficientView {
    pub rank: usize,
    pub nation: String,
    pub nation_name: String,
    pub coefficient: f64,
    pub main_slots: usize,
    pub secondary_slots: usize,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClubCoefficientView {
    pub rank: usize,
    pub club_id: String,
    pub club_name: String,
    pub nation: String,
    pub coefficient: f64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoefficientRankingView {
    pub nations: Vec<NationCoefficientView>,
    pub clubs: Vec<ClubCoefficientView>,
}

fn base_slug(slug: &str) -> &str {
    slug.split("__PHASE__").next().unwrap_or(slug)
}

fn south_american(code: &str) -> bool {
    SOUTH_AMERICA
        .iter()
        .any(|item| item.eq_ignore_ascii_case(code))
}

fn club_nation_code(world: &WorldState, club: ClubId) -> Option<&str> {
    let nation = world.clubs.get(club.index())?.nation_id.index();
    world.nation_slugs.get(nation).map(String::as_str)
}

fn competition_for(world: &WorldState, id: stadion_core::CompetitionId) -> Option<&Competition> {
    world.competitions.iter().find(|comp| comp.id == id)
}

fn slug_for(world: &WorldState, id: stadion_core::CompetitionId) -> &str {
    world
        .competition_slugs
        .get(id.index())
        .map(String::as_str)
        .unwrap_or("")
}

/// Importance of one match, used as a multiplier on its result.
fn match_weight(world: &WorldState, comp: &Competition, slug: &str, round: u16) -> (f64, bool) {
    let base = base_slug(slug);
    let knockout = (slug.contains("Knockout") || slug.contains("Mata-mata"))
        || comp.format.contains("knockout");
    if base == MAIN_CUP {
        if knockout {
            let max_round = world
                .fixtures
                .iter()
                .filter(|fixture| fixture.competition_id == comp.id)
                .map(|fixture| fixture.round)
                .max()
                .unwrap_or(round)
                .max(1);
            let progress = f64::from(round.min(max_round)) / f64::from(max_round);
            return (4.0 + 3.0 * progress, true);
        }
        return (3.0, true);
    }
    if base == SECONDARY_CUP {
        if knockout {
            let max_round = world
                .fixtures
                .iter()
                .filter(|fixture| fixture.competition_id == comp.id)
                .map(|fixture| fixture.round)
                .max()
                .unwrap_or(round)
                .max(1);
            let progress = f64::from(round.min(max_round)) / f64::from(max_round);
            return (2.5 + 2.0 * progress, true);
        }
        return (2.0, true);
    }
    if crate::depth::is_continental_pyramid(&comp.pyramid_id) {
        return (2.0, true);
    }
    if comp.format == "super_cup" {
        return (0.8, false);
    }
    if comp.format.contains("knockout") {
        return (1.0, false);
    }
    if crate::depth::is_regional_pyramid(&comp.pyramid_id) || comp.tier > 1 {
        return (0.25, false);
    }
    (0.5, false)
}

fn result_points(scored: u32, conceded: u32) -> f64 {
    if scored > conceded {
        2.0
    } else if scored == conceded {
        1.0
    } else {
        0.0
    }
}

fn add_points(
    totals: &mut HashMap<ClubId, (f64, f64, bool)>,
    club: ClubId,
    points: f64,
    continental: bool,
) {
    let entry = totals.entry(club).or_insert((0.0, 0.0, false));
    entry.0 += points;
    if continental {
        entry.1 += points;
        entry.2 = true;
    }
}

/// Store the coefficient points of the season that is ending.
/// Add results that carried competitions played after the season change to the season they belong to.
pub fn add_carried_coefficients(world: &mut WorldState) {
    let carried = world.carried_competitions.clone();
    for item in carried {
        let pending: std::collections::HashSet<u32> =
            item.pending_fixture_ids.iter().copied().collect();
        let mut totals: HashMap<ClubId, (f64, f64, bool)> = HashMap::new();
        for fixture in world.fixtures.iter().filter(|fixture| {
            fixture.played
                && pending.contains(&fixture.id.raw())
                && crate::carried::carried_season_year(world, fixture.competition_id)
                    == Some(item.season_year)
                && root_matches(world, fixture.competition_id, &item.slug)
        }) {
            let Some(comp) = competition_for(world, fixture.competition_id) else {
                continue;
            };
            let home_nation = club_nation_code(world, fixture.home).unwrap_or("");
            let away_nation = club_nation_code(world, fixture.away).unwrap_or("");
            if !south_american(home_nation) && !south_american(away_nation) {
                continue;
            }
            let slug = slug_for(world, fixture.competition_id);
            let (weight, continental) = match_weight(world, comp, slug, fixture.round);
            if south_american(home_nation) {
                add_points(
                    &mut totals,
                    fixture.home,
                    result_points(fixture.home_goals, fixture.away_goals) * weight,
                    continental,
                );
            }
            if south_american(away_nation) {
                add_points(
                    &mut totals,
                    fixture.away,
                    result_points(fixture.away_goals, fixture.home_goals) * weight,
                    continental,
                );
            }
        }
        for honour in world.honours.iter().filter(|honour| {
            honour.season_year == item.season_year
                && root_matches(world, honour.competition_id, &item.slug)
        }) {
            let slug = base_slug(slug_for(world, honour.competition_id));
            let bonus = if slug == MAIN_CUP {
                12.0
            } else if slug == SECONDARY_CUP {
                8.0
            } else {
                continue;
            };
            add_points(&mut totals, honour.champion, bonus, true);
        }
        for (club, (points, continental_points, played_continental)) in totals {
            let Some(club_slug) = world.club_slugs.get(club.index()).cloned() else {
                continue;
            };
            let Some(nation_slug) = club_nation_code(world, club).map(str::to_string) else {
                continue;
            };
            let points_milli = (points * 1000.0).round().max(0.0) as u32;
            let continental_milli = (continental_points * 1000.0).round().max(0.0) as u32;
            if let Some(record) = world.coefficient_history.iter_mut().find(|record| {
                record.season_year == item.season_year && record.club_slug == club_slug
            }) {
                record.points_milli = record.points_milli.saturating_add(points_milli);
                record.continental_points_milli = record
                    .continental_points_milli
                    .saturating_add(continental_milli);
                record.played_continental |= played_continental;
            } else {
                world.coefficient_history.push(CoefficientRecord {
                    season_year: item.season_year,
                    club_slug,
                    nation_slug,
                    points_milli,
                    continental_points_milli: continental_milli,
                    played_continental,
                });
            }
        }
    }
}

fn root_matches(world: &WorldState, id: stadion_core::CompetitionId, root: &str) -> bool {
    let slug = slug_for(world, id);
    base_slug(slug) == root || slug.starts_with(&format!("{root}__"))
}

pub fn record_season_coefficients(world: &mut WorldState) {
    let season = world.season_year;
    if world
        .coefficient_history
        .iter()
        .any(|record| record.season_year == season)
    {
        return;
    }
    if !world.fixtures.iter().any(|fixture| fixture.played) {
        return;
    }

    let mut totals: HashMap<ClubId, (f64, f64, bool)> = HashMap::new();
    for fixture in world.fixtures.iter().filter(|fixture| fixture.played) {
        let Some(comp) = competition_for(world, fixture.competition_id) else {
            continue;
        };
        let home_nation = club_nation_code(world, fixture.home).unwrap_or("");
        let away_nation = club_nation_code(world, fixture.away).unwrap_or("");
        if !south_american(home_nation) && !south_american(away_nation) {
            continue;
        }
        let slug = slug_for(world, fixture.competition_id);
        let (weight, continental) = match_weight(world, comp, slug, fixture.round);
        if south_american(home_nation) {
            add_points(
                &mut totals,
                fixture.home,
                result_points(fixture.home_goals, fixture.away_goals) * weight,
                continental,
            );
        }
        if south_american(away_nation) {
            add_points(
                &mut totals,
                fixture.away,
                result_points(fixture.away_goals, fixture.home_goals) * weight,
                continental,
            );
        }
    }

    // Bonuses for progress and titles in the continental competitions.
    for honour in world
        .honours
        .iter()
        .filter(|honour| honour.season_year == season)
    {
        let slug = base_slug(slug_for(world, honour.competition_id));
        let bonus = if slug == MAIN_CUP {
            12.0
        } else if slug == SECONDARY_CUP {
            8.0
        } else {
            continue;
        };
        add_points(&mut totals, honour.champion, bonus, true);
    }

    for comp in &world.competitions {
        let slug = slug_for(world, comp.id);
        let base = base_slug(slug);
        if base != MAIN_CUP && base != SECONDARY_CUP {
            continue;
        }
        if !slug.contains("__GROUP__") {
            continue;
        }
        let Some(rows) = world.standings(comp.id) else {
            continue;
        };
        if rows.iter().all(|row| row.played == 0) {
            continue;
        }
        let mut rows: Vec<_> = rows.iter().collect();
        rows.sort_by(|left, right| {
            right
                .points
                .cmp(&left.points)
                .then_with(|| {
                    (i32::from(right.goals_for) - i32::from(right.goals_against))
                        .cmp(&(i32::from(left.goals_for) - i32::from(left.goals_against)))
                })
                .then(right.goals_for.cmp(&left.goals_for))
        });
        let bonus = if base == MAIN_CUP { 4.0 } else { 3.0 };
        for row in rows.into_iter().take(2) {
            add_points(&mut totals, row.club_id, bonus, true);
        }
    }

    let mut records = Vec::new();
    for (club, (points, continental_points, played_continental)) in totals {
        let Some(club_slug) = world.club_slugs.get(club.index()).cloned() else {
            continue;
        };
        let Some(nation_slug) = club_nation_code(world, club).map(str::to_string) else {
            continue;
        };
        records.push(CoefficientRecord {
            season_year: season,
            club_slug,
            nation_slug,
            points_milli: (points * 1000.0).round().max(0.0) as u32,
            continental_points_milli: (continental_points * 1000.0).round().max(0.0) as u32,
            played_continental,
        });
    }
    records.sort_by(|left, right| left.club_slug.cmp(&right.club_slug));
    world.coefficient_history.extend(records);

    let oldest = season.saturating_sub(NATION_WINDOW_SEASONS - 1);
    world
        .coefficient_history
        .retain(|record| record.season_year >= oldest);
}

/// Weight of a season in the nation coefficient.
///
/// The latest recorded season has weight 1. Each earlier season loses one tenth,
/// and seasons ten or more years before the latest one have no weight.
fn nation_season_weight(latest: u16, year: u16) -> f64 {
    if year > latest {
        return 0.0;
    }
    let age = latest - year;
    if age >= NATION_WINDOW_SEASONS {
        return 0.0;
    }
    f64::from(NATION_WINDOW_SEASONS - age) / f64::from(NATION_WINDOW_SEASONS)
}

fn window_years(world: &WorldState) -> BTreeSet<u16> {
    let mut years: Vec<u16> = world
        .coefficient_history
        .iter()
        .map(|record| record.season_year)
        .collect::<BTreeSet<_>>()
        .into_iter()
        .collect();
    years.sort_unstable_by(|left, right| right.cmp(left));
    years
        .into_iter()
        .take(usize::from(WINDOW_SEASONS))
        .collect()
}

fn top_division_clubs(world: &WorldState, nation: usize) -> Vec<ClubId> {
    world
        .competitions
        .iter()
        .filter(|comp| {
            comp.parent_slug.is_empty()
                && comp.nation_id.is_some_and(|id| id.index() == nation)
                && crate::world::format_is_league(&comp.format)
                && comp.tier <= 1
                && !crate::depth::is_regional_pyramid(&comp.pyramid_id)
                && !crate::depth::is_continental_pyramid(&comp.pyramid_id)
        })
        .min_by_key(|comp| comp.tier)
        .map(|comp| comp.club_ids.clone())
        .unwrap_or_default()
}

/// Number of clubs that belong to a country, across all of its divisions.
pub fn nation_club_volume(world: &WorldState, code: &str) -> usize {
    let Some(nation) = world
        .nation_slugs
        .iter()
        .position(|slug| slug.eq_ignore_ascii_case(code))
    else {
        return 0;
    };
    world
        .clubs
        .iter()
        .filter(|club| club.nation_id.index() == nation)
        .count()
}

/// True until a finished season has added match results to the coefficient history.
pub fn ranking_is_empty(world: &WorldState) -> bool {
    world.coefficient_history.is_empty()
}

pub fn nation_coefficients(world: &WorldState) -> Vec<(String, f64)> {
    let empty = ranking_is_empty(world);
    let latest = world
        .coefficient_history
        .iter()
        .map(|record| record.season_year)
        .max()
        .unwrap_or(world.season_year);
    let years: Vec<u16> = (0..NATION_WINDOW_SEASONS)
        .filter_map(|age| latest.checked_sub(age))
        .collect();

    let mut result = Vec::new();
    for code in SOUTH_AMERICA {
        let Some(nation) = world
            .nation_slugs
            .iter()
            .position(|slug| slug.eq_ignore_ascii_case(code))
        else {
            continue;
        };
        let top: BTreeSet<String> = top_division_clubs(world, nation)
            .into_iter()
            .filter_map(|club| world.club_slugs.get(club.index()).cloned())
            .collect();

        let mut earned = 0.0;
        for year in &years {
            let season: Vec<&CoefficientRecord> = world
                .coefficient_history
                .iter()
                .filter(|record| {
                    record.season_year == *year && record.nation_slug.eq_ignore_ascii_case(code)
                })
                .collect();
            let continental: Vec<&&CoefficientRecord> = season
                .iter()
                .filter(|record| record.played_continental)
                .collect();
            let continental_average = if continental.is_empty() {
                0.0
            } else {
                continental
                    .iter()
                    .map(|record| f64::from(record.continental_points_milli) / 1000.0)
                    .sum::<f64>()
                    / continental.len() as f64
            };
            let domestic: Vec<&&CoefficientRecord> = season
                .iter()
                .filter(|record| top.contains(&record.club_slug))
                .collect();
            let domestic_average = if domestic.is_empty() {
                0.0
            } else {
                domestic
                    .iter()
                    .map(|record| {
                        f64::from(
                            record
                                .points_milli
                                .saturating_sub(record.continental_points_milli),
                        ) / 1000.0
                    })
                    .sum::<f64>()
                    / domestic.len() as f64
            };
            earned +=
                (continental_average + domestic_average) * nation_season_weight(latest, *year);
        }

        result.push(((*code).to_string(), earned));
    }
    result.sort_by(|left, right| {
        let by_coefficient = right
            .1
            .partial_cmp(&left.1)
            .unwrap_or(std::cmp::Ordering::Equal);
        if by_coefficient != std::cmp::Ordering::Equal {
            return by_coefficient;
        }
        if empty {
            let by_volume =
                nation_club_volume(world, &right.0).cmp(&nation_club_volume(world, &left.0));
            if by_volume != std::cmp::Ordering::Equal {
                return by_volume;
            }
        }
        left.0.cmp(&right.0)
    });
    result
}

fn club_coefficients(world: &WorldState, nations: &[(String, f64)]) -> Vec<ClubCoefficientView> {
    let years = window_years(world);
    let nation_points: HashMap<&str, f64> = nations
        .iter()
        .map(|(nation, points)| (nation.as_str(), *points))
        .collect();
    let mut own: BTreeMap<String, f64> = BTreeMap::new();
    for record in &world.coefficient_history {
        if years.contains(&record.season_year) {
            *own.entry(record.club_slug.clone()).or_default() +=
                f64::from(record.points_milli) / 1000.0;
        }
    }

    let mut rows = Vec::new();
    for (index, club) in world.clubs.iter().enumerate() {
        let Some(nation) = world.nation_slugs.get(club.nation_id.index()) else {
            continue;
        };
        if !south_american(nation) {
            continue;
        }
        let Some(slug) = world.club_slugs.get(index) else {
            continue;
        };
        let nation_share = nation_points
            .iter()
            .find(|(code, _)| code.eq_ignore_ascii_case(nation))
            .map(|(_, points)| *points)
            .unwrap_or(0.0)
            * 0.2;
        let coefficient = own.get(slug).copied().unwrap_or(0.0) + nation_share;
        rows.push(ClubCoefficientView {
            rank: 0,
            club_id: slug.clone(),
            club_name: club.name.clone(),
            nation: nation.clone(),
            coefficient,
        });
    }
    rows.sort_by(|left, right| {
        right
            .coefficient
            .partial_cmp(&left.coefficient)
            .unwrap_or(std::cmp::Ordering::Equal)
            .then(left.club_name.cmp(&right.club_name))
    });
    for (index, row) in rows.iter_mut().enumerate() {
        row.rank = index + 1;
        row.coefficient = (row.coefficient * 1000.0).round() / 1000.0;
    }
    rows
}

/// Places by position in the nation coefficient ranking.
///
/// The main cup gives more places to the best-ranked nations, as the European
/// Champions League does. The secondary cup gives more places to the lower-ranked
/// nations, as the Europa League and Conference League do, so the combined
/// number of continental places stays closer between nations.
pub fn slots_for_rank(rank: usize, secondary: bool, countries: usize) -> usize {
    let table: &[usize] = if secondary {
        &[2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3]
    } else {
        &[5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 1, 1]
    };
    if rank == 0 {
        return 0;
    }
    let _ = countries;
    table.get(rank - 1).copied().unwrap_or(1)
}

pub fn query_coefficient_ranking(world: &WorldState) -> CoefficientRankingView {
    let nations = nation_coefficients(world);
    let count = nations.len();
    let nation_rows = nations
        .iter()
        .enumerate()
        .map(|(index, (nation, coefficient))| {
            let main_slots = slots_for_rank(index + 1, false, count);
            let secondary_slots = slots_for_rank(index + 1, true, count);
            NationCoefficientView {
                rank: index + 1,
                nation: nation.clone(),
                nation_name: nation.clone(),
                coefficient: (coefficient * 1000.0).round() / 1000.0,
                main_slots,
                secondary_slots,
            }
        })
        .collect();
    let clubs = club_coefficients(world, &nations);
    CoefficientRankingView {
        nations: nation_rows,
        clubs,
    }
}

#[cfg(test)]
mod tests {
    use crate::campaign::{start_campaign, StartCampaignRequest};

    #[test]
    fn continental_places_balance_the_main_and_secondary_cups() {
        let main: Vec<usize> = (1..=12)
            .map(|rank| super::slots_for_rank(rank, false, 12))
            .collect();
        let secondary: Vec<usize> = (1..=12)
            .map(|rank| super::slots_for_rank(rank, true, 12))
            .collect();
        assert_eq!(main, [5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 1, 1]);
        assert_eq!(secondary, [2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3]);
        assert_eq!(main.iter().sum::<usize>(), 32);
        assert_eq!(secondary.iter().sum::<usize>(), 32);
        assert!(main.windows(2).all(|pair| pair[0] >= pair[1]));
        assert!(secondary.windows(2).all(|pair| pair[0] <= pair[1]));

        let combined: Vec<usize> = main
            .iter()
            .zip(&secondary)
            .map(|(main, secondary)| main + secondary)
            .collect();
        assert_eq!(combined, [7, 7, 6, 6, 6, 6, 5, 5, 4, 4, 4, 4]);
    }

    #[test]
    fn nation_weight_decreases_toward_the_past_and_stops_after_ten_seasons() {
        let latest = 2035;
        assert_eq!(super::nation_season_weight(latest, 2035), 1.0);
        let mut previous = 1.0;
        for age in 1..10 {
            let weight = super::nation_season_weight(latest, latest - age);
            assert!(weight < previous, "age {age} weight {weight}");
            assert!(weight > 0.0);
            previous = weight;
        }
        assert!((super::nation_season_weight(latest, 2026) - 0.1).abs() < 1e-9);
        assert_eq!(super::nation_season_weight(latest, 2025), 0.0);
        assert_eq!(super::nation_season_weight(latest, 2010), 0.0);
    }

    #[test]
    fn finished_season_adds_match_results_to_the_coefficients() {
        let nations = [
            "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
        ];
        let mut world = start_campaign(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            generate_nation_codes: nations.iter().map(|code| (*code).to_string()).collect(),
            playable_nation_slugs: vec!["BRA".into()],
            continental_codes: vec!["SA".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        assert!(world.coefficient_history.is_empty());
        let initial = super::query_coefficient_ranking(&world);
        assert!(initial.nations.iter().all(|row| row.coefficient == 0.0));
        assert!(initial.clubs.iter().all(|row| row.coefficient == 0.0));
        assert!(initial.nations.windows(2).all(|pair| {
            super::nation_club_volume(&world, &pair[0].nation)
                >= super::nation_club_volume(&world, &pair[1].nation)
        }));
        assert_eq!(
            initial
                .nations
                .iter()
                .map(|row| row.main_slots)
                .sum::<usize>(),
            32
        );
        assert_eq!(
            initial
                .nations
                .iter()
                .map(|row| row.secondary_slots)
                .sum::<usize>(),
            32
        );
        let brazil = initial
            .nations
            .iter()
            .find(|row| row.nation == "BRA")
            .unwrap();
        assert_eq!(brazil.rank, 1);
        assert!(initial
            .nations
            .iter()
            .all(|row| row.nation == "BRA" || row.main_slots <= brazil.main_slots));
        assert_eq!(
            initial
                .nations
                .iter()
                .map(|row| row.main_slots)
                .collect::<Vec<_>>(),
            [5, 5, 4, 4, 3, 3, 2, 2, 1, 1, 1, 1]
        );
        assert_eq!(
            initial
                .nations
                .iter()
                .map(|row| row.secondary_slots)
                .collect::<Vec<_>>(),
            [2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 3, 3]
        );

        let participants = |slug: &str| -> std::collections::BTreeMap<String, usize> {
            let clubs = world
                .competition_slugs
                .iter()
                .position(|item| item == slug)
                .and_then(|index| {
                    world
                        .competitions
                        .iter()
                        .find(|comp| comp.id.raw() as usize == index)
                })
                .map(|comp| comp.club_ids.clone())
                .unwrap_or_default();
            let mut counts = std::collections::BTreeMap::new();
            for club in clubs {
                if let Some(nation) = super::club_nation_code(&world, club) {
                    *counts.entry(nation.to_ascii_uppercase()).or_default() += 1;
                }
            }
            counts
        };
        let initial_main = participants("sa_continental_cup");
        let initial_secondary = participants("sa_sudamericana");
        for row in &initial.nations {
            let nation = row.nation.to_ascii_uppercase();
            assert_eq!(
                initial_main.get(&nation).copied().unwrap_or(0),
                row.main_slots,
                "{nation} first-season main cup places"
            );
            assert_eq!(
                initial_secondary.get(&nation).copied().unwrap_or(0),
                row.secondary_slots,
                "{nation} first-season secondary cup places"
            );
        }

        crate::day::advance_days(&mut world, 400);
        if !crate::next_season::season_ended(&world) {
            crate::day::advance_days(&mut world, 200);
        }
        crate::next_season::start_next_season(&mut world).expect("next season");

        assert!(world
            .coefficient_history
            .iter()
            .any(|record| record.season_year == 2026 && record.points_milli > 0));
        assert!(world
            .coefficient_history
            .iter()
            .any(|record| record.played_continental && record.continental_points_milli > 0));

        let ranking = super::query_coefficient_ranking(&world);
        assert_eq!(ranking.nations.len(), 12);
        assert!(ranking
            .nations
            .windows(2)
            .all(|pair| pair[0].coefficient >= pair[1].coefficient));
        assert!(ranking
            .clubs
            .windows(2)
            .all(|pair| pair[0].coefficient >= pair[1].coefficient));

        let main = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "sa_continental_cup")
            .and_then(|index| {
                world
                    .competitions
                    .iter()
                    .find(|comp| comp.id.raw() as usize == index)
            })
            .unwrap();
        let secondary = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "sa_sudamericana")
            .and_then(|index| {
                world
                    .competitions
                    .iter()
                    .find(|comp| comp.id.raw() as usize == index)
            })
            .unwrap();
        assert_eq!(secondary.club_ids.len(), 32);
        assert!(secondary
            .club_ids
            .iter()
            .all(|club| !main.club_ids.contains(club)));
    }
}
