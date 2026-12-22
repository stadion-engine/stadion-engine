//! Next editions wait for the season start of their own country and for the
//! competitions that decide their champions and qualified clubs.

use crate::world::{Competition, WorldState};
use stadion_core::{CompetitionId, NationId};
use std::collections::{HashMap, HashSet};

fn slug_at(world: &WorldState, id: CompetitionId) -> String {
    world
        .competition_slugs
        .get(id.index())
        .cloned()
        .unwrap_or_default()
}

fn root_slug(competition: &Competition, slug: &str) -> String {
    if competition.parent_slug.is_empty() {
        slug.to_string()
    } else {
        competition
            .parent_slug
            .split("__PHASE__")
            .next()
            .unwrap_or(&competition.parent_slug)
            .to_string()
    }
}

fn is_continental(competition: &Competition) -> bool {
    crate::depth::is_continental_pyramid(&competition.pyramid_id)
}

fn continent_of(competition: &Competition) -> Option<String> {
    competition
        .pyramid_id
        .trim()
        .strip_prefix("continental:")
        .or_else(|| competition.pyramid_id.trim().strip_prefix("Continental:"))
        .map(|code| code.to_ascii_uppercase())
}

fn pyramid_key(competition: &Competition) -> String {
    if competition.pyramid_id.is_empty() {
        competition
            .nation_id
            .map(|nation| format!("nation:{}", nation.raw()))
            .unwrap_or_else(|| "nation:none".into())
    } else {
        competition.pyramid_id.clone()
    }
}

fn parents(world: &WorldState) -> Vec<(String, Competition)> {
    world
        .competitions
        .iter()
        .filter(|competition| competition.parent_slug.is_empty())
        .map(|competition| (slug_at(world, competition.id), competition.clone()))
        .collect()
}

fn month_start(year: u16, month: u8) -> u32 {
    let month = match month {
        0 => 1,
        month => month.min(12),
    };
    let mut day = 0;
    for current in 1..u32::from(month) {
        day += match current {
            1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
            4 | 6 | 9 | 11 => 30,
            2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
            2 => 28,
            _ => 30,
        };
    }
    day
}

/// Continent of each nation, taken from the clubs entered in continental competitions.
fn nation_continents(world: &WorldState) -> HashMap<NationId, String> {
    let mut map = HashMap::new();
    for competition in &world.competitions {
        let Some(continent) = continent_of(competition) else {
            continue;
        };
        for club in &competition.club_ids {
            if let Some(row) = world.clubs.get(club.index()) {
                map.entry(row.nation_id)
                    .or_insert_with(|| continent.clone());
            }
        }
    }
    map
}

fn is_top_league(candidate: &Competition) -> bool {
    candidate.parent_slug.is_empty()
        && candidate.tier == 1
        && candidate.format != "super_cup"
        && crate::world::format_is_league(&candidate.format)
        && !is_continental(candidate)
        && !candidate.pyramid_id.starts_with("region:")
}

fn top_league_starts(world: &WorldState) -> HashMap<NationId, u8> {
    let mut starts = HashMap::new();
    for candidate in &world.competitions {
        if !is_top_league(candidate) {
            continue;
        }
        if let Some(nation) = candidate.nation_id {
            starts.entry(nation).or_insert(candidate.start_month);
        }
    }
    starts
}

fn country_start_month(
    world: &WorldState,
    competition: &Competition,
    starts: &HashMap<NationId, u8>,
) -> u8 {
    if is_continental(competition) {
        let mut nations = HashSet::new();
        for club in &competition.club_ids {
            if let Some(row) = world.clubs.get(club.index()) {
                nations.insert(row.nation_id);
            }
        }
        if let Some(continent) = continent_of(competition) {
            for other in world.competitions.iter().filter(|other| {
                other.parent_slug.is_empty()
                    && continent_of(other).as_deref() == Some(continent.as_str())
            }) {
                for club in &other.club_ids {
                    if let Some(row) = world.clubs.get(club.index()) {
                        nations.insert(row.nation_id);
                    }
                }
            }
        }
        let months: Vec<u8> = nations
            .into_iter()
            .filter_map(|nation| starts.get(&nation).copied())
            .map(|month| if month == 0 { 1 } else { month })
            .collect();
        if let Some(month) = months.into_iter().min() {
            return month;
        }
        return competition.start_month;
    }
    let Some(nation) = competition.nation_id else {
        return world
            .competitions
            .iter()
            .find(|candidate| candidate.nation_id.is_none() && is_top_league(candidate))
            .map(|league| league.start_month)
            .unwrap_or(competition.start_month);
    };
    starts
        .get(&nation)
        .copied()
        .unwrap_or(competition.start_month)
}

fn opening_reached(
    world: &WorldState,
    competition: &Competition,
    edition_year: u16,
    starts: &HashMap<NationId, u8>,
) -> bool {
    if world.season_year > edition_year {
        return true;
    }
    if world.season_year < edition_year {
        return false;
    }
    world.day_index
        >= month_start(
            world.season_year,
            country_start_month(world, competition, starts),
        )
}

fn carried_roots(world: &WorldState) -> HashSet<String> {
    world
        .carried_competitions
        .iter()
        .map(|item| item.slug.clone())
        .collect()
}

fn source_unfinished(
    _world: &WorldState,
    competition: &Competition,
    slug: &str,
    carried: &HashSet<String>,
    continents: &HashMap<NationId, String>,
    sources: &[(String, Competition)],
) -> bool {
    if carried.contains(slug) {
        return true;
    }
    if is_continental(competition) {
        let Some(continent) = continent_of(competition) else {
            return false;
        };
        return sources.iter().any(|(source_slug, source)| {
            if !carried.contains(source_slug) {
                return false;
            }
            if is_continental(source) {
                return continent_of(source).as_deref() == Some(continent.as_str());
            }
            source
                .nation_id
                .and_then(|nation| continents.get(&nation))
                .is_some_and(|code| code == &continent)
        });
    }

    if competition.format == "super_cup" {
        return sources.iter().any(|(source_slug, source)| {
            carried.contains(source_slug)
                && source.nation_id == competition.nation_id
                && !is_continental(source)
                && source_slug != slug
        });
    }

    if crate::world::format_is_league(&competition.format) {
        let pyramid = pyramid_key(competition);
        return sources.iter().any(|(source_slug, source)| {
            carried.contains(source_slug)
                && crate::world::format_is_league(&source.format)
                && pyramid_key(source) == pyramid
        });
    }

    sources.iter().any(|(source_slug, source)| {
        carried.contains(source_slug)
            && source.nation_id == competition.nation_id
            && !is_continental(source)
            && (crate::world::format_is_league(&source.format) || source_slug == slug)
    })
}

/// After the season change, hold back next editions that belong to a later
/// country season or that still depend on unfinished competitions.
pub fn postpone_after_rollover(world: &mut WorldState) {
    let carried = carried_roots(world);
    let continents = nation_continents(world);
    let starts = top_league_starts(world);
    let sources = parents(world);
    let edition_year = world.season_year;
    let mut postponed = world.postponed_editions.clone();
    for (slug, competition) in &sources {
        let later = !opening_reached(world, competition, edition_year, &starts);
        let waiting = source_unfinished(world, competition, slug, &carried, &continents, &sources);
        if !(later || waiting || carried.contains(slug.as_str())) {
            continue;
        }
        if !postponed.iter().any(|(existing, _)| existing == slug) {
            postponed.push((slug.clone(), edition_year));
        }
    }
    world.postponed_editions = postponed;
    hide_postponed_editions(world);
}

/// Remove fixtures of next editions that are still waiting to be scheduled.
/// Finished fixtures of the previous edition stay available.
pub fn hide_postponed_editions(world: &mut WorldState) {
    if world.postponed_editions.is_empty() {
        return;
    }
    let carried = carried_roots(world);
    let postponed: HashSet<&str> = world
        .postponed_editions
        .iter()
        .map(|(slug, _)| slug.as_str())
        .filter(|slug| !carried.contains(*slug))
        .collect();
    if postponed.is_empty() {
        return;
    }
    let ids: HashSet<CompetitionId> = world
        .competitions
        .iter()
        .filter(|competition| {
            let root = root_slug(competition, &slug_at(world, competition.id));
            postponed.contains(root.as_str())
        })
        .map(|competition| competition.id)
        .collect();
    world
        .fixtures
        .retain(|fixture| fixture.played || !ids.contains(&fixture.competition_id));
    world
        .cup_draws
        .retain(|slot| slot.done || !ids.contains(&slot.competition_id));
}

fn move_past_dates(world: &mut WorldState, roots: &[String]) {
    for root in roots {
        let root_ids: HashSet<CompetitionId> = world
            .competitions
            .iter()
            .filter(|competition| root_slug(competition, &slug_at(world, competition.id)) == *root)
            .map(|competition| competition.id)
            .collect();
        let first = world
            .fixtures
            .iter()
            .filter(|fixture| !fixture.played && root_ids.contains(&fixture.competition_id))
            .map(|fixture| fixture.day_index)
            .chain(
                world
                    .cup_draws
                    .iter()
                    .filter(|slot| !slot.done && root_ids.contains(&slot.competition_id))
                    .map(|slot| slot.day_index),
            )
            .min();
        let Some(first) = first else {
            continue;
        };
        if first >= world.day_index {
            continue;
        }
        let shift = world.day_index - first;
        for fixture in world
            .fixtures
            .iter_mut()
            .filter(|fixture| !fixture.played && root_ids.contains(&fixture.competition_id))
        {
            fixture.day_index = fixture.day_index.saturating_add(shift);
        }
        for slot in world
            .cup_draws
            .iter_mut()
            .filter(|slot| !slot.done && root_ids.contains(&slot.competition_id))
        {
            slot.day_index = slot.day_index.saturating_add(shift);
        }
    }
}

/// Schedule postponed editions whose country season has started and whose
/// source competitions have finished.
pub fn open_ready_editions(world: &mut WorldState) {
    if world.postponed_editions.is_empty() {
        return;
    }
    let carried = carried_roots(world);
    let continents = nation_continents(world);
    let starts = top_league_starts(world);
    let parents = parents(world);
    let mut ready = Vec::new();
    for (slug, year) in &world.postponed_editions {
        let Some((_, competition)) = parents.iter().find(|(candidate, _)| candidate == slug) else {
            ready.push(slug.clone());
            continue;
        };
        if carried.contains(slug) {
            continue;
        }
        if !opening_reached(world, competition, *year, &starts) {
            continue;
        }
        if source_unfinished(world, competition, slug, &carried, &continents, &parents) {
            continue;
        }
        ready.push(slug.clone());
    }
    if ready.is_empty() {
        hide_postponed_editions(world);
        return;
    }

    world
        .postponed_editions
        .retain(|(slug, _)| !ready.contains(slug));
    let unplayed_competitions: HashSet<CompetitionId> = world
        .fixtures
        .iter()
        .filter(|fixture| !fixture.played)
        .map(|fixture| fixture.competition_id)
        .collect();
    let mut roots_with_unplayed: HashSet<String> = HashSet::new();
    for competition in &world.competitions {
        if unplayed_competitions.contains(&competition.id) {
            roots_with_unplayed.insert(root_slug(competition, &slug_at(world, competition.id)));
        }
    }
    let still_postponed: HashSet<&str> = world
        .postponed_editions
        .iter()
        .map(|(slug, _)| slug.as_str())
        .collect();
    let ready_set: HashSet<&str> = ready.iter().map(String::as_str).collect();
    let protected: Vec<(CompetitionId, Vec<stadion_core::ClubId>)> = world
        .competitions
        .iter()
        .filter(|competition| competition.parent_slug.is_empty())
        .filter(|competition| {
            !(competition.format == "super_cup"
                && !competition.pyramid_id.starts_with("continental:"))
        })
        .filter(|competition| {
            let slug = slug_at(world, competition.id);
            if ready_set.contains(slug.as_str()) || still_postponed.contains(slug.as_str()) {
                return false;
            }
            roots_with_unplayed.contains(&slug) || carried.contains(&slug)
        })
        .map(|competition| (competition.id, competition.club_ids.clone()))
        .collect();
    crate::continental::refresh_continental_qualifiers(world);
    crate::next_season::refresh_super_cups_after_carried(world);
    crate::continental::refresh_continental_super_cups(world);
    for (id, clubs) in protected {
        if let Some(competition) = world
            .competitions
            .iter_mut()
            .find(|competition| competition.id == id)
        {
            competition.club_ids = clubs;
        }
    }
    let existing: Vec<String> = ready
        .into_iter()
        .filter(|slug| parents.iter().any(|(candidate, _)| candidate == slug))
        .collect();
    crate::carried::schedule_selected(world, &existing);
    move_past_dates(world, &existing);
    hide_postponed_editions(world);
}

pub fn has_postponed_editions(world: &WorldState) -> bool {
    !world.postponed_editions.is_empty()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fixtures_of(world: &WorldState, slug: &str) -> Vec<(String, bool, Vec<String>)> {
        let ids: HashSet<CompetitionId> = world
            .competitions
            .iter()
            .filter(|competition| root_slug(competition, &slug_at(world, competition.id)) == slug)
            .map(|competition| competition.id)
            .collect();
        world
            .fixtures
            .iter()
            .filter(|fixture| ids.contains(&fixture.competition_id))
            .map(|fixture| {
                let name = |club: stadion_core::ClubId| {
                    world
                        .club_slugs
                        .get(club.index())
                        .cloned()
                        .unwrap_or_default()
                };
                (
                    crate::calendar::calendar_date(world.season_year, fixture.day_index),
                    fixture.played,
                    vec![name(fixture.home), name(fixture.away)],
                )
            })
            .collect()
    }

    #[test]
    fn england_next_edition_waits_for_august_and_finished_sources() {
        let mut world = crate::campaign::start_campaign(crate::campaign::StartCampaignRequest {
            seed: 42,
            season_year: 2027,
            generate_nation_codes: vec!["BRA".into(), "ENG".into(), "ARG".into()],
            playable_nation_slugs: vec!["BRA".into(), "ENG".into()],
            continental_codes: vec!["SA".into(), "EU".into()],
            history_years: 1,
            history_direction: crate::campaign::HistoryDirection::Past,
            history_reference_nation: Some("BRA".into()),
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        assert!(
            world
                .postponed_editions
                .iter()
                .any(|(slug, _)| slug == "eng_supercopa"),
            "England super cup should wait"
        );
        assert!(
            fixtures_of(&world, "eng_supercopa")
                .iter()
                .all(|item| item.1 || !item.0.starts_with("2027-08")),
            "next super cup should not be scheduled in January"
        );

        for _ in 0..230 {
            crate::day::advance_days(&mut world, 1);
            let date = crate::calendar::calendar_date(world.season_year, world.day_index);
            if date.as_str() >= "2027-08-02" {
                break;
            }
        }
        assert!(
            !world.honours.iter().any(|honour| {
                honour.season_year == 2027
                    && world
                        .competition_slugs
                        .get(honour.competition_id.index())
                        .is_some_and(|slug| slug == "eng_div_1")
            }),
            "the finished previous edition must stay in its own season"
        );
        let league = fixtures_of(&world, "eng_div_1");
        assert_eq!(league.len(), 240);
        assert!(league.iter().all(|item| !item.1));
        for _ in 0..40 {
            crate::day::advance_days(&mut world, 1);
            if crate::calendar::calendar_date(world.season_year, world.day_index).as_str()
                >= "2027-09-02"
            {
                break;
            }
        }
        assert!(world.postponed_editions.is_empty());
        assert!(fixtures_of(&world, "eu_continental_cup")
            .iter()
            .any(|item| !item.1));
        assert!(fixtures_of(&world, "eng_supercopa")
            .iter()
            .any(|item| item.0 == "2027-08-01"));
        assert!(!world
            .postponed_editions
            .iter()
            .any(|(slug, _)| slug == "eng_supercopa"));
    }

    #[test]
    fn national_super_cups_use_recorded_champions_of_previous_season() {
        let mut world = crate::campaign::start_campaign(crate::campaign::StartCampaignRequest {
            seed: 42,
            season_year: 2027,
            generate_nation_codes: vec![
                "BRA".into(),
                "ARG".into(),
                "PER".into(),
                "VEN".into(),
                "COL".into(),
            ],
            playable_nation_slugs: vec!["BRA".into()],
            continental_codes: vec!["SA".into()],
            history_years: 1,
            history_direction: crate::campaign::HistoryDirection::Past,
            history_reference_nation: Some("BRA".into()),
            live_cup_draws: true,
            ..Default::default()
        })
        .unwrap();

        for _ in 0..20 {
            crate::day::advance_days(&mut world, 1);
        }

        let slug_of = |id: CompetitionId| {
            world
                .competition_slugs
                .get(id.index())
                .cloned()
                .unwrap_or_default()
        };
        let honour = |slug: &str| {
            world
                .honours
                .iter()
                .find(|item| item.season_year == 2026 && slug_of(item.competition_id) == slug)
                .map(|item| item.champion)
        };
        let mut checked = 0;
        for competition in &world.competitions {
            if competition.format != "super_cup"
                || competition.pyramid_id.starts_with("continental:")
            {
                continue;
            }
            let fixtures: Vec<_> = world
                .fixtures
                .iter()
                .filter(|fixture| fixture.competition_id == competition.id)
                .collect();
            if fixtures.is_empty() {
                continue;
            }
            let league = world.competitions.iter().find(|other| {
                other.nation_id == competition.nation_id
                    && other.parent_slug.is_empty()
                    && other.tier == 1
                    && crate::world::format_is_league(&other.format)
            });
            let cup = world
                .competitions
                .iter()
                .filter(|other| {
                    other.nation_id == competition.nation_id
                        && other.parent_slug.is_empty()
                        && crate::world::format_is_cup(&other.format)
                        && other.format != "super_cup"
                })
                .max_by_key(|other| other.club_ids.len());
            let (Some(league), Some(cup)) = (league, cup) else {
                continue;
            };
            let league_slug = slug_of(league.id);
            let (Some(champion), Some(cup_winner)) =
                (honour(&league_slug), honour(&slug_of(cup.id)))
            else {
                continue;
            };
            let opponent = if cup_winner == champion {
                crate::season_archive::podium_places(&world, 2026, &league_slug)
                    .into_iter()
                    .find(|club| *club != champion)
                    .unwrap_or(cup_winner)
            } else {
                cup_winner
            };
            let mut expected = vec![champion, opponent];
            expected.sort_by_key(|club| club.index());
            let mut actual: Vec<_> = fixtures
                .iter()
                .flat_map(|fixture| [fixture.home, fixture.away])
                .collect();
            actual.sort_by_key(|club| club.index());
            actual.dedup();
            let name = |club: stadion_core::ClubId| {
                world
                    .club_slugs
                    .get(club.index())
                    .cloned()
                    .unwrap_or_default()
            };
            assert_eq!(
                actual.iter().copied().map(name).collect::<Vec<_>>(),
                expected.iter().copied().map(name).collect::<Vec<_>>(),
                "{}",
                slug_of(competition.id)
            );
            checked += 1;
        }
        assert!(checked >= 5, "checked {checked} national super cups");
    }

    #[test]
    fn brazil_super_cup_keeps_previous_champions_after_days_advance() {
        let mut world = crate::campaign::start_campaign(crate::campaign::StartCampaignRequest {
            seed: 42,
            season_year: 2027,
            generate_nation_codes: vec!["BRA".into(), "ENG".into()],
            playable_nation_slugs: vec!["BRA".into()],
            continental_codes: vec!["SA".into(), "EU".into()],
            history_years: 1,
            history_direction: crate::campaign::HistoryDirection::Past,
            history_reference_nation: Some("BRA".into()),
            live_cup_draws: true,
            ..Default::default()
        })
        .unwrap();

        let champion_of = |world: &WorldState, slug: &str| {
            world
                .honours
                .iter()
                .find(|honour| {
                    honour.season_year == 2026
                        && world
                            .competition_slugs
                            .get(honour.competition_id.index())
                            .is_some_and(|item| item == slug)
                })
                .map(|honour| {
                    world
                        .club_slugs
                        .get(honour.champion.index())
                        .cloned()
                        .unwrap_or_default()
                })
                .unwrap_or_else(|| panic!("missing 2026 champion of {slug}"))
        };
        let league_champion = champion_of(&world, "bra_serie_a");
        let cup_champion = champion_of(&world, "bra_copa");
        let initial = fixtures_of(&world, "bra_supercopa");
        assert_eq!(initial.len(), 1);

        for _ in 0..18 {
            crate::day::advance_days(&mut world, 1);
        }

        let played = fixtures_of(&world, "bra_supercopa");
        assert_eq!(played.len(), 1, "{played:?}");
        assert!(played[0].1, "super cup should have been played: {played:?}");
        let mut teams = played[0].2.clone();
        teams.sort();
        let mut expected = vec![league_champion, cup_champion];
        expected.sort();
        if expected[0] != expected[1] {
            assert_eq!(teams, expected, "initial fixture: {initial:?}");
        } else {
            assert!(teams.contains(&expected[0]), "{played:?}");
        }
    }
}
