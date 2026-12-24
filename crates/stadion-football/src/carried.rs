//! Competitions that are still running when the next season of the reference
//! nation begins. They keep their fixtures and continue during the new season.

use crate::world::{
    CarriedCompetition, Competition, CupDrawSlot, Fixture, StandingRow, WorldState,
};
use stadion_core::{CompetitionId, FixtureId};
use std::collections::{HashMap, HashSet};

fn days_in_year(year: u16) -> u32 {
    let leap = year % 4 == 0 && (year % 100 != 0 || year % 400 == 0);
    if leap {
        366
    } else {
        365
    }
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

fn root_of_id(world: &WorldState, id: CompetitionId) -> Option<String> {
    let competition = world
        .competitions
        .iter()
        .find(|competition| competition.id == id)?;
    Some(root_slug(competition, &slug_at(world, id)))
}

pub fn is_carried_id(world: &WorldState, id: CompetitionId) -> bool {
    root_of_id(world, id).is_some_and(|root| {
        world
            .carried_competitions
            .iter()
            .any(|carried| carried.slug == root)
    })
}

pub fn carried_season_year(world: &WorldState, id: CompetitionId) -> Option<u16> {
    let root = root_of_id(world, id)?;
    world
        .carried_competitions
        .iter()
        .find(|carried| carried.slug == root)
        .map(|carried| carried.season_year)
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

fn competition_unfinished(world: &WorldState, parent: &Competition) -> bool {
    let slug = slug_at(world, parent.id);
    let ids: HashSet<CompetitionId> = world
        .competitions
        .iter()
        .filter(|competition| root_slug(competition, &slug_at(world, competition.id)) == slug)
        .map(|competition| competition.id)
        .collect();
    let fixtures: Vec<&Fixture> = world
        .fixtures
        .iter()
        .filter(|fixture| ids.contains(&fixture.competition_id))
        .collect();
    let pending_draw = world
        .cup_draws
        .iter()
        .any(|slot| ids.contains(&slot.competition_id) && !slot.done);
    if pending_draw || fixtures.iter().any(|fixture| !fixture.played) {
        return true;
    }
    if fixtures.is_empty() {
        return false;
    }
    if parent.phases.len() > 1 && !crate::league_phase::multiphase_finished(world, parent) {
        return true;
    }
    false
}

pub struct CarrySnapshot {
    roots: Vec<String>,
    competitions: Vec<(String, Competition)>,
    fixtures: Vec<(String, Fixture)>,
    standings: Vec<(String, Vec<StandingRow>)>,
    draws: Vec<(String, CupDrawSlot)>,
    memberships: Vec<(String, Vec<stadion_core::ClubId>)>,
    pending: HashMap<String, Vec<u32>>,
    previous: Vec<CarriedCompetition>,
    season_year: u16,
    shift: u32,
}

/// Remember competitions that have not finished at the history cutoff.
pub fn snapshot_unfinished(world: &WorldState) -> CarrySnapshot {
    snapshot_roots(world, true)
}

/// Snapshot only competitions that are already carried from an earlier season.
pub fn snapshot_existing_carried(world: &WorldState) -> CarrySnapshot {
    snapshot_roots(world, false)
}

fn snapshot_roots(world: &WorldState, include_unfinished: bool) -> CarrySnapshot {
    let mut roots: Vec<String> = world
        .carried_competitions
        .iter()
        .map(|carried| carried.slug.clone())
        .collect();
    if include_unfinished {
        for competition in world
            .competitions
            .iter()
            .filter(|competition| competition.parent_slug.is_empty())
        {
            let slug = slug_at(world, competition.id);
            if crate::definition::is_defined_ahead(world, &slug) {
                continue;
            }
            if competition_unfinished(world, competition) && !roots.contains(&slug) {
                roots.push(slug);
            }
        }
    }

    let belongs =
        |id: CompetitionId| root_of_id(world, id).is_some_and(|root| roots.contains(&root));
    let competitions = world
        .competitions
        .iter()
        .filter(|competition| belongs(competition.id))
        .map(|competition| (slug_at(world, competition.id), competition.clone()))
        .collect();
    let fixtures = world
        .fixtures
        .iter()
        .filter(|fixture| belongs(fixture.competition_id))
        .map(|fixture| (slug_at(world, fixture.competition_id), fixture.clone()))
        .collect();
    let standings = world
        .standings
        .iter()
        .filter(|(id, _)| belongs(*id))
        .map(|(id, rows)| (slug_at(world, *id), rows.clone()))
        .collect::<Vec<_>>();
    let draws = world
        .cup_draws
        .iter()
        .filter(|slot| belongs(slot.competition_id))
        .map(|slot| (slug_at(world, slot.competition_id), slot.clone()))
        .collect();

    let affected_pyramids: HashSet<String> = world
        .competitions
        .iter()
        .filter(|competition| {
            competition.parent_slug.is_empty()
                && crate::world::format_is_league(&competition.format)
                && roots.contains(&slug_at(world, competition.id))
        })
        .map(pyramid_key)
        .collect();
    let memberships = world
        .competitions
        .iter()
        .filter(|competition| {
            competition.parent_slug.is_empty()
                && crate::world::format_is_league(&competition.format)
                && affected_pyramids.contains(&pyramid_key(competition))
        })
        .map(|competition| (slug_at(world, competition.id), competition.club_ids.clone()))
        .collect();

    let mut pending: HashMap<String, Vec<u32>> = HashMap::new();
    for fixture in world.fixtures.iter().filter(|fixture| !fixture.played) {
        if let Some(root) = root_of_id(world, fixture.competition_id) {
            if roots.contains(&root) {
                pending.entry(root).or_default().push(fixture.id.raw());
            }
        }
    }
    for carried in &world.carried_competitions {
        pending
            .entry(carried.slug.clone())
            .or_default()
            .extend(carried.pending_fixture_ids.iter().copied());
    }

    CarrySnapshot {
        roots,
        competitions,
        fixtures,
        standings,
        draws,
        memberships,
        pending,
        previous: world.carried_competitions.clone(),
        season_year: world.season_year,
        shift: days_in_year(world.season_year),
    }
}

impl CarrySnapshot {
    pub fn is_empty(&self) -> bool {
        self.roots.is_empty()
    }
}

/// Mark unfinished competitions before the season change so their partial results are not recorded as final.
pub fn mark_carried_before_rollover(world: &mut WorldState, snapshot: &CarrySnapshot) {
    let mut carried = world.carried_competitions.clone();
    for root in &snapshot.roots {
        if !carried.iter().any(|item| &item.slug == root) {
            carried.push(CarriedCompetition {
                slug: root.clone(),
                season_year: snapshot.season_year,
                day_shift: 0,
                pending_fixture_ids: snapshot.pending.get(root).cloned().unwrap_or_default(),
                fixture_days: Vec::new(),
            });
        }
    }
    world.carried_competitions = carried;
}

fn id_for_slug(world: &WorldState, slug: &str) -> Option<CompetitionId> {
    world
        .competition_slugs
        .iter()
        .position(|item| item == slug)
        .and_then(|index| world.competitions.get(index))
        .map(|competition| competition.id)
}

pub(crate) fn remove_competition_data(world: &mut WorldState, roots: &[String]) {
    let belongs = |world: &WorldState, id: CompetitionId| {
        root_of_id(world, id).is_some_and(|root| roots.contains(&root))
    };
    let ids: HashSet<CompetitionId> = world
        .competitions
        .iter()
        .filter(|competition| belongs(world, competition.id))
        .map(|competition| competition.id)
        .collect();
    world
        .fixtures
        .retain(|fixture| !ids.contains(&fixture.competition_id));
    world
        .cup_draws
        .retain(|slot| !ids.contains(&slot.competition_id));
    world.standings.retain(|(id, _)| !ids.contains(id));

    let child_ids: HashSet<CompetitionId> = world
        .competitions
        .iter()
        .filter(|competition| !competition.parent_slug.is_empty() && belongs(world, competition.id))
        .map(|competition| competition.id)
        .collect();
    if child_ids.is_empty() {
        return;
    }
    let mut competitions = Vec::new();
    let mut slugs = Vec::new();
    let mut remap: HashMap<CompetitionId, CompetitionId> = HashMap::new();
    for (index, competition) in world.competitions.iter().enumerate() {
        if child_ids.contains(&competition.id) {
            continue;
        }
        let new_id = CompetitionId::from_raw(competitions.len() as u32);
        remap.insert(competition.id, new_id);
        let mut copy = competition.clone();
        copy.id = new_id;
        competitions.push(copy);
        slugs.push(
            world
                .competition_slugs
                .get(index)
                .cloned()
                .unwrap_or_default(),
        );
    }
    let remap_id = |id: CompetitionId| remap.get(&id).copied();
    world
        .fixtures
        .retain(|fixture| remap_id(fixture.competition_id).is_some());
    for fixture in &mut world.fixtures {
        fixture.competition_id = remap_id(fixture.competition_id).unwrap_or(fixture.competition_id);
    }
    world
        .cup_draws
        .retain(|slot| remap_id(slot.competition_id).is_some());
    for slot in &mut world.cup_draws {
        slot.competition_id = remap_id(slot.competition_id).unwrap_or(slot.competition_id);
    }
    world.standings.retain(|(id, _)| remap_id(*id).is_some());
    for (id, _) in &mut world.standings {
        *id = remap_id(*id).unwrap_or(*id);
    }
    world
        .honours
        .retain(|honour| remap_id(honour.competition_id).is_some());
    for honour in &mut world.honours {
        honour.competition_id = remap_id(honour.competition_id).unwrap_or(honour.competition_id);
    }
    world.competitions = competitions;
    world.competition_slugs = slugs;
}

/// Put the unfinished competitions back after the new season has been scheduled.
pub fn restore_after_rollover(world: &mut WorldState, snapshot: CarrySnapshot) {
    if snapshot.is_empty() {
        return;
    }
    remove_competition_data(world, &snapshot.roots);

    for (slug, clubs) in &snapshot.memberships {
        if let Some(id) = id_for_slug(world, slug) {
            if let Some(competition) = world.competitions.iter_mut().find(|item| item.id == id) {
                competition.club_ids = clubs.clone();
            }
        }
    }

    let mut slug_ids: HashMap<String, CompetitionId> = HashMap::new();
    for (slug, competition) in &snapshot.competitions {
        if competition.parent_slug.is_empty() {
            if let Some(id) = id_for_slug(world, slug) {
                if let Some(current) = world.competitions.iter_mut().find(|item| item.id == id) {
                    let kept_id = current.id;
                    *current = competition.clone();
                    current.id = kept_id;
                }
                slug_ids.insert(slug.clone(), id);
            }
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

    let mut original_played_days: Vec<(String, u32, u32)> = Vec::new();
    let mut used_fixture_ids: HashSet<u32> = world
        .fixtures
        .iter()
        .map(|fixture| fixture.id.raw())
        .collect();
    let mut next_fixture_id = used_fixture_ids
        .iter()
        .copied()
        .max()
        .unwrap_or(0)
        .saturating_add(1);
    let mut id_remap: HashMap<u32, u32> = HashMap::new();
    for (slug, fixture) in snapshot.fixtures {
        let Some(&competition_id) = slug_ids.get(&slug) else {
            continue;
        };
        let mut fixture = fixture;
        let original = fixture.id.raw();
        if used_fixture_ids.contains(&original) {
            while used_fixture_ids.contains(&next_fixture_id) {
                next_fixture_id = next_fixture_id.saturating_add(1);
            }
            fixture.id = FixtureId::from_raw(next_fixture_id);
            next_fixture_id = next_fixture_id.saturating_add(1);
        }
        id_remap.insert(original, fixture.id.raw());
        used_fixture_ids.insert(fixture.id.raw());
        fixture.competition_id = competition_id;
        if snapshot.shift > 0 && fixture.played && fixture.day_index < snapshot.shift {
            original_played_days.push((slug.clone(), fixture.id.raw(), fixture.day_index));
        }
        fixture.day_index = fixture.day_index.saturating_sub(snapshot.shift);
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
            slot.day_index = slot.day_index.saturating_sub(snapshot.shift);
            world.cup_draws.push(slot);
        }
    }

    let mut carried = Vec::new();
    for root in &snapshot.roots {
        let previous = snapshot.previous.iter().find(|item| &item.slug == root);
        let mut pending_fixture_ids: Vec<u32> = snapshot
            .pending
            .get(root)
            .cloned()
            .unwrap_or_default()
            .into_iter()
            .map(|id| id_remap.get(&id).copied().unwrap_or(id))
            .collect();
        pending_fixture_ids.sort_unstable();
        pending_fixture_ids.dedup();
        carried.push(CarriedCompetition {
            slug: root.clone(),
            season_year: previous
                .map(|item| item.season_year)
                .unwrap_or(snapshot.season_year),
            day_shift: previous.map(|item| item.day_shift).unwrap_or(0) + snapshot.shift,
            pending_fixture_ids,
            fixture_days: Vec::new(),
        });
    }
    for item in &mut carried {
        let ids: HashSet<CompetitionId> = world
            .competitions
            .iter()
            .filter(|competition| {
                root_slug(competition, &slug_at(world, competition.id)) == item.slug
            })
            .map(|competition| competition.id)
            .collect();
        item.fixture_days = world
            .fixtures
            .iter()
            .filter(|fixture| !fixture.played && ids.contains(&fixture.competition_id))
            .map(|fixture| (fixture.id.raw(), fixture.day_index))
            .collect();
        if let Some(previous) = snapshot.previous.iter().find(|old| old.slug == item.slug) {
            for &(id, day) in &previous.fixture_days {
                let id = id_remap.get(&id).copied().unwrap_or(id);
                if is_original_day(day) && !item.fixture_days.iter().any(|(known, _)| *known == id)
                {
                    item.fixture_days.push((id, day));
                }
            }
        }
        for (slug, id, day) in &original_played_days {
            let root = slug.split("__PHASE__").next().unwrap_or(slug);
            if root == item.slug && !item.fixture_days.iter().any(|(known, _)| known == id) {
                item.fixture_days.push((*id, encode_original_day(*day)));
            }
        }
    }
    world.carried_competitions = carried;
}

/// Marks a stored day as the original day of a played fixture from the carried season.
const ORIGINAL_DAY_FLAG: u32 = 1 << 31;

fn encode_original_day(day: u32) -> u32 {
    day | ORIGINAL_DAY_FLAG
}

fn is_original_day(day: u32) -> bool {
    day & ORIGINAL_DAY_FLAG != 0
}

fn decode_original_day(day: u32) -> u32 {
    day & !ORIGINAL_DAY_FLAG
}

fn carried_for_fixture<'a>(
    world: &'a WorldState,
    fixture: &Fixture,
) -> Option<&'a CarriedCompetition> {
    let root = root_of_id(world, fixture.competition_id)?;
    world
        .carried_competitions
        .iter()
        .find(|item| item.slug == root)
}

/// Calendar date shown for a fixture, restoring dates from before the calendar year changed.
pub(crate) fn fixture_display_date(world: &WorldState, fixture: &Fixture) -> String {
    if let Some(carried) = carried_for_fixture(world, fixture) {
        if fixture.played {
            if let Some((_, stored)) = carried
                .fixture_days
                .iter()
                .find(|(id, day)| *id == fixture.id.raw() && is_original_day(*day))
            {
                return crate::calendar::calendar_date(
                    carried.season_year,
                    decode_original_day(*stored),
                );
            }
            if fixture.day_index == 0 && carried.day_shift > 0 {
                if let Some(day) = reconstructed_day(world, fixture, carried) {
                    if day < carried.day_shift {
                        return crate::calendar::calendar_date(carried.season_year, day);
                    }
                }
            }
        }
    }
    if fixture.played && fixture.day_index == 0 {
        if let Some(previous_year) = finished_previous_edition_year(world, fixture) {
            if let Some(day) = reconstructed_days(world, previous_year)
                .get(&fixture.id.raw())
                .copied()
            {
                let shift = days_in_year(previous_year);
                if day < shift {
                    return crate::calendar::calendar_date(previous_year, day);
                }
            }
        }
    }
    crate::calendar::calendar_date(world.season_year, fixture.day_index)
}

/// Previous season of a finished competition whose next edition is still postponed.
fn finished_previous_edition_year(world: &WorldState, fixture: &Fixture) -> Option<u16> {
    if carried_for_fixture(world, fixture).is_some() {
        return None;
    }
    let root = root_of_id(world, fixture.competition_id)?;
    world
        .postponed_editions
        .iter()
        .find(|(slug, edition)| *slug == root && *edition == world.season_year)
        .map(|(_, edition)| edition.saturating_sub(1))
}

fn reconstructed_day(
    world: &WorldState,
    fixture: &Fixture,
    carried: &CarriedCompetition,
) -> Option<u32> {
    reconstructed_days(world, carried.season_year)
        .get(&fixture.id.raw())
        .copied()
}

/// Original day, counted from the carried season, of a played fixture whose day was clamped.
pub(crate) fn original_archived_day(
    world: &WorldState,
    carried: &CarriedCompetition,
    slug: &str,
    round: u16,
    home: stadion_core::ClubId,
    away: stadion_core::ClubId,
) -> Option<u32> {
    let fixture = world.fixtures.iter().find(|item| {
        item.played
            && item.day_index == 0
            && item.round == round
            && item.home == home
            && item.away == away
            && slug_at(world, item.competition_id) == slug
    })?;
    if let Some((_, stored)) = carried
        .fixture_days
        .iter()
        .find(|(id, day)| *id == fixture.id.raw() && is_original_day(*day))
    {
        return Some(decode_original_day(*stored));
    }
    reconstructed_days(world, carried.season_year)
        .get(&fixture.id.raw())
        .copied()
        .filter(|day| *day < carried.day_shift)
}

/// Date of a carried fixture that was archived after its original day was lost.
pub(crate) fn archived_carried_date(
    world: &WorldState,
    season_year: u16,
    slug: &str,
    round: u16,
    home: stadion_core::ClubId,
    away: stadion_core::ClubId,
) -> Option<String> {
    let root = slug.split("__PHASE__").next().unwrap_or(slug);
    let carried = world
        .carried_competitions
        .iter()
        .find(|item| item.slug == root && item.season_year == season_year);
    let postponed_previous = world
        .postponed_editions
        .iter()
        .any(|(slug, edition)| slug == root && edition.saturating_sub(1) == season_year);
    if carried.is_none() && !postponed_previous {
        return None;
    }
    let fixture = world.fixtures.iter().find(|item| {
        item.round == round
            && item.home == home
            && item.away == away
            && slug_at(world, item.competition_id) == slug
    })?;
    let date = fixture_display_date(world, fixture);
    if date == crate::calendar::calendar_date(world.season_year, fixture.day_index)
        && fixture.day_index == 0
    {
        return None;
    }
    Some(date)
}

type RebuiltDays = HashMap<u32, u32>;
type RebuiltDaysCache = Option<(u16, u32, usize, RebuiltDays)>;

thread_local! {
    static REBUILT_DAYS: std::cell::RefCell<RebuiltDaysCache> =
        const { std::cell::RefCell::new(None) };
}

/// Rebuild the calendar of the carried season so dates lost at the year change can be shown.
fn reconstructed_days(world: &WorldState, season_year: u16) -> HashMap<u32, u32> {
    let cached = REBUILT_DAYS.with(|cache| {
        cache
            .borrow()
            .as_ref()
            .and_then(|(year, seed, count, days)| {
                (*year == season_year && *seed == world.seed && *count == world.fixtures.len())
                    .then(|| days.clone())
            })
    });
    if let Some(days) = cached {
        return days;
    }

    let mut copy = world.clone();
    copy.season_year = season_year;
    for fixture in &mut copy.fixtures {
        fixture.played = false;
    }
    crate::calendar::assign_fixture_days_with_slugs(
        &mut copy.fixtures,
        &copy.competitions,
        &copy.competition_slugs,
        season_year,
        copy.seed,
        &crate::calendar::ScheduleConstraints::default(),
    );
    crate::continental_calendar::apply_continental_calendar(&mut copy);
    crate::league_phase::fit_multiphase_calendar(&mut copy);
    let days: HashMap<u32, u32> = copy
        .fixtures
        .iter()
        .map(|fixture| (fixture.id.raw(), fixture.day_index))
        .collect();
    REBUILT_DAYS.with(|cache| {
        *cache.borrow_mut() = Some((season_year, world.seed, world.fixtures.len(), days.clone()));
    });
    days
}

/// Restore carried competitions after the playable season is scheduled again for live draws.
pub fn restore_carried_after_reopen(world: &mut WorldState, mut snapshot: CarrySnapshot) {
    snapshot.shift = 0;
    let previous = snapshot.previous.clone();
    restore_after_rollover(world, snapshot);
    for carried in &mut world.carried_competitions {
        if let Some(old) = previous.iter().find(|item| item.slug == carried.slug) {
            carried.day_shift = old.day_shift;
            carried.season_year = old.season_year;
        }
    }
}

/// Keep fixtures of carried competitions on the dates they had in the previous season.
pub fn keep_carried_dates(world: &mut WorldState) {
    if world.carried_competitions.is_empty() {
        return;
    }

    let carried_index: HashMap<&str, usize> = world
        .carried_competitions
        .iter()
        .enumerate()
        .map(|(index, item)| (item.slug.as_str(), index))
        .collect();
    let mut owner: HashMap<CompetitionId, usize> = HashMap::new();
    for competition in &world.competitions {
        let slug = slug_at(world, competition.id);
        let root = root_slug(competition, &slug);
        if let Some(&index) = carried_index.get(root.as_str()) {
            owner.entry(competition.id).or_insert(index);
        }
    }
    if owner.is_empty() {
        return;
    }

    let saved: Vec<HashMap<u32, u32>> = world
        .carried_competitions
        .iter()
        .map(|item| item.fixture_days.iter().copied().collect())
        .collect();
    let shifts: Vec<u32> = world
        .carried_competitions
        .iter()
        .map(|item| item.day_shift)
        .collect();

    for fixture in world.fixtures.iter_mut().filter(|fixture| !fixture.played) {
        let Some(&index) = owner.get(&fixture.competition_id) else {
            continue;
        };
        if let Some(&day) = saved[index].get(&fixture.id.raw()) {
            // Entries marked as original days belong to played fixtures.
            if !is_original_day(day) {
                fixture.day_index = day;
            }
        } else if shifts[index] > 0 && fixture.day_index >= shifts[index] {
            fixture.day_index -= shifts[index];
        }
    }

    let mut known_days: Vec<HashSet<u32>> = world
        .carried_competitions
        .iter()
        .map(|item| item.fixture_days.iter().map(|(id, _)| *id).collect())
        .collect();
    let mut known_pending: Vec<HashSet<u32>> = world
        .carried_competitions
        .iter()
        .map(|item| item.pending_fixture_ids.iter().copied().collect())
        .collect();
    let played_ids: HashSet<u32> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.played)
        .map(|fixture| fixture.id.raw())
        .collect();

    let mut carried = std::mem::take(&mut world.carried_competitions);
    for fixture in world.fixtures.iter().filter(|fixture| !fixture.played) {
        let Some(&index) = owner.get(&fixture.competition_id) else {
            continue;
        };
        let id = fixture.id.raw();
        let item = &mut carried[index];
        if known_days[index].insert(id) {
            item.fixture_days.push((id, fixture.day_index));
        }
        if !known_pending[index].contains(&id) && !played_ids.contains(&id) {
            known_pending[index].insert(id);
            item.pending_fixture_ids.push(id);
        }
    }
    world.carried_competitions = carried;
}

/// Checks whether a carried competition has finished, using competition ids
/// grouped by root and fixture positions grouped by competition.
fn indexed_carried_finished(
    world: &WorldState,
    root: &str,
    parents: &HashMap<&str, usize>,
    ids_by_root: &HashMap<String, Vec<CompetitionId>>,
    by_competition: &HashMap<CompetitionId, Vec<usize>>,
) -> bool {
    let Some(parent) = parents
        .get(root)
        .and_then(|&position| world.competitions.get(position))
    else {
        return true;
    };
    let ids = ids_by_root.get(root).map(Vec::as_slice).unwrap_or(&[]);
    let pending_draw = world
        .cup_draws
        .iter()
        .any(|slot| ids.contains(&slot.competition_id) && !slot.done);
    if pending_draw {
        return false;
    }
    let mut fixture_count = 0;
    for id in ids {
        if let Some(positions) = by_competition.get(id) {
            for &position in positions {
                fixture_count += 1;
                if !world.fixtures[position].played {
                    return false;
                }
            }
        }
    }
    if fixture_count == 0 {
        return true;
    }
    if parent.phases.len() > 1 && !crate::league_phase::multiphase_finished(world, parent) {
        return false;
    }
    true
}

type CarriedFinishedIndex<'a> = (
    HashMap<&'a str, usize>,
    HashMap<String, Vec<CompetitionId>>,
    HashMap<CompetitionId, Vec<usize>>,
);

fn carried_finished_index(world: &WorldState) -> CarriedFinishedIndex<'_> {
    let mut parents = HashMap::new();
    let mut ids_by_root: HashMap<String, Vec<CompetitionId>> = HashMap::new();
    for (position, competition) in world.competitions.iter().enumerate() {
        let slug = world
            .competition_slugs
            .get(competition.id.index())
            .map(String::as_str)
            .unwrap_or("");
        if competition.parent_slug.is_empty() {
            parents.entry(slug).or_insert(position);
        }
        ids_by_root
            .entry(root_slug(competition, slug))
            .or_default()
            .push(competition.id);
    }
    let by_competition = crate::fixture_index::with_fixture_index(world, |index| {
        world
            .competitions
            .iter()
            .map(|competition| (competition.id, index.competition(competition.id).to_vec()))
            .collect()
    });
    (parents, ids_by_root, by_competition)
}

/// After carried competitions finish, store their results in the season they belong to
/// and schedule the edition for the current season.
pub fn finish_carried_competitions(world: &mut WorldState) {
    if world.carried_competitions.is_empty() {
        return;
    }
    let carried = world.carried_competitions.clone();
    let (parents, ids_by_root, by_competition) = carried_finished_index(world);
    let finished: Vec<CarriedCompetition> = carried
        .iter()
        .filter(|item| {
            indexed_carried_finished(world, &item.slug, &parents, &ids_by_root, &by_competition)
        })
        .cloned()
        .collect();
    if finished.is_empty() {
        return;
    }

    crate::history::record_carried_honours(world);
    let finished_slugs: HashSet<&str> = finished.iter().map(|item| item.slug.as_str()).collect();
    let unfinished: Vec<CarriedCompetition> = carried
        .iter()
        .filter(|item| !finished_slugs.contains(item.slug.as_str()))
        .cloned()
        .collect();
    world.carried_competitions = finished.clone();
    crate::season_archive::merge_carried_into_archive(world);
    crate::coefficients::add_carried_coefficients(world);
    world.carried_competitions = carried.clone();

    let roots: Vec<String> = finished.iter().map(|item| item.slug.clone()).collect();
    let mut postponed_pyramids: HashSet<String> = world
        .competitions
        .iter()
        .filter(|competition| {
            competition.parent_slug.is_empty()
                && crate::world::format_is_league(&competition.format)
                && roots.contains(&slug_at(world, competition.id))
        })
        .map(pyramid_key)
        .collect();
    let unfinished_pyramids: HashSet<String> = world
        .competitions
        .iter()
        .filter(|competition| {
            competition.parent_slug.is_empty()
                && crate::world::format_is_league(&competition.format)
                && unfinished
                    .iter()
                    .any(|item| item.slug == slug_at(world, competition.id))
        })
        .map(pyramid_key)
        .collect();
    postponed_pyramids.retain(|pyramid| !unfinished_pyramids.contains(pyramid));
    crate::next_season::apply_promotion_for_pyramids(world, &postponed_pyramids);

    for root in &roots {
        if crate::definition::is_defined_ahead(world, root) {
            continue;
        }
        if !world
            .postponed_editions
            .iter()
            .any(|(slug, _)| slug == root)
        {
            world
                .postponed_editions
                .push((root.clone(), world.season_year));
        }
    }

    let before: Vec<(String, Vec<stadion_core::ClubId>)> = world
        .competitions
        .iter()
        .filter(|competition| competition.parent_slug.is_empty())
        .map(|competition| (slug_at(world, competition.id), competition.club_ids.clone()))
        .collect();
    // A finished competition only decides entrants of its own continent.
    crate::continental::refresh_continental_entrants_for_roots(world, &roots);
    crate::next_season::refresh_super_cups_after_carried(world);

    let reschedule = roots.clone();
    for (slug, clubs) in before {
        if reschedule.contains(&slug) {
            continue;
        }
        let changed = world.competitions.iter().any(|competition| {
            competition.parent_slug.is_empty()
                && !(competition.format == "super_cup"
                    && !competition.pyramid_id.starts_with("continental:"))
                && slug_at(world, competition.id) == slug
                && competition.club_ids != clubs
        });
        if !changed {
            continue;
        }
        let played = world.competitions.iter().any(|competition| {
            root_slug(competition, &slug_at(world, competition.id)) == slug
                && world
                    .fixtures
                    .iter()
                    .any(|fixture| fixture.competition_id == competition.id && fixture.played)
        });
        if !played
            && !world
                .postponed_editions
                .iter()
                .any(|(postponed, _)| postponed == &slug)
        {
            world.postponed_editions.push((slug, world.season_year));
        }
    }

    world.carried_competitions = unfinished;
    crate::postponed::hide_postponed_editions(world);
}

/// Copy the next edition of the selected competitions from a freshly scheduled world.
pub(crate) fn schedule_selected(world: &mut WorldState, reschedule: &[String]) {
    if reschedule.is_empty() {
        return;
    }
    remove_competition_data(world, reschedule);

    // Calendar generation does not read the squads or the stored history, so the
    // copy used for scheduling leaves them out.
    let athletes = std::mem::take(&mut world.athletes);
    let athlete_slugs = std::mem::take(&mut world.athlete_slugs);
    let market_events = std::mem::take(&mut world.market_events);
    let coefficient_history = std::mem::take(&mut world.coefficient_history);
    let season_archives = std::mem::take(&mut world.season_archives);
    let podiums = std::mem::take(&mut world.podiums);
    let mut scheduled = world.clone();
    world.athletes = athletes;
    world.athlete_slugs = athlete_slugs;
    world.market_events = market_events;
    world.coefficient_history = coefficient_history;
    world.season_archives = season_archives;
    world.podiums = podiums;
    crate::pack::schedule_world_competitions(&mut scheduled);

    for root in reschedule {
        let source_ids: Vec<(CompetitionId, String, bool)> = scheduled
            .competitions
            .iter()
            .filter(|competition| {
                root_slug(competition, &slug_at(&scheduled, competition.id)) == *root
            })
            .map(|competition| {
                (
                    competition.id,
                    slug_at(&scheduled, competition.id),
                    competition.parent_slug.is_empty(),
                )
            })
            .collect();
        let mut map: HashMap<CompetitionId, CompetitionId> = HashMap::new();
        for (source_id, slug, parent) in &source_ids {
            if *parent {
                if let Some(target) = id_for_slug(world, slug) {
                    if let Some(source) = scheduled
                        .competitions
                        .iter()
                        .find(|item| item.id == *source_id)
                    {
                        if let Some(current) =
                            world.competitions.iter_mut().find(|item| item.id == target)
                        {
                            let id = current.id;
                            *current = source.clone();
                            current.id = id;
                        }
                    }
                    map.insert(*source_id, target);
                }
            } else if let Some(source) = scheduled
                .competitions
                .iter()
                .find(|item| item.id == *source_id)
            {
                let target = CompetitionId::from_raw(world.competitions.len() as u32);
                let mut copy = source.clone();
                copy.id = target;
                world.competitions.push(copy);
                world.competition_slugs.push(slug.clone());
                map.insert(*source_id, target);
            }
        }
        let mut used: HashSet<u32> = world
            .fixtures
            .iter()
            .map(|fixture| fixture.id.raw())
            .collect();
        let mut next_id = used.iter().copied().max().unwrap_or(0).saturating_add(1);
        for fixture in scheduled
            .fixtures
            .iter()
            .filter(|fixture| map.contains_key(&fixture.competition_id))
        {
            let mut fixture = fixture.clone();
            fixture.competition_id = map[&fixture.competition_id];
            if used.contains(&fixture.id.raw()) {
                while used.contains(&next_id) {
                    next_id = next_id.saturating_add(1);
                }
                fixture.id = FixtureId::from_raw(next_id);
                next_id = next_id.saturating_add(1);
            }
            used.insert(fixture.id.raw());
            world.fixtures.push(fixture);
        }
        for (id, rows) in &scheduled.standings {
            if let Some(target) = map.get(id) {
                world.standings.retain(|(existing, _)| existing != target);
                world.standings.push((*target, rows.clone()));
            }
        }
        for target in map.values() {
            if world.standings.iter().any(|(id, _)| id == target) {
                continue;
            }
            let Some(competition) = world
                .competitions
                .iter()
                .find(|competition| competition.id == *target)
            else {
                continue;
            };
            if !crate::world::format_is_league(&competition.format) {
                continue;
            }
            let rows = competition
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
            world.standings.push((*target, rows));
        }
        for slot in scheduled
            .cup_draws
            .iter()
            .filter(|slot| map.contains_key(&slot.competition_id))
        {
            let mut slot = slot.clone();
            slot.competition_id = map[&slot.competition_id];
            world.cup_draws.push(slot);
        }
    }
}
