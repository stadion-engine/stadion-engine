//! Continental coefficients and access lists.
//!
//! One data-driven engine reads `data/coefficients/coefficient_rules.json`,
//! `data/coefficients/access_list_bands.json`,
//! `data/coefficients/continent_membership_rules.json` and
//! `data/coefficients/initial_seed_coefficients.json`.
//! Points are integer thousandths (`1,000` = `1000`). Every division truncates down.

use crate::world::{Competition, WorldState};
use serde::{Deserialize, Serialize};
use stadion_core::ClubId;
use std::cmp::Ordering;
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::sync::OnceLock;

const RULES_JSON: &str = include_str!("../../../data/coefficients/coefficient_rules.json");
const BANDS_JSON: &str = include_str!("../../../data/coefficients/access_list_bands.json");
const SEED_JSON: &str = include_str!("../../../data/coefficients/initial_seed_coefficients.json");
const MEMBERSHIP_JSON: &str =
    include_str!("../../../data/coefficients/continent_membership_rules.json");

pub type MilliPoints = u32;

const CONTINENTS: [&str; 6] = ["SA", "EU", "NA", "AS", "AF", "OC"];

/// One club season, or one bootstrap country season when `club_slug` is empty.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct CoefficientRecord {
    pub season_year: u16,
    pub club_slug: String,
    pub nation_slug: String,
    pub points_milli: u32,
    pub continental_points_milli: u32,
    pub played_continental: bool,
    #[serde(default)]
    pub club_points_milli: u32,
    #[serde(default)]
    pub prize_points_milli: u32,
    #[serde(default)]
    pub continent: String,
    #[serde(default)]
    pub seed: bool,
}

/// Access list frozen for one continent and one target season.
#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AccessSnapshot {
    pub continent: String,
    pub season_year: u16,
    pub nations: Vec<AccessNation>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct AccessNation {
    pub nation: String,
    pub rank: usize,
    pub total_milli: u32,
    pub window_milli: Vec<u32>,
    pub main_slots: usize,
    pub secondary_slots: usize,
    pub tertiary_slots: usize,
    #[serde(default)]
    pub main_direct: usize,
    #[serde(default)]
    pub secondary_direct: usize,
    #[serde(default)]
    pub tertiary_direct: usize,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NationCoefficientView {
    pub rank: usize,
    pub nation: String,
    pub nation_name: String,
    pub coefficient: f64,
    pub coefficient_milli: u32,
    pub main_slots: usize,
    pub secondary_slots: usize,
    pub tertiary_slots: usize,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClubCoefficientView {
    pub rank: usize,
    pub club_id: String,
    pub club_name: String,
    pub nation: String,
    pub coefficient: f64,
    pub coefficient_milli: u32,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ContinentRankingView {
    pub continent: String,
    pub nations: Vec<NationCoefficientView>,
    pub clubs: Vec<ClubCoefficientView>,
    pub prize_clubs: Vec<ClubCoefficientView>,
    pub main_competition_name: String,
    pub secondary_competition_name: String,
    pub tertiary_competition_name: String,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CoefficientRankingView {
    pub continents: Vec<ContinentRankingView>,
    pub nations: Vec<NationCoefficientView>,
    pub clubs: Vec<ClubCoefficientView>,
}

#[derive(Deserialize)]
struct RulesFile {
    continents: HashMap<String, ContinentRules>,
}

#[derive(Deserialize)]
struct ContinentRules {
    #[serde(rename = "continentalRolloverDate")]
    rollover: String,
    #[serde(rename = "countryRanking")]
    country_ranking: CountryRankingRules,
    #[serde(rename = "clubSportRanking")]
    club_ranking: ClubRankingRules,
    #[serde(rename = "clubPrizeRanking")]
    prize_ranking: PrizeRankingRules,
    #[serde(rename = "matchPointsMilli")]
    match_points: MatchPoints,
    competitions: Vec<CompetitionRules>,
    #[serde(rename = "extraSpots")]
    extra_spots: ExtraSpots,
}

#[derive(Deserialize)]
struct CountryRankingRules {
    #[serde(rename = "windowYears")]
    window_years: u16,
    #[serde(rename = "lagYears")]
    lag_years: u16,
    #[serde(rename = "seasonWeightsMilli")]
    season_weights_milli: Vec<u32>,
    #[serde(rename = "useDivisor")]
    use_divisor: bool,
}

#[derive(Deserialize)]
struct ClubRankingRules {
    #[serde(rename = "windowYears")]
    window_years: u16,
    #[serde(rename = "seasonWeightsMilli")]
    season_weights_milli: Vec<u32>,
    #[serde(rename = "countryFloorPercent")]
    country_floor_percent: u32,
    #[serde(rename = "scoreKnockoutPlayoffMatches")]
    score_knockout_playoff_matches: bool,
}

#[derive(Deserialize)]
struct PrizeRankingRules {
    enabled: bool,
    #[serde(rename = "windowYears")]
    window_years: u16,
}

#[derive(Deserialize)]
struct MatchPoints {
    qualifying: ScoreLine,
    #[serde(rename = "mainAndKnockout")]
    main: ScoreLine,
    #[serde(rename = "singleLegExceptionQualifying")]
    single_qualifying: ScoreLine,
    #[serde(rename = "singleLegExceptionMain")]
    single_main: ScoreLine,
}

#[derive(Clone, Copy, Deserialize)]
struct ScoreLine {
    win: u32,
    draw: u32,
    loss: u32,
}

#[derive(Deserialize)]
struct CompetitionRules {
    id: String,
    #[serde(default)]
    label: String,
    tier: u8,
    #[serde(rename = "countryWeightMilli")]
    country_weight_milli: u32,
    #[serde(default, rename = "scoreMode")]
    score_mode: String,
    #[serde(default, rename = "leaguePhasePositionBonusMilli")]
    league_phase_position_bonus_milli: Vec<u32>,
    #[serde(default, rename = "stageBonusMilli")]
    stage_bonus_milli: HashMap<String, u32>,
    #[serde(default, rename = "knockoutRoundBonusMilli")]
    knockout_round_bonus_milli: HashMap<String, u32>,
    #[serde(default, rename = "highestStagePointsMilli")]
    highest_stage_points_milli: HashMap<String, u32>,
    #[serde(default, rename = "clubOnlyGuaranteedFloorMilli")]
    club_only_floor_milli: u32,
    #[serde(default, rename = "clubOnlyQualifyingEliminationMilli")]
    club_only_qualifying_milli: HashMap<String, u32>,
}

#[derive(Deserialize)]
struct ExtraSpots {
    #[serde(rename = "seasonPerformanceSpots")]
    performance: PerformanceSpots,
    #[serde(rename = "titleHolders")]
    title_holders: Vec<TitleHolderRule>,
}

#[derive(Deserialize)]
struct PerformanceSpots {
    count: usize,
}

#[derive(Deserialize)]
struct TitleHolderRule {
    #[serde(rename = "sourceCompetitionId")]
    source: String,
    #[serde(rename = "targetCompetitionId")]
    target: String,
}

#[derive(Deserialize)]
struct BandsFile {
    continents: HashMap<String, ContinentBands>,
}

#[derive(Deserialize)]
struct ContinentBands {
    #[serde(default)]
    bands: Vec<Band>,
    #[serde(default, rename = "perZoneBands")]
    zone_bands: Vec<Band>,
    #[serde(default, rename = "subRegionAllocations")]
    sub_regions: HashMap<String, SubRegionAllocation>,
}

#[derive(Deserialize)]
struct Band {
    #[serde(rename = "rankFrom")]
    rank_from: usize,
    #[serde(rename = "rankTo")]
    rank_to: usize,
    #[serde(default, rename = "t1Total")]
    t1_total: usize,
    #[serde(default, rename = "t2Total")]
    t2_total: usize,
    #[serde(default, rename = "t3Total")]
    t3_total: usize,
    #[serde(default, rename = "t1Direct")]
    t1_direct: usize,
    #[serde(default, rename = "t2Direct")]
    t2_direct: usize,
    #[serde(default, rename = "t3Direct")]
    t3_direct: usize,
    #[serde(default, rename = "t1Entry")]
    t1_entry: Vec<String>,
    #[serde(default, rename = "t2Entry")]
    t2_entry: Vec<String>,
    #[serde(default, rename = "t3Entry")]
    t3_entry: Vec<String>,
}

#[derive(Deserialize)]
struct SubRegionAllocation {
    #[serde(default, rename = "directToContinentalBySubRank")]
    direct: Vec<DirectBand>,
    #[serde(default, rename = "feederQualifiedSlots")]
    feeder: FeederSlots,
    #[serde(default, rename = "subCupSlotsBySubRank")]
    sub_cup: Vec<SubCupBand>,
}

#[derive(Deserialize)]
struct SubCupBand {
    #[serde(rename = "rankFrom")]
    rank_from: usize,
    #[serde(rename = "rankTo")]
    rank_to: usize,
    #[serde(default)]
    slots: usize,
    #[serde(default, rename = "shieldSlots")]
    shield_slots: usize,
}

#[derive(Deserialize)]
struct DirectBand {
    #[serde(rename = "rankFrom")]
    rank_from: usize,
    #[serde(rename = "rankTo")]
    rank_to: usize,
    total: usize,
}

#[derive(Default, Deserialize)]
struct FeederSlots {
    #[serde(default, rename = "r16Direct")]
    r16_direct: usize,
    #[serde(default)]
    r1: usize,
}

struct SeedFile {
    continents: HashMap<String, SeedContinent>,
}

#[derive(Deserialize)]
struct SeedContinent {
    #[serde(default, rename = "topCountries")]
    top_countries: Vec<SeedCountry>,
    #[serde(default, rename = "topWest")]
    top_west: Vec<SeedCountry>,
    #[serde(default, rename = "topEast")]
    top_east: Vec<SeedCountry>,
    #[serde(default, rename = "subRegionSeeds")]
    sub_region_seeds: HashMap<String, Vec<SeedCountry>>,
    #[serde(default, rename = "fallbackTierRangesMilli")]
    fallback: HashMap<String, Vec<u32>>,
}

#[derive(Deserialize)]
struct SeedCountry {
    code: String,
    #[serde(rename = "totalMilli")]
    total_milli: u32,
}

#[derive(Deserialize)]
struct MembershipFile {
    #[serde(rename = "explicitGeographicPlacements")]
    placements: Vec<Placement>,
    #[serde(rename = "asZoneExamples")]
    as_zones: HashMap<String, Vec<String>>,
    #[serde(rename = "naSubRegionExamples")]
    na_sub_regions: HashMap<String, Vec<String>>,
}

#[derive(Deserialize)]
struct Placement {
    #[serde(rename = "countryCode")]
    country_code: String,
    continent: String,
    #[serde(default)]
    zone: Option<String>,
}

fn rules() -> &'static RulesFile {
    static RULES: OnceLock<RulesFile> = OnceLock::new();
    RULES.get_or_init(|| serde_json::from_str(RULES_JSON).expect("coefficient rules"))
}

fn bands() -> &'static BandsFile {
    static BANDS: OnceLock<BandsFile> = OnceLock::new();
    BANDS.get_or_init(|| serde_json::from_str(BANDS_JSON).expect("access list bands"))
}

fn seeds() -> &'static SeedFile {
    static SEEDS: OnceLock<SeedFile> = OnceLock::new();
    SEEDS.get_or_init(|| {
        let value: serde_json::Value = serde_json::from_str(SEED_JSON).expect("coefficient seeds");
        let mut continents = HashMap::new();
        for continent in CONTINENTS {
            if let Some(item) = value.get(continent) {
                continents.insert(
                    continent.to_string(),
                    serde_json::from_value(item.clone()).expect("coefficient seed continent"),
                );
            }
        }
        SeedFile { continents }
    })
}

fn membership() -> &'static MembershipFile {
    static MEMBERSHIP: OnceLock<MembershipFile> = OnceLock::new();
    MEMBERSHIP.get_or_init(|| serde_json::from_str(MEMBERSHIP_JSON).expect("coefficient membership"))
}

fn engine_code(code: &str) -> String {
    crate::calendar_stack::engine_code(code).to_string()
}

fn rules_for(continent: &str) -> Option<&'static ContinentRules> {
    rules().continents.get(continent)
}

/// Floor division used by every country season coefficient.
pub fn compute_country_season_coeff_milli(
    raw_points_milli: u64,
    divisor_clubs: u32,
    use_divisor: bool,
) -> MilliPoints {
    if !use_divisor {
        return raw_points_milli.min(u64::from(u32::MAX)) as MilliPoints;
    }
    if divisor_clubs == 0 {
        return 0;
    }
    (raw_points_milli / u64::from(divisor_clubs)).min(u64::from(u32::MAX)) as MilliPoints
}

pub fn weighted_window_total_milli(
    season_coeffs_newest_first: &[MilliPoints],
    weights_milli: &[u32],
) -> MilliPoints {
    let mut total = 0_u64;
    for (&coeff, &weight) in season_coeffs_newest_first.iter().zip(weights_milli) {
        total += (u64::from(coeff) * u64::from(weight)) / 1000;
    }
    total.min(u64::from(u32::MAX)) as MilliPoints
}

pub fn apply_country_floor(
    club_total_milli: MilliPoints,
    country_total_milli: MilliPoints,
    floor_percent: u8,
) -> MilliPoints {
    let floor = (u64::from(country_total_milli) * u64::from(floor_percent)) / 100;
    club_total_milli.max(floor as MilliPoints)
}

pub fn lookup_league_phase_bonus(
    bonus_table: &[MilliPoints],
    rank_1_based: usize,
    field_size: usize,
) -> MilliPoints {
    if bonus_table.is_empty() || field_size == 0 || rank_1_based == 0 {
        return 0;
    }
    if field_size == bonus_table.len() || rank_1_based == 1 {
        return bonus_table[(rank_1_based - 1).min(bonus_table.len() - 1)];
    }
    let last = bonus_table.len() - 1;
    let idx = ((rank_1_based - 1) * last) / (field_size - 1).max(1);
    bonus_table[idx.min(last)]
}

pub fn access_list_window_years(target_season: i32, window_years: usize, lag_years: usize) -> Vec<i32> {
    let newest = target_season - 1 - lag_years as i32;
    (0..window_years)
        .map(|index| newest - index as i32)
        .collect()
}

pub fn rollover_mmdd(continent: &str) -> &'static str {
    rules_for(continent)
        .map(|rule| rule.rollover.as_str())
        .unwrap_or("")
}

fn base_slug(slug: &str) -> &str {
    slug.split("__").next().unwrap_or(slug)
}

fn slug_for(world: &WorldState, id: stadion_core::CompetitionId) -> &str {
    world
        .competition_slugs
        .get(id.index())
        .map(String::as_str)
        .unwrap_or("")
}

fn competition_continent(slug: &str) -> Option<&'static str> {
    let base = base_slug(slug);
    CONTINENTS.into_iter().find(|continent| {
        let prefix = continent.to_ascii_lowercase();
        base.starts_with(&prefix) && base.as_bytes().get(2) == Some(&b'_')
    })
}

fn competition_rules(continent: &str, slug: &str) -> Option<&'static CompetitionRules> {
    let base = base_slug(slug);
    rules_for(continent)?
        .competitions
        .iter()
        .find(|competition| competition.id == base)
}

pub fn continent_of_country(code: &str) -> Option<&'static str> {
    let engine = engine_code(code);
    for placement in &membership().placements {
        if engine_code(&placement.country_code).eq_ignore_ascii_case(&engine) {
            return CONTINENTS
                .into_iter()
                .find(|continent| *continent == placement.continent);
        }
    }
    CONTINENTS.into_iter().find(|continent| {
        crate::continental_calendar::continent_countries(continent)
            .iter()
            .any(|item| item.eq_ignore_ascii_case(&engine))
    })
}

fn listed(codes: &[String], code: &str) -> bool {
    let engine = engine_code(code);
    codes
        .iter()
        .any(|item| engine_code(item).eq_ignore_ascii_case(&engine) || item.eq_ignore_ascii_case(code))
}

pub(crate) fn zone_of(code: &str) -> &'static str {
    for placement in &membership().placements {
        if engine_code(&placement.country_code).eq_ignore_ascii_case(&engine_code(code))
            && placement.zone.as_deref() == Some("west")
        {
            return "west";
        }
    }
    if membership()
        .as_zones
        .get("west")
        .is_some_and(|codes| listed(codes, code))
    {
        "west"
    } else {
        "east"
    }
}

pub(crate) fn sub_region_of(code: &str) -> &'static str {
    for region in ["north", "central", "caribbean"] {
        if membership()
            .na_sub_regions
            .get(region)
            .is_some_and(|codes| listed(codes, code))
        {
            return region;
        }
    }
    "caribbean"
}

fn seed_totals(continent: &str) -> Vec<(String, u32)> {
    let Some(seed) = seeds().continents.get(continent) else {
        return Vec::new();
    };
    let mut totals = BTreeMap::new();
    for country in seed
        .top_countries
        .iter()
        .chain(seed.top_west.iter())
        .chain(seed.top_east.iter())
    {
        totals.insert(engine_code(&country.code), country.total_milli);
    }
    for countries in seed.sub_region_seeds.values() {
        for country in countries {
            totals.insert(engine_code(&country.code), country.total_milli);
        }
    }
    let fallback = seed
        .fallback
        .values()
        .filter_map(|range| range.first().copied())
        .min()
        .unwrap_or(4_000);
    for code in crate::continental_calendar::continent_countries(continent) {
        totals.entry((*code).to_string()).or_insert(fallback);
    }
    totals.into_iter().collect()
}

fn continent_in_world(world: &WorldState, continent: &str) -> bool {
    crate::continental_calendar::continent_countries(continent)
        .iter()
        .any(|code| {
            world
                .nation_slugs
                .iter()
                .any(|slug| slug.eq_ignore_ascii_case(code))
        })
}

/// Fill the seasons before the campaign with the bootstrap coefficients.
pub fn seed_coefficients(world: &mut WorldState) {
    if world.coefficient_history.iter().any(|record| record.seed) {
        return;
    }
    for continent in CONTINENTS {
        let Some(rule) = rules_for(continent) else {
            continue;
        };
        let window = rule.country_ranking.window_years.max(1);
        let lag = rule.country_ranking.lag_years;
        let newest = world.season_year.saturating_sub(1);
        let span = window.saturating_add(lag);
        let oldest = newest.saturating_sub(span.saturating_sub(1));
        for (nation, total) in seed_totals(continent) {
            if !world
                .nation_slugs
                .iter()
                .any(|slug| slug.eq_ignore_ascii_case(&nation))
            {
                continue;
            }
            let base = total / u32::from(window);
            let remainder = total % u32::from(window);
            for year in oldest..=newest {
                if year == 0 {
                    continue;
                }
                let season = if year == newest { base + remainder } else { base };
                world.coefficient_history.push(CoefficientRecord {
                    season_year: year,
                    club_slug: String::new(),
                    nation_slug: nation.clone(),
                    points_milli: season,
                    continental_points_milli: season,
                    played_continental: false,
                    club_points_milli: 0,
                    prize_points_milli: 0,
                    continent: continent.to_string(),
                    seed: true,
                });
            }
        }
    }
}

/// Freeze the opening access list so the first edition can be filled.
/// Later lists change only on the continental rollover date.
pub fn open_season_access_lists(world: &mut WorldState) {
    let season = world.season_year;
    for continent in CONTINENTS {
        if continent_in_world(world, continent) && !access_list_ready(world, continent, season) {
            snapshot_and_rebalance(world, continent, season);
        }
    }
}

pub fn access_list_ready(world: &WorldState, continent: &str, season_year: u16) -> bool {
    world.coefficient_access.iter().any(|snapshot| {
        snapshot.continent == continent && snapshot.season_year == season_year
    })
}

/// Snapshot and rebalance a continent only on its own rollover date.
pub fn snapshot_due_rollovers(world: &mut WorldState) {
    let date = crate::calendar::calendar_date(world.season_year, world.day_index);
    let Some(year) = date.get(..4).and_then(|value| value.parse::<u16>().ok()) else {
        return;
    };
    let mmdd = date.get(5..).unwrap_or("");
    if mmdd == "01-01" || mmdd == "07-01" {
        return;
    }
    for continent in CONTINENTS {
        if rollover_mmdd(continent) != mmdd || !continent_in_world(world, continent) {
            continue;
        }
        if world
            .coefficient_rollovers
            .iter()
            .any(|(code, done)| code == continent && *done == year)
        {
            continue;
        }
        record_finished_continent(world, continent);
        // The North American cup is played in February, after the June rollover
        // that prepares it. That rollover freezes the following edition year.
        let target = if continent == "NA" {
            year.saturating_add(1)
        } else {
            year
        };
        snapshot_and_rebalance(world, continent, target);
        world
            .coefficient_rollovers
            .push((continent.to_string(), year));
    }
}

fn record_finished_continent(world: &mut WorldState, continent: &str) {
    let roots: Vec<String> = world
        .competition_slugs
        .iter()
        .filter(|slug| competition_continent(slug) == Some(continent) && !slug.contains("__"))
        .cloned()
        .collect();
    for root in roots {
        let year = world
            .competitions
            .iter()
            .find(|competition| slug_for(world, competition.id) == root)
            .map(|competition| crate::definition::edition_calendar_year(world, competition))
            .unwrap_or(world.season_year);
        record_edition(world, &root, year);
    }
}

/// Record one finished continental edition.
pub fn record_edition(world: &mut WorldState, root: &str, season_year: u16) {
    let Some(continent) = competition_continent(root) else {
        return;
    };
    if already_recorded(world, season_year, root) || !edition_finished(world, root) {
        return;
    }
    let Some(rule) = competition_rules(continent, root) else {
        return;
    };
    let africa = rule.score_mode == "highest_stage_reached";
    let mut clubs: HashMap<ClubId, ClubScore> = HashMap::new();
    let fixtures: Vec<_> = world
        .fixtures
        .iter()
        .filter(|fixture| {
            fixture.played && base_slug(slug_for(world, fixture.competition_id)) == root
        })
        .cloned()
        .collect();
    include_entrants(world, root, &mut clubs);
    if africa {
        apply_africa_stages(world, root, rule, season_year, &fixtures, &mut clubs);
    } else {
        let continent_rule = rules_for(continent).expect("continent rules");
        let playoff_scores_for_club = continent_rule.club_ranking.score_knockout_playoff_matches;
        for fixture in &fixtures {
            let slug = slug_for(world, fixture.competition_id);
            let qualifying = is_qualifying(slug);
            let playoff = slug.contains("Repescagem");
            let single = fixtures
                .iter()
                .filter(|other| {
                    other.competition_id == fixture.competition_id
                        && other.round == fixture.round
                        && ((other.home == fixture.home && other.away == fixture.away)
                            || (other.home == fixture.away && other.away == fixture.home))
                })
                .count()
                == 1;
            let line = match (qualifying, single) {
                (true, true) => continent_rule.match_points.single_qualifying,
                (true, false) => continent_rule.match_points.qualifying,
                (false, true) => continent_rule.match_points.single_main,
                (false, false) => continent_rule.match_points.main,
            };
            let drawn = fixture.home_goals == fixture.away_goals
                || fixture.home_pens.is_some()
                || fixture.away_pens.is_some();
            add_match(
                &mut clubs,
                fixture.home,
                fixture.home_goals,
                fixture.away_goals,
                drawn,
                line,
                !playoff || playoff_scores_for_club,
            );
            add_match(
                &mut clubs,
                fixture.away,
                fixture.away_goals,
                fixture.home_goals,
                drawn,
                line,
                !playoff || playoff_scores_for_club,
            );
        }
        apply_stage_bonuses(world, root, rule, season_year, &fixtures, &mut clubs);
        apply_club_only_consolation(world, root, rule, &fixtures, &mut clubs);
    }

    let prize = rules_for(continent)
        .map(|item| item.prize_ranking.enabled)
        .unwrap_or(false);
    for (club, score) in &clubs {
        let Some(club_slug) = world.club_slugs.get(club.index()).cloned() else {
            continue;
        };
        let Some(nation) = world
            .clubs
            .get(club.index())
            .and_then(|item| world.nation_slugs.get(item.nation_id.index()))
            .cloned()
        else {
            continue;
        };
        let country_points = if africa {
            score.country
        } else {
            score.country.saturating_mul(rule.country_weight_milli) / 1000
        };
        let club_points = if africa {
            score.country
        } else {
            score.club
        };
        let prize_points = if prize { score.country } else { 0 };
        if let Some(record) = world.coefficient_history.iter_mut().find(|record| {
            record.season_year == season_year && record.club_slug == club_slug && !record.seed
        }) {
            record.points_milli = record.points_milli.saturating_add(country_points);
            record.continental_points_milli = record
                .continental_points_milli
                .saturating_add(country_points);
            record.club_points_milli = record.club_points_milli.saturating_add(club_points);
            record.prize_points_milli = record.prize_points_milli.saturating_add(prize_points);
            record.played_continental = true;
            record.continent = continent.to_string();
        } else {
            world.coefficient_history.push(CoefficientRecord {
                season_year,
                club_slug,
                nation_slug: nation,
                points_milli: country_points,
                continental_points_milli: country_points,
                played_continental: true,
                club_points_milli: club_points,
                prize_points_milli: prize_points,
                continent: continent.to_string(),
                seed: false,
            });
        }
    }
    world.coefficient_history.retain(|record| {
        !(record.seed && record.season_year == season_year && record.continent == continent)
    });
    world
        .coefficient_recorded
        .push((season_year, root.to_string()));
}

#[derive(Default)]
struct ClubScore {
    country: u32,
    club: u32,
}

fn include_entrants(world: &WorldState, root: &str, clubs: &mut HashMap<ClubId, ClubScore>) {
    for competition in &world.competitions {
        if base_slug(slug_for(world, competition.id)) != root {
            continue;
        }
        for club in &competition.club_ids {
            clubs.entry(*club).or_default();
        }
    }
}

fn already_recorded(world: &WorldState, year: u16, root: &str) -> bool {
    world
        .coefficient_recorded
        .iter()
        .any(|(season, slug)| *season == year && slug == root)
}

fn edition_finished(world: &WorldState, root: &str) -> bool {
    let ids: Vec<_> = world
        .competitions
        .iter()
        .filter(|competition| base_slug(slug_for(world, competition.id)) == root)
        .map(|competition| competition.id)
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

fn is_qualifying(slug: &str) -> bool {
    ["Pré", "Previa", "Prelim", "Qualif", "Play-off preliminar"]
        .iter()
        .any(|marker| slug.contains(marker))
}

fn add_match(
    clubs: &mut HashMap<ClubId, ClubScore>,
    club: ClubId,
    scored: u32,
    conceded: u32,
    drawn: bool,
    line: ScoreLine,
    club_scores: bool,
) {
    let points = if drawn {
        line.draw
    } else if scored > conceded {
        line.win
    } else {
        line.loss
    };
    let entry = clubs.entry(club).or_default();
    entry.country = entry.country.saturating_add(points);
    if club_scores {
        entry.club = entry.club.saturating_add(points);
    }
}

fn add_bonus(clubs: &mut HashMap<ClubId, ClubScore>, club: ClubId, bonus: u32, club_too: bool) {
    let entry = clubs.entry(club).or_default();
    entry.country = entry.country.saturating_add(bonus);
    if club_too {
        entry.club = entry.club.saturating_add(bonus);
    }
}

fn apply_stage_bonuses(
    world: &WorldState,
    root: &str,
    rule: &CompetitionRules,
    season_year: u16,
    fixtures: &[crate::world::Fixture],
    clubs: &mut HashMap<ClubId, ClubScore>,
) {
    let group_ids: Vec<_> = world
        .competitions
        .iter()
        .filter(|competition| {
            let slug = slug_for(world, competition.id);
            base_slug(slug) == root && slug.contains("__GROUP__")
        })
        .map(|competition| competition.id)
        .collect();
    if let Some(bonus) = rule.stage_bonus_milli.get("group_entry").copied() {
        let mut seen = BTreeSet::new();
        for fixture in fixtures {
            if group_ids.contains(&fixture.competition_id) {
                seen.insert(fixture.home);
                seen.insert(fixture.away);
            }
        }
        for club in seen {
            add_bonus(clubs, club, bonus, true);
        }
    }
    if !rule.league_phase_position_bonus_milli.is_empty() {
        for competition in world.competitions.iter().filter(|competition| {
            let slug = slug_for(world, competition.id);
            base_slug(slug) == root && slug.contains("Fase de Liga")
        }) {
            award_league_phase(world, competition, rule, clubs);
        }
    }
    let knockout: Vec<_> = fixtures
        .iter()
        .filter(|fixture| slug_for(world, fixture.competition_id).contains("Mata-mata"))
        .collect();
    let last = knockout
        .iter()
        .map(|fixture| fixture.round)
        .max()
        .unwrap_or(0);
    let mut reached: HashMap<ClubId, BTreeSet<&'static str>> = HashMap::new();
    for fixture in &knockout {
        let stage = knockout_stage(fixture.round, last);
        reached.entry(fixture.home).or_default().insert(stage);
        reached.entry(fixture.away).or_default().insert(stage);
    }
    if let Some(bonus) = rule.stage_bonus_milli.get("ko_playoff").copied() {
        let mut seen = BTreeSet::new();
        for fixture in fixtures {
            if slug_for(world, fixture.competition_id).contains("Repescagem") {
                seen.insert(fixture.home);
                seen.insert(fixture.away);
            }
        }
        for club in seen {
            add_bonus(clubs, club, bonus, true);
        }
    }
    for (club, stages) in reached {
        for stage in stages {
            let bonus = rule
                .knockout_round_bonus_milli
                .get(stage)
                .or_else(|| rule.stage_bonus_milli.get(stage))
                .copied();
            if let Some(bonus) = bonus {
                add_bonus(clubs, club, bonus, true);
            }
        }
    }
    if let Some(champion_bonus) = rule.stage_bonus_milli.get("champion").copied() {
        if let Some(champion) = champion_of(world, root, season_year) {
            add_bonus(clubs, champion, champion_bonus, true);
        }
    }
}

fn award_league_phase(
    world: &WorldState,
    competition: &Competition,
    rule: &CompetitionRules,
    clubs: &mut HashMap<ClubId, ClubScore>,
) {
    let Some(rows) = world.standings(competition.id) else {
        return;
    };
    if rows.iter().all(|row| row.played == 0) {
        return;
    }
    let mut ordered: Vec<_> = rows.iter().collect();
    ordered.sort_by(|left, right| {
        right.points.cmp(&left.points).then_with(|| {
            (i32::from(right.goals_for) - i32::from(right.goals_against))
                .cmp(&(i32::from(left.goals_for) - i32::from(left.goals_against)))
        })
    });
    let field = ordered.len();
    for (index, row) in ordered.iter().enumerate() {
        let bonus =
            lookup_league_phase_bonus(&rule.league_phase_position_bonus_milli, index + 1, field);
        let entry = clubs.entry(row.club_id).or_default();
        entry.country = entry.country.saturating_add(bonus);
        entry.club = entry.club.saturating_add(bonus.max(rule.club_only_floor_milli));
    }
}

fn apply_club_only_consolation(
    world: &WorldState,
    root: &str,
    rule: &CompetitionRules,
    fixtures: &[crate::world::Fixture],
    clubs: &mut HashMap<ClubId, ClubScore>,
) {
    if rule.club_only_qualifying_milli.is_empty() {
        return;
    }
    let mut qualifying = BTreeSet::new();
    let mut main = BTreeSet::new();
    for fixture in fixtures {
        let slug = slug_for(world, fixture.competition_id);
        if base_slug(slug) != root {
            continue;
        }
        let target = if is_qualifying(slug) {
            &mut qualifying
        } else {
            &mut main
        };
        target.insert(fixture.home);
        target.insert(fixture.away);
    }
    let consolation = rule
        .club_only_qualifying_milli
        .get("qr1")
        .copied()
        .unwrap_or(0);
    for club in qualifying {
        if !main.contains(&club) {
            let entry = clubs.entry(club).or_default();
            entry.club = entry.club.saturating_add(consolation);
        }
    }
}

fn knockout_stage(round: u16, last: u16) -> &'static str {
    if last == 0 || round > last {
        return "r1";
    }
    match last - round {
        0 => "final",
        1 => "sf",
        2 => "qf",
        3 => "r16",
        _ => "r1",
    }
}

fn champion_of(world: &WorldState, root: &str, season_year: u16) -> Option<ClubId> {
    world
        .honours
        .iter()
        .rev()
        .find(|honour| {
            honour.season_year == season_year
                && base_slug(slug_for(world, honour.competition_id)) == root
        })
        .map(|honour| honour.champion)
}

fn apply_africa_stages(
    world: &WorldState,
    root: &str,
    rule: &CompetitionRules,
    season_year: u16,
    fixtures: &[crate::world::Fixture],
    clubs: &mut HashMap<ClubId, ClubScore>,
) {
    let mut reached: HashMap<ClubId, &'static str> = HashMap::new();
    for competition in world.competitions.iter().filter(|competition| {
        let slug = slug_for(world, competition.id);
        base_slug(slug) == root && slug.contains("__GROUP__")
    }) {
        let Some(rows) = world.standings(competition.id) else {
            continue;
        };
        let mut ordered: Vec<_> = rows.iter().collect();
        ordered.sort_by(|left, right| {
            right.points.cmp(&left.points).then_with(|| {
                (i32::from(right.goals_for) - i32::from(right.goals_against))
                    .cmp(&(i32::from(left.goals_for) - i32::from(left.goals_against)))
            })
        });
        for (index, row) in ordered.iter().enumerate() {
            let stage = if index >= 3 { "group_4th" } else { "group_3rd" };
            reached.insert(row.club_id, stage);
        }
    }
    let knockout: Vec<_> = fixtures
        .iter()
        .filter(|fixture| slug_for(world, fixture.competition_id).contains("Mata-mata"))
        .collect();
    let last = knockout
        .iter()
        .map(|fixture| fixture.round)
        .max()
        .unwrap_or(0);
    for fixture in &knockout {
        let stage = match knockout_stage(fixture.round, last) {
            "final" => "runner_up",
            "sf" => "sf",
            _ => "qf",
        };
        for club in [fixture.home, fixture.away] {
            let current = reached.get(&club).copied().unwrap_or("group_4th");
            if stage_rank(stage) > stage_rank(current) {
                reached.insert(club, stage);
            }
        }
    }
    if let Some(champion) = champion_of(world, root, season_year) {
        reached.insert(champion, "champion");
    }
    for (club, stage) in reached {
        let points = rule
            .highest_stage_points_milli
            .get(stage)
            .copied()
            .unwrap_or(0);
        let entry = clubs.entry(club).or_default();
        entry.country = points;
        entry.club = points;
    }
}

fn stage_rank(stage: &str) -> u8 {
    match stage {
        "champion" => 6,
        "runner_up" => 5,
        "sf" => 4,
        "qf" => 3,
        "group_3rd" => 2,
        _ => 1,
    }
}

pub fn record_season_coefficients(world: &mut WorldState) {
    let season = world.season_year;
    let roots: Vec<String> = world
        .competition_slugs
        .iter()
        .filter(|slug| competition_continent(slug).is_some() && !slug.contains("__"))
        .cloned()
        .collect();
    for root in roots {
        let year = world
            .competitions
            .iter()
            .find(|competition| slug_for(world, competition.id) == root)
            .map(|competition| crate::definition::edition_calendar_year(world, competition))
            .unwrap_or(season);
        if year > season {
            continue;
        }
        record_edition(world, &root, year);
    }
    let oldest = season.saturating_sub(11);
    world
        .coefficient_history
        .retain(|record| record.season_year >= oldest);
    world
        .coefficient_recorded
        .retain(|(year, _)| *year >= oldest);
}

pub fn add_carried_coefficients(world: &mut WorldState) {
    let carried = world.carried_competitions.clone();
    for item in carried {
        if competition_continent(&item.slug).is_some() {
            record_edition(world, &item.slug, item.season_year);
        }
    }
}

fn season_country_coeff(world: &WorldState, continent: &str, nation: &str, year: u16) -> u32 {
    let Some(rule) = rules_for(continent) else {
        return 0;
    };
    if let Some(seed) = world.coefficient_history.iter().find(|record| {
        record.seed
            && record.season_year == year
            && record.nation_slug.eq_ignore_ascii_case(nation)
            && record.continent == continent
    }) {
        return seed.points_milli;
    }
    let clubs: Vec<_> = world
        .coefficient_history
        .iter()
        .filter(|record| {
            !record.seed
                && record.season_year == year
                && record.played_continental
                && record.nation_slug.eq_ignore_ascii_case(nation)
                && record.continent == continent
        })
        .collect();
    if clubs.is_empty() {
        return 0;
    }
    let raw: u64 = clubs
        .iter()
        .map(|record| u64::from(record.points_milli))
        .sum();
    let mut participants = BTreeSet::new();
    for record in &clubs {
        participants.insert(record.club_slug.as_str());
    }
    compute_country_season_coeff_milli(
        raw,
        participants.len() as u32,
        rule.country_ranking.use_divisor,
    )
}

fn country_window(
    world: &WorldState,
    continent: &str,
    nation: &str,
    target_season: u16,
) -> (u32, Vec<u32>) {
    let rule = &rules_for(continent).expect("continent rules").country_ranking;
    let years = access_list_window_years(
        i32::from(target_season),
        usize::from(rule.window_years),
        usize::from(rule.lag_years),
    );
    let mut coeffs = Vec::new();
    for year in years {
        let coeff = if year <= 0 {
            0
        } else {
            season_country_coeff(world, continent, nation, year as u16)
        };
        coeffs.push(coeff);
    }
    let total = weighted_window_total_milli(&coeffs, &rule.season_weights_milli);
    (total, coeffs)
}

fn ranked_countries(world: &WorldState, continent: &str, target_season: u16) -> Vec<AccessNation> {
    let mut rows = Vec::new();
    for code in crate::continental_calendar::continent_countries(continent) {
        if !world
            .nation_slugs
            .iter()
            .any(|slug| slug.eq_ignore_ascii_case(code))
        {
            continue;
        }
        let (total, window) = country_window(world, continent, code, target_season);
        rows.push(AccessNation {
            nation: (*code).to_string(),
            rank: 0,
            total_milli: total,
            window_milli: window,
            main_slots: 0,
            secondary_slots: 0,
            tertiary_slots: 0,
            main_direct: 0,
            secondary_direct: 0,
            tertiary_direct: 0,
        });
    }
    rows.sort_by(cmp_country);
    for (index, row) in rows.iter_mut().enumerate() {
        row.rank = index + 1;
    }
    rows
}

fn cmp_country(left: &AccessNation, right: &AccessNation) -> Ordering {
    right.total_milli.cmp(&left.total_milli).then_with(|| {
        for (left_season, right_season) in left.window_milli.iter().zip(&right.window_milli) {
            let order = right_season.cmp(left_season);
            if order != Ordering::Equal {
                return order;
            }
        }
        Ordering::Equal
    }).then_with(|| left.nation.cmp(&right.nation))
}

fn band_for(bands: &[Band], rank: usize) -> Option<&Band> {
    bands
        .iter()
        .find(|band| rank >= band.rank_from && rank <= band.rank_to)
}

fn band_total(bands: &[Band], rank: usize, level: u8) -> usize {
    band_for(bands, rank)
        .map(|band| match level {
            1 => band.t1_total,
            2 => band.t2_total,
            _ => band.t3_total,
        })
        .unwrap_or(0)
}

fn entry_direct(entries: &[String]) -> usize {
    entries
        .iter()
        .filter(|entry| matches!(entry.as_str(), "league_phase" | "group_stage"))
        .count()
}

fn band_direct(bands: &[Band], rank: usize, level: u8) -> usize {
    let Some(band) = band_for(bands, rank) else {
        return 0;
    };
    let (explicit, entries) = match level {
        1 => (band.t1_direct, band.t1_entry.as_slice()),
        2 => (band.t2_direct, band.t2_entry.as_slice()),
        _ => (band.t3_direct, band.t3_entry.as_slice()),
    };
    if explicit > 0 {
        explicit
    } else {
        entry_direct(entries)
    }
}

fn apply_band(row: &mut AccessNation, bands: &[Band], rank: usize) {
    row.main_slots = band_total(bands, rank, 1);
    row.secondary_slots = band_total(bands, rank, 2);
    row.tertiary_slots = band_total(bands, rank, 3);
    row.main_direct = band_direct(bands, rank, 1);
    row.secondary_direct = band_direct(bands, rank, 2);
    row.tertiary_direct = band_direct(bands, rank, 3);
}

fn assign_band_slots(continent: &str, rows: &mut [AccessNation]) {
    crate::preliminary::apply_rank_slots(continent, rows);
    if rows.iter().any(|row| row.main_slots + row.secondary_slots + row.tertiary_slots > 0) {
        return;
    }
    if continent == "AS" {
        let bands = bands()
            .continents
            .get("AS")
            .map(|item| item.zone_bands.as_slice())
            .unwrap_or(&[]);
        for zone in ["west", "east"] {
            let mut members: Vec<usize> = rows
                .iter()
                .enumerate()
                .filter(|(_, row)| zone_of(&row.nation) == zone)
                .map(|(index, _)| index)
                .collect();
            members.sort_by(|&left, &right| cmp_country(&rows[left], &rows[right]));
            for (rank, index) in members.into_iter().enumerate() {
                apply_band(&mut rows[index], bands, rank + 1);
            }
        }
        return;
    }
    if continent == "NA" {
        assign_north_america(rows);
        return;
    }
    let list = bands()
        .continents
        .get(continent)
        .map(|item| item.bands.as_slice())
        .unwrap_or(&[]);
    for row in rows.iter_mut() {
        apply_band(row, list, row.rank);
    }
}

fn sub_cup_slots(bands: &[SubCupBand], rank: usize) -> (usize, usize) {
    bands
        .iter()
        .find(|band| rank >= band.rank_from && rank <= band.rank_to)
        .map(|band| (band.slots, band.shield_slots))
        .unwrap_or((0, 0))
}

fn assign_north_america(rows: &mut [AccessNation]) {
    let allocation = bands().continents.get("NA").map(|item| &item.sub_regions);
    for row in rows.iter_mut() {
        row.main_slots = 0;
        row.secondary_slots = 0;
        row.tertiary_slots = 0;
        row.main_direct = 0;
        row.secondary_direct = 0;
        row.tertiary_direct = 0;
    }
    for region in ["north", "central", "caribbean"] {
        let mut members: Vec<usize> = rows
            .iter()
            .enumerate()
            .filter(|(_, row)| sub_region_of(&row.nation) == region)
            .map(|(index, _)| index)
            .collect();
        members.sort_by(|&left, &right| cmp_country(&rows[left], &rows[right]));
        let Some(region_bands) = allocation.and_then(|item| item.get(region)) else {
            continue;
        };
        for (rank, index) in members.into_iter().enumerate() {
            if region == "north" {
                let direct = region_bands
                    .direct
                    .iter()
                    .find(|band| rank + 1 >= band.rank_from && rank + 1 <= band.rank_to)
                    .map(|band| band.total)
                    .unwrap_or(0);
                rows[index].main_slots = direct;
                rows[index].main_direct = direct;
            } else {
                let (slots, shield) = sub_cup_slots(&region_bands.sub_cup, rank + 1);
                rows[index].secondary_slots = slots;
                rows[index].tertiary_slots = shield;
            }
        }
    }
}

fn apply_performance_spots(
    world: &WorldState,
    continent: &str,
    season_year: u16,
    rows: &mut [AccessNation],
) {
    let Some(rule) = rules_for(continent) else {
        return;
    };
    if rule.extra_spots.performance.count == 0 {
        return;
    }
    let previous = season_year.saturating_sub(1);
    let mut scored: Vec<(String, u32)> = rows
        .iter()
        .map(|row| {
            (
                row.nation.clone(),
                season_country_coeff(world, continent, &row.nation, previous),
            )
        })
        .collect();
    scored.sort_by(|left, right| right.1.cmp(&left.1).then(left.0.cmp(&right.0)));
    for (nation, _) in scored
        .into_iter()
        .take(rule.extra_spots.performance.count)
    {
        if let Some(row) = rows.iter_mut().find(|row| row.nation == nation) {
            row.main_slots += 1;
            row.main_direct += 1;
        }
    }
}

fn champion_nation(world: &WorldState, competition: &str, season_year: u16) -> Option<String> {
    let champion = champion_of(world, competition, season_year)?;
    world
        .clubs
        .get(champion.index())
        .and_then(|club| world.nation_slugs.get(club.nation_id.index()))
        .cloned()
}

fn apply_title_holders(
    world: &WorldState,
    continent: &str,
    season_year: u16,
    rows: &mut [AccessNation],
) {
    let Some(rule) = rules_for(continent) else {
        return;
    };
    let previous = season_year.saturating_sub(1);
    for holder in &rule.extra_spots.title_holders {
        let Some(nation) = champion_nation(world, &holder.source, previous) else {
            continue;
        };
        let Some(row) = rows.iter_mut().find(|row| row.nation == nation) else {
            continue;
        };
        let target_tier = competition_rules(continent, &holder.target)
            .map(|item| item.tier)
            .unwrap_or(1);
        match target_tier {
            1 => {
                row.main_slots += 1;
                row.main_direct += 1;
            }
            2 => {
                row.secondary_slots += 1;
                row.secondary_direct += 1;
            }
            _ => {
                row.tertiary_slots += 1;
                row.tertiary_direct += 1;
            }
        }
    }
}

/// Close the ranking and freeze the access list of one continental season.
pub fn snapshot_and_rebalance(world: &mut WorldState, continent: &str, season_year: u16) {
    if rules_for(continent).is_none() {
        return;
    }
    let mut rows = ranked_countries(world, continent, season_year);
    assign_band_slots(continent, &mut rows);
    apply_performance_spots(world, continent, season_year, &mut rows);
    apply_title_holders(world, continent, season_year, &mut rows);
    world.coefficient_access.retain(|snapshot| {
        !(snapshot.continent == continent && snapshot.season_year == season_year)
    });
    world.coefficient_access.push(AccessSnapshot {
        continent: continent.to_string(),
        season_year,
        nations: rows,
    });
}

pub(crate) fn access_rows_for(world: &WorldState, continent: &str, season_year: u16) -> Vec<AccessNation> {
    access_rows(world, continent, season_year)
}

/// Club sport ranking used to seed preliminary ties, including the country floor.
pub(crate) fn club_sport_milli(world: &WorldState, club: ClubId) -> u32 {
    let Some(item) = world.clubs.get(club.index()) else {
        return 0;
    };
    let Some(nation) = world.nation_slugs.get(item.nation_id.index()) else {
        return 0;
    };
    let Some(continent) = continent_of_country(nation) else {
        return 0;
    };
    let Some(slug) = world.club_slugs.get(club.index()) else {
        return 0;
    };
    let own = club_window_total(world, continent, slug, false);
    let floor = rules_for(continent)
        .map(|rule| rule.club_ranking.country_floor_percent)
        .unwrap_or(0);
    let country = world
        .coefficient_access
        .iter()
        .find(|snapshot| snapshot.continent == continent)
        .and_then(|snapshot| {
            snapshot
                .nations
                .iter()
                .find(|row| row.nation.eq_ignore_ascii_case(nation))
        })
        .map(|row| row.total_milli)
        .unwrap_or(0);
    apply_country_floor(own, country, floor as u8)
}

fn access_rows(world: &WorldState, continent: &str, season_year: u16) -> Vec<AccessNation> {
    let Some(snapshot) = world
        .coefficient_access
        .iter()
        .find(|snapshot| snapshot.continent == continent && snapshot.season_year == season_year)
    else {
        return Vec::new();
    };
    let mut rows = snapshot.nations.clone();
    rows.sort_by_key(|row| row.rank);
    assign_band_slots(continent, &mut rows);
    apply_performance_spots(world, continent, season_year, &mut rows);
    apply_title_holders(world, continent, season_year, &mut rows);
    rows
}

fn nation_access<'a>(rows: &'a [AccessNation], nation: &str) -> Option<&'a AccessNation> {
    rows.iter()
        .find(|row| row.nation.eq_ignore_ascii_case(nation))
}

fn slot_pair(row: &AccessNation, level: u8) -> (usize, usize) {
    match level {
        1 => (row.main_slots, row.main_direct.min(row.main_slots)),
        2 => (row.secondary_slots, row.secondary_direct.min(row.secondary_slots)),
        _ => (row.tertiary_slots, row.tertiary_direct.min(row.tertiary_slots)),
    }
}

fn fill_field(access: &[usize], direct: &[usize], capacity: &[usize], field: usize) -> Vec<usize> {
    let mut taken: Vec<usize> = direct
        .iter()
        .zip(capacity)
        .map(|(slot, cap)| (*slot).min(*cap))
        .collect();
    let mut total: usize = taken.iter().sum();
    if total > field {
        let mut order: Vec<usize> = (0..taken.len()).collect();
        order.reverse();
        while total > field {
            let Some(index) = order.iter().copied().find(|&index| taken[index] > 0) else {
                break;
            };
            taken[index] -= 1;
            total -= 1;
        }
        return taken;
    }
    let mut guard = 0;
    while total < field && guard < field.saturating_mul(4).max(1) {
        guard += 1;
        let Some(index) = (0..taken.len()).find(|&index| {
            taken[index] < access[index].min(capacity[index]) && taken[index] < capacity[index]
        }) else {
            break;
        };
        taken[index] += 1;
        total += 1;
    }
    taken
}

/// Places of each league, following the access list frozen for `edition_year`.
pub fn slots_for_leagues(
    world: &WorldState,
    continent: &str,
    level: u8,
    leagues: &[(usize, &Competition)],
    field: usize,
    excluded: &[ClubId],
    edition_year: u16,
) -> Vec<usize> {
    let rows = access_rows(world, continent, edition_year);
    let mut access = Vec::new();
    let mut direct = Vec::new();
    let mut capacity = Vec::new();
    let mut codes = Vec::new();
    for (nation, league) in leagues {
        let code = world
            .nation_slugs
            .get(*nation)
            .cloned()
            .unwrap_or_default();
        let (total, ready) = nation_access(&rows, &code)
            .map(|row| slot_pair(row, level))
            .unwrap_or((0, 0));
        access.push(total);
        direct.push(ready);
        capacity.push(
            league
                .club_ids
                .iter()
                .filter(|club| !excluded.contains(club))
                .count(),
        );
        codes.push(code);
    }
    let ranking = ranking_order(world, continent, edition_year);
    let mut order: Vec<usize> = (0..leagues.len()).collect();
    order.sort_by_key(|&index| {
        ranking
            .iter()
            .position(|nation| nation.eq_ignore_ascii_case(&codes[index]))
            .unwrap_or(usize::MAX)
    });
    let ranked_capacity: Vec<usize> = order.iter().map(|&index| capacity[index]).collect();
    let ranked = if continent == "NA" && level == 1 {
        north_america_field(&rows, &order, &codes, &ranked_capacity, field)
    } else {
        let ranked_access: Vec<usize> = order.iter().map(|&index| access[index]).collect();
        let ranked_direct: Vec<usize> = order.iter().map(|&index| direct[index]).collect();
        fill_field(&ranked_access, &ranked_direct, &ranked_capacity, field)
    };
    let mut fitted = vec![0; leagues.len()];
    for (rank, &index) in order.iter().enumerate() {
        fitted[index] = ranked[rank];
    }
    fitted
}

fn north_america_field(
    rows: &[AccessNation],
    order: &[usize],
    codes: &[String],
    capacity: &[usize],
    field: usize,
) -> Vec<usize> {
    let mut taken = vec![0usize; order.len()];
    for (rank, &index) in order.iter().enumerate() {
        if sub_region_of(&codes[index]) != "north" {
            continue;
        }
        let slots = nation_access(rows, &codes[index])
            .map(|row| row.main_slots)
            .unwrap_or(0);
        taken[rank] = slots.min(capacity[rank]);
    }
    let allocation = bands().continents.get("NA").map(|item| &item.sub_regions);
    for region in ["north", "central", "caribbean"] {
        let feeder = allocation
            .and_then(|item| item.get(region))
            .map(|item| item.feeder.r16_direct + item.feeder.r1)
            .unwrap_or(0);
        let mut members: Vec<usize> = (0..order.len())
            .filter(|&rank| sub_region_of(&codes[order[rank]]) == region)
            .collect();
        members.sort_by(|&left, &right| {
            let left_row = nation_access(rows, &codes[order[left]]);
            let right_row = nation_access(rows, &codes[order[right]]);
            match (left_row, right_row) {
                (Some(left_row), Some(right_row)) => cmp_country(left_row, right_row),
                _ => left.cmp(&right),
            }
        });
        if members.is_empty() {
            continue;
        }
        let mut left = feeder;
        let mut cursor = 0;
        let mut guard = 0;
        while left > 0 && guard < feeder.saturating_mul(members.len()).max(1) {
            guard += 1;
            let rank = members[cursor % members.len()];
            cursor += 1;
            if taken[rank] < capacity[rank] {
                taken[rank] += 1;
                left -= 1;
            }
        }
    }
    let mut total: usize = taken.iter().sum();
    while total > field {
        let Some(rank) = (0..taken.len()).rev().find(|&rank| taken[rank] > 0) else {
            break;
        };
        taken[rank] -= 1;
        total -= 1;
    }
    taken
}

fn ranking_order(world: &WorldState, continent: &str, edition_year: u16) -> Vec<String> {
    world
        .coefficient_access
        .iter()
        .find(|snapshot| snapshot.continent == continent && snapshot.season_year == edition_year)
        .map(|snapshot| {
            snapshot
                .nations
                .iter()
                .map(|row| row.nation.clone())
                .collect()
        })
        .unwrap_or_default()
}

fn latest_club_season(world: &WorldState) -> u16 {
    world
        .coefficient_history
        .iter()
        .filter(|record| !record.seed && record.played_continental)
        .map(|record| record.season_year)
        .max()
        .unwrap_or(world.season_year.saturating_sub(1))
}

fn club_window_total(world: &WorldState, continent: &str, club_slug: &str, prize: bool) -> u32 {
    let Some(rule) = rules_for(continent) else {
        return 0;
    };
    let window = if prize {
        rule.prize_ranking.window_years
    } else {
        rule.club_ranking.window_years
    };
    let weights = if prize {
        vec![1000; usize::from(window)]
    } else {
        rule.club_ranking.season_weights_milli.clone()
    };
    let latest = latest_club_season(world);
    let mut coeffs = Vec::new();
    for age in 0..window {
        let year = latest.saturating_sub(age);
        let points = world
            .coefficient_history
            .iter()
            .find(|record| record.season_year == year && record.club_slug == club_slug && !record.seed)
            .map(|record| {
                if prize {
                    record.prize_points_milli
                } else {
                    record.club_points_milli
                }
            })
            .unwrap_or(0);
        coeffs.push(points);
    }
    weighted_window_total_milli(&coeffs, &weights)
}

fn club_views(
    world: &WorldState,
    continent: &str,
    country_totals: &HashMap<String, u32>,
    prize: bool,
) -> Vec<ClubCoefficientView> {
    let floor = if prize {
        0
    } else {
        rules_for(continent)
            .map(|rule| rule.club_ranking.country_floor_percent)
            .unwrap_or(0)
    };
    let mut rows: Vec<(u32, ClubCoefficientView)> = Vec::new();
    for (index, club) in world.clubs.iter().enumerate() {
        let Some(nation) = world.nation_slugs.get(club.nation_id.index()) else {
            continue;
        };
        if continent_of_country(nation) != Some(continent) {
            continue;
        }
        let Some(slug) = world.club_slugs.get(index) else {
            continue;
        };
        let own = club_window_total(world, continent, slug, prize);
        let country = country_totals.get(nation).copied().unwrap_or(0);
        let total = apply_country_floor(own, country, floor as u8);
        rows.push((
            total,
            ClubCoefficientView {
                rank: 0,
                club_id: slug.clone(),
                club_name: club.name.clone(),
                nation: nation.clone(),
                coefficient: f64::from(total) / 1000.0,
                coefficient_milli: total,
            },
        ));
    }
    rows.sort_by(|left, right| {
        right
            .0
            .cmp(&left.0)
            .then(left.1.club_id.cmp(&right.1.club_id))
    });
    rows.into_iter()
        .enumerate()
        .map(|(index, (_, mut row))| {
            row.rank = index + 1;
            row
        })
        .collect()
}

fn competition_label(continent: &str, tier: u8) -> String {
    let Some(rules) = rules_for(continent) else {
        return String::new();
    };
    let labels: Vec<String> = rules
        .competitions
        .iter()
        .filter(|competition| competition.tier == tier && !competition.label.is_empty())
        .map(|competition| {
            competition
                .label
                .split(" (nível")
                .next()
                .unwrap_or(competition.label.as_str())
                .to_string()
        })
        .collect();
    if labels.len() > 1 {
        "Copas sub-regionais".into()
    } else {
        labels.into_iter().next().unwrap_or_default()
    }
}

fn continent_view(world: &WorldState, continent: &str) -> ContinentRankingView {
    let season = world
        .coefficient_access
        .iter()
        .filter(|snapshot| snapshot.continent == continent)
        .map(|snapshot| snapshot.season_year)
        .max()
        .unwrap_or(world.season_year);
    let rows = access_rows(world, continent, season);
    if rows.is_empty() {
        return ContinentRankingView {
            continent: continent.to_string(),
            nations: Vec::new(),
            clubs: Vec::new(),
            prize_clubs: Vec::new(),
            main_competition_name: competition_label(continent, 1),
            secondary_competition_name: competition_label(continent, 2),
            tertiary_competition_name: competition_label(continent, 3),
        };
    }
    let nations: Vec<_> = rows
        .iter()
        .map(|row| NationCoefficientView {
            rank: row.rank,
            nation: row.nation.clone(),
            nation_name: row.nation.clone(),
            coefficient: f64::from(row.total_milli) / 1000.0,
            coefficient_milli: row.total_milli,
            main_slots: row.main_slots,
            secondary_slots: row.secondary_slots,
            tertiary_slots: row.tertiary_slots,
        })
        .collect();
    let country_totals: HashMap<_, _> = rows
        .iter()
        .map(|row| (row.nation.clone(), row.total_milli))
        .collect();
    let prize_enabled = rules_for(continent)
        .map(|rule| rule.prize_ranking.enabled)
        .unwrap_or(false);
    ContinentRankingView {
        continent: continent.to_string(),
        clubs: club_views(world, continent, &country_totals, false),
        prize_clubs: if prize_enabled {
            club_views(world, continent, &country_totals, true)
        } else {
            Vec::new()
        },
        nations,
        main_competition_name: competition_label(continent, 1),
        secondary_competition_name: competition_label(continent, 2),
        tertiary_competition_name: competition_label(continent, 3),
    }
}

pub fn query_coefficient_ranking(world: &WorldState) -> CoefficientRankingView {
    let continents: Vec<_> = CONTINENTS
        .into_iter()
        .filter(|continent| continent_in_world(world, continent))
        .map(|continent| continent_view(world, continent))
        .collect();
    let south = continents.iter().find(|item| item.continent == "SA");
    CoefficientRankingView {
        nations: south
            .map(|view| view.nations.clone())
            .unwrap_or_default(),
        clubs: south.map(|view| view.clubs.clone()).unwrap_or_default(),
        continents,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::campaign::{start_campaign, StartCampaignRequest};

    #[test]
    fn truncation_windows_and_rollovers_follow_the_reference() {
        assert_eq!(compute_country_season_coeff_milli(258_125, 9, true), 28_680);
        assert_eq!(compute_country_season_coeff_milli(176_750, 8, true), 22_093);
        assert_eq!(compute_country_season_coeff_milli(42_000, 4, false), 42_000);
        assert_eq!(
            weighted_window_total_milli(&[6_000, 3_000], &[5_000, 4_000]),
            42_000
        );
        assert_eq!(
            weighted_window_total_milli(&[10_000, 10_000], &[1_000, 900]),
            19_000
        );
        assert_eq!(apply_country_floor(10_000, 100_000, 20), 20_000);
        assert_eq!(
            access_list_window_years(2027, 5, 1),
            vec![2025, 2024, 2023, 2022, 2021]
        );
        assert_eq!(rollover_mmdd("SA"), "01-05");
        assert_eq!(rollover_mmdd("OC"), "01-10");
        assert_eq!(rollover_mmdd("NA"), "06-16");
        assert_eq!(rollover_mmdd("EU"), "06-20");
        assert_eq!(rollover_mmdd("AS"), "06-25");
        assert_eq!(rollover_mmdd("AF"), "06-28");
        assert_eq!(continent_of_country("GUY"), Some("SA"));
        assert_eq!(continent_of_country("SUR"), Some("SA"));
        assert_eq!(continent_of_country("AUS"), Some("OC"));
        assert_eq!(continent_of_country("KAZ"), Some("AS"));
        assert_eq!(zone_of("KAZ"), "west");
        assert_eq!(sub_region_of("USA"), "north");
        assert_eq!(sub_region_of("CRC"), "central");
    }

    fn south_america() -> WorldState {
        let nations = [
            "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
        ];
        start_campaign(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            generate_nation_codes: nations.iter().map(|code| (*code).to_string()).collect(),
            playable_nation_slugs: vec!["BRA".into()],
            continental_codes: vec!["SA".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap()
    }

    #[test]
    fn south_america_seed_ranking_puts_brazil_ahead_of_argentina() {
        let world = south_america();
        let ranking = query_coefficient_ranking(&world);
        let order: Vec<_> = ranking
            .nations
            .iter()
            .map(|row| row.nation.as_str())
            .collect();
        assert_eq!(&order[..4], &["BRA", "ARG", "ECU", "COL"]);
        assert!(ranking.nations[0].coefficient_milli > ranking.nations[1].coefficient_milli);
        let brazil = ranking
            .nations
            .iter()
            .find(|row| row.nation == "BRA")
            .expect("brazil");
        let guyana = ranking
            .nations
            .iter()
            .find(|row| row.nation == "GUY")
            .expect("guyana");
        assert_eq!(brazil.main_slots, 6);
        assert_eq!(brazil.secondary_slots, 6);
        assert_eq!(guyana.main_slots, 1);
        assert_eq!(guyana.secondary_slots, 2);
        let main: usize = ranking.nations.iter().map(|row| row.main_slots).sum();
        let secondary: usize = ranking.nations.iter().map(|row| row.secondary_slots).sum();
        assert_eq!(main, 36);
        assert_eq!(secondary, 40);
        assert_eq!(
            ranking
                .continents
                .iter()
                .find(|item| item.continent == "SA")
                .map(|item| item.main_competition_name.as_str()),
            Some("Copa Continental da América do Sul")
        );
        assert!(access_list_ready(&world, "SA", 2026));
    }

    #[test]
    fn access_list_changes_only_on_the_continental_rollover() {
        let mut world = south_america();
        let before = world
            .coefficient_access
            .iter()
            .find(|snapshot| snapshot.continent == "SA" && snapshot.season_year == 2026)
            .map(|snapshot| snapshot.nations[0].total_milli);
        crate::day::advance_days(&mut world, 3);
        assert!(!access_list_ready(&world, "SA", 2027));
        let still = world
            .coefficient_access
            .iter()
            .find(|snapshot| snapshot.continent == "SA" && snapshot.season_year == 2026)
            .map(|snapshot| snapshot.nations[0].total_milli);
        assert_eq!(before, still);
        while crate::calendar::calendar_date(world.season_year, world.day_index).as_str() < "2026-01-05"
        {
            crate::day::advance_days(&mut world, 1);
        }
        assert!(world
            .coefficient_rollovers
            .iter()
            .any(|(continent, year)| continent == "SA" && *year == 2026));
    }

    #[test]
    fn finished_season_records_continental_results_before_the_next_edition_replaces_them() {
        let mut world = south_america();
        crate::day::advance_days(&mut world, 400);
        assert!(world
            .coefficient_recorded
            .iter()
            .any(|(year, slug)| *year == 2026 && slug == "sa_continental_cup"));
        snapshot_and_rebalance(&mut world, "SA", 2028);
        let ranking = query_coefficient_ranking(&world);
        let brazil = ranking
            .nations
            .iter()
            .position(|row| row.nation == "BRA")
            .unwrap();
        let guyana = ranking
            .nations
            .iter()
            .position(|row| row.nation == "GUY")
            .unwrap();
        assert!(
            brazil < guyana,
            "Brazil stays ahead of Guyana: {:?}",
            ranking.nations
        );
    }

    #[test]
    fn europe_keeps_country_sport_and_prize_rankings_apart() {
        let nations = ["ENG", "ESP", "GER", "ITA", "FRA", "POR", "NED", "BEL"];
        let world = start_campaign(StartCampaignRequest {
            seed: 11,
            season_year: 2026,
            generate_nation_codes: nations.iter().map(|code| (*code).to_string()).collect(),
            playable_nation_slugs: vec!["ENG".into()],
            continental_codes: vec!["EU".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let ranking = query_coefficient_ranking(&world);
        let europe = ranking
            .continents
            .iter()
            .find(|item| item.continent == "EU")
            .expect("europe");
        assert_eq!(europe.nations[0].nation, "ENG");
        assert!(!europe.clubs.is_empty());
        assert_eq!(europe.prize_clubs.len(), europe.clubs.len());
        assert!(europe
            .clubs
            .iter()
            .all(|club| club.coefficient_milli >= europe.nations.iter().find(|nation| nation.nation == club.nation).map(|nation| nation.coefficient_milli / 5).unwrap_or(0)));
    }
}
