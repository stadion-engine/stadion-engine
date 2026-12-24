//! Preliminary and qualifying rounds for the six continental club competitions.
//!
//! Rank-by-rank places come from `data/coefficients/access_list_per_rank.json`.
//! The round graph comes from `data/coefficients/preliminary_flows.json`.
//! Existing calendar and coefficient files stay unchanged.

use crate::calendar_stack::{engine_code, CalendarStack, ContinentId};
use crate::coefficients::AccessNation;
use crate::league_phase::{OpeningPlan, PhaseChild};
use crate::world::{Competition, Fixture, StandingRow, WorldState};
use serde::Deserialize;
use stadion_core::{generate_round_robin, ClubId, CompetitionId, FixtureId, ScheduledFixture};
use std::cell::Cell;
use std::collections::{BTreeSet, HashMap};
use std::sync::OnceLock;

const PER_RANK_JSON: &str = include_str!("../../../data/coefficients/access_list_per_rank.json");
const FLOWS_JSON: &str = include_str!("../../../data/coefficients/preliminary_flows.json");

thread_local! {
    static OPENING_MAIN: Cell<bool> = const { Cell::new(false) };
}

#[derive(Clone, Debug)]
pub struct SeededClub {
    pub club_id: u32,
    pub country_code: [u8; 3],
    pub club_sport_coeff_milli: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct KnockoutTie {
    pub seeded_club_id: u32,
    pub unseeded_club_id: u32,
}

#[derive(Clone, Copy, Debug)]
pub struct RoundConservationSpec {
    pub direct_entrants: u32,
    pub from_winners: u32,
    pub from_drops: u32,
    pub from_subregionals: u32,
    pub expected_entrants: u32,
    pub expected_winners: u32,
    pub expected_losers: u32,
    pub is_two_way_knockout: bool,
}

/// Validates team conservation and even parity before ties are scheduled.
pub fn verify_round_conservation(spec: &RoundConservationSpec) -> Result<(), &'static str> {
    let incoming =
        spec.direct_entrants + spec.from_winners + spec.from_drops + spec.from_subregionals;
    if incoming != spec.expected_entrants {
        return Err("incoming club count does not match expected_entrants");
    }
    if spec.expected_winners + spec.expected_losers != spec.expected_entrants {
        return Err("winners + losers must equal expected_entrants");
    }
    if spec.is_two_way_knockout {
        if spec.expected_entrants % 2 != 0 {
            return Err("knockout round entrants must be even");
        }
        if spec.expected_winners != spec.expected_entrants / 2 {
            return Err("knockout round must advance exactly half the entrants");
        }
    }
    Ok(())
}

/// Seeded versus unseeded pairs, ordered by club sport ranking.
/// A same-country tie is skipped when another unseeded club is available.
pub fn build_seeded_knockout_pairs(
    mut clubs: Vec<SeededClub>,
) -> Result<Vec<KnockoutTie>, &'static str> {
    if clubs.len() % 2 != 0 {
        return Err("club list must be even for knockout pairing");
    }
    clubs.sort_by(|left, right| {
        right
            .club_sport_coeff_milli
            .cmp(&left.club_sport_coeff_milli)
            .then_with(|| left.club_id.cmp(&right.club_id))
    });
    let half = clubs.len() / 2;
    let seeded = clubs[..half].to_vec();
    let mut unseeded = clubs[half..].to_vec();
    let mut ties = Vec::with_capacity(half);
    for seed in &seeded {
        let pick = unseeded
            .iter()
            .position(|club| club.country_code != seed.country_code)
            .unwrap_or(0);
        let other = unseeded.remove(pick);
        ties.push(KnockoutTie {
            seeded_club_id: seed.club_id,
            unseeded_club_id: other.club_id,
        });
    }
    Ok(ties)
}

#[derive(Deserialize)]
struct PerRankFile {
    continents: HashMap<String, PerRankContinent>,
}

#[derive(Deserialize)]
struct PerRankContinent {
    #[serde(default)]
    rows: Vec<RankRow>,
    #[serde(default)]
    zones: HashMap<String, Vec<RankRow>>,
    #[serde(default, rename = "subRegions")]
    sub_regions: HashMap<String, Vec<NaRow>>,
}

#[derive(Clone, Deserialize)]
struct RankRow {
    #[serde(default)]
    rank: usize,
    #[serde(default, rename = "rankInZone")]
    rank_in_zone: usize,
    #[serde(default)]
    totals: RankTotals,
    #[serde(default, rename = "t1DirectLeaguePhase")]
    t1_direct_league: usize,
    #[serde(default, rename = "t1DirectGroupStage")]
    t1_direct_groups: usize,
    #[serde(default, rename = "t1Slots")]
    t1_slots: Vec<AccessSlot>,
    #[serde(default, rename = "t2Slots")]
    t2_slots: Vec<AccessSlot>,
    #[serde(default, rename = "t3Slots")]
    t3_slots: Vec<AccessSlot>,
}

#[derive(Clone, Default, Deserialize)]
struct RankTotals {
    #[serde(default)]
    t1: usize,
    #[serde(default)]
    t2: usize,
    #[serde(default)]
    t3: usize,
}

#[derive(Clone, Deserialize)]
struct AccessSlot {
    source: String,
    #[serde(rename = "entryRound")]
    entry_round: String,
}

#[derive(Clone, Deserialize)]
struct NaRow {
    #[serde(rename = "rankInSubRegion")]
    rank_in_sub_region: usize,
    #[serde(default, rename = "directT1")]
    direct_t1: Option<NaDirect>,
    #[serde(default, rename = "subCupSlots")]
    sub_cup_slots: usize,
    #[serde(default, rename = "subRegionalCompetition")]
    sub_regional: String,
}

#[derive(Clone, Deserialize)]
struct NaDirect {
    total: usize,
}

#[derive(Deserialize)]
struct FlowsFile {
    continents: HashMap<String, FlowContinent>,
}

#[derive(Deserialize)]
struct FlowContinent {
    #[serde(default)]
    rounds: Vec<FlowRound>,
    #[serde(default, rename = "perZoneRounds")]
    per_zone_rounds: Vec<FlowRound>,
}

#[derive(Clone, Deserialize)]
struct FlowRound {
    id: String,
    #[serde(rename = "competitionId")]
    competition_id: String,
    format: String,
    #[serde(rename = "directEntrants")]
    direct_entrants: u32,
    #[serde(default, rename = "fromWinners")]
    from_winners: Vec<String>,
    #[serde(default, rename = "fromDrops")]
    from_drops: Vec<String>,
    #[serde(default, rename = "fromSubRegionals")]
    from_subregionals: u32,
    entrants: u32,
    winners: u32,
    losers: u32,
    #[serde(rename = "winnersTo")]
    winners_to: String,
    #[serde(rename = "losersTo")]
    losers_to: String,
    #[serde(rename = "calendarWindowId")]
    calendar_window_id: String,
}

fn per_rank() -> &'static PerRankFile {
    static DATA: OnceLock<PerRankFile> = OnceLock::new();
    DATA.get_or_init(|| serde_json::from_str(PER_RANK_JSON).expect("access_list_per_rank.json"))
}

fn flows() -> &'static FlowsFile {
    static DATA: OnceLock<FlowsFile> = OnceLock::new();
    DATA.get_or_init(|| serde_json::from_str(FLOWS_JSON).expect("preliminary_flows.json"))
}

fn rounds_of(continent: &str) -> Vec<FlowRound> {
    let Some(block) = flows().continents.get(continent) else {
        return Vec::new();
    };
    if continent == "AS" {
        let mut rounds = Vec::new();
        for zone in ["west", "east"] {
            for round in &block.per_zone_rounds {
                let mut copy = round.clone();
                copy.id = format!("{}__{zone}", round.id);
                rounds.push(copy);
            }
        }
        rounds
    } else {
        block.rounds.clone()
    }
}

fn knockout_format(format: &str) -> bool {
    format.contains("two_legged_ko") || format == "single_leg_ko"
}

/// Every loaded knockout round conserves clubs and keeps an even field.
pub fn validate_loaded_flows() -> Result<(), String> {
    let countries = country_count();
    if countries != 199 {
        return Err(format!(
            "access list covers {countries} countries, expected 199"
        ));
    }
    for continent in ["EU", "SA", "NA", "AS", "AF", "OC"] {
        let rounds = rounds_of(continent);
        let by_id: HashMap<String, FlowRound> = rounds
            .iter()
            .cloned()
            .map(|round| (round.id.clone(), round))
            .collect();
        for round in &rounds {
            let winners_in = round
                .from_winners
                .iter()
                .map(|id| winner_count(&by_id, id, continent))
                .sum();
            let drops_in = round
                .from_drops
                .iter()
                .map(|id| loser_count(&by_id, id, continent))
                .sum();
            let spec = RoundConservationSpec {
                direct_entrants: round.direct_entrants,
                from_winners: winners_in,
                from_drops: drops_in,
                from_subregionals: round.from_subregionals,
                expected_entrants: round.entrants,
                expected_winners: round.winners,
                expected_losers: round.losers,
                is_two_way_knockout: knockout_format(&round.format),
            };
            verify_round_conservation(&spec).map_err(|error| format!("{}: {error}", round.id))?;
        }
    }
    Ok(())
}

fn winner_count(by_id: &HashMap<String, FlowRound>, id: &str, continent: &str) -> u32 {
    if let Some(round) = by_id.get(id) {
        return round.winners;
    }
    if continent == "AS" {
        return by_id
            .get(&format!("{id}__west"))
            .map(|round| round.winners)
            .unwrap_or(0);
    }
    0
}

fn loser_count(by_id: &HashMap<String, FlowRound>, id: &str, continent: &str) -> u32 {
    if let Some(round) = by_id.get(id) {
        return round.losers;
    }
    if continent == "AS" {
        return by_id
            .get(&format!("{id}__west"))
            .map(|round| round.losers)
            .unwrap_or(0);
    }
    0
}

fn row_rank(row: &RankRow) -> usize {
    if row.rank_in_zone > 0 {
        row.rank_in_zone
    } else {
        row.rank
    }
}

fn find_row<'a>(rows: &'a [RankRow], rank: usize) -> Option<&'a RankRow> {
    rows.iter().find(|row| row_rank(row) == rank)
}

fn direct_of(slots: &[AccessSlot], entries: &[&str]) -> usize {
    slots
        .iter()
        .filter(|slot| entries.iter().any(|entry| slot.entry_round == *entry))
        .count()
}

/// Places of one ranking position, including the preliminary entries.
pub fn apply_rank_slots(continent: &str, rows: &mut [AccessNation]) {
    let Some(block) = per_rank().continents.get(continent) else {
        return;
    };
    if continent == "AS" {
        for zone in ["west", "east"] {
            let table = block.zones.get(zone).map(Vec::as_slice).unwrap_or(&[]);
            let mut members: Vec<usize> = rows
                .iter()
                .enumerate()
                .filter(|(_, row)| crate::coefficients::zone_of(&row.nation) == zone)
                .map(|(index, _)| index)
                .collect();
            members.sort_by_key(|&index| rows[index].rank);
            for (offset, index) in members.into_iter().enumerate() {
                let Some(row) = find_row(table, offset + 1) else {
                    clear_slots(&mut rows[index]);
                    continue;
                };
                rows[index].main_slots = row.totals.t1;
                rows[index].secondary_slots = row.totals.t2;
                rows[index].tertiary_slots = row.totals.t3;
                rows[index].main_direct = direct_of(&row.t1_slots, &["league_phase"]);
                rows[index].secondary_direct = direct_of(&row.t2_slots, &["group_stage"]);
                rows[index].tertiary_direct = direct_of(&row.t3_slots, &["group_stage"]);
            }
        }
        return;
    }
    if continent == "NA" {
        for row in rows.iter_mut() {
            clear_slots(row);
        }
        for region in ["north", "central", "caribbean"] {
            let table = block
                .sub_regions
                .get(region)
                .map(Vec::as_slice)
                .unwrap_or(&[]);
            let mut members: Vec<usize> = rows
                .iter()
                .enumerate()
                .filter(|(_, row)| crate::coefficients::sub_region_of(&row.nation) == region)
                .map(|(index, _)| index)
                .collect();
            members.sort_by_key(|&index| rows[index].rank);
            for (offset, index) in members.into_iter().enumerate() {
                let Some(found) = table
                    .iter()
                    .find(|row| row.rank_in_sub_region == offset + 1)
                else {
                    continue;
                };
                if region == "north" {
                    let total = found.direct_t1.as_ref().map(|item| item.total).unwrap_or(0);
                    rows[index].main_slots = total;
                    rows[index].main_direct = total;
                } else if found.sub_regional == "na_subreg_caribbean_shield" {
                    rows[index].tertiary_slots = found.sub_cup_slots;
                } else {
                    rows[index].secondary_slots = found.sub_cup_slots;
                }
            }
        }
        return;
    }
    for row in rows.iter_mut() {
        let Some(found) = find_row(&block.rows, row.rank) else {
            clear_slots(row);
            continue;
        };
        row.main_slots = found.totals.t1;
        row.secondary_slots = found.totals.t2;
        row.tertiary_slots = found.totals.t3;
        row.main_direct = if found.t1_direct_league > 0 {
            found.t1_direct_league
        } else if found.t1_direct_groups > 0 {
            found.t1_direct_groups
        } else {
            direct_of(&found.t1_slots, &["league_phase", "group_stage"])
        };
        row.secondary_direct = direct_of(&found.t2_slots, &["league_phase", "group_stage"]);
        row.tertiary_direct = direct_of(&found.t3_slots, &["league_phase", "group_stage", "po"]);
    }
}

fn clear_slots(row: &mut AccessNation) {
    row.main_slots = 0;
    row.secondary_slots = 0;
    row.tertiary_slots = 0;
    row.main_direct = 0;
    row.secondary_direct = 0;
    row.tertiary_direct = 0;
}

/// One preliminary round of a continental parent, in flow order.
#[derive(Clone, Debug)]
pub struct PreliminaryRoundView {
    pub id: String,
    pub format: String,
    pub winners: u32,
}

/// Preliminary rounds that belong to `parent_slug`, including rounds not drawn yet.
pub fn preliminary_rounds_for(parent_slug: &str) -> Vec<PreliminaryRoundView> {
    let Some(continent) = continent_of_slug(parent_slug) else {
        return Vec::new();
    };
    rounds_of(continent)
        .into_iter()
        .filter(|round| round.competition_id == parent_slug)
        .map(|round| PreliminaryRoundView {
            id: round.id,
            format: round.format,
            winners: round.winners,
        })
        .collect()
}

/// First and last reserved match days of a preliminary round.
pub fn preliminary_round_day_span(
    world: &WorldState,
    parent_slug: &str,
    round_id: &str,
) -> Option<(u32, u32)> {
    let continent = continent_of_slug(parent_slug)?;
    let round = round_by_id(continent, round_id)?;
    if round.competition_id != parent_slug {
        return None;
    }
    let edition_year = edition_year_of(world, parent_slug);
    let days = window_days(
        continent,
        &round.calendar_window_id,
        edition_year,
        world.season_year,
    );
    if days.is_empty() {
        return None;
    }
    let dates = preliminary_round_dates(
        continent,
        &round,
        &days,
        edition_year,
        world.season_year,
    );
    Some((*dates.first()?, *dates.last()?))
}

fn oc_prelim_dates(season_year: u16, edition_year: u16) -> Vec<u32> {
    let jan24 = day_index_from_season(season_year, edition_year, 23);
    vec![jan24 + 2, jan24 + 6, jan24 + 10]
}

fn preliminary_round_dates(
    continent: &str,
    round: &FlowRound,
    days: &[u32],
    edition_year: u16,
    season_year: u16,
) -> Vec<u32> {
    if continent == "OC" && round.format == "centralized_groups" {
        return oc_prelim_dates(season_year, edition_year);
    }
    if round.format == "centralized_groups" {
        return spaced(days, 3);
    }
    let legs = round_legs(round);
    let indexes = round_date_indexes(&round.id, legs);
    let stage = if continent == "EU" {
        eu_stage_dates(days)
    } else if continent == "SA" {
        sa_stage_dates(days)
    } else {
        let count = indexes.iter().copied().max().unwrap_or(0) + 1;
        spaced(days, count.max(1))
    };
    indexes
        .iter()
        .filter_map(|index| stage.get(*index).copied())
        .collect()
}

pub fn uses_preliminaries(parent_slug: &str) -> bool {
    matches!(
        parent_slug,
        "sa_continental_cup"
            | "sa_club_cup"
            | "eu_continental_cup"
            | "eu_club_cup"
            | "eu_continental_trophy"
            | "as_continental_cup"
            | "as_club_cup"
            | "as_continental_trophy"
            | "af_continental_cup"
            | "af_club_cup"
            | "oc_continental_cup"
    )
}

fn continent_of_slug(slug: &str) -> Option<&'static str> {
    if slug.starts_with("sa_") {
        Some("SA")
    } else if slug.starts_with("eu_") {
        Some("EU")
    } else if slug.starts_with("as_") {
        Some("AS")
    } else if slug.starts_with("af_") {
        Some("AF")
    } else if slug.starts_with("oc_") {
        Some("OC")
    } else if slug.starts_with("na_") {
        Some("NA")
    } else {
        None
    }
}

fn opening_main() -> bool {
    OPENING_MAIN.with(Cell::get)
}

fn main_phase_started(world: &WorldState, parent_slug: &str) -> bool {
    let group = format!("{parent_slug}__PHASE__");
    world
        .competition_slugs
        .iter()
        .any(|slug| slug.starts_with(&group) && !slug.contains("Prelim"))
        || world.fixtures.iter().any(|fixture| {
            world
                .competition_slugs
                .get(fixture.competition_id.index())
                .is_some_and(|slug| slug == parent_slug)
        }) && parent_is_league_phase(world, parent_slug)
}

fn parent_is_league_phase(world: &WorldState, parent_slug: &str) -> bool {
    world
        .competition_slugs
        .iter()
        .position(|slug| slug == parent_slug)
        .and_then(|index| {
            world
                .competitions
                .iter()
                .find(|comp| comp.id.index() == index)
        })
        .is_some_and(|comp| {
            comp.phases
                .iter()
                .any(|phase| phase.format == "league_phase" || phase.format == "regional_leagues")
        })
}

/// The opening schedule leaves the main phase closed until the preliminaries finish.
pub fn defers_main_phase(world: &WorldState, parent_slug: &str) -> bool {
    uses_preliminaries(parent_slug) && !opening_main() && !main_phase_started(world, parent_slug)
}

fn slug_of(world: &WorldState, id: CompetitionId) -> &str {
    world
        .competition_slugs
        .get(id.index())
        .map(String::as_str)
        .unwrap_or("")
}

fn parent_competition<'a>(world: &'a WorldState, slug: &str) -> Option<&'a Competition> {
    let index = world
        .competition_slugs
        .iter()
        .position(|item| item == slug)?;
    world
        .competitions
        .iter()
        .find(|comp| comp.id.index() == index)
}

fn nation_of(world: &WorldState, club: ClubId) -> String {
    world
        .clubs
        .get(club.index())
        .and_then(|item| world.nation_slugs.get(item.nation_id.index()))
        .cloned()
        .unwrap_or_default()
}

fn country_bytes(code: &str) -> [u8; 3] {
    let engine = engine_code(code);
    let bytes = engine.as_bytes();
    [
        *bytes.first().unwrap_or(&b'X'),
        *bytes.get(1).unwrap_or(&b'X'),
        *bytes.get(2).unwrap_or(&b'X'),
    ]
}

fn seeded(world: &WorldState, club: ClubId) -> SeededClub {
    SeededClub {
        club_id: club.raw(),
        country_code: country_bytes(&nation_of(world, club)),
        club_sport_coeff_milli: crate::coefficients::club_sport_milli(world, club),
    }
}

fn top_division<'a>(world: &'a WorldState, nation: &str) -> Option<&'a Competition> {
    let nation_index = world
        .nation_slugs
        .iter()
        .position(|slug| engine_code(slug).eq_ignore_ascii_case(engine_code(nation)))?;
    world
        .competitions
        .iter()
        .filter(|comp| {
            comp.parent_slug.is_empty()
                && comp.nation_id.is_some_and(|id| id.index() == nation_index)
                && crate::world::format_is_league(&comp.format)
                && comp.tier <= 1
                && !crate::depth::is_regional_pyramid(&comp.pyramid_id)
        })
        .min_by_key(|comp| comp.tier)
}

fn ranked_clubs(world: &WorldState, league: &Competition, use_table: bool) -> Vec<ClubId> {
    if use_table {
        if let Some(rows) = world.standings(league.id) {
            if rows.iter().any(|row| row.played > 0) {
                let mut rows: Vec<&StandingRow> = rows.iter().collect();
                rows.sort_by(|left, right| {
                    right.points.cmp(&left.points).then_with(|| {
                        (i32::from(right.goals_for) - i32::from(right.goals_against))
                            .cmp(&(i32::from(left.goals_for) - i32::from(left.goals_against)))
                    })
                });
                return rows.into_iter().map(|row| row.club_id).collect();
            }
        }
    }
    let mut clubs = league.club_ids.clone();
    clubs.sort_by(|left, right| {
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
        right_rep.cmp(&left_rep).then(left.raw().cmp(&right.raw()))
    });
    clubs
}

fn cup_champion(world: &WorldState, nation: &str, edition_year: u16) -> Option<ClubId> {
    let nation_index = world
        .nation_slugs
        .iter()
        .position(|slug| engine_code(slug).eq_ignore_ascii_case(engine_code(nation)))?;
    let cup = world.competitions.iter().find(|comp| {
        comp.parent_slug.is_empty()
            && comp.nation_id.is_some_and(|id| id.index() == nation_index)
            && crate::world::format_is_cup(&comp.format)
            && comp.format != "super_cup"
    })?;
    let previous = edition_year.saturating_sub(1);
    world
        .honours
        .iter()
        .rev()
        .find(|honour| honour.competition_id == cup.id && honour.season_year == previous)
        .or_else(|| {
            world
                .honours
                .iter()
                .rev()
                .find(|honour| honour.competition_id == cup.id)
        })
        .map(|honour| honour.champion)
}

struct NationField {
    nation: String,
    clubs: Vec<ClubId>,
    cup: Option<ClubId>,
}

fn nation_fields(
    world: &WorldState,
    continent: &str,
    edition_year: u16,
    use_table: bool,
) -> Vec<NationField> {
    let rows = crate::coefficients::access_rows_for(world, continent, edition_year);
    let mut ordered = rows;
    ordered.sort_by_key(|row| row.rank);
    ordered
        .into_iter()
        .filter_map(|row| {
            let league = top_division(world, &row.nation)?;
            Some(NationField {
                clubs: ranked_clubs(world, league, use_table),
                cup: cup_champion(world, &row.nation, edition_year),
                nation: row.nation,
            })
        })
        .collect()
}

fn unused_club(field: &NationField, used: &BTreeSet<u32>) -> Option<ClubId> {
    field
        .clubs
        .iter()
        .copied()
        .find(|club| !used.contains(&club.raw()))
}

fn league_at(field: &NationField, position: usize, used: &BTreeSet<u32>) -> Option<ClubId> {
    field
        .clubs
        .get(position.saturating_sub(1))
        .copied()
        .filter(|club| !used.contains(&club.raw()))
}

fn cup_if_free(field: &NationField, used: &BTreeSet<u32>) -> Option<ClubId> {
    field.cup.filter(|club| !used.contains(&club.raw()))
}

fn leading_position(source: &str) -> Option<usize> {
    let rest = source.strip_prefix("league_")?;
    let digits: String = rest.chars().take_while(|ch| ch.is_ascii_digit()).collect();
    digits.parse().ok()
}

fn take_source(field: &NationField, source: &str, used: &mut BTreeSet<u32>) -> Option<ClubId> {
    let pick = if source == "cup_winner" {
        cup_if_free(field, used).or_else(|| unused_club(field, used))
    } else if source == "cup_winner_or_league_2" {
        cup_if_free(field, used)
            .or_else(|| league_at(field, 2, used))
            .or_else(|| unused_club(field, used))
    } else if source == "league_6_or_league_cup" {
        cup_if_free(field, used)
            .or_else(|| league_at(field, 6, used))
            .or_else(|| unused_club(field, used))
    } else if let Some(rest) = source.strip_prefix("league_next_") {
        let nth = rest.parse::<usize>().ok()?;
        field
            .clubs
            .iter()
            .copied()
            .filter(|club| !used.contains(&club.raw()))
            .nth(nth.saturating_sub(1))
    } else if source.ends_with("_or_cup") {
        let position = leading_position(source)?;
        league_at(field, position, used)
            .or_else(|| cup_if_free(field, used))
            .or_else(|| unused_club(field, used))
    } else if let Some(position) = leading_position(source) {
        league_at(field, position, used).or_else(|| unused_club(field, used))
    } else {
        unused_club(field, used)
    }?;
    used.insert(pick.raw());
    Some(pick)
}

fn competition_of_level(continent: &str, level: u8) -> &'static str {
    match (continent, level) {
        ("SA", 1) => "sa_continental_cup",
        ("SA", _) => "sa_club_cup",
        ("EU", 1) => "eu_continental_cup",
        ("EU", 2) => "eu_club_cup",
        ("EU", _) => "eu_continental_trophy",
        ("AS", 1) => "as_continental_cup",
        ("AS", 2) => "as_club_cup",
        ("AS", _) => "as_continental_trophy",
        ("AF", 1) => "af_continental_cup",
        ("AF", _) => "af_club_cup",
        ("OC", _) => "oc_continental_cup",
        _ => "na_continental_cup",
    }
}

fn slots_for_level(row: &RankRow, level: u8) -> &[AccessSlot] {
    match level {
        1 => &row.t1_slots,
        2 => &row.t2_slots,
        _ => &row.t3_slots,
    }
}

fn eu_all_have_leagues(world: &WorldState, fields: &[NationField]) -> bool {
    let ranked = crate::coefficients::access_rows_for(world, "EU", world.season_year);
    ranked.len() >= 55 && fields.len() >= 55
}

/// Clubs that start one continental competition, before drops from a higher level.
pub fn starting_clubs(
    world: &WorldState,
    competition: &str,
    continent: &str,
    level: u8,
    edition_year: u16,
    use_table: bool,
    excluded: &[ClubId],
) -> Option<Vec<ClubId>> {
    if !uses_preliminaries(competition) {
        return None;
    }
    let fields = nation_fields(world, continent, edition_year, use_table);
    if fields.is_empty() {
        return None;
    }
    let rows = crate::coefficients::access_rows_for(world, continent, edition_year);
    let table = per_rank().continents.get(continent)?;
    let mut used: BTreeSet<u32> = excluded.iter().map(|club| club.raw()).collect();
    let mut picked = Vec::new();
    let all_leagues = continent == "EU" && eu_all_have_leagues(world, &fields);

    let mut nations: Vec<&AccessNation> = rows.iter().collect();
    nations.sort_by_key(|row| row.rank);
    for nation in nations {
        let Some(field) = fields.iter().find(|field| {
            engine_code(&field.nation).eq_ignore_ascii_case(engine_code(&nation.nation))
        }) else {
            continue;
        };
        let zone = if continent == "AS" {
            Some(crate::coefficients::zone_of(&nation.nation))
        } else {
            None
        };
        let rank = if continent == "AS" {
            rows.iter()
                .filter(|row| crate::coefficients::zone_of(&row.nation) == zone.unwrap_or("east"))
                .filter(|row| row.rank < nation.rank)
                .count()
                + 1
        } else {
            nation.rank
        };
        let found = if continent == "AS" {
            table
                .zones
                .get(zone.unwrap_or("east"))
                .and_then(|rows| find_row(rows, rank))
        } else {
            find_row(&table.rows, rank)
        };
        let Some(found) = found else {
            continue;
        };
        let mut slots = slots_for_level(found, level).to_vec();
        if all_leagues && rank == 55 && level == 1 {
            slots = vec![AccessSlot {
                source: "league_1".into(),
                entry_round: "qr1_champions".into(),
            }];
        }
        if all_leagues && rank == 23 && level == 1 {
            slots = vec![AccessSlot {
                source: "league_1".into(),
                entry_round: "qr2_champions".into(),
            }];
        }
        if all_leagues && rank == 55 && level == 3 {
            slots = vec![
                AccessSlot {
                    source: "league_1".into(),
                    entry_round: "qr1_main".into(),
                },
                AccessSlot {
                    source: "league_2".into(),
                    entry_round: "qr1_main".into(),
                },
            ];
        }
        let baseline = slots_for_level(found, level).len();
        let extra = match level {
            1 => nation.main_slots.saturating_sub(found.totals.t1),
            2 => nation.secondary_slots.saturating_sub(found.totals.t2),
            _ => nation.tertiary_slots.saturating_sub(found.totals.t3),
        };
        let _ = baseline;
        for slot in slots {
            if let Some(club) = take_source(field, &slot.source, &mut used) {
                picked.push(club);
            }
        }
        for _ in 0..extra {
            if let Some(club) = take_source(field, "next", &mut used) {
                picked.push(club);
            }
        }
    }
    let _ = competition_of_level(continent, level);
    if picked.len() < 2 {
        return None;
    }
    Some(picked)
}

fn prelim_slug(parent: &str, round_id: &str) -> String {
    format!("{parent}__PHASE__Prelim__{round_id}")
}

fn hold_slug(parent: &str, round_id: &str) -> String {
    format!("{parent}__PHASE__PrelimHold__{round_id}")
}

/// Direct entrants chosen when the edition was defined. Later league tables do not replace them.
fn frozen_directs(world: &WorldState, parent: &str, round_id: &str) -> Option<Vec<ClubId>> {
    parent_competition(world, &hold_slug(parent, round_id))
        .map(|comp| comp.club_ids.clone())
        .filter(|clubs| !clubs.is_empty())
}

fn directs_for_round(
    world: &WorldState,
    continent: &str,
    round: &FlowRound,
    edition_year: u16,
) -> Vec<ClubId> {
    if let Some(frozen) = frozen_directs(world, &round.competition_id, &round.id) {
        return frozen;
    }
    let mut clubs = clubs_for_round(world, continent, round, edition_year, true);
    if clubs.len() < 2 && round.format != "centralized_groups" {
        clubs = clubs_for_round(world, continent, round, edition_year, false);
    } else if clubs.len() < 3 && round.format == "centralized_groups" {
        clubs = clubs_for_round(world, continent, round, edition_year, false);
    }
    clubs
}

fn hold_child(
    world: &WorldState,
    parent: &Competition,
    parent_slug: &str,
    round: &FlowRound,
    clubs: Vec<ClubId>,
    next_id: &mut u32,
) -> PhaseChild {
    let id = CompetitionId::from_raw(*next_id);
    *next_id = next_id.saturating_add(1);
    let mut competition = child_competition(
        world,
        parent,
        parent_slug,
        id,
        clubs,
        1,
        format!("{} · {}", parent.name, round.id),
    );
    competition.format = "preliminary_hold".into();
    PhaseChild {
        slug: hold_slug(parent_slug, &round.id),
        competition,
        standings: None,
    }
}

fn round_by_id(continent: &str, round_id: &str) -> Option<FlowRound> {
    rounds_of(continent)
        .into_iter()
        .find(|round| round.id == round_id)
}

fn first_wave(round: &FlowRound) -> bool {
    round.from_winners.is_empty() && round.from_drops.is_empty() && round.direct_entrants > 0
}

fn clubs_for_round(
    world: &WorldState,
    continent: &str,
    round: &FlowRound,
    edition_year: u16,
    use_table: bool,
) -> Vec<ClubId> {
    let competition = round.competition_id.as_str();
    let level = crate::continental::continental_level(competition);
    let excluded = higher_starting(world, continent, level, edition_year, use_table);
    let Some(starters) = starting_clubs(
        world,
        competition,
        continent,
        level,
        edition_year,
        use_table,
        &excluded,
    ) else {
        return Vec::new();
    };
    let entry = entry_round_of(&round.id);
    let zone = round
        .id
        .rsplit("__")
        .nth(0)
        .filter(|zone| *zone == "west" || *zone == "east");
    let rows = crate::coefficients::access_rows_for(world, continent, edition_year);
    let fields = nation_fields(world, continent, edition_year, use_table);
    let table = match per_rank().continents.get(continent) {
        Some(table) => table,
        None => return starters,
    };
    let mut used: BTreeSet<u32> = excluded.iter().map(|club| club.raw()).collect();
    let mut chosen = Vec::new();
    let mut nations: Vec<&AccessNation> = rows.iter().collect();
    nations.sort_by_key(|row| row.rank);
    for nation in nations {
        let Some(field) = fields.iter().find(|field| {
            engine_code(&field.nation).eq_ignore_ascii_case(engine_code(&nation.nation))
        }) else {
            continue;
        };
        let zone_name = crate::coefficients::zone_of(&nation.nation);
        if let Some(zone) = zone {
            if zone_name != zone {
                continue;
            }
        }
        let rank = if continent == "AS" {
            rows.iter()
                .filter(|row| crate::coefficients::zone_of(&row.nation) == zone_name)
                .filter(|row| row.rank < nation.rank)
                .count()
                + 1
        } else {
            nation.rank
        };
        let found = if continent == "AS" {
            table
                .zones
                .get(zone_name)
                .and_then(|rows| find_row(rows, rank))
        } else {
            find_row(&table.rows, rank)
        };
        let Some(found) = found else {
            continue;
        };
        let mut slots = slots_for_level(found, level).to_vec();
        let all_leagues = continent == "EU"
            && crate::coefficients::access_rows_for(world, "EU", edition_year).len() >= 55
            && fields.len() >= 55;
        if all_leagues && rank == 55 && level == 1 {
            slots = vec![AccessSlot {
                source: "league_1".into(),
                entry_round: "qr1_champions".into(),
            }];
        } else if all_leagues && rank == 23 && level == 1 {
            slots = vec![AccessSlot {
                source: "league_1".into(),
                entry_round: "qr2_champions".into(),
            }];
        } else if all_leagues && rank == 55 && level == 3 {
            slots = vec![
                AccessSlot {
                    source: "league_1".into(),
                    entry_round: "qr1_main".into(),
                },
                AccessSlot {
                    source: "league_2".into(),
                    entry_round: "qr1_main".into(),
                },
            ];
        }
        for slot in slots {
            let Some(club) = take_source(field, &slot.source, &mut used) else {
                continue;
            };
            if slot.entry_round == entry {
                chosen.push(club);
            }
        }
    }
    let _ = starters;
    if continent == "AF" {
        return africa_title_holder_round(
            world,
            competition,
            level,
            edition_year,
            entry,
            chosen,
            &rows,
            &fields,
        );
    }
    chosen
}

fn africa_champion(world: &WorldState, competition: &str, edition_year: u16) -> Option<ClubId> {
    let previous = edition_year.saturating_sub(1);
    world.honours.iter().rev().find_map(|honour| {
        let slug = slug_of(world, honour.competition_id);
        (honour.season_year == previous && slug == competition).then_some(honour.champion)
    })
}

fn africa_base_byes(
    world: &WorldState,
    level: u8,
    _edition_year: u16,
    fields: &[NationField],
    rows: &[AccessNation],
) -> Vec<ClubId> {
    let Some(table) = per_rank().continents.get("AF") else {
        return Vec::new();
    };
    let mut used = BTreeSet::new();
    let mut byes = Vec::new();
    let mut nations: Vec<&AccessNation> = rows.iter().collect();
    nations.sort_by_key(|row| row.rank);
    for nation in nations.into_iter().take(6) {
        let Some(field) = fields.iter().find(|field| {
            engine_code(&field.nation).eq_ignore_ascii_case(engine_code(&nation.nation))
        }) else {
            continue;
        };
        let Some(found) = find_row(&table.rows, nation.rank) else {
            continue;
        };
        for slot in slots_for_level(found, level) {
            let Some(club) = take_source(field, &slot.source, &mut used) else {
                continue;
            };
            if slot.entry_round == "prelim_2" {
                byes.push(club);
            }
        }
    }
    let _ = world;
    byes
}

fn africa_title_holder_round(
    world: &WorldState,
    competition: &str,
    level: u8,
    edition_year: u16,
    entry: &str,
    chosen: Vec<ClubId>,
    rows: &[AccessNation],
    fields: &[NationField],
) -> Vec<ClubId> {
    let _ = rows;
    let Some(holder) = africa_champion(world, competition, edition_year) else {
        return chosen;
    };
    let byes = africa_base_byes(world, level, edition_year, fields, rows);
    let _ = edition_year;
    let _ = competition;
    if byes.contains(&holder) {
        return chosen;
    }
    let Some(&demoted) = byes.last() else {
        return chosen;
    };
    if entry == "prelim_2" {
        let mut next: Vec<ClubId> = byes.into_iter().filter(|club| *club != demoted).collect();
        if !next.contains(&holder) {
            next.push(holder);
        }
        next.truncate(6);
        return next;
    }
    if entry != "prelim_1" {
        return chosen;
    }
    let mut next = chosen;
    let holder_in_field = next.contains(&holder) || byes.contains(&holder);
    next.retain(|club| *club != holder);
    if !next.contains(&demoted) {
        next.push(demoted);
    }
    if holder_in_field {
        let nation = nation_of(world, holder);
        if let Some(field) = fields.iter().find(|field| {
            engine_code(&field.nation).eq_ignore_ascii_case(engine_code(&nation))
        }) {
            if let Some(extra) = field
                .clubs
                .iter()
                .copied()
                .find(|club| *club != holder && !next.contains(club) && !byes.contains(club))
            {
                next.push(extra);
            }
        }
    } else if level == 1 {
        let nation = nation_of(world, holder);
        let count = next
            .iter()
            .chain(byes.iter())
            .filter(|club| nation_of(world, **club).eq_ignore_ascii_case(&nation))
            .count();
        if count >= 3 {
            if let Some(pos) = next.iter().rposition(|club| {
                nation_of(world, *club).eq_ignore_ascii_case(&nation) && *club != demoted
            }) {
                next.remove(pos);
            }
        } else if next.len() > 52 {
            next.pop();
        }
        let _ = rows;
    } else if next.len() > 52 {
        next.pop();
    }
    next.truncate(52);
    next
}

fn entry_round_of(round_id: &str) -> &'static str {
    let id = round_id.split("__").next().unwrap_or(round_id);
    match id {
        "eu_t1_qr1_c" => "qr1_champions",
        "eu_t1_qr2_c" => "qr2_champions",
        "eu_t1_po_c" => "po_champions",
        "eu_t1_qr2_l" => "qr2_league",
        "eu_t1_qr3_l" => "qr3_league",
        "eu_t2_qr1_m" => "qr1_main",
        "eu_t2_qr2_m" => "qr2_main",
        "eu_t2_qr3_m" => "qr3_main",
        "eu_t2_po" => "po",
        "eu_t3_qr1_m" => "qr1_main",
        "eu_t3_qr2_m" => "qr2_main",
        "eu_t3_po_m" => "po",
        "sa_t1_qr1" => "qr1",
        "sa_t1_qr2" => "qr2",
        "sa_t1_qr3" => "qr3",
        "sa_t1_pre_po" => "pre_po",
        "sa_t2_qr1" => "qr1",
        "as_t1_po_zone" | "as_t2_po_zone" => "po_zone",
        "as_t3_pre_zone" => "prelim_zone",
        "af_t1_prelim_1" | "af_t2_prelim_1" => "prelim_1",
        "af_t1_prelim_2" | "af_t2_prelim_2" => "prelim_2",
        "oc_t1_prelim" => "prelim_centralized",
        _ => "",
    }
}

fn higher_starting(
    world: &WorldState,
    continent: &str,
    level: u8,
    edition_year: u16,
    use_table: bool,
) -> Vec<ClubId> {
    let mut excluded = Vec::new();
    for higher in 1..level {
        let competition = competition_of_level(continent, higher);
        if let Some(clubs) = starting_clubs(
            world,
            competition,
            continent,
            higher,
            edition_year,
            use_table,
            &excluded,
        ) {
            excluded.extend(clubs);
        }
    }
    excluded
}

fn even_field(mut clubs: Vec<ClubId>) -> Vec<ClubId> {
    if clubs.len() % 2 == 1 {
        clubs.pop();
    }
    clubs
}

fn round_legs(round: &FlowRound) -> u8 {
    if round.format == "single_leg_ko" || round.format == "centralized_groups" {
        1
    } else {
        2
    }
}

fn child_competition(
    world: &WorldState,
    parent: &Competition,
    parent_slug: &str,
    id: CompetitionId,
    clubs: Vec<ClubId>,
    legs: u8,
    name: String,
) -> Competition {
    let mut child = parent.clone();
    child.id = id;
    child.club_ids = clubs;
    child.name = name;
    child.format = "knockout".into();
    child.phases = Vec::new();
    child.parent_slug = parent_slug.into();
    child.legs = legs;
    child.round_legs = vec![legs];
    let _ = world;
    child
}

fn tie_fixtures(
    competition_id: CompetitionId,
    ties: &[KnockoutTie],
    legs: u8,
) -> Vec<ScheduledFixture> {
    let mut fixtures = Vec::new();
    let mut serial = 0_u32;
    for tie in ties {
        let seeded = ClubId::from_raw(tie.seeded_club_id);
        let unseeded = ClubId::from_raw(tie.unseeded_club_id);
        fixtures.push(ScheduledFixture {
            id: FixtureId::from_raw(serial),
            competition_id,
            round: 1,
            home: if legs > 1 { unseeded } else { seeded },
            away: if legs > 1 { seeded } else { unseeded },
        });
        serial = serial.saturating_add(1);
        if legs > 1 {
            fixtures.push(ScheduledFixture {
                id: FixtureId::from_raw(serial),
                competition_id,
                round: 1,
                home: seeded,
                away: unseeded,
            });
            serial = serial.saturating_add(1);
        }
    }
    fixtures
}

fn paired(world: &WorldState, clubs: &[ClubId]) -> Vec<KnockoutTie> {
    let seeded_clubs = clubs.iter().map(|club| seeded(world, *club)).collect();
    build_seeded_knockout_pairs(seeded_clubs).unwrap_or_default()
}

/// Opening children of one parent: the first preliminary wave of that competition.
pub fn opening_plan(
    world: &WorldState,
    parent: &Competition,
    parent_slug: &str,
    next_id: &mut u32,
) -> OpeningPlan {
    let Some(continent) = continent_of_slug(parent_slug) else {
        return OpeningPlan {
            fixtures: Vec::new(),
            children: Vec::new(),
        };
    };
    let edition_year = edition_year_of(world, parent_slug);
    let mut fixtures = Vec::new();
    let mut children = Vec::new();
    let mut frozen: HashMap<String, Vec<ClubId>> = HashMap::new();
    for round in rounds_of(continent) {
        if round.competition_id != parent_slug || round.direct_entrants == 0 {
            continue;
        }
        let clubs = directs_for_round(world, continent, &round, edition_year);
        children.push(hold_child(
            world,
            parent,
            parent_slug,
            &round,
            clubs.clone(),
            next_id,
        ));
        frozen.insert(round.id.clone(), clubs);
    }
    for round in rounds_of(continent) {
        if round.competition_id != parent_slug || !first_wave(&round) {
            continue;
        }
        let mut clubs = frozen
            .get(&round.id)
            .cloned()
            .unwrap_or_else(|| directs_for_round(world, continent, &round, edition_year));
        if round.format == "centralized_groups" {
            if clubs.len() < 3 {
                continue;
            }
            let id = CompetitionId::from_raw(*next_id);
            *next_id = next_id.saturating_add(1);
            let split = clubs.len().min(4);
            let groups = [clubs[..split].to_vec(), clubs[split..].to_vec()];
            for (index, group) in groups.into_iter().enumerate() {
                if group.len() < 2 {
                    continue;
                }
                let group_id = if index == 0 {
                    id
                } else {
                    let next = CompetitionId::from_raw(*next_id);
                    *next_id = next_id.saturating_add(1);
                    next
                };
                let scheduled = generate_round_robin(group_id, &group, 1);
                fixtures.extend(scheduled);
                children.push(PhaseChild {
                    slug: format!(
                        "{}__GROUP__{}",
                        prelim_slug(parent_slug, &round.id),
                        index + 1
                    ),
                    competition: {
                        let mut child = child_competition(
                            world,
                            parent,
                            parent_slug,
                            group_id,
                            group.clone(),
                            1,
                            format!("{} · Prelim {}", parent.name, round.id),
                        );
                        child.format = "league_round_robin".into();
                        child
                    },
                    standings: Some(
                        group
                            .iter()
                            .map(|club| StandingRow {
                                club_id: *club,
                                played: 0,
                                won: 0,
                                drawn: 0,
                                lost: 0,
                                goals_for: 0,
                                goals_against: 0,
                                points: 0,
                            })
                            .collect(),
                    ),
                });
            }
            continue;
        }
        clubs = even_field(clubs);
        if clubs.len() < 2 {
            continue;
        }
        let legs = round_legs(&round);
        let id = CompetitionId::from_raw(*next_id);
        *next_id = next_id.saturating_add(1);
        let ties = paired(world, &clubs);
        fixtures.extend(tie_fixtures(id, &ties, legs));
        children.push(PhaseChild {
            slug: prelim_slug(parent_slug, &round.id),
            competition: child_competition(
                world,
                parent,
                parent_slug,
                id,
                clubs,
                legs,
                format!("{} · Prelim {}", parent.name, round.id),
            ),
            standings: None,
        });
    }
    OpeningPlan { fixtures, children }
}

fn edition_year_of(world: &WorldState, parent_slug: &str) -> u16 {
    world
        .defined_editions
        .iter()
        .find(|(slug, _)| slug == parent_slug)
        .map(|(_, year)| *year)
        .unwrap_or(world.season_year)
}

fn round_child<'a>(world: &'a WorldState, parent: &str, round_id: &str) -> Option<&'a Competition> {
    let slug = prelim_slug(parent, round_id);
    parent_competition(world, &slug)
}

fn fixtures_played(world: &WorldState, competition: CompetitionId) -> bool {
    let mut any = false;
    for fixture in &world.fixtures {
        if fixture.competition_id != competition {
            continue;
        }
        any = true;
        if !fixture.played {
            return false;
        }
    }
    any
}

fn tie_outcome(world: &WorldState, competition: CompetitionId) -> (Vec<ClubId>, Vec<ClubId>) {
    let fixtures: Vec<&Fixture> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == competition)
        .collect();
    let mut seen = BTreeSet::new();
    let mut winners = Vec::new();
    let mut losers = Vec::new();
    for fixture in &fixtures {
        let key = (
            fixture.home.raw().min(fixture.away.raw()),
            fixture.home.raw().max(fixture.away.raw()),
        );
        if !seen.insert(key) {
            continue;
        }
        let legs: Vec<usize> = fixtures
            .iter()
            .enumerate()
            .filter(|(_, other)| {
                (other.home == fixture.home && other.away == fixture.away)
                    || (other.home == fixture.away && other.away == fixture.home)
            })
            .map(|(index, _)| index)
            .collect();
        let winner = crate::knockout::tie_winner(&fixtures, fixture.home, fixture.away, &legs);
        let loser = if winner == fixture.home {
            fixture.away
        } else {
            fixture.home
        };
        winners.push(winner);
        losers.push(loser);
    }
    (winners, losers)
}

fn group_winner(world: &WorldState, competition: &Competition) -> Option<ClubId> {
    let rows = world.standings(competition.id)?;
    let mut rows: Vec<&StandingRow> = rows.iter().collect();
    rows.sort_by(|left, right| {
        right
            .points
            .cmp(&left.points)
            .then_with(|| {
                (i32::from(right.goals_for) - i32::from(right.goals_against))
                    .cmp(&(i32::from(left.goals_for) - i32::from(left.goals_against)))
            })
            .then_with(|| {
                crate::coefficients::club_sport_milli(world, right.club_id)
                    .cmp(&crate::coefficients::club_sport_milli(world, left.club_id))
            })
    });
    rows.first().map(|row| row.club_id)
}

fn winners_of(world: &WorldState, continent: &str, round_id: &str) -> Option<Vec<ClubId>> {
    let round = round_by_id(continent, round_id)?;
    if round.format == "centralized_groups" {
        let prefix = format!("{}__GROUP__", prelim_slug(&round.competition_id, round_id));
        let groups: Vec<&Competition> = world
            .competitions
            .iter()
            .filter(|comp| {
                world
                    .competition_slugs
                    .get(comp.id.index())
                    .is_some_and(|slug| slug.starts_with(&prefix))
            })
            .collect();
        if groups.is_empty() || groups.iter().any(|comp| !fixtures_played(world, comp.id)) {
            return None;
        }
        return Some(
            groups
                .iter()
                .filter_map(|comp| group_winner(world, comp))
                .collect(),
        );
    }
    let child = round_child(world, &round.competition_id, round_id)?;
    if !fixtures_played(world, child.id) {
        return None;
    }
    Some(tie_outcome(world, child.id).0)
}

fn losers_of(world: &WorldState, continent: &str, round_id: &str) -> Option<Vec<ClubId>> {
    let round = round_by_id(continent, round_id)?;
    if round.format == "centralized_groups" {
        let winners = winners_of(world, continent, round_id)?;
        let prefix = format!("{}__GROUP__", prelim_slug(&round.competition_id, round_id));
        let mut losers = Vec::new();
        for comp in &world.competitions {
            let slug = slug_of(world, comp.id);
            if slug.starts_with(&prefix) {
                for club in &comp.club_ids {
                    if !winners.contains(club) {
                        losers.push(*club);
                    }
                }
            }
        }
        return Some(losers);
    }
    let child = round_child(world, &round.competition_id, round_id)?;
    if !fixtures_played(world, child.id) {
        return None;
    }
    Some(tie_outcome(world, child.id).1)
}

fn spawn_round(world: &mut WorldState, continent: &str, round: &FlowRound, clubs: Vec<ClubId>) {
    let slug = prelim_slug(&round.competition_id, &round.id);
    if world.competition_slugs.iter().any(|item| item == &slug) {
        return;
    }
    let clubs = if knockout_format(&round.format) {
        even_field(clubs)
    } else {
        clubs
    };
    if clubs.len() < 2 {
        return;
    }
    let Some(parent) = parent_competition(world, &round.competition_id).cloned() else {
        return;
    };
    let legs = round_legs(round);
    let id = CompetitionId::from_raw(world.competitions.len() as u32);
    let ties = paired(world, &clubs);
    let scheduled = tie_fixtures(id, &ties, legs);
    world.competition_slugs.push(slug);
    world.competitions.push(child_competition(
        world,
        &parent,
        &round.competition_id,
        id,
        clubs,
        legs,
        format!("{} · Prelim {}", parent.name, round.id),
    ));
    materialize(world, id, scheduled);
    let _ = continent;
}

fn materialize(
    world: &mut WorldState,
    competition_id: CompetitionId,
    scheduled: Vec<ScheduledFixture>,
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
    for fixture in scheduled {
        world.fixtures.push(Fixture {
            id: FixtureId::from_raw(serial),
            competition_id,
            round: fixture.round,
            day_index: 0,
            home: fixture.home,
            away: fixture.away,
            played: false,
            home_goals: 0,
            away_goals: 0,
            home_pens: None,
            away_pens: None,
        });
        serial = serial.saturating_add(1);
    }
    crate::continental_calendar::apply_continental_calendar(world);
}

fn round_ready(world: &WorldState, continent: &str, round: &FlowRound) -> bool {
    round.from_winners.iter().all(|id| {
        let id = qualify_round_id(id, &round.id);
        winners_of(world, continent, &id).is_some()
    }) && round.from_drops.iter().all(|id| {
        let id = qualify_round_id(id, &round.id);
        losers_of(world, continent, &id).is_some()
    })
}

fn qualify_round_id(source: &str, current: &str) -> String {
    if current.ends_with("__west") {
        format!("{source}__west")
    } else if current.ends_with("__east") {
        format!("{source}__east")
    } else {
        source.to_string()
    }
}

fn assemble_round(world: &WorldState, continent: &str, round: &FlowRound) -> Option<Vec<ClubId>> {
    if !round_ready(world, continent, round) {
        return None;
    }
    let edition_year = edition_year_of(world, &round.competition_id);
    let mut clubs = if round.direct_entrants > 0 {
        directs_for_round(world, continent, round, edition_year)
    } else {
        Vec::new()
    };
    for source in &round.from_winners {
        clubs.extend(winners_of(
            world,
            continent,
            &qualify_round_id(source, &round.id),
        )?);
    }
    for source in &round.from_drops {
        clubs.extend(losers_of(
            world,
            continent,
            &qualify_round_id(source, &round.id),
        )?);
    }
    let mut unique = Vec::new();
    for club in clubs {
        if !unique.contains(&club) {
            unique.push(club);
        }
    }
    Some(unique)
}

/// Last reserved day of the preliminary windows of one competition.
fn preliminary_window_open(world: &WorldState, continent: &str, parent: &str) -> bool {
    let edition_year = edition_year_of(world, parent);
    let mut last = None;
    for round in rounds_of(continent) {
        if round.competition_id != parent {
            continue;
        }
        let days = window_days(
            continent,
            &round.calendar_window_id,
            edition_year,
            world.season_year,
        );
        if let Some(&day) = days.last() {
            last = Some(last.map_or(day, |previous: u32| previous.max(day)));
        }
    }
    last.is_some_and(|day| world.day_index <= day)
}

/// A short world can leave a preliminary round without a tie to play.
/// When nothing is left to schedule or play, the main phase still opens.
fn preliminaries_stalled(world: &WorldState, continent: &str, parent: &str) -> bool {
    let prefix = format!("{parent}__PHASE__Prelim__");
    for comp in &world.competitions {
        let slug = slug_of(world, comp.id);
        if !slug.starts_with(&prefix) || slug.contains("Hold") {
            continue;
        }
        if world
            .fixtures
            .iter()
            .any(|fixture| fixture.competition_id == comp.id && !fixture.played)
        {
            return false;
        }
    }
    for round in rounds_of(continent) {
        if round.competition_id != parent {
            continue;
        }
        if round.format == "centralized_groups" {
            if winners_of(world, continent, &round.id).is_some() {
                continue;
            }
        } else if let Some(child) = round_child(world, parent, &round.id) {
            if fixtures_played(world, child.id) {
                continue;
            }
            return false;
        }
        if first_wave(&round) && round_child(world, parent, &round.id).is_none() {
            continue;
        }
        if let Some(clubs) = assemble_round(world, continent, &round) {
            if clubs.len() >= 2 {
                return false;
            }
            continue;
        }
        // A source round that never produced a tie cannot feed this one.
        let sources_missing = round
            .from_winners
            .iter()
            .chain(round.from_drops.iter())
            .any(|source| {
                let id = qualify_round_id(source, &round.id);
                winners_of(world, continent, &id).is_none()
                    && losers_of(world, continent, &id).is_none()
            });
        if !sources_missing {
            return false;
        }
    }
    true
}

fn parent_rounds_done(world: &WorldState, continent: &str, parent: &str) -> bool {
    let rounds: Vec<FlowRound> = rounds_of(continent)
        .into_iter()
        .filter(|round| round.competition_id == parent)
        .collect();
    if rounds.is_empty() {
        return true;
    }
    rounds.iter().all(|round| {
        if round.format == "centralized_groups" {
            winners_of(world, continent, &round.id).is_some()
        } else if let Some(child) = round_child(world, parent, &round.id) {
            fixtures_played(world, child.id)
        } else if first_wave(round) {
            // A first wave that could not be filled does not block the main phase.
            true
        } else {
            false
        }
    })
}

fn main_field(world: &WorldState, continent: &str, parent: &str) -> Vec<ClubId> {
    let level = crate::continental::continental_level(parent);
    let edition_year = edition_year_of(world, parent);
    let excluded = if level > 1 {
        let mut clubs = Vec::new();
        for higher in 1..level {
            let slug = competition_of_level(continent, higher);
            if let Some(comp) = parent_competition(world, slug) {
                clubs.extend(comp.club_ids.iter().copied());
            }
        }
        clubs
    } else {
        Vec::new()
    };
    let mut field = Vec::new();
    // Direct places are the clubs named when the edition was defined. League tables
    // played afterwards do not replace a club that already entered a preliminary tie.
    if let Some(parent_comp) = parent_competition(world, parent) {
        let mut prelim = BTreeSet::new();
        let prefix = format!("{parent}__PHASE__Prelim__");
        for comp in &world.competitions {
            if slug_of(world, comp.id).starts_with(&prefix) {
                for club in &comp.club_ids {
                    prelim.insert(club.raw());
                }
            }
        }
        for club in &parent_comp.club_ids {
            if !prelim.contains(&club.raw()) && !excluded.contains(club) && !field.contains(club) {
                field.push(*club);
            }
        }
    }
    let _ = (continent, edition_year, level);
    for round in rounds_of(continent) {
        if round.competition_id != parent {
            continue;
        }
        if round.winners_to.starts_with(parent) {
            if let Some(winners) = winners_of(world, continent, &round.id) {
                for club in winners {
                    if !field.contains(&club) && !excluded.contains(&club) {
                        field.push(club);
                    }
                }
            }
        }
    }
    field.retain(|club| !excluded.contains(club));
    // Drops arrive from a higher competition into this main field.
    // The same club is not added twice.
    for round in rounds_of(continent) {
        if round.losers_to.starts_with(parent) && round.losers_to.contains(':') {
            if let Some(losers) = losers_of(world, continent, &round.id) {
                for club in losers {
                    if !field.contains(&club) && !excluded.contains(&club) {
                        field.push(club);
                    }
                }
            }
        }
    }
    field
}

fn fill_to_target(world: &WorldState, parent: &str, field: &mut Vec<ClubId>, target: usize) {
    if field.len() >= target {
        field.truncate(target);
        return;
    }
    let Some(continent) = continent_of_slug(parent) else {
        return;
    };
    let edition_year = edition_year_of(world, parent);
    let level = crate::continental::continental_level(parent);
    let rows = crate::coefficients::access_rows_for(world, continent, edition_year);
    let fields = nation_fields(world, continent, edition_year, true);
    let mut blocked = BTreeSet::new();
    let max_level = match continent {
        "EU" | "AS" => 3,
        "SA" | "AF" => 2,
        _ => 1,
    };
    for other in 1..=max_level {
        if other == level {
            continue;
        }
        let slug = competition_of_level(continent, other);
        if let Some(comp) = parent_competition(world, slug) {
            for club in &comp.club_ids {
                blocked.insert(club.raw());
            }
        }
    }
    for higher in 1..=level {
        let slug = competition_of_level(continent, higher);
        // A club that already played a preliminary tie of this level or a higher one
        // stays out of the fill. Winners and drops are placed by the round graph.
        let prefix = format!("{slug}__PHASE__Prelim");
        for comp in &world.competitions {
            if slug_of(world, comp.id).starts_with(&prefix) {
                for club in &comp.club_ids {
                    blocked.insert(club.raw());
                }
            }
        }
    }
    let mut order: Vec<&NationField> = fields.iter().collect();
    order.sort_by_key(|nation| {
        rows.iter()
            .position(|row| {
                engine_code(&row.nation).eq_ignore_ascii_case(engine_code(&nation.nation))
            })
            .unwrap_or(usize::MAX)
    });
    for nation in &order {
        let ceiling = rows
            .iter()
            .find(|row| engine_code(&row.nation).eq_ignore_ascii_case(engine_code(&nation.nation)))
            .map(|row| match level {
                1 => row.main_slots,
                2 => row.secondary_slots,
                _ => row.tertiary_slots,
            })
            .unwrap_or(0);
        let mut taken = field
            .iter()
            .filter(|club| {
                engine_code(&nation_of(world, **club))
                    .eq_ignore_ascii_case(engine_code(&nation.nation))
            })
            .count();
        for club in &nation.clubs {
            if field.len() >= target || taken >= ceiling {
                break;
            }
            if !field.contains(club) && !blocked.contains(&club.raw()) {
                field.push(*club);
                taken += 1;
            }
        }
    }
    if field.len() >= target {
        return;
    }
    for nation in order {
        for club in &nation.clubs {
            if field.len() >= target {
                return;
            }
            if !field.contains(club) && !blocked.contains(&club.raw()) {
                field.push(*club);
            }
        }
    }
}

fn open_main(world: &mut WorldState, parent_slug: &str, mut field: Vec<ClubId>) {
    let target = match parent_slug {
        "sa_continental_cup" | "sa_club_cup" => 32,
        "eu_continental_cup" | "eu_club_cup" | "eu_continental_trophy" => 36,
        "as_continental_cup" => 24,
        "as_club_cup" => 32,
        "as_continental_trophy" => 20,
        "af_continental_cup" | "af_club_cup" => 16,
        "oc_continental_cup" => 8,
        _ => field.len(),
    };
    fill_to_target(world, parent_slug, &mut field, target);
    if field.len() < 2 {
        return;
    }
    let Some(index) = world
        .competition_slugs
        .iter()
        .position(|slug| slug == parent_slug)
    else {
        return;
    };
    if let Some(comp) = world
        .competitions
        .iter_mut()
        .find(|comp| comp.id.index() == index)
    {
        comp.club_ids = field;
    }
    OPENING_MAIN.with(|flag| flag.set(true));
    crate::league_phase::open_prepared_phase(world, parent_slug);
    OPENING_MAIN.with(|flag| flag.set(false));
}

fn competition_tree_played(world: &WorldState, parent: &str) -> bool {
    world.fixtures.iter().any(|fixture| {
        let slug = slug_of(world, fixture.competition_id);
        fixture.played && (slug == parent || slug.starts_with(&format!("{parent}__")))
    })
}

fn first_wave_missing(world: &WorldState, parent: &str, continent: &str) -> bool {
    rounds_of(continent).into_iter().any(|round| {
        round.competition_id == parent
            && first_wave(&round)
            && round_child(world, parent, &round.id).is_none()
    })
}

fn prelim_opening_failed(world: &WorldState, parent: &str) -> bool {
    if !uses_preliminaries(parent) || competition_tree_played(world, parent) {
        return false;
    }
    let Some(continent) = continent_of_slug(parent) else {
        return false;
    };
    let obsolete_sa = continent == "SA"
        && world
            .competition_slugs
            .iter()
            .any(|slug| slug.contains("sa_t1_pre_po"));
    if !obsolete_sa && !first_wave_missing(world, parent, continent) {
        return false;
    }
    let edition_year = edition_year_of(world, parent);
    if !crate::coefficients::access_list_ready(world, continent, edition_year) {
        return false;
    }
    rounds_of(continent).into_iter().any(|round| {
        if round.competition_id != parent || !first_wave(&round) {
            return false;
        }
        clubs_for_round(world, continent, &round, edition_year, true).len() >= 2
            || clubs_for_round(world, continent, &round, edition_year, false).len() >= 2
    })
}

/// Rebuild unplayed knockout preliminaries whose stored legs no longer match the flow.
/// Played rounds stay as they were recorded.
pub fn repair_preliminary_legs(world: &mut WorldState) {
    if validate_loaded_flows().is_err() {
        return;
    }
    let mut rebuilds = Vec::new();
    for (index, slug) in world.competition_slugs.iter().enumerate() {
        let Some((parent, rest)) = slug.split_once("__PHASE__Prelim__") else {
            continue;
        };
        let round_id = rest.split("__GROUP__").next().unwrap_or(rest);
        let Some(continent) = continent_of_slug(parent) else {
            continue;
        };
        let Some(round) = round_by_id(continent, round_id) else {
            continue;
        };
        if !knockout_format(&round.format) {
            continue;
        }
        let expected = round_legs(&round);
        let Some(comp) = world
            .competitions
            .iter()
            .find(|comp| comp.id.raw() as usize == index)
        else {
            continue;
        };
        let fixtures: Vec<&Fixture> = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id == comp.id)
            .collect();
        if fixtures.is_empty() || fixtures.iter().any(|fixture| fixture.played) {
            continue;
        }
        let ties = unique_ties(&fixtures);
        let expected_fixtures = ties.len().saturating_mul(usize::from(expected));
        if comp.legs == expected && fixtures.len() == expected_fixtures {
            continue;
        }
        rebuilds.push((comp.id, expected, ties));
    }
    if rebuilds.is_empty() {
        return;
    }
    for (competition_id, legs, ties) in rebuilds {
        if let Some(comp) = world
            .competitions
            .iter_mut()
            .find(|comp| comp.id == competition_id)
        {
            comp.legs = legs;
            comp.round_legs = vec![legs];
        }
        world
            .fixtures
            .retain(|fixture| fixture.competition_id != competition_id);
        let scheduled = tie_fixtures(competition_id, &ties, legs);
        materialize(world, competition_id, scheduled);
    }
}

fn unique_ties(fixtures: &[&Fixture]) -> Vec<KnockoutTie> {
    let mut ties = Vec::new();
    let mut seen = BTreeSet::new();
    for fixture in fixtures {
        let home = fixture.home.raw();
        let away = fixture.away.raw();
        let key = if home < away {
            (home, away)
        } else {
            (away, home)
        };
        if seen.insert(key) {
            ties.push(KnockoutTie {
                seeded_club_id: home,
                unseeded_club_id: away,
            });
        }
    }
    ties
}

/// Rebuild continental preliminaries that opened empty because the new season
/// access list was not frozen yet. Safe while no match of that competition has been played.
pub fn repair_unfilled_preliminaries(world: &mut WorldState) {
    if validate_loaded_flows().is_err() {
        return;
    }
    crate::coefficients::open_season_access_lists(world);
    let mut parents: Vec<String> = world
        .competition_slugs
        .iter()
        .filter(|slug| uses_preliminaries(slug))
        .cloned()
        .collect();
    parents.sort_by_key(|slug| crate::continental::continental_level(slug));
    parents.retain(|parent| prelim_opening_failed(world, parent));
    if south_american_flow_needs_rebuild(world) {
        for parent in ["sa_continental_cup", "sa_club_cup"] {
            if world.competition_slugs.iter().any(|slug| slug == parent)
                && !parents.iter().any(|item| item == parent)
            {
                parents.push(parent.to_string());
            }
        }
        parents.sort_by_key(|slug| crate::continental::continental_level(slug));
    }
    if asian_flow_needs_rebuild(world) {
        for parent in [
            "as_continental_cup",
            "as_club_cup",
            "as_continental_trophy",
        ] {
            if world.competition_slugs.iter().any(|slug| slug == parent)
                && !competition_tree_played(world, parent)
                && !parents.iter().any(|item| item == parent)
            {
                parents.push(parent.to_string());
            }
        }
        parents.sort_by_key(|slug| crate::continental::continental_level(slug));
    }
    if oceania_flow_needs_rebuild(world) {
        if world
            .competition_slugs
            .iter()
            .any(|slug| slug == "oc_continental_cup")
            && !competition_tree_played(world, "oc_continental_cup")
            && !parents.iter().any(|item| item == "oc_continental_cup")
        {
            parents.push("oc_continental_cup".into());
        }
    }
    if africa_flow_needs_rebuild(world) {
        for parent in ["af_continental_cup", "af_club_cup"] {
            if world.competition_slugs.iter().any(|slug| slug == parent)
                && !competition_tree_played(world, parent)
                && !parents.iter().any(|item| item == parent)
            {
                parents.push(parent.to_string());
            }
        }
        parents.sort_by_key(|slug| crate::continental::continental_level(slug));
    }
    if parents.is_empty() {
        return;
    }
    crate::continental::refresh_continental_qualifiers(world);
    crate::carried::schedule_selected(world, &parents);
}

fn south_american_flow_needs_rebuild(world: &WorldState) -> bool {
    let parents = ["sa_continental_cup", "sa_club_cup"];
    if parents
        .iter()
        .any(|parent| competition_tree_played(world, parent))
    {
        return false;
    }
    let edition_year = edition_year_of(world, "sa_continental_cup");
    if !crate::coefficients::access_list_ready(world, "SA", edition_year) {
        return false;
    }
    let obsolete = world
        .competition_slugs
        .iter()
        .any(|slug| slug.contains("sa_t1_pre_po"));
    let missing_new = parents.iter().any(|parent| {
        world.competition_slugs.iter().any(|slug| slug == parent)
            && first_wave_missing(world, parent, "SA")
    });
    obsolete || missing_new
}

fn asian_flow_needs_rebuild(world: &WorldState) -> bool {
    let trophy_groups = world
        .competition_slugs
        .iter()
        .filter(|slug| slug.starts_with("as_continental_trophy__PHASE__Fase de Grupos__GROUP__"))
        .count();
    let obsolete_trophy = world.competitions.iter().any(|comp| {
        world
            .competition_slugs
            .get(comp.id.index())
            .is_some_and(|slug| slug == "as_continental_trophy")
            && comp
                .phases
                .iter()
                .any(|phase| phase.format == "groups" && phase.group_count == 5)
    }) || (trophy_groups > 0 && trophy_groups != 6);
    obsolete_trophy && !competition_tree_played(world, "as_continental_trophy")
}

fn oceania_flow_needs_rebuild(world: &WorldState) -> bool {
    if competition_tree_played(world, "oc_continental_cup") {
        return false;
    }
    let edition_year = edition_year_of(world, "oc_continental_cup");
    let expected = oc_prelim_dates(world.season_year, edition_year);
    world.fixtures.iter().any(|fixture| {
        let slug = slug_of(world, fixture.competition_id);
        slug.starts_with("oc_continental_cup__PHASE__Prelim__")
            && fixture.round >= 1
            && expected
                .get(usize::from(fixture.round.saturating_sub(1)))
                .is_some_and(|day| fixture.day_index != *day)
    })
}

fn africa_flow_needs_rebuild(world: &WorldState) -> bool {
    ["af_continental_cup", "af_club_cup"].iter().any(|parent| {
        if competition_tree_played(world, parent) {
            return false;
        }
        world.competitions.iter().any(|comp| {
            world
                .competition_slugs
                .get(comp.id.index())
                .is_some_and(|slug| slug == parent)
                && comp
                    .phases
                    .iter()
                    .any(|phase| phase.format == "knockout" && phase.round_legs.last() == Some(&1))
        })
    })
}

/// Advance finished preliminary rounds, propagate drops and open the main phase.
pub fn maybe_advance_preliminaries(world: &mut WorldState) {
    if validate_loaded_flows().is_err() {
        return;
    }
    repair_unfilled_preliminaries(world);
    repair_preliminary_legs(world);
    for continent in ["SA", "EU", "AS", "AF", "OC"] {
        for round in rounds_of(continent) {
            if first_wave(&round) {
                continue;
            }
            let slug = prelim_slug(&round.competition_id, &round.id);
            if world.competition_slugs.iter().any(|item| item == &slug) {
                continue;
            }
            let Some(clubs) = assemble_round(world, continent, &round) else {
                continue;
            };
            spawn_round(world, continent, &round, clubs);
        }
        let mut parents: Vec<String> = rounds_of(continent)
            .into_iter()
            .map(|round| round.competition_id)
            .collect::<BTreeSet<_>>()
            .into_iter()
            .collect();
        parents.sort_by_key(|slug| crate::continental::continental_level(slug));
        for parent in parents {
            if main_phase_started(world, &parent) {
                continue;
            }
            let rounds_done = parent_rounds_done(world, continent, &parent);
            let stalled = preliminaries_stalled(world, continent, &parent);
            if !rounds_done && !stalled {
                continue;
            }
            // An incomplete world still waits until the reserved preliminary window ends.
            if !rounds_done && stalled && preliminary_window_open(world, continent, &parent) {
                continue;
            }
            // A lower level opens only after the higher main field is closed,
            // so a club that dropped is not left in both fields.
            let level = crate::continental::continental_level(&parent);
            let higher_ready = (1..level)
                .all(|higher| main_phase_started(world, competition_of_level(continent, higher)));
            if !higher_ready {
                continue;
            }
            let field = main_field(world, continent, &parent);
            open_main(world, &parent, field);
        }
    }
}

fn window_days(continent: &str, window_id: &str, edition_year: u16, season_year: u16) -> Vec<u32> {
    let stack = CalendarStack::embedded();
    let Some(config) = ContinentId::from_code(continent).and_then(|id| stack.continent(id)) else {
        return Vec::new();
    };
    let Some(window) = config
        .reserved_match_windows
        .iter()
        .find(|window| window.id == window_id)
    else {
        return Vec::new();
    };
    let year = edition_year;
    let days = stack.club_window_days(config, window, year);
    days.into_iter()
        .map(|day| day_index_from_season(season_year, year, day))
        .collect()
}

fn day_index_from_season(season_year: u16, civil_year: u16, day_of_year: usize) -> u32 {
    let mut index = 0_u32;
    let mut year = season_year;
    while year < civil_year {
        index += if leap(year) { 366 } else { 365 };
        year = year.saturating_add(1);
    }
    index + day_of_year as u32
}

fn leap(year: u16) -> bool {
    let year = i32::from(year);
    year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)
}

fn spaced(days: &[u32], count: usize) -> Vec<u32> {
    let picked = spaced_with_gap(days, count, 7);
    if picked.len() < count {
        return days.iter().copied().take(count).collect();
    }
    picked
}

fn spaced_with_gap(days: &[u32], count: usize, gap: u32) -> Vec<u32> {
    let mut picked = Vec::new();
    for &day in days {
        if picked.last().is_none_or(|previous| day >= previous + gap) {
            picked.push(day);
        }
        if picked.len() == count {
            break;
        }
    }
    picked
}

fn spread(days: &[u32], count: usize) -> Vec<u32> {
    if count == 0 || days.is_empty() {
        return Vec::new();
    }
    if days.len() <= count {
        return days.to_vec();
    }
    if count == 1 {
        return vec![days[0]];
    }
    let mut picked = Vec::with_capacity(count);
    for index in 0..count {
        let slot = index * (days.len() - 1) / (count - 1);
        let day = days[slot];
        if picked.last() != Some(&day) {
            picked.push(day);
        }
    }
    picked
}

fn eu_stage_dates(days: &[u32]) -> Vec<u32> {
    let preferred = spaced_with_gap(days, 8, 7);
    if preferred.len() == 8 {
        preferred
    } else {
        spread(days, 8)
    }
}

fn sa_stage_dates(days: &[u32]) -> Vec<u32> {
    let preferred = spaced_with_gap(days, 6, 7);
    if preferred.len() == 6 {
        preferred
    } else {
        spread(days, 6)
    }
}

fn round_date_indexes(round_id: &str, legs: u8) -> Vec<usize> {
    let id = round_id.split("__").next().unwrap_or(round_id);
    match id {
        "eu_t1_qr1_c" | "eu_t2_qr1_m" | "eu_t3_qr1_m" => return vec![0, 1],
        "eu_t1_qr2_l" | "eu_t1_qr2_c" | "eu_t2_qr2_m" | "eu_t3_qr2_c" | "eu_t3_qr2_m" => {
            return vec![2, 3]
        }
        "eu_t1_qr3_c" | "eu_t1_qr3_l" | "eu_t2_qr3_m" | "eu_t2_qr3_c" | "eu_t3_qr3_c"
        | "eu_t3_qr3_m" => return vec![4, 5],
        "eu_t1_po_c" | "eu_t1_po_l" | "eu_t2_po" | "eu_t3_po_c" | "eu_t3_po_m" => {
            return vec![6, 7]
        }
        "sa_t1_qr1" | "sa_t2_qr1" | "sa_t1_pre_po" => return vec![0, 1],
        "sa_t1_qr2" => return vec![2, 3],
        "sa_t1_qr3" => return vec![4, 5],
        _ => {}
    }
    if legs <= 1 {
        vec![0]
    } else {
        vec![0, 1]
    }
}

/// Matchday of a preliminary fixture, inside the window already reserved for it.
pub fn fixture_day(world: &WorldState, fixture: &Fixture) -> Option<u32> {
    let slug = slug_of(world, fixture.competition_id);
    let (parent, round_id) = slug.split_once("__PHASE__Prelim__")?;
    let continent = continent_of_slug(parent)?;
    let round_key = round_id.split("__GROUP__").next().unwrap_or(round_id);
    let round = round_by_id(continent, round_key)?;
    let edition_year = edition_year_of(world, parent);
    let days = window_days(
        continent,
        &round.calendar_window_id,
        edition_year,
        world.season_year,
    );
    if days.is_empty() {
        return None;
    }
    if round.format == "centralized_groups" {
        let dates = if continent == "OC" {
            oc_prelim_dates(world.season_year, edition_year)
        } else {
            spaced(&days, 3)
        };
        let index = usize::from(fixture.round.saturating_sub(1)).min(dates.len().saturating_sub(1));
        return dates.get(index).copied();
    }
    let legs = round_legs(&round);
    let leg = fixture_leg(world, fixture);
    let indexes = round_date_indexes(round_key, legs);
    let dates = if continent == "EU" {
        eu_stage_dates(&days)
    } else if continent == "SA" {
        sa_stage_dates(&days)
    } else {
        spaced(&days, indexes.len().max(1))
    };
    let slot = if legs <= 1 {
        indexes.first().copied().unwrap_or(0)
    } else {
        indexes
            .get(usize::from(leg.saturating_sub(1)))
            .copied()
            .unwrap_or(0)
    };
    dates.get(slot).copied().or_else(|| dates.last().copied())
}

fn fixture_leg(world: &WorldState, fixture: &Fixture) -> u8 {
    let earlier = world.fixtures.iter().any(|other| {
        other.competition_id == fixture.competition_id
            && other.round == fixture.round
            && other.id.raw() < fixture.id.raw()
            && ((other.home == fixture.home && other.away == fixture.away)
                || (other.home == fixture.away && other.away == fixture.home))
    });
    if earlier {
        2
    } else {
        1
    }
}

pub fn country_count() -> usize {
    let data = per_rank();
    let eu = data
        .continents
        .get("EU")
        .map(|item| item.rows.len())
        .unwrap_or(0);
    let sa = data
        .continents
        .get("SA")
        .map(|item| item.rows.len())
        .unwrap_or(0);
    let africa = data
        .continents
        .get("AF")
        .map(|item| item.rows.len())
        .unwrap_or(0);
    let oceania = data
        .continents
        .get("OC")
        .map(|item| item.rows.len())
        .unwrap_or(0);
    let asia = data
        .continents
        .get("AS")
        .map(|item| {
            item.zones.get("west").map(Vec::len).unwrap_or(0)
                + item.zones.get("east").map(Vec::len).unwrap_or(0)
        })
        .unwrap_or(0);
    let north = data
        .continents
        .get("NA")
        .map(|item| item.sub_regions.values().map(Vec::len).sum::<usize>())
        .unwrap_or(0);
    eu + sa + africa + oceania + asia + north
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn loaded_flows_conserve_clubs_and_even_parity() {
        validate_loaded_flows().expect("preliminary flows");
        assert_eq!(country_count(), 199);
    }

    #[test]
    fn pairing_uses_club_ranking_and_avoids_the_same_country() {
        let clubs = vec![
            SeededClub {
                club_id: 1,
                country_code: *b"BRA",
                club_sport_coeff_milli: 90_000,
            },
            SeededClub {
                club_id: 2,
                country_code: *b"ARG",
                club_sport_coeff_milli: 80_000,
            },
            SeededClub {
                club_id: 3,
                country_code: *b"BRA",
                club_sport_coeff_milli: 40_000,
            },
            SeededClub {
                club_id: 4,
                country_code: *b"CHI",
                club_sport_coeff_milli: 30_000,
            },
        ];
        let ties = build_seeded_knockout_pairs(clubs).expect("even clubs");
        assert_eq!(ties[0].seeded_club_id, 1);
        assert_eq!(ties[0].unseeded_club_id, 4);
        assert_eq!(ties[1].unseeded_club_id, 3);
    }

    #[test]
    fn europe_qualifiers_are_two_legged_across_eight_dates() {
        assert_eq!(round_date_indexes("eu_t1_qr1_c", 2), vec![0, 1]);
        assert_eq!(round_date_indexes("eu_t1_qr2_l", 2), vec![2, 3]);
        assert_eq!(round_date_indexes("eu_t1_po_c", 2), vec![6, 7]);
        let days: Vec<u32> = (0..18).map(|index| 200 + index * 2).collect();
        assert_eq!(eu_stage_dates(&days).len(), 8);
    }

    #[test]
    fn south_american_qualifiers_are_two_legged_across_six_dates() {
        assert_eq!(round_date_indexes("sa_t1_qr1", 2), vec![0, 1]);
        assert_eq!(round_date_indexes("sa_t2_qr1", 2), vec![0, 1]);
        assert_eq!(round_date_indexes("sa_t1_qr2", 2), vec![2, 3]);
        assert_eq!(round_date_indexes("sa_t1_qr3", 2), vec![4, 5]);
        let days: Vec<u32> = (0..18).map(|index| 26 + index * 2).collect();
        assert_eq!(sa_stage_dates(&days).len(), 6);
    }

    #[test]
    fn rank_tables_keep_south_american_access_totals() {
        let mut rows = vec![AccessNation {
            nation: "BRA".into(),
            rank: 1,
            total_milli: 1,
            window_milli: vec![1],
            main_slots: 0,
            secondary_slots: 0,
            tertiary_slots: 0,
            main_direct: 0,
            secondary_direct: 0,
            tertiary_direct: 0,
        }];
        apply_rank_slots("SA", &mut rows);
        assert_eq!(rows[0].main_slots, 7);
        assert_eq!(rows[0].secondary_slots, 6);
        assert_eq!(rows[0].main_direct, 5);
    }
}
