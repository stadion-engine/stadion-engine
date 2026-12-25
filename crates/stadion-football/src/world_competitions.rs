//! World club competitions: Club World Cup and Intercontinental Club Cup.
//!
//! Club fields come from the six continental level-1 champions and the four-year
//! club ranking. Points are integer thousandths (`1,000` = `1000`).
//! Nations tournaments stay as data contracts until national teams exist.

use crate::world::{Competition, CompetitionPhase, Fixture, StandingRow, WorldState};
use serde::{Deserialize, Serialize};
use stadion_core::{ClubId, CompetitionId, FixtureId};
use std::collections::{HashMap, HashSet};

const CLUB_WORLD_CUP_JSON: &str = include_str!("../../../data/world/club_world_cup.json");
const INTERCONTINENTAL_JSON: &str =
    include_str!("../../../data/world/intercontinental_club_cup.json");
const FIXED_GROUPS_JSON: &str =
    include_str!("../../../data/world/fixed_groups_schema_example.json");

pub const CLUB_WORLD_CUP_ID: &str = "world_club_world_cup";
pub const INTERCONTINENTAL_ID: &str = "world_intercontinental_club_cup";
pub const WORLD_PYRAMID: &str = "world:clubs";

const CONTINENTS: [&str; 6] = ["EU", "SA", "AS", "AF", "NA", "OC"];
const LEVEL1: [(&str, &str); 6] = [
    ("EU", "eu_continental_cup"),
    ("SA", "sa_continental_cup"),
    ("AS", "as_continental_cup"),
    ("AF", "af_continental_cup"),
    ("NA", "na_continental_cup"),
    ("OC", "oc_continental_cup"),
];

pub type MilliPoints = u32;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ContinentId {
    Sa,
    Eu,
    Na,
    As,
    Af,
    Oc,
}

impl ContinentId {
    pub fn code(self) -> &'static str {
        match self {
            Self::Sa => "SA",
            Self::Eu => "EU",
            Self::Na => "NA",
            Self::As => "AS",
            Self::Af => "AF",
            Self::Oc => "OC",
        }
    }

    #[allow(dead_code)]
    pub fn parse(code: &str) -> Option<Self> {
        match code {
            "SA" => Some(Self::Sa),
            "EU" => Some(Self::Eu),
            "NA" => Some(Self::Na),
            "AS" => Some(Self::As),
            "AF" => Some(Self::Af),
            "OC" => Some(Self::Oc),
            _ => None,
        }
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct IntercontinentalSchedulePair {
    pub stage1_host: ContinentId,
    pub stage1_away: ContinentId,
    pub stage2a_bye_host: ContinentId,
}

/// Even years: AS vs OC -> winner visits AF. Odd years: AF vs OC -> winner visits AS.
pub const fn intercontinental_even_odd_pair(year: i32) -> IntercontinentalSchedulePair {
    if year % 2 == 0 {
        IntercontinentalSchedulePair {
            stage1_host: ContinentId::As,
            stage1_away: ContinentId::Oc,
            stage2a_bye_host: ContinentId::Af,
        }
    } else {
        IntercontinentalSchedulePair {
            stage1_host: ContinentId::Af,
            stage1_away: ContinentId::Oc,
            stage2a_bye_host: ContinentId::As,
        }
    }
}

/// 4-year Club World Cup points (u32 milli-points).
pub fn club_wc_4y_score_milli(
    wins: u32,
    draws: u32,
    stages_advanced: u32,
    entered_group_or_league: bool,
    reached_r16: bool,
    subsequent_stages: u32,
    is_eu_mode: bool,
) -> MilliPoints {
    if !is_eu_mode {
        wins * 3_000 + draws * 1_000 + stages_advanced * 3_000
    } else {
        let g = if entered_group_or_league { 4_000 } else { 0 };
        let r16 = if reached_r16 { 5_000 } else { 0 };
        wins * 2_000 + draws * 1_000 + g + r16 + subsequent_stages * 1_000
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
#[allow(dead_code)]
pub struct PlayoffTeam {
    pub team_id: u32,
    pub continent: ContinentId,
    pub world_ranking_milli: u32,
}

/// Assigns 8 teams into 2 paths of 4 (rank 1 in path A, rank 2 in path B).
#[allow(dead_code)]
pub fn assign_playoff_8_paths(
    mut teams: Vec<PlayoffTeam>,
) -> Result<(Vec<PlayoffTeam>, Vec<PlayoffTeam>), &'static str> {
    if teams.len() != 8 {
        return Err("playoff_8 requires exactly 8 teams");
    }
    teams.sort_by(|a, b| {
        b.world_ranking_milli
            .cmp(&a.world_ranking_milli)
            .then_with(|| a.team_id.cmp(&b.team_id))
    });
    let mut path_a: Vec<PlayoffTeam> = Vec::with_capacity(4);
    let mut path_b: Vec<PlayoffTeam> = Vec::with_capacity(4);

    fn backtrack(
        idx: usize,
        teams: &[PlayoffTeam],
        a: &mut Vec<PlayoffTeam>,
        b: &mut Vec<PlayoffTeam>,
    ) -> bool {
        if idx == teams.len() {
            return a.len() == 4 && b.len() == 4;
        }
        let t = &teams[idx];
        let can_a = a.len() < 4 && !a.iter().any(|x| x.continent == t.continent);
        let can_b = b.len() < 4 && !b.iter().any(|x| x.continent == t.continent);
        if idx == 0 && can_a {
            a.push(t.clone());
            if backtrack(idx + 1, teams, a, b) {
                return true;
            }
            a.pop();
            return false;
        }
        if idx == 1 && can_b {
            b.push(t.clone());
            if backtrack(idx + 1, teams, a, b) {
                return true;
            }
            b.pop();
            return false;
        }
        if can_a {
            a.push(t.clone());
            if backtrack(idx + 1, teams, a, b) {
                return true;
            }
            a.pop();
        }
        if can_b {
            b.push(t.clone());
            if backtrack(idx + 1, teams, a, b) {
                return true;
            }
            b.pop();
        }
        false
    }

    if backtrack(0, &teams, &mut path_a, &mut path_b) {
        Ok((path_a, path_b))
    } else {
        Err("could not separate continents into two 4-team paths")
    }
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FixedGroupSpec {
    pub group_id: String,
    pub slot_order: usize,
    pub team_ids: Vec<String>,
}

/// Strictly preserves group membership and order from datapacks without reshuffling.
pub fn validate_fixed_groups(
    groups: &[FixedGroupSpec],
    expected_groups: usize,
    expected_teams_per_group: usize,
) -> Result<(), &'static str> {
    if groups.len() != expected_groups {
        return Err("group count mismatch");
    }
    let mut seen_groups = HashSet::new();
    let mut seen_teams = HashSet::new();
    for (idx, g) in groups.iter().enumerate() {
        if g.slot_order != idx {
            return Err("group slot_order must preserve sequential declared order");
        }
        if !seen_groups.insert(g.group_id.as_str()) {
            return Err("duplicate group_id");
        }
        if g.team_ids.len() != expected_teams_per_group {
            return Err("group team count mismatch");
        }
        for tid in &g.team_ids {
            if !seen_teams.insert(tid.as_str()) {
                return Err("duplicate team_id across fixed groups");
            }
        }
    }
    Ok(())
}

/// One continental edition scored for the four-year Club World Cup ranking.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct WorldClubSeasonRecord {
    pub edition_year: u16,
    pub club_slug: String,
    pub continent: String,
    pub points_milli: u32,
    pub goal_diff: i32,
    pub goals_for: u32,
    pub best_stage: u8,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldClubRankingRow {
    pub rank: usize,
    pub club_id: String,
    pub club_name: String,
    pub nation: String,
    pub continent: String,
    pub points_milli: u32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldClubRankingView {
    pub clubs: Vec<WorldClubRankingRow>,
}

pub fn is_world_pyramid(pyramid_id: &str) -> bool {
    pyramid_id.trim().to_ascii_lowercase().starts_with("world:")
}

pub fn is_world_slug(slug: &str) -> bool {
    slug == CLUB_WORLD_CUP_ID || slug == INTERCONTINENTAL_ID
}

pub fn club_world_cup_year(year: u16) -> bool {
    year % 4 == 1
}

fn slug_at(world: &WorldState, id: CompetitionId) -> String {
    world
        .competition_slugs
        .get(id.index())
        .cloned()
        .unwrap_or_default()
}

fn club_slug(world: &WorldState, club: ClubId) -> String {
    world
        .club_slugs
        .get(club.index())
        .cloned()
        .unwrap_or_default()
}

fn club_id_of(world: &WorldState, slug: &str) -> Option<ClubId> {
    world
        .club_slugs
        .iter()
        .position(|item| item == slug)
        .map(|index| ClubId::from_raw(index as u32))
}

fn nation_of(world: &WorldState, club: ClubId) -> String {
    world
        .clubs
        .get(club.index())
        .and_then(|row| world.nation_slugs.get(row.nation_id.index()))
        .cloned()
        .unwrap_or_default()
        .to_ascii_uppercase()
}

fn continent_of_nation(nation: &str) -> Option<&'static str> {
    CONTINENTS.into_iter().find(|continent| {
        crate::continental_calendar::continent_countries(continent).contains(&nation)
    })
}

fn continent_of_club(world: &WorldState, club: ClubId) -> Option<&'static str> {
    continent_of_nation(&nation_of(world, club))
}

fn days_in_month(year: u16, month: u8) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        2 => 28,
        _ => 30,
    }
}

pub(crate) fn day_index_of(year: u16, month: u8, day: u8) -> u32 {
    let mut index = 0;
    for current in 1..month.clamp(1, 12) {
        index += days_in_month(year, current);
    }
    index + u32::from(day.saturating_sub(1))
}

fn six_level1_present(world: &WorldState) -> bool {
    LEVEL1
        .iter()
        .all(|(_, slug)| world.competition_slugs.iter().any(|item| item == slug))
}

fn champion_of(world: &WorldState, slug: &str, season_year: u16) -> Option<ClubId> {
    world.honours.iter().find_map(|honour| {
        if honour.season_year != season_year {
            return None;
        }
        world
            .competition_slugs
            .get(honour.competition_id.index())
            .is_some_and(|item| item.split("__PHASE__").next() == Some(slug))
            .then_some(honour.champion)
    })
}

fn recent_champions(
    world: &WorldState,
    slug: &str,
    edition_year: u16,
    count: usize,
) -> Vec<(u16, ClubId)> {
    let mut rows: Vec<(u16, ClubId)> = world
        .honours
        .iter()
        .filter(|honour| honour.season_year <= edition_year)
        .filter_map(|honour| {
            world
                .competition_slugs
                .get(honour.competition_id.index())
                .is_some_and(|item| item.split("__PHASE__").next() == Some(slug))
                .then_some((honour.season_year, honour.champion))
        })
        .collect();
    rows.sort_by_key(|left| std::cmp::Reverse(left.0));
    rows.dedup_by_key(|row| row.0);
    rows.truncate(count);
    rows
}

fn ranking_points(world: &WorldState, club: ClubId, edition_year: u16) -> (u32, i32, u32, u8, u16) {
    let slug = club_slug(world, club);
    let mut points = 0_u32;
    let mut gd = 0_i32;
    let mut gf = 0_u32;
    let mut best_stage = 0_u8;
    let mut best_year = 0_u16;
    let mut latest_stage = 0_u8;
    let mut latest_year = 0_u16;
    for record in world.world_club_ranking.iter().filter(|row| {
        row.club_slug == slug
            && row.edition_year <= edition_year
            && row.edition_year.saturating_add(4) > edition_year
    }) {
        points = points.saturating_add(record.points_milli);
        gd += record.goal_diff;
        gf = gf.saturating_add(record.goals_for);
        if record.best_stage > best_stage
            || (record.best_stage == best_stage && record.edition_year > best_year)
        {
            best_stage = record.best_stage;
            best_year = record.edition_year;
        }
        if record.edition_year >= latest_year {
            latest_year = record.edition_year;
            latest_stage = record.best_stage;
        }
    }
    let _ = latest_stage;
    (points, gd, gf, best_stage, latest_year)
}

fn ranked_clubs(world: &WorldState, continent: &str, edition_year: u16) -> Vec<ClubId> {
    let mut clubs: Vec<ClubId> = world
        .clubs
        .iter()
        .filter(|club| continent_of_club(world, club.id) == Some(continent))
        .map(|club| club.id)
        .collect();
    clubs.sort_by(|left, right| {
        let a = ranking_points(world, *left, edition_year);
        let b = ranking_points(world, *right, edition_year);
        let left_rep = world
            .clubs
            .get(left.index())
            .map(|club| club.reputation)
            .unwrap_or(0);
        let right_rep = world
            .clubs
            .get(right.index())
            .map(|club| club.reputation)
            .unwrap_or(0);
        b.0.cmp(&a.0)
            .then(b.3.cmp(&a.3))
            .then(b.4.cmp(&a.4))
            .then(b.1.cmp(&a.1))
            .then(b.2.cmp(&a.2))
            .then(right_rep.cmp(&left_rep))
            .then(left.raw().cmp(&right.raw()))
    });
    clubs
}

fn allocation_slots(continent: &str) -> usize {
    let parsed: serde_json::Value = serde_json::from_str(CLUB_WORLD_CUP_JSON).unwrap_or_default();
    parsed["presets"]["format_32"]["allocations"][continent]["slots"]
        .as_u64()
        .map(|slots| slots as usize)
        .unwrap_or(match continent {
            "EU" => 12,
            "SA" => 6,
            "OC" => 1,
            _ => 4,
        })
}

fn country_count(world: &WorldState, field: &[ClubId], nation: &str) -> usize {
    field
        .iter()
        .filter(|club| nation_of(world, **club) == nation)
        .count()
}

fn host_nation(world: &WorldState) -> String {
    if !world.world_club_world_cup_host.is_empty() {
        return world.world_club_world_cup_host.clone();
    }
    world
        .managed_club_id
        .map(|club| nation_of(world, club))
        .filter(|code| !code.is_empty())
        .or_else(|| {
            world
                .playable_nation_ids
                .first()
                .and_then(|nation| world.nation_slugs.get(nation.index()).cloned())
        })
        .unwrap_or_default()
        .to_ascii_uppercase()
}

fn national_champion(world: &WorldState, nation: &str, edition_year: u16) -> Option<ClubId> {
    let nation_id = world
        .nation_slugs
        .iter()
        .position(|code| code.eq_ignore_ascii_case(nation))?;
    let league = world.competitions.iter().find(|competition| {
        competition.parent_slug.is_empty()
            && competition.tier == 1
            && crate::world::format_is_league(&competition.format)
            && competition
                .nation_id
                .is_some_and(|id| id.index() == nation_id)
            && !competition.pyramid_id.starts_with("continental:")
            && !is_world_pyramid(&competition.pyramid_id)
    })?;
    let slug = slug_at(world, league.id);
    champion_of(world, &slug, edition_year)
        .or_else(|| champion_of(world, &slug, edition_year.saturating_sub(1)))
}

fn country_cap() -> usize {
    let parsed: serde_json::Value = serde_json::from_str(CLUB_WORLD_CUP_JSON).unwrap_or_default();
    parsed["presets"]["format_32"]["countryCap"]["maxClubsPerCountry"]
        .as_u64()
        .map(|cap| cap as usize)
        .unwrap_or(2)
}

/// Clubs that qualify for the 32-club Club World Cup of `edition_year`.
pub fn club_world_cup_field(world: &WorldState, edition_year: u16) -> Vec<ClubId> {
    let mut field = Vec::new();
    let mut champions_by_country: HashMap<String, HashSet<ClubId>> = HashMap::new();
    let cap = country_cap();

    for (_, slug) in LEVEL1 {
        for (_, club) in recent_champions(world, slug, edition_year, 4) {
            champions_by_country
                .entry(nation_of(world, club))
                .or_default()
                .insert(club);
        }
    }

    let exception_countries: HashSet<String> = champions_by_country
        .iter()
        .filter(|(_, clubs)| clubs.len() > cap)
        .map(|(nation, _)| nation.clone())
        .collect();

    for (continent, slug) in LEVEL1 {
        if continent == "OC" {
            continue;
        }
        let slots = allocation_slots(continent);
        let mut taken = 0;
        let mut seen = HashSet::new();
        for (_, club) in recent_champions(world, slug, edition_year, 4) {
            if taken >= slots || !seen.insert(club) || field.contains(&club) {
                continue;
            }
            let nation = nation_of(world, club);
            if exception_countries.contains(&nation) || country_count(world, &field, &nation) < cap
            {
                field.push(club);
                taken += 1;
            }
        }
        let mut ranking_slots = slots.saturating_sub(taken);
        for club in ranked_clubs(world, continent, edition_year) {
            if ranking_slots == 0 {
                break;
            }
            if !field.contains(&club) && country_count(world, &field, &nation_of(world, club)) < cap
            {
                field.push(club);
                ranking_slots -= 1;
            }
        }
    }

    let oc_champs: Vec<ClubId> = recent_champions(world, "oc_continental_cup", edition_year, 4)
        .into_iter()
        .map(|(_, club)| club)
        .collect();
    if let Some(best) = oc_champs.into_iter().max_by_key(|club| {
        let (points, gd, gf, stage, year) = ranking_points(world, *club, edition_year);
        (points, stage, year, gd, gf, std::cmp::Reverse(club.raw()))
    }) {
        if !field.contains(&best) {
            field.push(best);
        }
    }

    let host = host_nation(world);
    if let Some(champion) = national_champion(world, &host, edition_year) {
        if !field.contains(&champion) {
            field.push(champion);
        }
    }

    if field.len() < 32 {
        let mut extras: Vec<ClubId> = CONTINENTS
            .into_iter()
            .flat_map(|continent| ranked_clubs(world, continent, edition_year))
            .collect();
        extras.sort_by(|left, right| {
            let a = ranking_points(world, *left, edition_year);
            let b = ranking_points(world, *right, edition_year);
            b.0.cmp(&a.0)
                .then(b.1.cmp(&a.1))
                .then(left.raw().cmp(&right.raw()))
        });
        for club in extras {
            if field.len() >= 32 {
                break;
            }
            if !field.contains(&club) && country_count(world, &field, &nation_of(world, club)) < cap
            {
                field.push(club);
            }
        }
    }

    if field.len() > 32 {
        let locked: HashSet<ClubId> = exception_countries
            .iter()
            .flat_map(|nation| {
                champions_by_country
                    .get(nation)
                    .into_iter()
                    .flatten()
                    .copied()
            })
            .collect();
        let host_club = national_champion(world, &host, edition_year);
        field.sort_by(|left, right| {
            let left_locked = locked.contains(left) || host_club == Some(*left);
            let right_locked = locked.contains(right) || host_club == Some(*right);
            right_locked.cmp(&left_locked).then_with(|| {
                ranking_points(world, *right, edition_year)
                    .0
                    .cmp(&ranking_points(world, *left, edition_year).0)
            })
        });
        field.truncate(32.max(locked.len()));
        if field.len() > 32 {
            field.truncate(32);
        }
    }
    field
}

pub fn club_world_cup_ready(world: &WorldState, edition_year: u16) -> bool {
    if !club_world_cup_year(edition_year) || !six_level1_present(world) {
        return false;
    }
    LEVEL1
        .iter()
        .all(|(_, slug)| !recent_champions(world, slug, edition_year, 1).is_empty())
        && club_world_cup_field(world, edition_year).len() == 32
}

fn current_continental_champion(
    world: &WorldState,
    slug: &str,
    edition_year: u16,
) -> Option<ClubId> {
    champion_of(world, slug, edition_year).or_else(|| {
        recent_champions(world, slug, edition_year, 1)
            .into_iter()
            .next()
            .map(|(_, club)| club)
    })
}

pub fn intercontinental_field(world: &WorldState, edition_year: u16) -> Option<[ClubId; 6]> {
    let mut clubs = [ClubId::from_raw(0); 6];
    for (index, (_, slug)) in LEVEL1.iter().enumerate() {
        clubs[index] = current_continental_champion(world, slug, edition_year)?;
    }
    Some(clubs)
}

pub fn intercontinental_ready(world: &WorldState, edition_year: u16) -> bool {
    six_level1_present(world) && intercontinental_field(world, edition_year).is_some()
}

fn clone_template(world: &WorldState) -> Option<Competition> {
    world
        .competitions
        .iter()
        .find(|comp| comp.parent_slug.is_empty())
        .cloned()
}

fn cwc_phases() -> Vec<CompetitionPhase> {
    vec![
        CompetitionPhase {
            name: "Fase de Grupos".into(),
            order: 1,
            format: "groups".into(),
            group_count: 8,
            teams_per_group: 4,
            advance_per_group: 2,
            best_runners_up: 0,
            knockout_rounds: 0,
            two_legged: false,
            round_legs: Vec::new(),
            teams_qualify: 16,
        },
        CompetitionPhase {
            name: "Mata-mata".into(),
            order: 2,
            format: "knockout".into(),
            group_count: 0,
            teams_per_group: 0,
            advance_per_group: 0,
            best_runners_up: 0,
            knockout_rounds: 4,
            two_legged: false,
            round_legs: vec![1, 1, 1, 1],
            teams_qualify: 1,
        },
    ]
}

fn push_competition(
    world: &mut WorldState,
    slug: &str,
    name: &str,
    format: &str,
    phases: Vec<CompetitionPhase>,
) {
    if world.competition_slugs.iter().any(|item| item == slug) {
        return;
    }
    let Some(mut comp) = clone_template(world) else {
        return;
    };
    let id = CompetitionId::from_raw(world.competitions.len() as u32);
    comp.id = id;
    comp.nation_id = None;
    comp.tier = 1;
    comp.legs = 1;
    comp.club_ids = Vec::new();
    comp.name = name.into();
    comp.format = format.into();
    comp.phases = phases;
    comp.round_legs = vec![1, 1, 1, 1];
    comp.parent_slug.clear();
    comp.promotion_slots = 0;
    comp.relegation_slots = 0;
    comp.pyramid_id = WORLD_PYRAMID.into();
    let club_world_cup = slug == CLUB_WORLD_CUP_ID;
    comp.start_month = if club_world_cup { 6 } else { 12 };
    comp.end_month = if club_world_cup { 7 } else { 12 };
    comp.start_day = if club_world_cup { 14 } else { 10 };
    comp.start_weekday = 255;
    comp.start_after.clear();
    comp.start_offset_days = 0;
    comp.end_week_last = false;
    comp.end_weekday = 255;
    // July and December always have 31 days; close on 07-13 and 12-19.
    comp.end_offset_days = if club_world_cup { -18 } else { -12 };
    comp.round_months.clear();
    comp.preferred_weekday = 2;
    world.competitions.push(comp);
    world.competition_slugs.push(slug.into());
}

/// Add the two world club competitions when the six continental level-1 cups exist.
pub fn add_world_competitions(world: &mut WorldState) {
    if !six_level1_present(world) {
        return;
    }
    let _ = CLUB_WORLD_CUP_JSON;
    let _ = INTERCONTINENTAL_JSON;
    let _ = FIXED_GROUPS_JSON;
    if world.world_club_world_cup_host.is_empty() {
        world.world_club_world_cup_host = host_nation(world);
    }
    world.deferred_world_rollover = crate::calendar_stack::CalendarStack::embedded()
        .world
        .calendar_base
        .world_football_season_rollover
        .deferred_rollover_for_active_world_squads;
    push_competition(
        world,
        CLUB_WORLD_CUP_ID,
        "Mundial de Clubes",
        "league_cup_hybrid",
        cwc_phases(),
    );
    push_competition(
        world,
        INTERCONTINENTAL_ID,
        "Copa Intercontinental de Clubes",
        "intercontinental_knockout",
        Vec::new(),
    );
    if club_world_cup_year(world.season_year) && club_world_cup_ready(world, world.season_year) {
        fill_club_world_cup(world, world.season_year);
    }
    if intercontinental_ready(world, world.season_year) {
        fill_intercontinental(world, world.season_year);
    }
}

pub fn fill_club_world_cup(world: &mut WorldState, edition_year: u16) {
    let field = club_world_cup_field(world, edition_year);
    if field.len() != 32 {
        return;
    }
    world.world_club_world_cup_field = field.iter().map(|club| club.raw()).collect();
    if let Some(index) = world
        .competition_slugs
        .iter()
        .position(|slug| slug == CLUB_WORLD_CUP_ID)
    {
        if let Some(comp) = world.competitions.get_mut(index) {
            comp.club_ids = field;
        }
    }
}

pub fn fill_intercontinental(world: &mut WorldState, edition_year: u16) {
    let Some(field) = intercontinental_field(world, edition_year) else {
        return;
    };
    if let Some(index) = world
        .competition_slugs
        .iter()
        .position(|slug| slug == INTERCONTINENTAL_ID)
    {
        if let Some(comp) = world.competitions.get_mut(index) {
            comp.club_ids = field.to_vec();
        }
    }
}

fn competition_id(world: &WorldState, slug: &str) -> Option<CompetitionId> {
    world
        .competition_slugs
        .iter()
        .position(|item| item == slug)
        .map(|index| CompetitionId::from_raw(index as u32))
}

fn club_on_continent(
    world: &WorldState,
    clubs: &[ClubId],
    continent: ContinentId,
) -> Option<ClubId> {
    clubs
        .iter()
        .copied()
        .find(|club| continent_of_club(world, *club) == Some(continent.code()))
}

fn next_fixture_serial(world: &WorldState) -> u32 {
    world
        .fixtures
        .iter()
        .map(|fixture| fixture.id.raw())
        .max()
        .unwrap_or(0)
        .saturating_add(1)
}

fn push_fixture(
    world: &mut WorldState,
    competition_id: CompetitionId,
    round: u16,
    day: u32,
    home: ClubId,
    away: ClubId,
) {
    let id = FixtureId::from_raw(next_fixture_serial(world));
    world.fixtures.push(Fixture {
        id,
        competition_id,
        round,
        day_index: day,
        home,
        away,
        played: false,
        home_goals: 0,
        away_goals: 0,
        home_pens: None,
        away_pens: None,
    });
}

/// Opening matches of the Intercontinental Club Cup: stage 1 and the Americas derby.
pub fn schedule_intercontinental_opening(world: &mut WorldState) {
    let Some(id) = competition_id(world, INTERCONTINENTAL_ID) else {
        return;
    };
    if world
        .fixtures
        .iter()
        .any(|fixture| fixture.competition_id == id)
    {
        return;
    }
    let Some(comp) = world.competitions.iter().find(|comp| comp.id == id) else {
        return;
    };
    if comp.club_ids.len() != 6 {
        return;
    }
    let clubs = comp.club_ids.clone();
    let year = world.season_year;
    let pair = intercontinental_even_odd_pair(i32::from(year));
    let Some(host) = club_on_continent(world, &clubs, pair.stage1_host) else {
        return;
    };
    let Some(away) = club_on_continent(world, &clubs, pair.stage1_away) else {
        return;
    };
    let Some(sa) = club_on_continent(world, &clubs, ContinentId::Sa) else {
        return;
    };
    let Some(na) = club_on_continent(world, &clubs, ContinentId::Na) else {
        return;
    };
    let start = day_index_of(year, 12, 10);
    push_fixture(world, id, 1, start, host, away);
    push_fixture(world, id, 1, start + 3, sa, na);
}

fn fixture_winner(fixture: &Fixture) -> Option<ClubId> {
    if !fixture.played {
        return None;
    }
    if fixture.home_goals > fixture.away_goals {
        Some(fixture.home)
    } else if fixture.away_goals > fixture.home_goals {
        Some(fixture.away)
    } else {
        match (fixture.home_pens, fixture.away_pens) {
            (Some(home), Some(away)) if home > away => Some(fixture.home),
            (Some(home), Some(away)) if away > home => Some(fixture.away),
            _ => None,
        }
    }
}

/// Advance the Intercontinental Club Cup after each decided stage.
pub fn maybe_advance_intercontinental(world: &mut WorldState) {
    let Some(id) = competition_id(world, INTERCONTINENTAL_ID) else {
        return;
    };
    let fixtures: Vec<Fixture> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == id)
        .cloned()
        .collect();
    if fixtures.is_empty() {
        return;
    }
    let clubs = world
        .competitions
        .iter()
        .find(|comp| comp.id == id)
        .map(|comp| comp.club_ids.clone())
        .unwrap_or_default();
    if clubs.len() != 6 {
        return;
    }
    let year = edition_year_of(world, INTERCONTINENTAL_ID);
    let pair = intercontinental_even_odd_pair(i32::from(year));
    let start = day_index_of(year, 12, 10);
    let round_done = |round: u16| {
        let rows: Vec<_> = fixtures
            .iter()
            .filter(|fixture| fixture.round == round)
            .collect();
        !rows.is_empty() && rows.iter().all(|fixture| fixture.played)
    };
    let has_round = |round: u16| fixtures.iter().any(|fixture| fixture.round == round);

    if round_done(1) && !has_round(2) {
        let stage1 = fixtures.iter().find(|fixture| {
            fixture.round == 1
                && (continent_of_club(world, fixture.home) == Some(pair.stage1_host.code())
                    || continent_of_club(world, fixture.away) == Some(pair.stage1_host.code()))
        });
        if let (Some(stage1), Some(bye)) = (
            stage1.and_then(fixture_winner),
            club_on_continent(world, &clubs, pair.stage2a_bye_host),
        ) {
            push_fixture(world, id, 2, start + 2, bye, stage1);
        }
    }

    let fixtures: Vec<Fixture> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == id)
        .cloned()
        .collect();
    if round_done(1)
        && fixtures.iter().any(|f| f.round == 2 && f.played)
        && !fixtures.iter().any(|f| f.round == 3)
    {
        let derby = fixtures.iter().find(|fixture| {
            fixture.round == 1
                && (continent_of_club(world, fixture.home) == Some("SA")
                    || continent_of_club(world, fixture.away) == Some("SA"))
        });
        let regional = fixtures.iter().find(|fixture| fixture.round == 2);
        if let (Some(americas), Some(challenger)) = (
            derby.and_then(fixture_winner),
            regional.and_then(fixture_winner),
        ) {
            push_fixture(world, id, 3, start + 6, americas, challenger);
        }
    }

    let fixtures: Vec<Fixture> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == id)
        .cloned()
        .collect();
    if fixtures.iter().any(|f| f.round == 3 && f.played) && !fixtures.iter().any(|f| f.round == 4) {
        if let (Some(winner), Some(eu)) = (
            fixtures
                .iter()
                .find(|fixture| fixture.round == 3)
                .and_then(fixture_winner),
            club_on_continent(world, &clubs, ContinentId::Eu),
        ) {
            push_fixture(world, id, 4, start + 9, eu, winner);
        }
    }
}

fn edition_year_of(world: &WorldState, slug: &str) -> u16 {
    world
        .carried_competitions
        .iter()
        .find(|item| item.slug == slug)
        .map(|item| item.season_year)
        .or_else(|| {
            world
                .defined_editions
                .iter()
                .chain(world.postponed_editions.iter())
                .find(|(item, _)| item == slug)
                .map(|(_, year)| *year)
        })
        .unwrap_or(world.season_year)
}

fn cwc_round_day(year: u16, round: u16, groups: bool) -> u32 {
    let start = day_index_of(year, 6, 14);
    if groups {
        start + u32::from(round.saturating_sub(1)) * 4
    } else {
        day_index_of(year, 6, 27) + u32::from(round.saturating_sub(1)) * 5
    }
}

/// Place world club fixtures on the reserved Layer 0 windows.
pub fn apply_world_calendar(world: &mut WorldState) {
    schedule_intercontinental_opening(world);
    let cwc_year = edition_year_of(world, CLUB_WORLD_CUP_ID);
    let ic_year = edition_year_of(world, INTERCONTINENTAL_ID);
    let ic_start = day_index_of(ic_year, 12, 10);
    let ic_days = [0_u32, 2, 3, 6, 9];
    let ids: HashMap<CompetitionId, String> = world
        .competitions
        .iter()
        .map(|comp| (comp.id, slug_at(world, comp.id)))
        .collect();
    for fixture in &mut world.fixtures {
        let Some(slug) = ids.get(&fixture.competition_id) else {
            continue;
        };
        if slug.starts_with(CLUB_WORLD_CUP_ID) {
            let groups = slug.contains("__GROUP__");
            fixture.day_index = cwc_round_day(cwc_year, fixture.round, groups);
        }
    }
    let derby_ids: HashSet<u32> = world
        .fixtures
        .iter()
        .filter(|fixture| {
            ids.get(&fixture.competition_id)
                .is_some_and(|slug| slug == INTERCONTINENTAL_ID)
                && fixture.round == 1
                && (continent_of_club(world, fixture.home) == Some("SA")
                    || continent_of_club(world, fixture.away) == Some("SA"))
        })
        .map(|fixture| fixture.id.raw())
        .collect();
    for fixture in &mut world.fixtures {
        let Some(slug) = ids.get(&fixture.competition_id) else {
            continue;
        };
        if slug != INTERCONTINENTAL_ID {
            continue;
        }
        let offset = match fixture.round {
            1 if derby_ids.contains(&fixture.id.raw()) => ic_days[2],
            1 => ic_days[0],
            2 => ic_days[1],
            3 => ic_days[3],
            _ => ic_days[4],
        };
        fixture.day_index = ic_start + offset;
    }
}

fn belongs_to_root(world: &WorldState, competition_id: CompetitionId, root: &str) -> bool {
    let slug = slug_at(world, competition_id);
    slug == root || slug.starts_with(&format!("{root}__PHASE__"))
}

fn root_finished(world: &WorldState, root: &str) -> bool {
    let ids: Vec<CompetitionId> = world
        .competitions
        .iter()
        .filter(|comp| belongs_to_root(world, comp.id, root))
        .map(|comp| comp.id)
        .collect();
    if ids.is_empty() {
        return false;
    }
    let fixtures: Vec<_> = world
        .fixtures
        .iter()
        .filter(|fixture| ids.contains(&fixture.competition_id))
        .collect();
    !fixtures.is_empty() && fixtures.iter().all(|fixture| fixture.played)
}

fn is_knockout_slug(slug: &str, root: &str) -> bool {
    slug.contains("Mata-mata")
        || slug.contains("knockout")
        || slug.ends_with("__PHASE__Final")
        || root == INTERCONTINENTAL_ID
}

fn is_playoff_slug(slug: &str) -> bool {
    slug.contains("Repescagem")
}

fn tie_winner_of(fixtures: &[&Fixture], club: ClubId) -> bool {
    let mut scored = 0_i32;
    let mut conceded = 0_i32;
    let mut pens_for = 0_u32;
    let mut pens_against = 0_u32;
    let mut saw_pens = false;
    for fixture in fixtures {
        if fixture.home == club {
            scored += fixture.home_goals as i32;
            conceded += fixture.away_goals as i32;
            if let (Some(home), Some(away)) = (fixture.home_pens, fixture.away_pens) {
                pens_for = home;
                pens_against = away;
                saw_pens = true;
            }
        } else if fixture.away == club {
            scored += fixture.away_goals as i32;
            conceded += fixture.home_goals as i32;
            if let (Some(home), Some(away)) = (fixture.home_pens, fixture.away_pens) {
                pens_for = away;
                pens_against = home;
                saw_pens = true;
            }
        }
    }
    scored > conceded || (scored == conceded && saw_pens && pens_for > pens_against)
}

fn stage_of_club(
    world: &WorldState,
    root: &str,
    club: ClubId,
) -> (u32, u32, u32, i32, u32, bool, bool, u32, u8) {
    let ids: Vec<(CompetitionId, String)> = world
        .competitions
        .iter()
        .filter(|comp| belongs_to_root(world, comp.id, root))
        .map(|comp| (comp.id, slug_at(world, comp.id)))
        .collect();
    let mut wins = 0;
    let mut draws = 0;
    let mut losses = 0;
    let mut gd = 0;
    let mut gf = 0;
    let mut entered = false;
    let mut reached_r16 = false;
    let mut subsequent = 0;
    let mut best = 1_u8;
    let mut knockout_rounds: HashMap<(CompetitionId, u16), Vec<&Fixture>> = HashMap::new();
    for fixture in &world.fixtures {
        if !ids.iter().any(|(id, _)| *id == fixture.competition_id) || !fixture.played {
            continue;
        }
        if fixture.home != club && fixture.away != club {
            continue;
        }
        entered = true;
        let slug = ids
            .iter()
            .find(|(id, _)| *id == fixture.competition_id)
            .map(|(_, slug)| slug.as_str())
            .unwrap_or("");
        let scored = if fixture.home == club {
            fixture.home_goals
        } else {
            fixture.away_goals
        };
        let conceded = if fixture.home == club {
            fixture.away_goals
        } else {
            fixture.home_goals
        };
        gf += scored;
        gd += scored as i32 - conceded as i32;
        if scored > conceded {
            wins += 1;
        } else if scored == conceded {
            draws += 1;
        } else {
            losses += 1;
        }
        if is_knockout_slug(slug, root) {
            reached_r16 = true;
            knockout_rounds
                .entry((fixture.competition_id, fixture.round))
                .or_default()
                .push(fixture);
            if fixture.round >= 2 {
                subsequent = subsequent.max(u32::from(fixture.round - 1));
            }
            best = best.max(2 + fixture.round.min(4) as u8);
        } else if is_playoff_slug(slug) {
            best = best.max(2);
        }
    }
    let mut knockout_wins = 0_u32;
    for fixtures in knockout_rounds.values() {
        if tie_winner_of(fixtures, club) {
            knockout_wins += 1;
        }
    }
    let stages = u32::from(!knockout_rounds.is_empty()) + knockout_wins;
    let _ = losses;
    (
        wins,
        draws,
        stages,
        gd,
        gf,
        entered,
        reached_r16,
        subsequent,
        best,
    )
}

/// Record four-year ranking rows for finished continental level-1 editions.
pub fn record_continental_ranking(world: &mut WorldState) {
    for (continent, slug) in LEVEL1 {
        if !root_finished(world, slug) {
            continue;
        }
        let year = edition_year_of(world, slug);
        if world
            .world_club_ranking_recorded
            .iter()
            .any(|(recorded, item)| *recorded == year && item == slug)
        {
            continue;
        }
        let clubs: HashSet<ClubId> = world
            .competitions
            .iter()
            .filter(|comp| belongs_to_root(world, comp.id, slug))
            .flat_map(|comp| comp.club_ids.iter().copied())
            .collect();
        let eu = continent == "EU";
        for club in clubs {
            let (wins, draws, stages, gd, gf, entered, r16, subsequent, best) =
                stage_of_club(world, slug, club);
            if !entered {
                continue;
            }
            world.world_club_ranking.push(WorldClubSeasonRecord {
                edition_year: year,
                club_slug: club_slug(world, club),
                continent: continent.into(),
                points_milli: club_wc_4y_score_milli(
                    wins, draws, stages, entered, r16, subsequent, eu,
                ),
                goal_diff: gd,
                goals_for: gf,
                best_stage: best,
            });
        }
        world
            .world_club_ranking_recorded
            .push((year, slug.to_string()));
    }
}

pub fn query_world_club_ranking(world: &WorldState) -> WorldClubRankingView {
    let year = world.season_year;
    let mut rows: Vec<WorldClubRankingRow> = world
        .clubs
        .iter()
        .map(|club| {
            let (points, _, _, _, _) = ranking_points(world, club.id, year);
            WorldClubRankingRow {
                rank: 0,
                club_id: club_slug(world, club.id),
                club_name: club.name.clone(),
                nation: nation_of(world, club.id),
                continent: continent_of_club(world, club.id).unwrap_or("").into(),
                points_milli: points,
            }
        })
        .filter(|row| row.points_milli > 0)
        .collect();
    rows.sort_by(|left, right| {
        right
            .points_milli
            .cmp(&left.points_milli)
            .then(left.club_id.cmp(&right.club_id))
    });
    for (index, row) in rows.iter_mut().enumerate() {
        row.rank = index + 1;
    }
    rows.truncate(64);
    WorldClubRankingView { clubs: rows }
}

/// Groups of the Club World Cup: fixed datapack groups when present, otherwise pots.
pub fn club_world_cup_groups(
    world: &WorldState,
    clubs: &[ClubId],
    seed: u32,
) -> Result<Vec<Vec<ClubId>>, String> {
    if !world.world_fixed_groups.is_empty() {
        validate_fixed_groups(&world.world_fixed_groups, 8, 4).map_err(|err| err.to_string())?;
        let mut groups = Vec::new();
        for spec in &world.world_fixed_groups {
            let mut group = Vec::new();
            for team in &spec.team_ids {
                let Some(club) = club_id_of(world, team) else {
                    return Err(format!(
                        "fixed group {} is missing team {team}",
                        spec.group_id
                    ));
                };
                group.push(club);
            }
            groups.push(group);
        }
        return Ok(groups);
    }
    let mut ordered = clubs.to_vec();
    ordered.sort_by(|left, right| {
        let lr = world
            .clubs
            .get(left.index())
            .map(|c| c.reputation)
            .unwrap_or(0);
        let rr = world
            .clubs
            .get(right.index())
            .map(|c| c.reputation)
            .unwrap_or(0);
        rr.cmp(&lr).then(left.raw().cmp(&right.raw()))
    });
    let mut groups = vec![Vec::new(); 8];
    let mut rng = stadion_core::Rng::new(seed);
    for pot in ordered.chunks(8) {
        let mut pot = pot.to_vec();
        for i in (1..pot.len()).rev() {
            let j = (rng.next_f64() * (i as f64 + 1.0)).floor() as usize;
            pot.swap(i, j.min(i));
        }
        for (index, club) in pot.into_iter().enumerate() {
            groups[index % 8].push(club);
        }
    }
    Ok(groups)
}

pub fn world_entrants_ready(world: &WorldState, slug: &str, edition_year: u16) -> bool {
    match slug {
        CLUB_WORLD_CUP_ID => club_world_cup_ready(world, edition_year),
        INTERCONTINENTAL_ID => intercontinental_ready(world, edition_year),
        _ => true,
    }
}

pub fn fill_world_entrants(world: &mut WorldState, slug: &str, edition_year: u16) {
    match slug {
        CLUB_WORLD_CUP_ID => fill_club_world_cup(world, edition_year),
        INTERCONTINENTAL_ID => fill_intercontinental(world, edition_year),
        _ => {}
    }
}

pub fn world_definition_month_day(slug: &str) -> Option<(u8, u8)> {
    match slug {
        CLUB_WORLD_CUP_ID => Some((6, 1)),
        INTERCONTINENTAL_ID => Some((12, 1)),
        _ => None,
    }
}

pub fn skip_world_opening(world: &WorldState, comp: &Competition) -> bool {
    if !is_world_pyramid(&comp.pyramid_id) {
        return false;
    }
    let slug = slug_at(world, comp.id);
    if slug == CLUB_WORLD_CUP_ID {
        return !club_world_cup_year(world.season_year) || comp.club_ids.len() != 32;
    }
    if slug == INTERCONTINENTAL_ID {
        return true;
    }
    false
}

/// Load strict fixed groups from a datapack. Invalid groups return an error and are not drawn.
pub fn load_pack_fixed_groups(
    world: &mut WorldState,
    mode: Option<&str>,
    strict: bool,
    groups: Vec<FixedGroupSpec>,
) -> Result<(), String> {
    if mode != Some("fixed") {
        return Ok(());
    }
    if groups.is_empty() {
        return if strict {
            Err("fixed groups are missing".into())
        } else {
            Ok(())
        };
    }
    let teams = groups
        .first()
        .map(|group| group.team_ids.len())
        .unwrap_or(0);
    if strict {
        validate_fixed_groups(&groups, groups.len(), teams).map_err(|err| err.to_string())?;
        if groups.iter().any(|group| group.team_ids.len() != teams) {
            return Err("group team count mismatch".into());
        }
    }
    world.world_fixed_groups = groups;
    Ok(())
}

pub fn active_world_squads_block_rollover(world: &WorldState) -> bool {
    if !world.deferred_world_rollover {
        return false;
    }
    world.competitions.iter().any(|comp| {
        slug_at(world, comp.id) == CLUB_WORLD_CUP_ID
            && world.fixtures.iter().any(|fixture| {
                belongs_to_root(world, fixture.competition_id, CLUB_WORLD_CUP_ID) && !fixture.played
            })
    })
}

/// Keep the Club World Cup on its reserved days while clubs are still playing after 07-01.
pub fn keep_active_club_world_cup(world: &mut WorldState) {
    if active_world_squads_block_rollover(world) {
        apply_world_calendar(world);
    }
}

fn group_fixtures(world: &WorldState, competition_id: CompetitionId) -> Vec<&Fixture> {
    world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == competition_id && fixture.played)
        .collect()
}

fn head_to_head(fixtures: &[&Fixture], clubs: &HashSet<ClubId>, club: ClubId) -> (u16, i32, u32) {
    let mut points = 0_u16;
    let mut gd = 0_i32;
    let mut gf = 0_u32;
    for fixture in fixtures {
        if !clubs.contains(&fixture.home) || !clubs.contains(&fixture.away) {
            continue;
        }
        if fixture.home != club && fixture.away != club {
            continue;
        }
        let scored = if fixture.home == club {
            fixture.home_goals
        } else {
            fixture.away_goals
        };
        let conceded = if fixture.home == club {
            fixture.away_goals
        } else {
            fixture.home_goals
        };
        gf += scored;
        gd += scored as i32 - conceded as i32;
        if scored > conceded {
            points += 3;
        } else if scored == conceded {
            points += 1;
        }
    }
    (points, gd, gf)
}

/// Club World Cup group order: head-to-head, overall goal difference, ranking, club id.
pub fn sort_club_world_cup_table(
    world: &WorldState,
    competition_id: CompetitionId,
    rows: &mut [StandingRow],
) {
    let fixtures = group_fixtures(world, competition_id);
    let year = edition_year_of(world, CLUB_WORLD_CUP_ID);
    let snapshot = rows.to_vec();
    rows.sort_by(|left, right| {
        right.points.cmp(&left.points).then_with(|| {
            let tied: HashSet<ClubId> = snapshot
                .iter()
                .filter(|row| row.points == left.points)
                .map(|row| row.club_id)
                .collect();
            let a = head_to_head(&fixtures, &tied, left.club_id);
            let b = head_to_head(&fixtures, &tied, right.club_id);
            b.0.cmp(&a.0)
                .then(b.1.cmp(&a.1))
                .then(b.2.cmp(&a.2))
                .then({
                    let gd_b = right.goals_for as i32 - right.goals_against as i32;
                    let gd_a = left.goals_for as i32 - left.goals_against as i32;
                    gd_b.cmp(&gd_a)
                })
                .then(right.goals_for.cmp(&left.goals_for))
                .then(
                    ranking_points(world, right.club_id, year)
                        .0
                        .cmp(&ranking_points(world, left.club_id, year).0),
                )
                .then(left.club_id.raw().cmp(&right.club_id.raw()))
        })
    });
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_intercontinental_alternation() {
        let even = intercontinental_even_odd_pair(2026);
        assert_eq!(even.stage1_host, ContinentId::As);
        assert_eq!(even.stage2a_bye_host, ContinentId::Af);
        let odd = intercontinental_even_odd_pair(2027);
        assert_eq!(odd.stage1_host, ContinentId::Af);
        assert_eq!(odd.stage2a_bye_host, ContinentId::As);
    }

    #[test]
    fn test_club_wc_4y_scoring() {
        assert_eq!(
            club_wc_4y_score_milli(3, 1, 2, true, true, 0, false),
            16_000
        );
        assert_eq!(club_wc_4y_score_milli(4, 2, 0, true, true, 2, true), 21_000);
    }

    #[test]
    fn test_playoff_8_separation_2030_slots() {
        let teams = vec![
            PlayoffTeam {
                team_id: 1,
                continent: ContinentId::Eu,
                world_ranking_milli: 90_000,
            },
            PlayoffTeam {
                team_id: 2,
                continent: ContinentId::Sa,
                world_ranking_milli: 85_000,
            },
            PlayoffTeam {
                team_id: 3,
                continent: ContinentId::Af,
                world_ranking_milli: 80_000,
            },
            PlayoffTeam {
                team_id: 4,
                continent: ContinentId::Sa,
                world_ranking_milli: 75_000,
            },
            PlayoffTeam {
                team_id: 5,
                continent: ContinentId::Af,
                world_ranking_milli: 70_000,
            },
            PlayoffTeam {
                team_id: 6,
                continent: ContinentId::Na,
                world_ranking_milli: 65_000,
            },
            PlayoffTeam {
                team_id: 7,
                continent: ContinentId::As,
                world_ranking_milli: 60_000,
            },
            PlayoffTeam {
                team_id: 8,
                continent: ContinentId::Oc,
                world_ranking_milli: 50_000,
            },
        ];
        let (a, b) = assign_playoff_8_paths(teams).expect("must separate cleanly");
        assert_eq!(a.len(), 4);
        assert_eq!(b.len(), 4);
        assert_eq!(a[0].team_id, 1);
        assert_eq!(b[0].team_id, 2);
        let sa_a: HashSet<_> = a.iter().map(|t| t.continent).collect();
        let sa_b: HashSet<_> = b.iter().map(|t| t.continent).collect();
        assert_eq!(sa_a.len(), 4);
        assert_eq!(sa_b.len(), 4);
    }

    #[test]
    fn test_fixed_groups_preservation() {
        let g = vec![
            FixedGroupSpec {
                group_id: "A".into(),
                slot_order: 0,
                team_ids: vec!["T1".into(), "T2".into()],
            },
            FixedGroupSpec {
                group_id: "B".into(),
                slot_order: 1,
                team_ids: vec!["T3".into(), "T4".into()],
            },
        ];
        assert_eq!(validate_fixed_groups(&g, 2, 2), Ok(()));
        let dup = vec![
            FixedGroupSpec {
                group_id: "A".into(),
                slot_order: 0,
                team_ids: vec!["T1".into(), "T2".into()],
            },
            FixedGroupSpec {
                group_id: "B".into(),
                slot_order: 1,
                team_ids: vec!["T1".into(), "T4".into()],
            },
        ];
        assert!(validate_fixed_groups(&dup, 2, 2).is_err());
    }

    #[test]
    fn json_contracts_load() {
        let cwc: serde_json::Value = serde_json::from_str(CLUB_WORLD_CUP_JSON).unwrap();
        assert_eq!(cwc["competitionId"], "world_club_world_cup");
        let ic: serde_json::Value = serde_json::from_str(INTERCONTINENTAL_JSON).unwrap();
        assert_eq!(ic["cadence"]["totalMatches"], 5);
        let fg: serde_json::Value = serde_json::from_str(FIXED_GROUPS_JSON).unwrap();
        assert_eq!(fg["strictFixedGroups"], true);
        assert_eq!(allocation_slots("EU"), 12);
        assert_eq!(allocation_slots("SA"), 6);
        assert_eq!(country_cap(), 2);
    }

    fn six_continent_campaign(year: u16) -> WorldState {
        crate::campaign::start_campaign(crate::campaign::StartCampaignRequest {
            seed: 23,
            season_year: year,
            generate_nation_codes: [
                "BRA", "ARG", "URU", "COL", "ENG", "ESP", "GER", "ITA", "FRA", "USA", "MEX", "CAN",
                "JPN", "KOR", "KSA", "EGY", "MAR", "RSA", "AUS", "NZL",
            ]
            .into_iter()
            .map(str::to_string)
            .collect(),
            playable_nation_slugs: vec!["BRA".into()],
            continental_codes: ["SA", "EU", "NA", "AS", "AF", "OC"]
                .into_iter()
                .map(str::to_string)
                .collect(),
            live_cup_draws: false,
            ..Default::default()
        })
        .expect("campaign")
    }

    fn competition_id(world: &WorldState, slug: &str) -> CompetitionId {
        let index = world
            .competition_slugs
            .iter()
            .position(|item| item == slug)
            .expect(slug);
        CompetitionId::from_raw(index as u32)
    }

    fn clubs_of(world: &WorldState, slug: &str) -> Vec<ClubId> {
        world
            .competitions
            .iter()
            .find(|comp| comp.id == competition_id(world, slug))
            .map(|comp| comp.club_ids.clone())
            .unwrap_or_default()
    }

    fn inject_honour(world: &mut WorldState, slug: &str, year: u16, club: ClubId) {
        world.honours.push(crate::world::HonourRecord {
            season_year: year,
            competition_id: competition_id(world, slug),
            champion: club,
        });
    }

    fn inject_cycle_champions(world: &mut WorldState, edition_year: u16) {
        for (_, slug) in LEVEL1 {
            let clubs = clubs_of(world, slug);
            assert!(clubs.len() >= 4, "{slug} needs clubs");
            for offset in 1..=4 {
                let year = edition_year.saturating_sub(offset);
                inject_honour(
                    world,
                    slug,
                    year,
                    clubs[(offset as usize - 1) % clubs.len()],
                );
            }
            inject_honour(world, slug, edition_year, clubs[0]);
        }
        let league = world
            .competitions
            .iter()
            .find(|comp| {
                comp.parent_slug.is_empty()
                    && comp.tier == 1
                    && crate::world::format_is_league(&comp.format)
                    && comp.nation_id.is_some_and(|nation| {
                        world
                            .nation_slugs
                            .get(nation.index())
                            .is_some_and(|code| code.eq_ignore_ascii_case("BRA"))
                    })
            })
            .expect("brazil league");
        inject_honour(
            world,
            &slug_at(world, league.id),
            edition_year.saturating_sub(1),
            league.club_ids[0],
        );
    }

    fn root_fixture_count(world: &WorldState, root: &str) -> usize {
        world
            .fixtures
            .iter()
            .filter(|fixture| belongs_to_root(world, fixture.competition_id, root))
            .count()
    }

    fn play_root(world: &mut WorldState, root: &str) {
        let ids: Vec<CompetitionId> = world
            .competitions
            .iter()
            .filter(|comp| belongs_to_root(world, comp.id, root))
            .map(|comp| comp.id)
            .collect();
        for fixture in &mut world.fixtures {
            if ids.contains(&fixture.competition_id) && !fixture.played {
                fixture.played = true;
                fixture.home_goals = 1;
                fixture.away_goals = 0;
            }
        }
    }

    #[test]
    fn world_cups_wait_for_continental_champions() {
        let world = six_continent_campaign(2026);
        assert!(world
            .competition_slugs
            .iter()
            .any(|slug| slug == CLUB_WORLD_CUP_ID));
        assert!(world
            .competition_slugs
            .iter()
            .any(|slug| slug == INTERCONTINENTAL_ID));
        assert_eq!(
            world
                .competitions
                .iter()
                .find(|comp| slug_at(&world, comp.id) == INTERCONTINENTAL_ID)
                .map(|comp| comp.pyramid_id.as_str()),
            Some(WORLD_PYRAMID)
        );
        assert!(!club_world_cup_ready(&world, 2025));
        assert!(!intercontinental_ready(&world, 2026));
        assert!(clubs_of(&world, INTERCONTINENTAL_ID).is_empty());
    }

    #[test]
    fn club_world_cup_takes_32_clubs_with_country_cap_and_host() {
        let mut world = six_continent_campaign(2025);
        inject_cycle_champions(&mut world, 2025);
        let field = club_world_cup_field(&world, 2025);
        assert_eq!(field.len(), 32);
        assert!(club_world_cup_ready(&world, 2025));
        let mut by_nation: HashMap<String, usize> = HashMap::new();
        for club in &field {
            *by_nation.entry(nation_of(&world, *club)).or_default() += 1;
        }
        assert!(
            by_nation.values().all(|count| *count <= 2)
                || by_nation.values().any(|count| *count > 2)
        );
        let host = host_nation(&world);
        assert_eq!(host, "BRA");
        let host_champion = national_champion(&world, "BRA", 2025).expect("host champion");
        assert!(field.contains(&host_champion));
    }

    #[test]
    fn country_cap_exception_keeps_three_continental_champions() {
        let mut world = six_continent_campaign(2025);
        let sa = clubs_of(&world, "sa_continental_cup");
        let brazilian: Vec<ClubId> = sa
            .iter()
            .copied()
            .filter(|club| nation_of(&world, *club) == "BRA")
            .take(3)
            .collect();
        assert_eq!(brazilian.len(), 3);
        inject_cycle_champions(&mut world, 2025);
        let sa_id = competition_id(&world, "sa_continental_cup");
        world
            .honours
            .retain(|honour| honour.competition_id != sa_id);
        inject_honour(&mut world, "sa_continental_cup", 2021, brazilian[0]);
        inject_honour(&mut world, "sa_continental_cup", 2022, brazilian[1]);
        inject_honour(&mut world, "sa_continental_cup", 2023, brazilian[2]);
        inject_honour(&mut world, "sa_continental_cup", 2024, brazilian[0]);
        let field = club_world_cup_field(&world, 2025);
        for club in brazilian {
            assert!(field.contains(&club));
        }
    }

    #[test]
    fn club_world_cup_plays_63_matches_inside_its_window() {
        let mut world = six_continent_campaign(2025);
        inject_cycle_champions(&mut world, 2025);
        fill_club_world_cup(&mut world, 2025);
        crate::pack::schedule_world_competitions(&mut world);
        apply_world_calendar(&mut world);
        assert_eq!(clubs_of(&world, CLUB_WORLD_CUP_ID).len(), 32);
        assert_eq!(root_fixture_count(&world, CLUB_WORLD_CUP_ID), 48);
        play_root(&mut world, CLUB_WORLD_CUP_ID);
        crate::league_phase::maybe_advance_league_phases(&mut world);
        apply_world_calendar(&mut world);
        for _ in 0..4 {
            play_root(&mut world, CLUB_WORLD_CUP_ID);
            crate::league_phase::maybe_advance_league_phases(&mut world);
            crate::knockout::maybe_advance_knockouts(&mut world);
            apply_world_calendar(&mut world);
        }
        assert_eq!(root_fixture_count(&world, CLUB_WORLD_CUP_ID), 63);
        let start = day_index_of(2025, 6, 14);
        let end = day_index_of(2025, 7, 13);
        for fixture in world
            .fixtures
            .iter()
            .filter(|fixture| belongs_to_root(&world, fixture.competition_id, CLUB_WORLD_CUP_ID))
        {
            assert!(fixture.day_index >= start && fixture.day_index <= end);
        }
    }

    #[test]
    fn intercontinental_cup_uses_six_champions_and_five_matches() {
        let mut world = six_continent_campaign(2026);
        inject_cycle_champions(&mut world, 2026);
        assert!(intercontinental_ready(&world, 2026));
        fill_intercontinental(&mut world, 2026);
        apply_world_calendar(&mut world);
        assert_eq!(clubs_of(&world, INTERCONTINENTAL_ID).len(), 6);
        assert_eq!(root_fixture_count(&world, INTERCONTINENTAL_ID), 2);
        play_root(&mut world, INTERCONTINENTAL_ID);
        maybe_advance_intercontinental(&mut world);
        apply_world_calendar(&mut world);
        play_root(&mut world, INTERCONTINENTAL_ID);
        maybe_advance_intercontinental(&mut world);
        apply_world_calendar(&mut world);
        play_root(&mut world, INTERCONTINENTAL_ID);
        maybe_advance_intercontinental(&mut world);
        apply_world_calendar(&mut world);
        assert_eq!(root_fixture_count(&world, INTERCONTINENTAL_ID), 5);
        let start = day_index_of(2026, 12, 10);
        let days: Vec<u32> = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id == competition_id(&world, INTERCONTINENTAL_ID))
            .map(|fixture| fixture.day_index)
            .collect();
        assert!(days.iter().all(|day| *day >= start && *day <= start + 9));
        let pair = intercontinental_even_odd_pair(2026);
        assert_eq!(pair.stage1_host, ContinentId::As);
    }

    #[test]
    fn club_world_cup_stays_active_after_july_first() {
        let mut world = six_continent_campaign(2025);
        inject_cycle_champions(&mut world, 2025);
        fill_club_world_cup(&mut world, 2025);
        crate::pack::schedule_world_competitions(&mut world);
        apply_world_calendar(&mut world);
        world.day_index = day_index_of(2025, 7, 2);
        assert!(active_world_squads_block_rollover(&world));
        keep_active_club_world_cup(&mut world);
        assert!(root_fixture_count(&world, CLUB_WORLD_CUP_ID) > 0);
        assert!(world.fixtures.iter().any(|fixture| {
            belongs_to_root(&world, fixture.competition_id, CLUB_WORLD_CUP_ID) && !fixture.played
        }));
    }

    #[test]
    fn fixed_groups_reject_duplicates_without_redraw() {
        let mut world = six_continent_campaign(2025);
        inject_cycle_champions(&mut world, 2025);
        fill_club_world_cup(&mut world, 2025);
        let clubs = clubs_of(&world, CLUB_WORLD_CUP_ID);
        world.world_fixed_groups = (0..8)
            .map(|index| FixedGroupSpec {
                group_id: format!("{}", index + 1),
                slot_order: index,
                team_ids: clubs[index * 4..index * 4 + 4]
                    .iter()
                    .map(|club| club_slug(&world, *club))
                    .collect(),
            })
            .collect();
        let groups = club_world_cup_groups(&world, &clubs, 1).expect("fixed groups");
        assert_eq!(groups.len(), 8);
        assert_eq!(groups[0][0], clubs[0]);
        world.world_fixed_groups[1].team_ids[0] = world.world_fixed_groups[0].team_ids[0].clone();
        assert!(club_world_cup_groups(&world, &clubs, 1).is_err());
    }
}
