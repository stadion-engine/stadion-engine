//! Previous seasons: final tables and match results, stored compressed.
//!
//! Each finished season is compressed on its own. Opening one season decompresses
//! only that season, and the response contains only the requested competition.

use crate::world::{format_is_cup, Fixture, StandingRow, WorldState};
use serde::{Deserialize, Serialize};
use stadion_core::{ClubId, CompetitionId};
use std::collections::HashMap;

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct SeasonArchiveBlob {
    pub season_year: u16,
    pub compressed: Vec<u8>,
}

/// Places 1 to 4 of one competition in one season.
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Eq)]
pub struct PodiumRecord {
    pub season_year: u16,
    pub competition_slug: String,
    pub places: Vec<ClubId>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct ArchivedTable {
    slug: String,
    name: String,
    parent_slug: String,
    rows: Vec<StandingRow>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
struct ArchivedFixture {
    slug: String,
    round: u16,
    day_index: u32,
    home: ClubId,
    away: ClubId,
    home_goals: u32,
    away_goals: u32,
    home_pens: Option<u32>,
    away_pens: Option<u32>,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
struct SeasonArchive {
    tables: Vec<ArchivedTable>,
    fixtures: Vec<ArchivedFixture>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryClubDto {
    pub club_id: String,
    pub name: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryStandingDto {
    pub position: usize,
    pub club_id: String,
    pub name: String,
    pub played: u16,
    pub won: u16,
    pub drawn: u16,
    pub lost: u16,
    pub score_for: u16,
    pub score_against: u16,
    pub points: u16,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryTableDto {
    pub competition_id: String,
    pub name: String,
    pub rows: Vec<HistoryStandingDto>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HistoryFixtureDto {
    pub competition_id: String,
    pub competition_name: String,
    pub round: u16,
    pub date: String,
    pub home_id: String,
    pub home_name: String,
    pub away_id: String,
    pub away_name: String,
    pub home_score: u32,
    pub away_score: u32,
    pub home_pens: Option<u32>,
    pub away_pens: Option<u32>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonHistoryDto {
    pub season_year: u16,
    pub competition_id: String,
    pub available: bool,
    pub tables: Vec<HistoryTableDto>,
    pub fixtures: Vec<HistoryFixtureDto>,
}

fn slug_of(world: &WorldState, id: CompetitionId) -> String {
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

fn club_name(world: &WorldState, id: ClubId) -> String {
    world
        .clubs
        .get(id.index())
        .map(|club| club.name.clone())
        .unwrap_or_else(|| club_slug(world, id))
}

fn sort_rows(rows: &mut [StandingRow]) {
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
}

fn capture(world: &WorldState) -> SeasonArchive {
    let mut tables = Vec::new();
    for competition in &world.competitions {
        let Some(rows) = world.standings(competition.id) else {
            continue;
        };
        if rows.is_empty() || format_is_cup(&competition.format) {
            continue;
        }
        let mut rows = rows.to_vec();
        sort_rows(&mut rows);
        tables.push(ArchivedTable {
            slug: slug_of(world, competition.id),
            name: competition.name.clone(),
            parent_slug: competition.parent_slug.clone(),
            rows,
        });
    }

    let slugs: HashMap<CompetitionId, String> = world
        .competitions
        .iter()
        .map(|competition| (competition.id, slug_of(world, competition.id)))
        .collect();
    let fixtures = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.played)
        .map(|fixture| ArchivedFixture {
            slug: slugs
                .get(&fixture.competition_id)
                .cloned()
                .unwrap_or_else(|| fixture.competition_id.to_string()),
            round: fixture.round,
            day_index: fixture.day_index,
            home: fixture.home,
            away: fixture.away,
            home_goals: fixture.home_goals,
            away_goals: fixture.away_goals,
            home_pens: fixture.home_pens,
            away_pens: fixture.away_pens,
        })
        .collect();
    SeasonArchive { tables, fixtures }
}

fn belongs_to(slug: &str, parent_slug: &str, competition: &str) -> bool {
    slug == competition
        || parent_slug == competition
        || slug.starts_with(&format!("{competition}__"))
}

fn is_side_phase_slug(slug: &str) -> bool {
    slug.contains("__GROUP__") || slug.contains("__PHASE__Prelim")
}

/// Knockout child that decides the competition, ignoring groups and preliminaries.
pub(crate) fn deciding_knockout_id(
    world: &WorldState,
    parent: &crate::world::Competition,
) -> Option<CompetitionId> {
    let parent_slug = slug_of(world, parent.id);
    world
        .competitions
        .iter()
        .filter(|child| {
            child.parent_slug == parent_slug && format_is_cup(&child.format) && {
                let slug = slug_of(world, child.id);
                !is_side_phase_slug(&slug)
            }
        })
        .max_by_key(|child| {
            let slug = slug_of(world, child.id);
            parent
                .phases
                .iter()
                .find(|phase| {
                    slug == format!("{parent_slug}__PHASE__{}", phase.name)
                        || slug.starts_with(&format!("{parent_slug}__PHASE__{}__", phase.name))
                })
                .map(|phase| phase.order)
                .unwrap_or_else(|| {
                    if slug.ends_with("__PHASE__Final") {
                        u16::MAX
                    } else if slug.contains("__PHASE__Mata-mata") && !slug.contains("Turno") {
                        u16::MAX - 1
                    } else {
                        0
                    }
                })
        })
        .map(|child| child.id)
}

fn tie_result(fixtures: &[&Fixture], home: ClubId, away: ClubId) -> (ClubId, ClubId) {
    let indices: Vec<usize> = (0..fixtures.len()).collect();
    let winner = crate::knockout::tie_winner(fixtures, home, away, &indices);
    let loser = if winner == home { away } else { home };
    (winner, loser)
}

fn unique_tie_count(fixtures: &[&Fixture]) -> usize {
    let mut ties: Vec<(u32, u32)> = Vec::new();
    for fixture in fixtures {
        let a = fixture.home.raw().min(fixture.away.raw());
        let b = fixture.home.raw().max(fixture.away.raw());
        if !ties.iter().any(|(home, away)| *home == a && *away == b) {
            ties.push((a, b));
        }
    }
    ties.len()
}

fn knockout_places(fixtures: &[&Fixture]) -> Vec<ClubId> {
    let Some(last_round) = fixtures.iter().map(|fixture| fixture.round).max() else {
        return Vec::new();
    };
    let final_fixtures: Vec<&Fixture> = fixtures
        .iter()
        .copied()
        .filter(|fixture| fixture.round == last_round)
        .collect();
    if final_fixtures.is_empty() || final_fixtures.iter().any(|fixture| !fixture.played) {
        return Vec::new();
    }
    // A preliminary round still has several ties. Only a single deciding tie is a final.
    if unique_tie_count(&final_fixtures) != 1 {
        return Vec::new();
    }
    let first = final_fixtures[0];
    let (champion, runner_up) = tie_result(&final_fixtures, first.home, first.away);
    let mut places = vec![champion, runner_up];

    if last_round > 1 {
        let previous = last_round - 1;
        let round: Vec<&Fixture> = fixtures
            .iter()
            .copied()
            .filter(|fixture| fixture.round == previous)
            .collect();
        let mut ties: Vec<(ClubId, ClubId, Vec<&Fixture>)> = Vec::new();
        for fixture in round {
            if !fixture.played {
                continue;
            }
            let a = fixture.home.raw().min(fixture.away.raw());
            let b = fixture.home.raw().max(fixture.away.raw());
            if let Some(tie) = ties.iter_mut().find(|(home, away, _)| {
                home.raw().min(away.raw()) == a && home.raw().max(away.raw()) == b
            }) {
                tie.2.push(fixture);
            } else {
                ties.push((fixture.home, fixture.away, vec![fixture]));
            }
        }
        let mut losers: Vec<ClubId> = ties
            .iter()
            .map(|(home, away, legs)| tie_result(legs, *home, *away).1)
            .filter(|club| !places.contains(club))
            .collect();
        losers.sort_by_key(|club| club.raw());
        losers.dedup();
        places.extend(losers.into_iter().take(2));
    }
    places.truncate(4);
    places
}

fn league_places(world: &WorldState, competition_id: CompetitionId) -> Vec<ClubId> {
    let Some(rows) = world.standings(competition_id) else {
        return Vec::new();
    };
    let mut rows = rows.to_vec();
    if rows.is_empty() || rows.iter().any(|row| row.played == 0) {
        return Vec::new();
    }
    sort_rows(&mut rows);
    rows.iter().take(4).map(|row| row.club_id).collect()
}

fn podium_for(world: &WorldState, competition_id: CompetitionId) -> Vec<ClubId> {
    let Some(competition) = world
        .competitions
        .iter()
        .find(|competition| competition.id == competition_id)
    else {
        return Vec::new();
    };
    let fixtures_of = |id: CompetitionId| -> Vec<&Fixture> {
        world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id == id)
            .collect()
    };
    if format_is_cup(&competition.format) {
        return knockout_places(&fixtures_of(competition_id));
    }
    if let Some(order) = crate::league_phase::multiphase_final_order(world, competition) {
        return order.into_iter().take(4).collect();
    }
    if !competition.phases.is_empty() {
        let parent_slug = slug_of(world, competition_id);
        if let Some(knockout) = deciding_knockout_id(world, competition) {
            let places = knockout_places(&fixtures_of(knockout));
            if !places.is_empty() {
                return places;
            }
        }
        let last_league = world.competitions.iter().rfind(|child| {
            child.parent_slug == parent_slug
                && !format_is_cup(&child.format)
                && !slug_of(world, child.id).contains("__GROUP__")
        });
        if let Some(child) = last_league {
            let places = league_places(world, child.id);
            if !places.is_empty() {
                return places;
            }
        }
    }
    league_places(world, competition_id)
}

/// Store the finished season in compressed form and remember its top four places.
pub fn archive_finished_season(world: &mut WorldState) {
    let year = world.season_year;
    let defined_roots: Vec<String> = world
        .defined_editions
        .iter()
        .map(|(slug, _)| slug.clone())
        .collect();
    let defined_ahead = |slug: &str| {
        let root = slug.split("__PHASE__").next().unwrap_or(slug);
        let root = root.split("__GROUP__").next().unwrap_or(root);
        defined_roots.iter().any(|known| known == root)
    };
    let existing = world
        .season_archives
        .iter()
        .find(|archive| archive.season_year == year)
        .and_then(|blob| zstd::decode_all(blob.compressed.as_slice()).ok())
        .and_then(|payload| postcard::from_bytes::<SeasonArchive>(&payload).ok());
    let mut archive = capture(world);
    // Editions defined ahead of the season change belong to the next season.
    archive.tables.retain(|table| !defined_ahead(&table.slug));
    archive
        .fixtures
        .retain(|fixture| !defined_ahead(&fixture.slug));
    if let Some(existing) = existing {
        // Editions archived when their next edition was defined keep those results.
        let kept: std::collections::HashSet<String> = existing
            .tables
            .iter()
            .map(|table| table.slug.clone())
            .chain(existing.fixtures.iter().map(|fixture| fixture.slug.clone()))
            .filter(|slug| defined_ahead(slug))
            .collect();
        archive.tables.retain(|table| !kept.contains(&table.slug));
        archive
            .fixtures
            .retain(|fixture| !kept.contains(&fixture.slug));
        archive.tables.extend(
            existing
                .tables
                .into_iter()
                .filter(|table| kept.contains(&table.slug)),
        );
        archive.fixtures.extend(
            existing
                .fixtures
                .into_iter()
                .filter(|fixture| kept.contains(&fixture.slug)),
        );
    }
    if !world.carried_competitions.is_empty() {
        let carried = |slug: &str| {
            let root = slug.split("__PHASE__").next().unwrap_or(slug);
            world
                .carried_competitions
                .iter()
                .any(|item| item.slug == root || slug.starts_with(&format!("{}__", item.slug)))
        };
        archive.tables.retain(|table| !carried(&table.slug));
        archive.fixtures.retain(|fixture| !carried(&fixture.slug));
    }
    if let Ok(payload) = postcard::to_allocvec(&archive) {
        if let Ok(compressed) = zstd::encode_all(payload.as_slice(), 3) {
            if let Some(blob) = world
                .season_archives
                .iter_mut()
                .find(|archive| archive.season_year == year)
            {
                blob.compressed = compressed;
            } else {
                world.season_archives.push(SeasonArchiveBlob {
                    season_year: year,
                    compressed,
                });
            }
        }
    }

    let podiums: Vec<PodiumRecord> = world
        .competitions
        .iter()
        .filter(|competition| competition.parent_slug.is_empty())
        .filter(|competition| !crate::carried::is_carried_id(world, competition.id))
        .filter(|competition| !defined_ahead(&slug_of(world, competition.id)))
        .filter_map(|competition| {
            let places = podium_for(world, competition.id);
            if places.is_empty() {
                None
            } else {
                Some(PodiumRecord {
                    season_year: year,
                    competition_slug: slug_of(world, competition.id),
                    places,
                })
            }
        })
        .collect();
    world.podiums.extend(podiums);
}

pub fn podium_places(world: &WorldState, season_year: u16, competition_slug: &str) -> Vec<ClubId> {
    if let Some(record) = world.podiums.iter().find(|record| {
        record.season_year == season_year && record.competition_slug == competition_slug
    }) {
        return record.places.clone();
    }
    if season_year == world.season_year {
        if let Some(competition) = world.competitions.iter().find(|competition| {
            competition.parent_slug.is_empty() && slug_of(world, competition.id) == competition_slug
        }) {
            return podium_for(world, competition.id);
        }
    }
    Vec::new()
}

pub fn history_club(world: &WorldState, club: ClubId) -> HistoryClubDto {
    HistoryClubDto {
        club_id: club_slug(world, club),
        name: club_name(world, club),
    }
}

fn history_fixture_date(world: &WorldState, season_year: u16, fixture: &ArchivedFixture) -> String {
    if season_year == world.season_year {
        let current = world.fixtures.iter().find(|item| {
            item.round == fixture.round
                && item.home == fixture.home
                && item.away == fixture.away
                && slug_of(world, item.competition_id) == fixture.slug
        });
        if let Some(current) = current {
            return crate::carried::fixture_display_date(world, current);
        }
    }
    if fixture.day_index == 0 || fixture.day_index == 365 || fixture.day_index == 366 {
        if let Some(date) = crate::carried::archived_carried_date(
            world,
            season_year,
            &fixture.slug,
            fixture.round,
            fixture.home,
            fixture.away,
        ) {
            return date;
        }
    }
    crate::calendar::calendar_date(season_year, fixture.day_index)
}

fn present(
    world: &WorldState,
    season_year: u16,
    competition: &str,
    archive: &SeasonArchive,
) -> SeasonHistoryDto {
    let names: HashMap<&str, &str> = archive
        .tables
        .iter()
        .map(|table| (table.slug.as_str(), table.name.as_str()))
        .collect();
    let child_parent: HashMap<&str, &str> = archive
        .tables
        .iter()
        .map(|table| (table.slug.as_str(), table.parent_slug.as_str()))
        .collect();

    let tables = archive
        .tables
        .iter()
        .filter(|table| belongs_to(&table.slug, &table.parent_slug, competition))
        .filter(|table| table.rows.iter().any(|row| row.played > 0))
        .map(|table| HistoryTableDto {
            competition_id: table.slug.clone(),
            name: table.name.clone(),
            rows: table
                .rows
                .iter()
                .enumerate()
                .map(|(index, row)| HistoryStandingDto {
                    position: index + 1,
                    club_id: club_slug(world, row.club_id),
                    name: club_name(world, row.club_id),
                    played: row.played,
                    won: row.won,
                    drawn: row.drawn,
                    lost: row.lost,
                    score_for: row.goals_for,
                    score_against: row.goals_against,
                    points: row.points,
                })
                .collect(),
        })
        .collect();

    let mut fixtures: Vec<HistoryFixtureDto> = archive
        .fixtures
        .iter()
        .filter(|fixture| {
            let parent = child_parent
                .get(fixture.slug.as_str())
                .copied()
                .unwrap_or("");
            belongs_to(&fixture.slug, parent, competition)
                || current_parent(world, &fixture.slug) == competition
        })
        .map(|fixture| HistoryFixtureDto {
            competition_id: fixture.slug.clone(),
            competition_name: names
                .get(fixture.slug.as_str())
                .map(|name| (*name).to_owned())
                .or_else(|| competition_name(world, &fixture.slug))
                .unwrap_or_else(|| fixture.slug.clone()),
            round: fixture.round,
            date: history_fixture_date(world, season_year, fixture),
            home_id: club_slug(world, fixture.home),
            home_name: club_name(world, fixture.home),
            away_id: club_slug(world, fixture.away),
            away_name: club_name(world, fixture.away),
            home_score: fixture.home_goals,
            away_score: fixture.away_goals,
            home_pens: fixture.home_pens,
            away_pens: fixture.away_pens,
        })
        .collect();
    fixtures.sort_by(|left, right| {
        left.date
            .cmp(&right.date)
            .then(left.competition_id.cmp(&right.competition_id))
            .then(left.round.cmp(&right.round))
            .then(left.home_name.cmp(&right.home_name))
    });

    SeasonHistoryDto {
        season_year,
        competition_id: competition.to_owned(),
        available: true,
        tables,
        fixtures,
    }
}

fn current_parent(world: &WorldState, slug: &str) -> String {
    world
        .competition_slugs
        .iter()
        .position(|item| item == slug)
        .and_then(|index| world.competitions.get(index))
        .map(|competition| competition.parent_slug.clone())
        .unwrap_or_default()
}

fn competition_name(world: &WorldState, slug: &str) -> Option<String> {
    world
        .competition_slugs
        .iter()
        .position(|item| item == slug)
        .and_then(|index| world.competitions.get(index))
        .map(|competition| competition.name.clone())
}

/// Add the final tables and results of competitions carried from `season_year` to that archive.
pub fn merge_carried_into_archive(world: &mut WorldState) {
    let carried = world.carried_competitions.clone();
    if carried.is_empty() {
        return;
    }
    let captured = capture(world);
    let mut years: Vec<u16> = Vec::new();
    for item in &carried {
        if !years.contains(&item.season_year) {
            years.push(item.season_year);
        }
    }
    let mut decoded: HashMap<u16, SeasonArchive> = HashMap::new();
    for year in &years {
        let archive = world
            .season_archives
            .iter()
            .find(|archive| archive.season_year == *year)
            .and_then(|blob| zstd::decode_all(blob.compressed.as_slice()).ok())
            .and_then(|payload| postcard::from_bytes::<SeasonArchive>(&payload).ok())
            .unwrap_or_default();
        decoded.insert(*year, archive);
    }
    for item in &carried {
        let belongs = |id: CompetitionId| {
            crate::carried::carried_season_year(world, id) == Some(item.season_year)
                && world
                    .competitions
                    .iter()
                    .find(|competition| competition.id == id)
                    .is_some_and(|competition| {
                        let slug = slug_of(world, id);
                        let root = if competition.parent_slug.is_empty() {
                            slug.clone()
                        } else {
                            competition
                                .parent_slug
                                .split("__PHASE__")
                                .next()
                                .unwrap_or(&competition.parent_slug)
                                .to_string()
                        };
                        root == item.slug
                    })
        };
        let mut part = captured.clone();
        let slugs: std::collections::HashSet<String> = world
            .competitions
            .iter()
            .filter(|competition| belongs(competition.id))
            .map(|competition| slug_of(world, competition.id))
            .collect();
        part.tables.retain(|table| slugs.contains(&table.slug));
        part.fixtures
            .retain(|fixture| slugs.contains(&fixture.slug));
        for fixture in &mut part.fixtures {
            let collapsed = fixture.day_index == 0 && item.day_shift > 0;
            if collapsed {
                if let Some(day) = crate::carried::original_archived_day(
                    world,
                    item,
                    &fixture.slug,
                    fixture.round,
                    fixture.home,
                    fixture.away,
                ) {
                    fixture.day_index = day;
                    continue;
                }
            }
            fixture.day_index = fixture.day_index.saturating_add(item.day_shift);
        }

        let archive = decoded.entry(item.season_year).or_default();
        archive.tables.retain(|table| !slugs.contains(&table.slug));
        archive
            .fixtures
            .retain(|fixture| !slugs.contains(&fixture.slug));
        archive.tables.extend(part.tables);
        archive.fixtures.extend(part.fixtures);

        if let Some(competition) = world.competitions.iter().find(|competition| {
            competition.parent_slug.is_empty() && slug_of(world, competition.id) == item.slug
        }) {
            let places = podium_for(world, competition.id);
            world.podiums.retain(|record| {
                !(record.season_year == item.season_year && record.competition_slug == item.slug)
            });
            if !places.is_empty() {
                world.podiums.push(PodiumRecord {
                    season_year: item.season_year,
                    competition_slug: item.slug.clone(),
                    places,
                });
            }
        }
    }
    for year in years {
        let Some(archive) = decoded.get(&year) else {
            continue;
        };
        if let Ok(payload) = postcard::to_allocvec(archive) {
            if let Ok(compressed) = zstd::encode_all(payload.as_slice(), 3) {
                if let Some(blob) = world
                    .season_archives
                    .iter_mut()
                    .find(|archive| archive.season_year == year)
                {
                    blob.compressed = compressed;
                } else {
                    world.season_archives.push(SeasonArchiveBlob {
                        season_year: year,
                        compressed,
                    });
                }
            }
        }
    }
}

fn decode_archive(world: &WorldState, season_year: u16) -> Option<SeasonArchive> {
    let blob = world
        .season_archives
        .iter()
        .find(|archive| archive.season_year == season_year)?;
    let payload = zstd::decode_all(blob.compressed.as_slice()).ok()?;
    postcard::from_bytes::<SeasonArchive>(&payload).ok()
}

fn archive_belongs(slug: &str, competition: &str) -> bool {
    slug == competition || slug.starts_with(&format!("{competition}__"))
}

fn deciding_archive_slug(archive: &SeasonArchive, competition: &str) -> Option<String> {
    let final_slug = format!("{competition}__PHASE__Final");
    if archive
        .fixtures
        .iter()
        .any(|fixture| fixture.slug == final_slug)
    {
        return Some(final_slug);
    }
    let knockout = format!("{competition}__PHASE__Mata-mata");
    if archive
        .fixtures
        .iter()
        .any(|fixture| fixture.slug == knockout)
    {
        return Some(knockout);
    }
    let parent_has_table = archive.tables.iter().any(|table| table.slug == competition);
    if !parent_has_table
        && archive
            .fixtures
            .iter()
            .any(|fixture| fixture.slug == competition)
    {
        return Some(competition.to_owned());
    }
    None
}

fn archived_fixture_as_live(fixture: &ArchivedFixture) -> Fixture {
    Fixture {
        id: stadion_core::FixtureId::from_raw(0),
        competition_id: CompetitionId::from_raw(0),
        round: fixture.round,
        day_index: fixture.day_index,
        home: fixture.home,
        away: fixture.away,
        played: true,
        home_goals: fixture.home_goals,
        away_goals: fixture.away_goals,
        home_pens: fixture.home_pens,
        away_pens: fixture.away_pens,
    }
}

/// Top four of an archived competition, taken from the final or the league table.
pub(crate) fn archived_places(
    world: &WorldState,
    season_year: u16,
    competition: &str,
) -> Vec<ClubId> {
    let Some(archive) = decode_archive(world, season_year) else {
        return Vec::new();
    };
    if let Some(slug) = deciding_archive_slug(&archive, competition) {
        let owned: Vec<Fixture> = archive
            .fixtures
            .iter()
            .filter(|fixture| fixture.slug == slug)
            .map(archived_fixture_as_live)
            .collect();
        let fixtures: Vec<&Fixture> = owned.iter().collect();
        let places = knockout_places(&fixtures);
        if !places.is_empty() {
            return places;
        }
    }
    let mut tables: Vec<&ArchivedTable> = archive
        .tables
        .iter()
        .filter(|table| archive_belongs(&table.slug, competition))
        .filter(|table| !is_side_phase_slug(&table.slug) || table.slug == competition)
        .collect();
    tables.sort_by_key(|table| table.slug != competition);
    if let Some(table) = tables.first() {
        let mut rows = table.rows.clone();
        if rows.is_empty() || rows.iter().any(|row| row.played == 0) {
            return Vec::new();
        }
        sort_rows(&mut rows);
        return rows.iter().take(4).map(|row| row.club_id).collect();
    }
    Vec::new()
}

/// Standings and results of one competition in one season.
pub fn query_season_history(
    world: &WorldState,
    season_year: u16,
    competition: &str,
) -> SeasonHistoryDto {
    let carried_year = world
        .competitions
        .iter()
        .enumerate()
        .find_map(|(index, parent)| {
            (parent.parent_slug.is_empty()
                && world
                    .competition_slugs
                    .get(index)
                    .is_some_and(|slug| slug == competition))
            .then(|| crate::carried::carried_season_year(world, parent.id))
            .flatten()
        });
    if season_year == world.season_year || carried_year == Some(season_year) {
        return present(world, season_year, competition, &capture(world));
    }
    let unavailable = || SeasonHistoryDto {
        season_year,
        competition_id: competition.to_owned(),
        available: false,
        tables: Vec::new(),
        fixtures: Vec::new(),
    };
    let Some(blob) = world
        .season_archives
        .iter()
        .find(|archive| archive.season_year == season_year)
    else {
        return unavailable();
    };
    type CachedArchive = (u16, Vec<u8>, std::rc::Rc<SeasonArchive>);
    thread_local! {
        static LAST_ARCHIVE: std::cell::RefCell<Option<CachedArchive>> =
            const { std::cell::RefCell::new(None) };
    }
    let cached = LAST_ARCHIVE.with(|cache| {
        cache
            .borrow()
            .as_ref()
            .and_then(|(year, compressed, archive)| {
                (*year == season_year && *compressed == blob.compressed).then(|| archive.clone())
            })
    });
    let archive = if let Some(archive) = cached {
        archive
    } else {
        let Ok(payload) = zstd::decode_all(blob.compressed.as_slice()) else {
            return unavailable();
        };
        let Ok(archive) = postcard::from_bytes::<SeasonArchive>(&payload) else {
            return unavailable();
        };
        let archive = std::rc::Rc::new(archive);
        LAST_ARCHIVE.with(|cache| {
            *cache.borrow_mut() = Some((season_year, blob.compressed.clone(), archive.clone()));
        });
        archive
    };
    present(world, season_year, competition, &archive)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::day::advance_days;
    use crate::next_season::start_next_season;
    use crate::pack::{schedule_world_competitions, world_from_pack_value};
    use serde_json::json;

    #[test]
    fn finished_season_keeps_table_results_and_top_four() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [
                { "id": "a", "name": "A", "reputation": 7000, "balance": 1 },
                { "id": "b", "name": "B", "reputation": 6000, "balance": 1 },
                { "id": "c", "name": "C", "reputation": 5000, "balance": 1 },
                { "id": "d", "name": "D", "reputation": 4000, "balance": 1 }
            ],
            "athletes": [],
            "competitions": [{
                "id": "league",
                "format": "league_round_robin",
                "legs": 2,
                "tier": 1,
                "teamIds": ["a", "b", "c", "d"]
            }]
        });
        let mut world = world_from_pack_value(pack, 42, 2027).unwrap();
        schedule_world_competitions(&mut world);
        advance_days(&mut world, 400);
        let expected_table: Vec<_> = {
            let mut rows = world.standings(world.competitions[0].id).unwrap().to_vec();
            sort_rows(&mut rows);
            rows.iter()
                .map(|row| club_slug(&world, row.club_id))
                .collect()
        };
        let fixture_count = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.played)
            .count();
        start_next_season(&mut world).unwrap();

        assert_eq!(world.season_archives.len(), 1);
        let history = query_season_history(&world, 2027, "league");
        assert!(history.available);
        assert_eq!(history.tables.len(), 1);
        let archived: Vec<_> = history.tables[0]
            .rows
            .iter()
            .map(|row| row.club_id.clone())
            .collect();
        assert_eq!(archived, expected_table);
        // The next edition can already be defined and partly played before the season
        // change, so the archive is compared with every fixture of the finished league.
        let _ = fixture_count;
        assert_eq!(history.fixtures.len(), 12);

        let honours = crate::history::query_honours(&world);
        let honour = honours
            .iter()
            .find(|row| row.season_year == 2027 && row.competition_id == "league")
            .expect("honour");
        assert_eq!(honour.champion_id, expected_table[0]);
        let podium: Vec<_> = honour
            .podium
            .iter()
            .map(|club| club.club_id.clone())
            .collect();
        assert_eq!(podium, expected_table[1..4]);

        let bytes = crate::save::encode_save(&world).unwrap();
        let loaded = crate::save::decode_save(&bytes).unwrap();
        let reloaded = query_season_history(&loaded, 2027, "league");
        assert_eq!(reloaded.fixtures.len(), 12);
        assert!(!query_season_history(&loaded, 2020, "league").available);
    }
}
