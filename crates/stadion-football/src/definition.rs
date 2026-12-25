//! Definition dates decide when the next edition of a competition receives its
//! participants, fixtures and draw dates.
//!
//! Each nation defines its competitions on its own day, in the second half of
//! the month before its season starts, so the definitions do not all fall on
//! the same day. A continent defines its competitions on the day immediately
//! before the earliest definition date of its nations, so national calendars
//! already know the continental dates they must leave free.
//! The datapack can set `calendar.definitionDate` for a competition.

use crate::world::{Competition, CupDrawSlot, Fixture, StandingRow, WorldState};
use stadion_core::CompetitionId;
use std::collections::{HashMap, HashSet};

fn days_in_year(year: u16) -> u32 {
    if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) {
        366
    } else {
        365
    }
}

fn days_in_month(year: u16, month: u8) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if days_in_year(year) == 366 => 29,
        2 => 28,
        _ => 30,
    }
}

fn month_start(year: u16, month: u8) -> u32 {
    (1..month.clamp(1, 12))
        .map(|m| days_in_month(year, m))
        .sum()
}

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

fn is_world(competition: &Competition) -> bool {
    crate::depth::is_world_pyramid(&competition.pyramid_id)
}

fn world_edition_pending(world: &WorldState, slug: &str, edition_year: u16) -> bool {
    if world.honours.iter().any(|honour| {
        honour.season_year == edition_year
            && world
                .competition_slugs
                .get(honour.competition_id.index())
                .is_some_and(|item| item == slug)
    }) {
        return false;
    }
    let ids: HashSet<CompetitionId> = world
        .competitions
        .iter()
        .filter(|competition| root_slug(competition, &slug_at(world, competition.id)) == slug)
        .map(|competition| competition.id)
        .collect();
    !world
        .fixtures
        .iter()
        .any(|fixture| ids.contains(&fixture.competition_id))
}

fn continent_of(competition: &Competition) -> Option<String> {
    competition
        .pyramid_id
        .trim()
        .strip_prefix("continental:")
        .or_else(|| competition.pyramid_id.trim().strip_prefix("Continental:"))
        .map(|code| code.to_ascii_uppercase())
}

fn parse_month_day(value: &str) -> Option<(u8, u8)> {
    let (month, day) = value.trim().split_once('-')?;
    let month = month.parse::<u8>().ok()?;
    let day = day.parse::<u8>().ok()?;
    ((1..=12).contains(&month) && (1..=31).contains(&day)).then_some((month, day))
}

fn nation_code(world: &WorldState, competition: &Competition) -> Option<String> {
    let nation = competition.nation_id?;
    world
        .nation_slugs
        .get(nation.index())
        .map(|code| code.to_ascii_uppercase())
}

fn is_top_league(candidate: &Competition) -> bool {
    candidate.parent_slug.is_empty()
        && candidate.tier == 1
        && candidate.format != "super_cup"
        && crate::world::format_is_league(&candidate.format)
        && !is_continental(candidate)
        && !candidate.pyramid_id.starts_with("region:")
}

/// Continent of each nation, from the continental competitions and their country lists.
fn nation_continents(world: &WorldState) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for continent in ["SA", "EU", "NA", "AS", "AF", "OC"] {
        for code in crate::continental_calendar::continent_countries(continent) {
            map.insert((*code).to_string(), continent.to_string());
        }
    }
    for competition in &world.competitions {
        let Some(continent) = continent_of(competition) else {
            continue;
        };
        for club in &competition.club_ids {
            if let Some(nation) = world
                .clubs
                .get(club.index())
                .and_then(|row| world.nation_slugs.get(row.nation_id.index()))
            {
                map.entry(nation.to_ascii_uppercase())
                    .or_insert_with(|| continent.clone());
            }
        }
    }
    map
}

/// First month of the season of each nation, from its top division.
fn nation_start_months(world: &WorldState) -> HashMap<String, u8> {
    let mut starts = HashMap::new();
    for candidate in world.competitions.iter().filter(|c| is_top_league(c)) {
        if let Some(code) = nation_code(world, candidate) {
            starts
                .entry(code)
                .or_insert(candidate.start_month.clamp(1, 12));
        }
    }
    starts
}

/// Default definition date of a nation: a day in the second half of the month
/// before its season starts. Nations that share a season start are spread over
/// those days in code order.
fn nation_definition_dates(world: &WorldState) -> HashMap<String, (u8, u8)> {
    let starts = nation_start_months(world);
    let mut by_month: HashMap<u8, Vec<String>> = HashMap::new();
    for (code, month) in &starts {
        by_month.entry(*month).or_default().push(code.clone());
    }
    let mut dates = HashMap::new();
    for (start_month, mut codes) in by_month {
        codes.sort();
        let month = if start_month == 1 {
            12
        } else {
            start_month - 1
        };
        let count = codes.len().max(1);
        for (index, code) in codes.into_iter().enumerate() {
            // Days 16 to 30 of the month before the season.
            let offset = if count == 1 {
                0
            } else {
                (index * 14) / (count - 1)
            };
            dates.insert(code, (month, 16 + offset as u8));
        }
    }
    dates
}

fn absolute_day(year: u16, month: u8, day: u8) -> i64 {
    let mut days = 0_i64;
    for y in 1..year {
        days += i64::from(days_in_year(y));
    }
    let day = u32::from(day).min(days_in_month(year, month)).max(1);
    days + i64::from(month_start(year, month)) + i64::from(day - 1)
}

fn previous_day(month: u8, day: u8) -> (u8, u8) {
    if day > 1 {
        (month, day - 1)
    } else if month > 1 {
        (month - 1, days_in_month(2027, month - 1) as u8)
    } else {
        (12, 31)
    }
}

/// Month and day on which the edition of `competition` is defined.
pub(crate) fn definition_month_day(world: &WorldState, competition: &Competition) -> (u8, u8) {
    let slug = slug_at(world, competition.id);
    let root = root_slug(competition, &slug);
    if let Some((_, date)) = world
        .definition_dates
        .iter()
        .find(|(known, _)| *known == root || *known == slug)
    {
        if let Some(date) = parse_month_day(date) {
            return date;
        }
    }
    let nations = nation_definition_dates(world);
    if is_world(competition) {
        if let Some(date) = crate::world_competitions::world_definition_month_day(&root) {
            return date;
        }
    }
    if is_continental(competition) {
        let continents = nation_continents(world);
        let continent = continent_of(competition).unwrap_or_default();
        let starts = nation_start_months(world);
        let earliest = nations
            .iter()
            .filter(|(code, _)| continents.get(*code) == Some(&continent))
            .map(|(code, &(month, day))| {
                let start = starts.get(code).copied().unwrap_or(1);
                // A definition month after the season start lies in the previous calendar year.
                let year_offset = if month > start { -1 } else { 0 };
                (year_offset, month, day)
            })
            .min();
        if let Some((_, month, day)) = earliest {
            return previous_day(month, day);
        }
        let start = competition.start_month.clamp(1, 12);
        let month = if start == 1 { 12 } else { start - 1 };
        return previous_day(month, 16);
    }
    if let Some(code) = nation_code(world, competition) {
        if let Some(date) = nations.get(&code) {
            return *date;
        }
    }
    let start = competition.start_month.clamp(1, 12);
    let month = if start == 1 { 12 } else { start - 1 };
    (month, 16)
}

/// Absolute day of the definition date of edition `edition_year`.
fn definition_day(world: &WorldState, competition: &Competition, edition_year: u16) -> i64 {
    let (month, day) = definition_month_day(world, competition);
    let start = competition.start_month.clamp(1, 12);
    // A definition month after the season start belongs to the calendar year before the edition.
    let year = if month > start {
        edition_year.saturating_sub(1)
    } else {
        edition_year
    };
    absolute_day(year, month, day)
}

fn today(world: &WorldState) -> i64 {
    let mut days = 0_i64;
    for y in 1..world.season_year {
        days += i64::from(days_in_year(y));
    }
    days + i64::from(world.day_index)
}

fn definition_reached(world: &WorldState, competition: &Competition, edition_year: u16) -> bool {
    today(world) >= definition_day(world, competition, edition_year)
}

pub(crate) fn is_defined_ahead(world: &WorldState, root: &str) -> bool {
    world.defined_editions.iter().any(|(slug, _)| slug == root)
}

/// Calendar year of the edition now on the pitch. An edition defined before the
/// season change keeps the year it was defined for.
pub(crate) fn edition_calendar_year(world: &WorldState, competition: &Competition) -> u16 {
    let root = root_slug(competition, &slug_at(world, competition.id));
    world
        .defined_editions
        .iter()
        .find(|(slug, _)| *slug == root)
        .map(|(_, year)| *year)
        .filter(|year| *year > world.season_year)
        .unwrap_or(world.season_year)
}

/// Competitions whose edition belongs to a later calendar year than the season year.
/// Day indexes stay counted from the season year; the cup calendar uses this year.
pub(crate) fn cup_calendar_years(world: &WorldState) -> HashMap<CompetitionId, u16> {
    world
        .competitions
        .iter()
        .filter_map(|competition| {
            let year = edition_calendar_year(world, competition);
            (year != world.season_year).then_some((competition.id, year))
        })
        .collect()
}

fn root_finished(world: &WorldState, root: &str) -> bool {
    if world
        .carried_competitions
        .iter()
        .any(|item| item.slug == root)
    {
        return false;
    }
    let ids: HashSet<CompetitionId> = world
        .competitions
        .iter()
        .filter(|competition| root_slug(competition, &slug_at(world, competition.id)) == root)
        .map(|competition| competition.id)
        .collect();
    if world
        .cup_draws
        .iter()
        .any(|slot| ids.contains(&slot.competition_id) && !slot.done)
    {
        return false;
    }
    let fixtures: Vec<&Fixture> = world
        .fixtures
        .iter()
        .filter(|fixture| ids.contains(&fixture.competition_id))
        .collect();
    if fixtures.iter().any(|fixture| !fixture.played) {
        return false;
    }
    if let Some(parent) = world.competitions.iter().find(|competition| {
        competition.parent_slug.is_empty() && slug_at(world, competition.id) == root
    }) {
        if parent.phases.len() > 1
            && !fixtures.is_empty()
            && !crate::league_phase::multiphase_finished(world, parent)
        {
            return false;
        }
    }
    true
}

/// Sources that decide participants must be finished before an edition is defined.
fn sources_finished(world: &WorldState, competition: &Competition, root: &str) -> bool {
    if !root_finished(world, root) {
        return false;
    }
    let continents = nation_continents(world);
    if is_continental(competition) {
        let continent = continent_of(competition).unwrap_or_default();
        return !world.carried_competitions.iter().any(|item| {
            let Some(source) = world.competitions.iter().find(|candidate| {
                candidate.parent_slug.is_empty() && slug_at(world, candidate.id) == item.slug
            }) else {
                return false;
            };
            if is_continental(source) {
                return continent_of(source).as_deref() == Some(continent.as_str());
            }
            nation_code(world, source)
                .and_then(|code| continents.get(&code).cloned())
                .as_deref()
                == Some(continent.as_str())
        });
    }
    if competition.format == "super_cup" {
        return !world.carried_competitions.iter().any(|item| {
            item.slug != root
                && world.competitions.iter().any(|source| {
                    source.parent_slug.is_empty()
                        && slug_at(world, source.id) == item.slug
                        && source.nation_id == competition.nation_id
                        && !is_continental(source)
                })
        });
    }
    true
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

/// Store the results of the current edition in the archive of its season before
/// the next edition replaces its fixtures.
fn archive_current_edition(world: &mut WorldState, root: &str) {
    let year = world
        .carried_competitions
        .iter()
        .find(|item| item.slug == root)
        .map(|item| item.season_year)
        .unwrap_or(world.season_year);
    let saved = world.carried_competitions.clone();
    world.carried_competitions = vec![crate::world::CarriedCompetition {
        slug: root.to_string(),
        season_year: year,
        day_shift: 0,
        pending_fixture_ids: Vec::new(),
        fixture_days: Vec::new(),
    }];
    crate::season_archive::merge_carried_into_archive(world);
    world.carried_competitions = saved;
}

/// Schedule the next edition for `edition_year`, with dates counted from the current season year.
fn schedule_edition(world: &mut WorldState, roots: &[String], edition_year: u16) {
    if roots.is_empty() {
        return;
    }
    if edition_year <= world.season_year {
        crate::carried::schedule_selected(world, roots);
        return;
    }
    let current_year = world.season_year;
    let mut shift = 0;
    for year in current_year..edition_year {
        shift += days_in_year(year);
    }
    let current_day = world.day_index;
    world.season_year = edition_year;
    // Draw dates count from the day the edition is scheduled, so the future edition
    // is scheduled as if it started on the first day of its season year.
    world.day_index = 0;
    // Scheduling removes phase competitions and renumbers the remaining ones, so the
    // fixtures of the other competitions must stay in the state that scheduling updates.
    crate::carried::schedule_selected(world, roots);
    world.season_year = current_year;
    world.day_index = current_day;

    let new_ids: HashSet<CompetitionId> = world
        .competitions
        .iter()
        .filter(|competition| {
            roots.contains(&root_slug(competition, &slug_at(world, competition.id)))
        })
        .map(|competition| competition.id)
        .collect();
    for fixture in world
        .fixtures
        .iter_mut()
        .filter(|fixture| new_ids.contains(&fixture.competition_id))
    {
        fixture.day_index = fixture.day_index.saturating_add(shift);
    }
    for slot in world
        .cup_draws
        .iter_mut()
        .filter(|slot| new_ids.contains(&slot.competition_id))
    {
        slot.day_index = slot.day_index.saturating_add(shift);
    }
}

/// Define editions whose definition date has arrived and whose sources have finished.
/// Continental editions are defined before national editions.
pub fn define_due_editions(world: &mut WorldState) {
    let parents: Vec<(String, Competition)> = world
        .competitions
        .iter()
        .filter(|competition| competition.parent_slug.is_empty())
        .map(|competition| (slug_at(world, competition.id), competition.clone()))
        .collect();

    let mut continental = Vec::new();
    let mut national = Vec::new();
    let mut world_editions = Vec::new();
    for (slug, competition) in &parents {
        if is_defined_ahead(world, slug) {
            continue;
        }
        let postponed = world
            .postponed_editions
            .iter()
            .find(|(candidate, _)| candidate == slug)
            .map(|(_, year)| *year);
        let carried_year = world
            .carried_competitions
            .iter()
            .find(|item| item.slug == *slug)
            .map(|item| item.season_year);

        let (edition_year, ahead) = if let Some(year) = postponed {
            (year, year > world.season_year)
        } else if let Some(year) = carried_year {
            (
                year.saturating_add(1),
                year.saturating_add(1) > world.season_year,
            )
        } else if is_world(competition) {
            // World cups wait for continental champions, so the current season
            // edition is defined on its own date instead of only the next year.
            let current = world.season_year;
            if world_edition_pending(world, slug, current)
                && definition_reached(world, competition, current)
            {
                (current, false)
            } else {
                let next = current.saturating_add(1);
                if !definition_reached(world, competition, next) {
                    continue;
                }
                (next, true)
            }
        } else {
            // The season year changes only when every competition has finished.
            // An edition whose definition date has arrived is defined then, even
            // when that date falls after 1 January and the season year is still the previous one.
            let next = world.season_year.saturating_add(1);
            if !definition_reached(world, competition, next) {
                continue;
            }
            (next, true)
        };
        if !ahead && postponed.is_none() && !is_world(competition) {
            continue;
        }
        if !definition_reached(world, competition, edition_year) {
            continue;
        }
        if !sources_finished(world, competition, slug) {
            continue;
        }
        if competition.format == "super_cup"
            && crate::depth::super_cup_skipped(world, competition)
            && edition_year <= world.season_year
        {
            continue;
        }
        if is_world(competition) {
            if slug == crate::world_competitions::CLUB_WORLD_CUP_ID
                && !crate::world_competitions::club_world_cup_year(edition_year)
            {
                continue;
            }
            if !crate::world_competitions::world_entrants_ready(world, slug, edition_year) {
                continue;
            }
            world_editions.push((slug.clone(), edition_year, ahead));
        } else if is_continental(competition) {
            if competition.format != "super_cup" {
                let continent = continent_of(competition).unwrap_or_default();
                if !crate::coefficients::access_list_ready(world, &continent, edition_year) {
                    continue;
                }
            }
            continental.push((slug.clone(), edition_year, ahead));
        } else {
            national.push((slug.clone(), edition_year, ahead, competition.clone()));
        }
    }
    if continental.is_empty() && national.is_empty() && world_editions.is_empty() {
        return;
    }

    crate::history::record_decided_honours(world);

    // A continental super cup is played by two champions. Its edition is defined only
    // after both are recorded, so no other club ever takes their place.
    // An edition whose season before ended without two champions is not played.
    let mut not_played = Vec::new();
    continental.retain(|(slug, year, _)| {
        if crate::continental::super_cup_entrants_known(world, slug, *year) {
            return true;
        }
        if *year <= world.season_year
            && !crate::continental::super_cup_waits_for_champions(world, slug, *year)
        {
            not_played.push(slug.clone());
        }
        false
    });
    world
        .postponed_editions
        .retain(|(slug, _)| !not_played.contains(slug));
    // A lower continental level takes the clubs left by the higher levels.
    // Its edition waits until those higher editions of the same year are defined.
    let due = continental.clone();
    continental.retain(|(slug, year, _)| {
        crate::continental::higher_levels_ready(world, slug, *year, &due)
    });
    if continental.is_empty() && national.is_empty() && world_editions.is_empty() {
        return;
    }

    let define_group = |world: &mut WorldState, group: Vec<(String, u16, bool)>| {
        let mut by_year: HashMap<(u16, bool), Vec<String>> = HashMap::new();
        for (slug, year, ahead) in group {
            by_year.entry((year, ahead)).or_default().push(slug);
        }
        let mut keys: Vec<_> = by_year.keys().copied().collect();
        keys.sort();
        for key in keys {
            let roots = by_year.remove(&key).unwrap_or_default();
            let (edition_year, ahead) = key;
            if ahead {
                for root in &roots {
                    let year = world.season_year;
                    crate::coefficients::record_edition(world, root, year);
                    archive_current_edition(world, root);
                }
            }
            schedule_edition(world, &roots, edition_year);
            world
                .postponed_editions
                .retain(|(slug, _)| !roots.contains(slug));
            if ahead {
                for root in roots {
                    if !world.defined_editions.iter().any(|(slug, _)| *slug == root) {
                        world.defined_editions.push((root, edition_year));
                    }
                }
            }
        }
    };

    let earlier_dates = snapshot_defined_dates(world);
    if !continental.is_empty() {
        // Only the editions defined now receive their entrants, each for its own
        // edition year. Competitions of other continents keep the clubs they have.
        let due: Vec<String> = continental
            .iter()
            .map(|(slug, _, _)| slug.clone())
            .collect();
        let edition_year = continental
            .iter()
            .map(|(_, year, _)| *year)
            .max()
            .unwrap_or(world.season_year);
        crate::continental::refresh_continental_qualifiers_of(world, &due, edition_year);
        for (slug, year, _) in &continental {
            crate::continental::set_super_cup_entrants(world, slug, *year);
        }
        define_group(world, continental);
        let continental_dates = snapshot_defined_dates(world);
        crate::continental_calendar::apply_continental_calendar(world);
        restore_defined_dates(world, &continental_dates);
    }

    if !world_editions.is_empty() {
        crate::world_competitions::record_continental_ranking(world);
        for (slug, year, _) in &world_editions {
            crate::world_competitions::fill_world_entrants(world, slug, *year);
        }
        define_group(world, world_editions);
        crate::world_competitions::apply_world_calendar(world);
    }

    if !national.is_empty() {
        let mut pyramids = HashSet::new();
        for (_, year, ahead, competition) in &national {
            if *ahead
                && *year > world.season_year
                && crate::world::format_is_league(&competition.format)
            {
                pyramids.insert(pyramid_key(competition));
            }
        }
        // Promotion and relegation of a pyramid happen once, when its next edition is defined.
        let already: HashSet<String> = world
            .defined_editions
            .iter()
            .filter_map(|(slug, _)| {
                world
                    .competitions
                    .iter()
                    .find(|competition| {
                        competition.parent_slug.is_empty()
                            && slug_at(world, competition.id) == *slug
                    })
                    .filter(|competition| crate::world::format_is_league(&competition.format))
                    .map(pyramid_key)
            })
            .collect();
        pyramids.retain(|pyramid| !already.contains(pyramid));
        crate::next_season::apply_promotion_for_pyramids(world, &pyramids);
        crate::next_season::refresh_super_cups_after_carried(world);
        let group = national
            .into_iter()
            .map(|(slug, year, ahead, _)| (slug, year, ahead))
            .collect();
        define_group(world, group);
        crate::next_season::sync_defined_super_cups(world);
    }
    let defined_dates = snapshot_defined_dates(world);
    crate::continental_calendar::apply_continental_calendar(world);
    crate::world_competitions::apply_world_calendar(world);
    crate::league_phase::fit_multiphase_calendar(world);
    restore_defined_dates(world, &defined_dates);
    restore_defined_dates(world, &earlier_dates);
    crate::carried::keep_carried_dates(world);
}

/// Dates of the fixtures and draws of editions defined before the season change.
pub struct DefinedDates {
    fixtures: HashMap<u32, u32>,
    draws: HashMap<(String, u16), u32>,
}

impl DefinedDates {
    /// Whether the snapshot holds the date of this fixture.
    pub(crate) fn holds(&self, fixture: &Fixture) -> bool {
        self.fixtures.contains_key(&fixture.id.raw())
    }
}

fn defined_ahead_ids(world: &WorldState) -> HashSet<CompetitionId> {
    if world.defined_editions.is_empty() {
        return HashSet::new();
    }
    world
        .competitions
        .iter()
        .filter(|competition| {
            is_defined_ahead(
                world,
                &root_slug(competition, &slug_at(world, competition.id)),
            )
        })
        .map(|competition| competition.id)
        .collect()
}

/// Remember the dates that editions defined ahead received when they were scheduled.
pub fn snapshot_defined_dates(world: &WorldState) -> DefinedDates {
    let ids = defined_ahead_ids(world);
    if ids.is_empty() {
        return DefinedDates {
            fixtures: HashMap::new(),
            draws: HashMap::new(),
        };
    }
    DefinedDates {
        fixtures: world
            .fixtures
            .iter()
            .filter(|fixture| !fixture.played && ids.contains(&fixture.competition_id))
            .map(|fixture| (fixture.id.raw(), fixture.day_index))
            .collect(),
        draws: world
            .cup_draws
            .iter()
            .filter(|slot| !slot.done && ids.contains(&slot.competition_id))
            .map(|slot| {
                (
                    (slug_at(world, slot.competition_id), slot.round),
                    slot.day_index,
                )
            })
            .collect(),
    }
}

/// Put back the dates of editions defined ahead after calendar adjustments that
/// use the current season year moved them into that year.
pub fn restore_defined_dates(world: &mut WorldState, dates: &DefinedDates) {
    if dates.fixtures.is_empty() && dates.draws.is_empty() {
        return;
    }
    let ids = defined_ahead_ids(world);
    for fixture in world
        .fixtures
        .iter_mut()
        .filter(|fixture| !fixture.played && ids.contains(&fixture.competition_id))
    {
        if let Some(&day) = dates.fixtures.get(&fixture.id.raw()) {
            fixture.day_index = day;
        }
    }
    let slug_of_id: HashMap<CompetitionId, String> =
        ids.iter().map(|&id| (id, slug_at(world, id))).collect();
    for slot in world
        .cup_draws
        .iter_mut()
        .filter(|slot| !slot.done && ids.contains(&slot.competition_id))
    {
        let Some(slug) = slug_of_id.get(&slot.competition_id) else {
            continue;
        };
        if let Some(&day) = dates.draws.get(&(slug.clone(), slot.round)) {
            slot.day_index = day;
        }
    }
}

/// Editions defined before the season change, saved so the season change keeps them.
pub struct DefinedSnapshot {
    roots: Vec<String>,
    competitions: Vec<(String, Competition)>,
    fixtures: Vec<(String, Fixture)>,
    standings: Vec<(String, Vec<StandingRow>)>,
    draws: Vec<(String, CupDrawSlot)>,
    shift: u32,
}

pub fn snapshot_defined(world: &WorldState) -> DefinedSnapshot {
    let roots: Vec<String> = world
        .defined_editions
        .iter()
        .map(|(slug, _)| slug.clone())
        .collect();
    let belongs = |id: CompetitionId| {
        world
            .competitions
            .iter()
            .find(|competition| competition.id == id)
            .is_some_and(|competition| roots.contains(&root_slug(competition, &slug_at(world, id))))
    };
    DefinedSnapshot {
        competitions: world
            .competitions
            .iter()
            .filter(|competition| belongs(competition.id))
            .map(|competition| (slug_at(world, competition.id), competition.clone()))
            .collect(),
        fixtures: world
            .fixtures
            .iter()
            .filter(|fixture| belongs(fixture.competition_id))
            .map(|fixture| (slug_at(world, fixture.competition_id), fixture.clone()))
            .collect(),
        standings: world
            .standings
            .iter()
            .filter(|(id, _)| belongs(*id))
            .map(|(id, rows)| (slug_at(world, *id), rows.clone()))
            .collect(),
        draws: world
            .cup_draws
            .iter()
            .filter(|slot| belongs(slot.competition_id))
            .map(|slot| (slug_at(world, slot.competition_id), slot.clone()))
            .collect(),
        roots,
        shift: days_in_year(world.season_year),
    }
}

/// Put editions defined before the season change back after the new season was scheduled.
pub fn restore_defined(world: &mut WorldState, snapshot: DefinedSnapshot, shift_dates: bool) {
    if snapshot.roots.is_empty() {
        world.defined_editions.clear();
        return;
    }
    let shift = if shift_dates { snapshot.shift } else { 0 };
    crate::carried::remove_competition_data(world, &snapshot.roots);

    let mut slug_ids: HashMap<String, CompetitionId> = HashMap::new();
    for (slug, competition) in &snapshot.competitions {
        if !competition.parent_slug.is_empty() {
            continue;
        }
        if let Some(index) = world.competition_slugs.iter().position(|item| item == slug) {
            let id = CompetitionId::from_raw(index as u32);
            if let Some(current) = world.competitions.iter_mut().find(|item| item.id == id) {
                let kept = current.id;
                *current = competition.clone();
                current.id = kept;
            }
            slug_ids.insert(slug.clone(), id);
        }
    }
    for (slug, competition) in &snapshot.competitions {
        if competition.parent_slug.is_empty() {
            continue;
        }
        let id = CompetitionId::from_raw(world.competitions.len() as u32);
        let mut copy = competition.clone();
        copy.id = id;
        world.competitions.push(copy);
        world.competition_slugs.push(slug.clone());
        slug_ids.insert(slug.clone(), id);
    }
    let mut used: HashSet<u32> = world
        .fixtures
        .iter()
        .map(|fixture| fixture.id.raw())
        .collect();
    let mut next_id = used.iter().copied().max().unwrap_or(0).saturating_add(1);
    for (slug, fixture) in snapshot.fixtures {
        let Some(&competition_id) = slug_ids.get(&slug) else {
            continue;
        };
        let mut fixture = fixture;
        if used.contains(&fixture.id.raw()) {
            while used.contains(&next_id) {
                next_id += 1;
            }
            fixture.id = stadion_core::FixtureId::from_raw(next_id);
            next_id += 1;
        }
        used.insert(fixture.id.raw());
        fixture.competition_id = competition_id;
        fixture.day_index = fixture.day_index.saturating_sub(shift);
        world.fixtures.push(fixture);
    }
    for (slug, rows) in snapshot.standings {
        if let Some(&id) = slug_ids.get(&slug) {
            world.standings.retain(|(existing, _)| *existing != id);
            world.standings.push((id, rows));
        }
    }
    for (slug, slot) in snapshot.draws {
        if let Some(&id) = slug_ids.get(&slug) {
            let mut slot = slot;
            slot.competition_id = id;
            slot.day_index = slot.day_index.saturating_sub(shift);
            world.cup_draws.push(slot);
        }
    }
    world
        .postponed_editions
        .retain(|(slug, _)| !snapshot.roots.contains(slug));
    if shift_dates {
        world.defined_editions.clear();
    }
}

/// Pyramids whose promotion and relegation were applied when their next edition was defined.
pub(crate) fn pyramids_defined_ahead(world: &WorldState) -> HashSet<String> {
    world
        .defined_editions
        .iter()
        .filter_map(|(slug, _)| {
            world
                .competitions
                .iter()
                .find(|competition| {
                    competition.parent_slug.is_empty() && slug_at(world, competition.id) == *slug
                })
                .filter(|competition| {
                    crate::world::format_is_league(&competition.format)
                        && !is_continental(competition)
                })
                .map(pyramid_key)
        })
        .collect()
}

#[cfg(test)]
mod defined_ahead_cup_tests {
    use crate::campaign::{start_campaign, StartCampaignRequest};
    use crate::world::WorldState;

    fn date(world: &WorldState, day: u32) -> String {
        crate::calendar::calendar_date(world.season_year, day)
    }

    fn cup_id(world: &WorldState, slug: &str) -> stadion_core::CompetitionId {
        let index = world
            .competition_slugs
            .iter()
            .position(|item| item == slug)
            .unwrap_or_else(|| panic!("{slug} is missing"));
        world.competitions[index].id
    }

    fn round_dates(world: &WorldState, slug: &str, round: u16) -> Vec<String> {
        let id = cup_id(world, slug);
        let mut days: Vec<String> = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id == id && fixture.round == round)
            .map(|fixture| date(world, fixture.day_index))
            .collect();
        days.sort();
        days.dedup();
        days
    }

    fn last_round(world: &WorldState, slug: &str) -> u16 {
        let id = cup_id(world, slug);
        world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id == id)
            .map(|fixture| fixture.round)
            .max()
            .unwrap_or(0)
    }

    #[test]
    fn calendar_year_cup_finals_stay_inside_their_own_year() {
        let mut world = start_campaign(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            generate_nation_codes: ["KOR", "USA", "NZL", "MEX"]
                .iter()
                .map(|code| (*code).to_string())
                .collect(),
            playable_nation_slugs: vec!["KOR".into()],
            continental_codes: vec!["AS".into(), "NA".into(), "OC".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let mut finals = std::collections::BTreeMap::<&str, String>::new();
        for _ in 0..20 {
            crate::day::advance_days(&mut world, 20);
            for slug in ["kor_cup", "usa_cup", "nzl_cup"] {
                let last = last_round(&world, slug);
                let dates = round_dates(&world, slug, last);
                // The next edition is defined later and starts in the following year.
                // Keep the last round that still belongs to the 2026 cup.
                if dates.iter().all(|day| day.as_str() < "2027-02-01") {
                    if let Some(day) = dates.iter().max() {
                        finals.insert(slug, day.clone());
                    }
                }
            }
        }
        for slug in ["kor_cup", "usa_cup", "nzl_cup"] {
            let day = finals.get(slug).cloned().unwrap_or_default();
            assert!(
                day.starts_with("2026-12"),
                "{slug} final should stay in December 2026, got {day}"
            );
        }
        let usa_in_cup = world.competitions.iter().any(|comp| {
            world
                .competition_slugs
                .get(comp.id.index())
                .is_some_and(|slug| slug == "na_continental_cup")
                && comp.club_ids.iter().any(|club| {
                    world
                        .clubs
                        .get(club.index())
                        .and_then(|club| world.nation_slugs.get(club.nation_id.index()))
                        .is_some_and(|nation| nation == "USA")
                })
        });
        assert!(usa_in_cup, "USA clubs should enter the North American cup");
    }

    #[test]
    fn oceania_next_edition_is_defined_before_the_season_year_changes() {
        let mut world = start_campaign(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            generate_nation_codes: ["AUS", "NZL", "ENG"]
                .iter()
                .map(|code| (*code).to_string())
                .collect(),
            playable_nation_slugs: vec!["NZL".into()],
            continental_codes: vec!["OC".into(), "EU".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        crate::day::advance_days(&mut world, 500);
        assert_eq!(world.season_year, 2026);
        assert!(
            world
                .defined_editions
                .iter()
                .any(|(slug, year)| slug == "oc_continental_cup" && *year == 2027),
            "Oceania 2027 should be defined while the season year is still 2026: {:?}",
            world.defined_editions
        );
        let dates: Vec<String> = world
            .fixtures
            .iter()
            .filter(|fixture| {
                world
                    .competition_slugs
                    .get(fixture.competition_id.index())
                    .is_some_and(|slug| slug.starts_with("oc_continental_cup"))
            })
            .map(|fixture| date(&world, fixture.day_index))
            .collect();
        assert!(
            dates.iter().any(|day| day.starts_with("2027-")),
            "Oceania 2027 should already have dates: {dates:?}"
        );
    }

    /// A national cup defined in December keeps the calendar of its own year
    /// while the season year has not changed yet.
    #[test]
    fn national_cups_defined_ahead_keep_their_own_year() {
        let mut world = start_campaign(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            generate_nation_codes: ["ARG", "BRA"]
                .iter()
                .map(|code| (*code).to_string())
                .collect(),
            playable_nation_slugs: vec!["BRA".into()],
            continental_codes: vec!["SA".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        while date(&world, world.day_index).as_str() < "2027-12-15" {
            crate::day::advance_days(&mut world, 1);
        }
        assert_eq!(world.season_year, 2026);
        assert!(
            world
                .defined_editions
                .iter()
                .any(|(slug, year)| slug == "arg_copa" && *year == 2027),
            "arg_copa 2027 should be defined before the season change: {:?}",
            world.defined_editions
        );
        assert!(
            world
                .defined_editions
                .iter()
                .any(|(slug, year)| slug == "bra_copa" && *year == 2027),
            "bra_copa 2027 should be defined before the season change: {:?}",
            world.defined_editions
        );

        let arg_second = round_dates(&world, "arg_copa", 2);
        assert!(
            arg_second
                .last()
                .is_some_and(|day| day.starts_with("2027-05")),
            "arg_copa 2027 second round should still be playing in May, got {arg_second:?}"
        );
        let arg_final = round_dates(&world, "arg_copa", last_round(&world, "arg_copa"));
        assert_eq!(arg_final.len(), 1, "arg_copa final: {arg_final:?}");
        assert!(
            arg_final[0].as_str() >= "2027-11-20" && arg_final[0].as_str() <= "2027-12-15",
            "arg_copa 2027 final should be in December, got {}",
            arg_final[0]
        );

        let bra_second = round_dates(&world, "bra_copa", 2);
        assert!(
            bra_second
                .first()
                .is_some_and(|day| day.as_str() >= "2027-03-20" && day.as_str() < "2027-04-15"),
            "bra_copa 2027 second round should open around April, got {bra_second:?}"
        );
        assert!(
            bra_second
                .last()
                .is_some_and(|day| day.as_str() >= "2027-05-01"),
            "bra_copa 2027 second round should not finish as soon as the draw, got {bra_second:?}"
        );
        let bra_fourth = round_dates(&world, "bra_copa", 4);
        assert!(
            bra_fourth
                .first()
                .is_some_and(|day| day.starts_with("2027-08")),
            "bra_copa 2027 fourth round should stay in August, got {bra_fourth:?}"
        );
        let bra_final = round_dates(&world, "bra_copa", last_round(&world, "bra_copa"));
        assert_eq!(bra_final.len(), 1, "bra_copa final: {bra_final:?}");
        assert!(
            bra_final[0].as_str() >= "2027-11-20" && bra_final[0].as_str() <= "2027-12-15",
            "bra_copa 2027 final should be in December, got {}",
            bra_final[0]
        );

        let continental_final = world
            .fixtures
            .iter()
            .filter(|fixture| {
                world
                    .competition_slugs
                    .get(fixture.competition_id.index())
                    .is_some_and(|slug| slug.starts_with("sa_continental_cup"))
                    && date(&world, fixture.day_index).starts_with("2027-11")
            })
            .map(|fixture| date(&world, fixture.day_index))
            .max()
            .expect("South American final of 2027");
        for final_day in [&arg_final[0], &bra_final[0]] {
            assert!(
                final_day.as_str() > continental_final.as_str(),
                "cup final {final_day} should follow the continental final {continental_final}"
            );
        }
    }
}
