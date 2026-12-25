//! Build a campaign universe inside the Rust process.
//!
//! National pyramids come from the shipped catalog (clubs, competitions, crests).
//! Athletes are generated here from the campaign seed, so the desktop never
//! serializes a squad across the bridge. Authored user packs are folded on top.

use crate::pack::{overlay_pack_json, PackError};
use crate::tactics::tactics_from_strategy;
use crate::world::{
    Athlete, Club, ClubBranding, Competition, CupDrawRules, StandingRow, WorldState,
};
use serde::Deserialize;
use stadion_core::{IdInterner, Rng};
use std::collections::HashMap;
use std::sync::OnceLock;

const STRATEGIES: [&str; 4] = ["balanced", "attacking", "defensive", "counter"];

#[derive(Debug, Deserialize)]
struct CatalogFile {
    nations: Vec<CatalogNation>,
}

#[derive(Debug, Deserialize)]
struct CatalogNation {
    code: String,
    name: String,
    #[serde(rename = "packId")]
    pack_id: String,
    culture: String,
    clubs: Vec<CatalogClub>,
    competitions: Vec<CatalogCompetition>,
}

#[derive(Debug, Deserialize)]
struct CatalogClub {
    id: String,
    name: String,
    reputation: u16,
    balance: i64,
    primary: String,
    secondary: String,
    accent: String,
    #[serde(default)]
    crest: String,
    #[serde(default, rename = "crestSrc")]
    crest_src: String,
    #[serde(default, rename = "regionId")]
    region_id: String,
}

fn default_start_month() -> u8 {
    1
}

fn default_end_month() -> u8 {
    12
}

#[derive(Debug, Deserialize)]
struct CatalogCompetition {
    id: String,
    name: String,
    format: String,
    legs: u8,
    tier: u8,
    #[serde(rename = "teamIds")]
    team_ids: Vec<String>,
    #[serde(default)]
    phases: Vec<CatalogPhase>,
    #[serde(default, rename = "promotionSlots")]
    promotion_slots: u8,
    #[serde(default, rename = "relegationSlots")]
    relegation_slots: u8,
    #[serde(default, rename = "pyramidId")]
    pyramid_id: String,
    #[serde(default = "default_start_month", rename = "startMonth")]
    start_month: u8,
    #[serde(default = "default_end_month", rename = "endMonth")]
    end_month: u8,
    #[serde(default, rename = "preferredWeekday")]
    preferred_weekday: Option<crate::pack::WeekdayJson>,
    #[serde(default, rename = "weekdaySpread")]
    weekday_spread: Option<u8>,
    #[serde(default, rename = "maxMatchesPerWeek")]
    max_matches_per_week: Option<u16>,
    #[serde(default, rename = "cupDraw")]
    cup_draw: Option<CatalogCupDraw>,
    #[serde(default, rename = "roundLegs")]
    round_legs: Vec<u8>,
    #[serde(default, rename = "startDay")]
    start_day: u8,
    #[serde(default, rename = "startWeekday")]
    start_weekday: Option<u8>,
    #[serde(default, rename = "startAfter")]
    start_after: Option<String>,
    #[serde(default, rename = "startOffsetDays")]
    start_offset_days: u8,
    #[serde(default, rename = "endWeekLast")]
    end_week_last: bool,
    #[serde(default, rename = "endWeekday")]
    end_weekday: Option<u8>,
    #[serde(default, rename = "endOffsetDays")]
    end_offset_days: i16,
    #[serde(default, rename = "roundMonths")]
    round_months: Vec<u8>,
    #[serde(default, rename = "mondayMatches")]
    monday_matches: u8,
    #[serde(default, rename = "sundayLeadMin")]
    sunday_lead_min: u8,
    #[serde(default, rename = "sundayLeadMax")]
    sunday_lead_max: u8,
    #[serde(default, rename = "fridayOverflowMax")]
    friday_overflow_max: u8,
    #[serde(default, rename = "lastRoundSameDay")]
    last_round_same_day: bool,
    #[serde(default, rename = "definitionDate")]
    definition_date: Option<String>,
}

#[derive(Debug, Default, Deserialize)]
struct CatalogCupDraw {
    #[serde(default)]
    shuffle: Option<bool>,
    #[serde(default, rename = "avoidSameRegionUntilTeams")]
    avoid_same_region_until_teams: Option<u16>,
    #[serde(default, rename = "avoidSameDivisionUntilTeams")]
    avoid_same_division_until_teams: Option<u16>,
    #[serde(default, rename = "oppositeDivisions")]
    opposite_divisions: Option<bool>,
    #[serde(default, rename = "penaltiesOnDraw")]
    penalties_on_draw: Option<bool>,
    #[serde(default, rename = "drawDelayDays")]
    draw_delay_days: Option<u8>,
}

#[derive(Debug, Deserialize)]
struct CatalogPhase {
    name: String,
    order: u16,
    format: String,
    #[serde(rename = "groupCount")]
    group_count: u8,
    #[serde(rename = "teamsPerGroup")]
    teams_per_group: u8,
    #[serde(rename = "advancePerGroup")]
    advance_per_group: u8,
    #[serde(rename = "bestRunnersUp")]
    best_runners_up: u8,
    #[serde(rename = "knockoutRounds")]
    knockout_rounds: u8,
    #[serde(rename = "twoLegged")]
    two_legged: bool,
    #[serde(default, rename = "roundLegs")]
    round_legs: Vec<u8>,
    #[serde(rename = "teamsQualify")]
    teams_qualify: u16,
}

#[derive(Debug, Deserialize)]
struct NamePool {
    first: Vec<String>,
    last: Vec<String>,
}

#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NationClubPreview {
    pub id: String,
    pub name: String,
    pub nation_code: String,
    pub nation_name: String,
    pub reputation: u16,
    #[serde(skip_serializing_if = "String::is_empty")]
    pub crest_src: String,
}

#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NationCompetitionPreview {
    pub id: String,
    pub name: String,
    pub format: String,
    pub tier: u8,
    pub team_ids: Vec<String>,
    pub nation_code: String,
}

/// Codes of every nation in the built-in catalog, in catalog order.
pub fn catalog_nation_codes() -> Vec<String> {
    catalog()
        .nations
        .iter()
        .map(|nation| nation.code.clone())
        .collect()
}

/// Code of every catalog nation and whether its top division crosses the year.
pub(crate) fn catalog_season_cycles() -> Vec<(String, bool)> {
    catalog()
        .nations
        .iter()
        .map(|nation| {
            let top = nation.competitions.iter().find(|competition| {
                competition.tier == 1
                    && competition.format != "super_cup"
                    && crate::world::format_is_league(&competition.format)
                    && !crate::depth::is_regional_pyramid(&competition.pyramid_id)
            });
            (
                nation.code.clone(),
                top.is_some_and(|competition| competition.end_month < competition.start_month),
            )
        })
        .collect()
}

/// Nation code of a catalog club, used to give the managed club's nation full depth.
pub fn nation_code_for_club(club_slug: &str) -> Option<String> {
    catalog().nations.iter().find_map(|nation| {
        nation
            .clubs
            .iter()
            .any(|club| club.id == club_slug)
            .then(|| nation.code.clone())
    })
}

/// Clubs and domestic competitions for the lobby picker. No athletes.
#[derive(Clone, Debug, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct NationLobbyCatalog {
    pub clubs: Vec<NationClubPreview>,
    pub competitions: Vec<NationCompetitionPreview>,
}

fn catalog() -> &'static CatalogFile {
    static CATALOG: OnceLock<CatalogFile> = OnceLock::new();
    CATALOG.get_or_init(|| {
        serde_json::from_str(include_str!("../data/nations.json")).expect("nation catalog")
    })
}

fn names() -> &'static HashMap<String, NamePool> {
    static NAMES: OnceLock<HashMap<String, NamePool>> = OnceLock::new();
    NAMES.get_or_init(|| {
        serde_json::from_str(include_str!("../data/names.json")).expect("name pools")
    })
}

/// FNV-1a over the decimal/text parts, matching `hashSeed` in the TS builders.
fn hash_seed(parts: &[&str]) -> u32 {
    let mut hash: u32 = 2_166_136_261;
    for part in parts {
        for ch in part.chars() {
            hash ^= u32::from(ch);
            hash = hash.wrapping_mul(16_777_619);
        }
    }
    hash
}

fn js_round(value: f64) -> i32 {
    (value + 0.5).floor() as i32
}

/// Build a youth who replaces a retired athlete, using the same ability scale as new squads.
pub(crate) fn youth_replacement(athlete: &mut Athlete, reputation: u16, rng: &mut Rng) {
    let current = {
        let mean = js_round(42.0 + (f64::from(reputation) / 9500.0) * 120.0);
        let jitter = js_round((rng.next_f64() - 0.5) * 24.0);
        (mean + jitter).clamp(38, 180)
    };
    let potential_wide = (current + js_round(rng.next_f64() * 24.0)).min(200);
    let ability = crate::pack::rating_from_wide_ca(current);
    let potential = crate::pack::rating_from_wide_ca(potential_wide).max(ability);
    let age = 17 + (rng.next_f64() * 2.0).floor() as u16;
    let pools = names();
    let pool = pools.get("english").expect("english name pool");
    athlete.name = format!("{} {}", pick(&pool.first, rng), pick(&pool.last, rng));
    athlete.age_days = age.saturating_mul(365);
    athlete.fatigue = 0;
    athlete.ability = ability;
    athlete.potential = potential;
    let mean_attr = i32::from(ability);
    let mut attr = || {
        let jitter = js_round((rng.next_f64() - 0.5) * 4.0);
        (mean_attr + jitter).clamp(1, 20) as u8
    };
    athlete.finishing = attr();
    athlete.shooting = attr();
    athlete.passing = attr();
    athlete.tackling = attr();
    athlete.positioning = attr();
    athlete.pace = attr();
    athlete.stamina = attr();
    athlete.wage = u32::from(ability) * 100;
}

fn pick<'a>(items: &'a [String], rng: &mut Rng) -> &'a str {
    if items.is_empty() {
        return "";
    }
    let index = (rng.next_f64() * items.len() as f64).floor() as usize;
    items[index.min(items.len() - 1)].as_str()
}

/// Club and division index for the lobby. No athletes — the list is the structural catalog.
pub fn list_nation_clubs(codes: &[String]) -> NationLobbyCatalog {
    let cat = catalog();
    let mut clubs = Vec::new();
    let mut competitions = Vec::new();
    for code in codes {
        let key = code.trim();
        let Some(nation) = cat
            .nations
            .iter()
            .find(|nation| nation.code.eq_ignore_ascii_case(key))
        else {
            continue;
        };
        for club in &nation.clubs {
            clubs.push(NationClubPreview {
                id: club.id.clone(),
                name: club.name.clone(),
                nation_code: nation.code.clone(),
                nation_name: nation.name.clone(),
                reputation: club.reputation,
                crest_src: club.crest_src.clone(),
            });
        }
        for comp in &nation.competitions {
            competitions.push(NationCompetitionPreview {
                id: comp.id.clone(),
                name: comp.name.clone(),
                format: comp.format.clone(),
                tier: comp.tier,
                team_ids: comp.team_ids.clone(),
                nation_code: nation.code.clone(),
            });
        }
    }
    NationLobbyCatalog {
        clubs,
        competitions,
    }
}

/// Materialize the given nation codes into a dense world. Scheduling is separate.
pub fn build_nations(
    seed: u32,
    season_year: u16,
    codes: &[String],
) -> Result<WorldState, PackError> {
    build_nations_with_depth(seed, season_year, codes, &[])
}

/// Materialize nations, giving playable nations their full pyramid and the
/// remaining loaded nations only the top division, national cups, and smaller squads.
/// An empty playable list keeps every nation at full depth.
pub fn build_nations_with_depth(
    seed: u32,
    season_year: u16,
    codes: &[String],
    playable: &[String],
) -> Result<WorldState, PackError> {
    let mut world = WorldState::empty(seed, season_year);
    let mut nations = IdInterner::new();
    let mut clubs = IdInterner::new();
    let mut athletes = IdInterner::new();
    let mut comps = IdInterner::new();
    let mut seen = std::collections::HashSet::new();

    for code in codes {
        let key = code.trim().to_uppercase();
        if key.is_empty() || !seen.insert(key.clone()) {
            continue;
        }
        let Some(nation) = catalog()
            .nations
            .iter()
            .find(|nation| nation.code.eq_ignore_ascii_case(&key))
        else {
            continue;
        };
        let full_depth = playable.is_empty()
            || playable
                .iter()
                .any(|slug| slug.trim().eq_ignore_ascii_case(&nation.code));
        add_nation(
            &mut world,
            nation,
            seed,
            full_depth,
            &mut nations,
            &mut clubs,
            &mut athletes,
            &mut comps,
        )?;
    }

    world.nation_slugs = nations.slugs().to_vec();
    world.club_slugs = clubs.slugs().to_vec();
    world.athlete_slugs = athletes.slugs().to_vec();
    world.competition_slugs = comps.slugs().to_vec();

    if world.clubs.is_empty() {
        return Err(PackError::NoTeams);
    }
    if world.competitions.is_empty() {
        return Err(PackError::NoCompetitions);
    }
    Ok(world)
}

/// Restore the full pyramid of nations that are becoming playable.
pub fn append_full_depth(world: &mut WorldState, codes: &[String]) {
    let Ok(full) = build_nations(world.seed, world.season_year, codes) else {
        return;
    };

    let mut club_map: HashMap<usize, stadion_core::ClubId> = HashMap::new();
    for (index, club) in full.clubs.iter().enumerate() {
        let Some(slug) = full.club_slugs.get(index) else {
            continue;
        };
        if let Some(existing) = world.club_slugs.iter().position(|item| item == slug) {
            club_map.insert(
                index,
                world
                    .clubs
                    .get(existing)
                    .map(|club| club.id)
                    .unwrap_or(stadion_core::ClubId::from_raw(existing as u32)),
            );
            continue;
        }
        let id = stadion_core::ClubId::from_raw(world.clubs.len() as u32);
        let nation_slug = full
            .nation_slugs
            .get(club.nation_id.index())
            .cloned()
            .unwrap_or_default();
        let nation_id = match world
            .nation_slugs
            .iter()
            .position(|item| item.eq_ignore_ascii_case(&nation_slug))
        {
            Some(position) => stadion_core::NationId::from_raw(position as u32),
            None => continue,
        };
        let mut copy = club.clone();
        copy.id = id;
        copy.nation_id = nation_id;
        world.clubs.push(copy);
        world.club_slugs.push(slug.clone());
        club_map.insert(index, id);
    }

    for (index, athlete) in full.athletes.iter().enumerate() {
        let Some(slug) = full.athlete_slugs.get(index) else {
            continue;
        };
        if world.athlete_slugs.iter().any(|item| item == slug) {
            continue;
        }
        let Some(&club_id) = club_map.get(&athlete.club_id.index()) else {
            continue;
        };
        let mut copy = athlete.clone();
        copy.id = stadion_core::AthleteId::from_raw(world.athletes.len() as u32);
        copy.club_id = club_id;
        world.athletes.push(copy);
        world.athlete_slugs.push(slug.clone());
    }

    for (index, comp) in full.competitions.iter().enumerate() {
        let Some(slug) = full.competition_slugs.get(index) else {
            continue;
        };
        let club_ids: Vec<_> = comp
            .club_ids
            .iter()
            .filter_map(|club| club_map.get(&club.index()).copied())
            .collect();
        if club_ids.len() < 2 {
            continue;
        }
        if let Some(existing) = world.competition_slugs.iter().position(|item| item == slug) {
            if let Some(row) = world
                .competitions
                .iter_mut()
                .find(|competition| competition.id.raw() as usize == existing)
            {
                if row.club_ids.len() < club_ids.len() {
                    row.club_ids = club_ids;
                }
            }
            continue;
        }
        let nation_slug = comp
            .nation_id
            .and_then(|id| full.nation_slugs.get(id.index()))
            .cloned()
            .unwrap_or_default();
        let nation_id = world
            .nation_slugs
            .iter()
            .position(|item| item.eq_ignore_ascii_case(&nation_slug))
            .map(|position| stadion_core::NationId::from_raw(position as u32));
        let id = stadion_core::CompetitionId::from_raw(world.competitions.len() as u32);
        let mut copy = comp.clone();
        copy.id = id;
        copy.nation_id = nation_id;
        copy.club_ids = club_ids.clone();
        world.competitions.push(copy);
        world.competition_slugs.push(slug.clone());
        if crate::world::format_is_league(&comp.format) {
            world.standings.push((
                id,
                club_ids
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
                    .collect(),
            ));
        }
    }
}

#[allow(clippy::too_many_arguments)]
fn add_nation(
    world: &mut WorldState,
    nation: &CatalogNation,
    seed: u32,
    full_depth: bool,
    nations: &mut IdInterner,
    clubs: &mut IdInterner,
    athletes: &mut IdInterner,
    comps: &mut IdInterner,
) -> Result<(), PackError> {
    let nation_id = nations.intern_nation(&nation.code)?;
    let seed_text = seed.to_string();
    let strategy_seed = hash_seed(&[&nation.pack_id, &seed_text]) ^ 0x51a7;
    let mut strategy_rng = Rng::new(strategy_seed);
    let athlete_seed = hash_seed(&[&nation.pack_id, &seed_text, "ath"]) ^ 0xa7e1;
    let mut athlete_rng = Rng::new(athlete_seed);

    let included_competitions: Vec<&CatalogCompetition> = nation
        .competitions
        .iter()
        .filter(|comp| {
            full_depth
                || crate::depth::view_only_catalog_competition(
                    &comp.format,
                    comp.tier,
                    &comp.pyramid_id,
                )
        })
        .collect();
    let included_clubs: std::collections::HashSet<&str> = included_competitions
        .iter()
        .flat_map(|comp| comp.team_ids.iter().map(String::as_str))
        .collect();

    let mut club_ids = Vec::with_capacity(nation.clubs.len());
    for club in &nation.clubs {
        if !full_depth && !included_clubs.contains(club.id.as_str()) {
            continue;
        }
        let strategy =
            STRATEGIES[(strategy_rng.next_f64() * STRATEGIES.len() as f64).floor() as usize];
        let id = clubs.intern_club(&club.id)?;
        club_ids.push((club.id.clone(), id));
        world.clubs.push(Club {
            id,
            nation_id,
            reputation: club.reputation,
            balance: club.balance,
            name: club.name.clone(),
            strategy_id: strategy.into(),
            tactics: tactics_from_strategy(strategy),
            preferred_lineup: Vec::new(),
            preferred_bench: Vec::new(),
            has_custom_lineup: false,
            has_custom_bench: false,
            branding: Some(ClubBranding {
                primary: club.primary.clone(),
                secondary: club.secondary.clone(),
                accent: club.accent.clone(),
                crest_markup: if club.crest_src.is_empty() {
                    club.crest.clone()
                } else {
                    String::new()
                },
                crest_src: club.crest_src.clone(),
                home_kit_markup: String::new(),
                away_kit_markup: String::new(),
            }),
            region_id: club.region_id.clone(),
        });
        generate_squad(
            world,
            athletes,
            id,
            &club.id,
            club.reputation,
            &nation.culture,
            &mut athlete_rng,
            if full_depth { None } else { Some(11) },
        );
    }

    for comp in included_competitions {
        let id = comps.intern_competition(&comp.id)?;
        let team_ids: Vec<_> = comp
            .team_ids
            .iter()
            .filter_map(|slug| club_ids.iter().find(|(s, _)| s == slug).map(|(_, id)| *id))
            .collect();
        if team_ids.len() < 2 {
            continue;
        }
        let round_robin = crate::world::format_is_league(&comp.format);
        world.competitions.push(Competition {
            id,
            nation_id: Some(nation_id),
            tier: comp.tier,
            legs: if comp.legs == 0 { 2 } else { comp.legs },
            club_ids: team_ids.clone(),
            name: comp.name.clone(),
            format: comp.format.clone(),
            phases: comp
                .phases
                .iter()
                .map(|phase| crate::world::CompetitionPhase {
                    name: phase.name.clone(),
                    order: phase.order,
                    format: phase.format.clone(),
                    group_count: phase.group_count,
                    teams_per_group: phase.teams_per_group,
                    advance_per_group: phase.advance_per_group,
                    best_runners_up: phase.best_runners_up,
                    knockout_rounds: phase.knockout_rounds,
                    two_legged: phase.two_legged,
                    round_legs: if phase.round_legs.is_empty() {
                        Vec::new()
                    } else {
                        phase.round_legs.clone()
                    },
                    teams_qualify: phase.teams_qualify,
                })
                .collect(),
            parent_slug: String::new(),
            promotion_slots: comp.promotion_slots,
            relegation_slots: comp.relegation_slots,
            pyramid_id: comp.pyramid_id.clone(),
            start_month: if comp.start_month == 0 {
                1
            } else {
                comp.start_month
            },
            end_month: if comp.end_month == 0 {
                12
            } else {
                comp.end_month
            },
            preferred_weekday: comp
                .preferred_weekday
                .as_ref()
                .and_then(crate::pack::parse_weekday)
                .unwrap_or_else(|| crate::world::default_calendar_rules(&comp.format).0),
            weekday_spread: comp
                .weekday_spread
                .unwrap_or_else(|| crate::world::default_calendar_rules(&comp.format).1)
                .clamp(0, 3),
            max_matches_per_week: comp
                .max_matches_per_week
                .unwrap_or_else(|| crate::world::default_calendar_rules(&comp.format).2)
                .max(1),
            cup_draw: catalog_cup_draw(comp.cup_draw.as_ref()),
            round_legs: if !comp.round_legs.is_empty() {
                comp.round_legs.clone()
            } else {
                comp.phases
                    .iter()
                    .flat_map(|phase| phase.round_legs.iter().copied())
                    .collect()
            },
            start_day: comp.start_day,
            start_weekday: comp.start_weekday.unwrap_or(255),
            start_after: comp.start_after.clone().unwrap_or_default(),
            start_offset_days: comp.start_offset_days,
            end_week_last: comp.end_week_last,
            end_weekday: comp.end_weekday.unwrap_or(255),
            end_offset_days: comp.end_offset_days,
            round_months: comp.round_months.clone(),
            monday_matches: comp.monday_matches.min(3),
            sunday_lead_min: comp.sunday_lead_min.min(3),
            sunday_lead_max: comp.sunday_lead_max.max(comp.sunday_lead_min).min(3),
            friday_overflow_max: comp.friday_overflow_max.min(3),
            last_round_same_day: comp.last_round_same_day,
        });
        if let Some(date) = comp.definition_date.as_deref() {
            let valid = date
                .split_once('-')
                .and_then(|(month, day)| Some((month.parse::<u8>().ok()?, day.parse::<u8>().ok()?)))
                .is_some_and(|(month, day)| (1..=12).contains(&month) && (1..=31).contains(&day));
            if valid {
                world
                    .definition_dates
                    .retain(|(known, _)| known != &comp.id);
                world
                    .definition_dates
                    .push((comp.id.clone(), date.to_string()));
            }
        }
        if round_robin {
            world.standings.push((
                id,
                team_ids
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
                    .collect(),
            ));
        }
    }
    Ok(())
}

fn catalog_cup_draw(draw: Option<&CatalogCupDraw>) -> CupDrawRules {
    let mut rules = CupDrawRules::default();
    let Some(draw) = draw else {
        return rules;
    };
    if let Some(shuffle) = draw.shuffle {
        rules.shuffle = shuffle;
    }
    if let Some(until) = draw.avoid_same_region_until_teams {
        rules.avoid_same_region_until_teams = until;
    }
    if let Some(until) = draw.avoid_same_division_until_teams {
        rules.avoid_same_division_until_teams = until;
    }
    if let Some(opposite) = draw.opposite_divisions {
        rules.opposite_divisions = opposite;
    }
    if let Some(pens) = draw.penalties_on_draw {
        rules.penalties_on_draw = pens;
    }
    if let Some(days) = draw.draw_delay_days {
        rules.draw_delay_days = days;
    }
    rules
}

#[allow(clippy::too_many_arguments)]
fn generate_squad(
    world: &mut WorldState,
    athletes: &mut IdInterner,
    club_id: stadion_core::ClubId,
    club_slug: &str,
    reputation: u16,
    culture: &str,
    rng: &mut Rng,
    squad_limit: Option<u32>,
) {
    let pools = names();
    let pool = pools
        .get(culture)
        .or_else(|| pools.get("english"))
        .expect("english name pool");
    let generated = 18 + (rng.next_f64() * 5.0).floor() as u32;
    let squad = squad_limit
        .map(|limit| generated.min(limit))
        .unwrap_or(generated);
    for index in 0..squad {
        let current = {
            let mean = js_round(42.0 + (f64::from(reputation) / 9500.0) * 120.0);
            let jitter = js_round((rng.next_f64() - 0.5) * 24.0);
            (mean + jitter).clamp(38, 180)
        };
        let potential_wide = (current + js_round(rng.next_f64() * 24.0)).min(200);
        let age = 17 + (rng.next_f64() * 18.0).floor() as u16;
        let _month = 1 + (rng.next_f64() * 12.0).floor() as u32;
        let _day = 1 + (rng.next_f64() * 28.0).floor() as u32;
        let ability = crate::pack::rating_from_wide_ca(current);
        let potential = crate::pack::rating_from_wide_ca(potential_wide).max(ability);
        let mean_attr = i32::from(ability);
        let name = format!("{} {}", pick(&pool.first, rng), pick(&pool.last, rng));
        let _contract = (rng.next_f64() * 4.0).floor() as u32;
        let attr = |rng: &mut Rng| {
            let jitter = js_round((rng.next_f64() - 0.5) * 4.0);
            (mean_attr + jitter).clamp(1, 20) as u8
        };
        let finishing = attr(rng);
        let shooting = attr(rng);
        let passing = attr(rng);
        let tackling = attr(rng);
        let positioning = attr(rng);
        let pace = attr(rng);
        let stamina = attr(rng);
        let slug = format!("{club_slug}_p{}", index + 1);
        let id = match athletes.intern_athlete(&slug) {
            Ok(id) => id,
            Err(_) => continue,
        };
        world.athletes.push(Athlete {
            id,
            club_id,
            name,
            age_days: age.saturating_mul(365),
            fatigue: 0,
            ability,
            potential,
            finishing,
            shooting,
            passing,
            tackling,
            positioning,
            pace,
            stamina,
            wage: u32::from(ability) * 100,
        });
    }
}

/// Parse authored packs and fold them onto `world`.
pub fn overlay_user_packs(
    world: &mut WorldState,
    packs: Vec<serde_json::Value>,
) -> Result<(), PackError> {
    for value in packs {
        if value.is_null() {
            continue;
        }
        let pack = serde_json::from_value(value)?;
        overlay_pack_json(world, pack)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::build_nations;
    use crate::WorldState;

    fn competition<'a>(world: &'a WorldState, slug: &str) -> &'a crate::world::Competition {
        let raw = world
            .competition_slugs
            .iter()
            .position(|entry| entry == slug)
            .unwrap() as u32;
        world
            .competitions
            .iter()
            .find(|competition| competition.id.raw() == raw)
            .unwrap()
    }

    #[test]
    fn default_world_ships_promotion_and_calendar() {
        let world = build_nations(1, 2026, &["BRA".into(), "ENG".into()]).unwrap();
        let serie_a = competition(&world, "bra_serie_a");
        let serie_b = competition(&world, "bra_serie_b");
        assert_eq!(serie_a.relegation_slots, 4);
        assert_eq!(serie_a.promotion_slots, 0);
        assert_eq!(serie_b.promotion_slots, 4);
        assert_eq!(serie_a.start_month, 1);
        assert_eq!(serie_a.end_month, 11);
        assert_eq!(serie_a.start_after, "bra_supercopa");
        assert_eq!(serie_a.end_offset_days, -7);
        assert_eq!(serie_a.monday_matches, 1);
        assert_eq!(serie_a.sunday_lead_min, 1);
        assert_eq!(serie_a.sunday_lead_max, 2);
        assert_eq!(serie_a.friday_overflow_max, 3);
        assert!(serie_a.last_round_same_day);
        let serie_e = competition(&world, "bra_serie_e");
        let serie_f = competition(&world, "bra_serie_f");
        assert_eq!(serie_e.start_month, 3);
        assert_eq!(serie_e.start_day, 1);
        assert_eq!(serie_f.start_month, 3);
        assert_eq!(serie_f.start_day, 1);
        let copa = competition(&world, "bra_copa");
        assert_eq!(copa.name, "Copa Nacional · Brasil");
        assert!(copa.end_week_last);
        assert_eq!(copa.round_months, vec![2, 4, 6, 8, 9, 10, 11]);
        let supercopa = competition(&world, "bra_supercopa");
        assert_eq!(supercopa.format, "super_cup");
        assert_eq!(supercopa.club_ids.len(), 2);
        assert_eq!(supercopa.start_day, 15);
        let premier = competition(&world, "eng_div_1");
        let championship = competition(&world, "eng_div_2");
        assert_eq!(premier.relegation_slots, 3);
        assert_eq!(championship.promotion_slots, 3);
        assert_eq!(premier.start_month, 8);
        assert_eq!(premier.end_month, 5);
    }

    fn assert_league_round_shape(
        world: &crate::world::WorldState,
        competition_id: u32,
        slug: &str,
        thursday_extras: bool,
    ) {
        let mut rounds: Vec<u16> = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id.raw() == competition_id)
            .map(|fixture| fixture.round)
            .collect();
        rounds.sort_unstable();
        rounds.dedup();
        let last_round = *rounds.last().unwrap();
        let round_days = |round: u16| -> Vec<u32> {
            world
                .fixtures
                .iter()
                .filter(|fixture| {
                    fixture.competition_id.raw() == competition_id && fixture.round == round
                })
                .map(|fixture| fixture.day_index)
                .collect()
        };
        let all_thursday = |days: &[u32]| {
            !days.is_empty()
                && days
                    .iter()
                    .all(|day| crate::calendar::weekday_of(2026, *day) == 4)
        };
        for round in rounds.iter().copied() {
            let days = round_days(round);
            if round == last_round {
                let first = days[0];
                assert!(
                    days.iter().all(|day| *day == first),
                    "{slug} last round is split across days"
                );
                continue;
            }
            let mut monday = 0_u8;
            let mut friday = 0_u8;
            let mut saturday = 0_u8;
            let mut sunday = 0_u8;
            let mut thursday = 0_u8;
            for day in &days {
                match crate::calendar::weekday_of(2026, *day) {
                    0 => sunday += 1,
                    1 => monday += 1,
                    4 => thursday += 1,
                    5 => friday += 1,
                    6 => saturday += 1,
                    other => panic!(
                        "{slug} round {round} landed on weekday {other} ({})",
                        crate::calendar::calendar_date(2026, *day)
                    ),
                }
            }
            if thursday_extras && thursday as usize == days.len() {
                continue;
            }
            let prev_thursday =
                thursday_extras && round > 1 && all_thursday(&round_days(round.saturating_sub(1)));
            let next_thursday = thursday_extras
                && round < last_round
                && all_thursday(&round_days(round.saturating_add(1)));
            if prev_thursday {
                assert_eq!(
                    saturday, 0,
                    "{slug} round {round} kept Saturday after a Thursday extra"
                );
                assert_eq!(friday, 0, "{slug} round {round} used Friday after Thursday");
                if next_thursday {
                    assert_eq!(
                        monday, 0,
                        "{slug} round {round} needs Sunday after Thursday"
                    );
                    assert_eq!(sunday as usize, days.len());
                } else {
                    assert_eq!(monday, 1, "{slug} round {round} needs one Monday game");
                    assert_eq!(sunday as usize + 1, days.len());
                }
                continue;
            }
            if next_thursday {
                assert_eq!(
                    monday, 0,
                    "{slug} round {round} should skip Monday before a Thursday extra"
                );
                assert!(
                    friday <= 3,
                    "{slug} round {round} placed {friday} Friday games"
                );
                let lead = sunday.saturating_sub(saturday);
                assert!(
                    (1..=2).contains(&lead) || friday > 0,
                    "{slug} round {round} Sunday {sunday} Saturday {saturday} Friday {friday}"
                );
                continue;
            }
            assert_eq!(monday, 1, "{slug} round {round} needs one Monday game");
            assert!(
                friday <= 3,
                "{slug} round {round} placed {friday} Friday games"
            );
            let lead = sunday.saturating_sub(saturday);
            assert!(
                (1..=2).contains(&lead) || friday > 0,
                "{slug} round {round} Sunday {sunday} Saturday {saturday} Friday {friday}"
            );
        }
    }

    #[test]
    fn brazil_first_season_has_no_supercopa_and_closes_before_the_cup_final() {
        let mut world = build_nations(1, 2026, &["BRA".into()]).unwrap();
        world.live_cup_draws = false;
        crate::pack::schedule_world_competitions(&mut world);

        let supercopa_id = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "bra_supercopa")
            .unwrap() as u32;
        let serie_a_id = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "bra_serie_a")
            .unwrap() as u32;
        let copa_id = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "bra_copa")
            .unwrap() as u32;

        assert!(
            !world
                .fixtures
                .iter()
                .any(|fixture| fixture.competition_id.raw() == supercopa_id),
            "the first season must not schedule the Supercopa"
        );
        let supercopa = world
            .competitions
            .iter()
            .find(|competition| competition.id.raw() == supercopa_id)
            .unwrap();
        assert!(!crate::depth::competition_visible(&world, supercopa));
        assert!(!crate::view::build_season_shell(&world)
            .competitions
            .iter()
            .any(|competition| competition.id == "bra_supercopa"));
        assert_eq!(supercopa.format, "super_cup");
        assert_eq!(
            world
                .competitions
                .iter()
                .find(|competition| competition.id.raw() == serie_a_id)
                .unwrap()
                .start_after,
            "bra_supercopa"
        );

        let serie_a_days: Vec<u32> = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id.raw() == serie_a_id)
            .map(|fixture| fixture.day_index)
            .collect();
        let serie_a_first = *serie_a_days.iter().min().unwrap();
        let serie_a_last = *serie_a_days.iter().max().unwrap();
        let serie_a_opening = crate::calendar::calendar_date(2026, serie_a_first);
        assert!(
            serie_a_opening.as_str() >= "2026-01-24",
            "Série A opened on {serie_a_opening}"
        );
        assert_eq!(
            crate::calendar::calendar_date(2026, serie_a_last),
            "2026-11-22"
        );
        assert_league_round_shape(&world, serie_a_id, "bra_serie_a", false);

        for slug in [
            "bra_serie_b",
            "bra_serie_c",
            "bra_serie_d",
            "bra_serie_e",
            "bra_serie_f",
        ] {
            let id = world
                .competition_slugs
                .iter()
                .position(|item| item == slug)
                .unwrap() as u32;
            // Group phases are played on child competitions of the division.
            let child_prefix = format!("{slug}__PHASE__");
            let family: Vec<u32> = world
                .competition_slugs
                .iter()
                .enumerate()
                .filter(|(index, item)| *index as u32 == id || item.starts_with(&child_prefix))
                .map(|(index, _)| index as u32)
                .collect();
            let last = world
                .fixtures
                .iter()
                .filter(|fixture| family.contains(&fixture.competition_id.raw()))
                .map(|fixture| fixture.day_index)
                .max()
                .unwrap();
            assert!(
                last < serie_a_last,
                "{slug} ends {} after Série A {}",
                crate::calendar::calendar_date(2026, last),
                crate::calendar::calendar_date(2026, serie_a_last)
            );
            let thursday_extras = slug == "bra_serie_e" || slug == "bra_serie_f";
            for &member in &family {
                let has_fixtures = world
                    .fixtures
                    .iter()
                    .any(|fixture| fixture.competition_id.raw() == member);
                let is_knockout = world.competitions.iter().any(|competition| {
                    competition.id.raw() == member
                        && crate::world::format_is_cup(&competition.format)
                });
                if has_fixtures && !is_knockout {
                    assert_league_round_shape(
                        &world,
                        member,
                        &world.competition_slugs[member as usize],
                        thursday_extras,
                    );
                }
            }
        }

        for slug in ["bra_serie_e", "bra_serie_f"] {
            let id = world
                .competition_slugs
                .iter()
                .position(|item| item == slug)
                .unwrap() as u32;
            let days: Vec<u32> = world
                .fixtures
                .iter()
                .filter(|fixture| fixture.competition_id.raw() == id)
                .map(|fixture| fixture.day_index)
                .collect();
            let first = *days.iter().min().unwrap();
            let first_date = crate::calendar::calendar_date(2026, first);
            assert!(
                first_date.as_str() >= "2026-02-28" && first_date.as_str() <= "2026-03-07",
                "{slug} starts {first_date}"
            );
        }

        let copa = world
            .competitions
            .iter()
            .find(|competition| competition.id.raw() == copa_id)
            .unwrap();
        let (_, copa_end) = crate::calendar::resolved_season_window(
            copa,
            &world.competitions,
            &world.competition_slugs,
            2026,
        );
        assert_eq!(crate::calendar::calendar_date(2026, copa_end), "2026-11-29");
        assert_eq!(serie_a_last + 7, copa_end);

        for _ in 0..40 {
            if world
                .fixtures
                .iter()
                .any(|fixture| fixture.competition_id.raw() == copa_id)
            {
                break;
            }
            crate::day::advance_days(&mut world, 1);
        }
        let opening: Vec<u32> = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id.raw() == copa_id)
            .map(|fixture| fixture.day_index)
            .collect();
        assert!(!opening.is_empty());
        for day in &opening {
            let date = crate::calendar::calendar_date(2026, *day);
            assert!(
                date.as_str() >= "2026-02-01" && date.as_str() < "2026-04-01",
                "{date}"
            );
        }

        for _ in 0..340 {
            let has_final = world
                .fixtures
                .iter()
                .any(|fixture| fixture.competition_id.raw() == copa_id && fixture.round == 7);
            if has_final {
                break;
            }
            crate::day::advance_days(&mut world, 1);
        }

        let mut saw_final = false;
        for fixture in world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id.raw() == copa_id)
        {
            let date = crate::calendar::calendar_date(2026, fixture.day_index);
            match fixture.round {
                1..=3 => assert!(
                    date.as_str() <= "2026-07-31",
                    "early Taça round {} landed on {date}",
                    fixture.round
                ),
                4 => assert_eq!(&date[5..7], "08", "{date}"),
                5 => assert_eq!(&date[5..7], "09", "{date}"),
                6 => assert_eq!(&date[5..7], "10", "{date}"),
                7 => {
                    saw_final = true;
                    assert_eq!(date, "2026-11-29");
                }
                other => panic!("unexpected Taça round {other} on {date}"),
            }
        }
        assert!(saw_final, "national cup final was not scheduled");

        let cup_days: Vec<u32> = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id.raw() == copa_id)
            .map(|fixture| fixture.day_index)
            .collect();
        for slug in ["bra_serie_e", "bra_serie_f"] {
            let id = world
                .competition_slugs
                .iter()
                .position(|item| item == slug)
                .unwrap() as u32;
            let mut round_days: Vec<(u16, u32)> = world
                .fixtures
                .iter()
                .filter(|fixture| fixture.competition_id.raw() == id)
                .map(|fixture| (fixture.round, fixture.day_index))
                .collect();
            round_days.sort_unstable();
            round_days.dedup_by_key(|row| row.0);
            let thursday_days: Vec<u32> = round_days
                .iter()
                .map(|row| row.1)
                .filter(|day| crate::calendar::weekday_of(2026, *day) == 4)
                .collect();
            assert!(
                thursday_days.len() >= 6,
                "{slug} needs spread midweek rounds, got {}",
                thursday_days.len()
            );
            for day in &thursday_days {
                for cup_day in &cup_days {
                    assert!(
                        day.abs_diff(*cup_day) > 2,
                        "{slug} midweek {} clashes with Taça {}",
                        crate::calendar::calendar_date(2026, *day),
                        crate::calendar::calendar_date(2026, *cup_day)
                    );
                }
            }
        }
    }

    fn competition_id(world: &crate::world::WorldState, slug: &str) -> stadion_core::CompetitionId {
        let index = world
            .competition_slugs
            .iter()
            .position(|item| item == slug)
            .unwrap();
        world.competitions[index].id
    }

    #[test]
    fn second_season_schedules_supercopa_with_previous_champions() {
        let mut world = crate::campaign::start_campaign(crate::campaign::StartCampaignRequest {
            seed: 1,
            season_year: 2026,
            playable_nation_slugs: vec!["BRA".into()],
            generate_nation_codes: vec!["BRA".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let supercopa_id = competition_id(&world, "bra_supercopa");
        assert!(!world
            .fixtures
            .iter()
            .any(|fixture| fixture.competition_id == supercopa_id));

        crate::history::simulate_opening_history(&mut world, 1, false).unwrap();
        assert_eq!(world.season_year, 2027);

        let supercopa_id = competition_id(&world, "bra_supercopa");
        let supercopa = world
            .competitions
            .iter()
            .find(|competition| competition.id == supercopa_id)
            .unwrap();
        assert!(crate::depth::competition_visible(&world, supercopa));
        assert!(crate::view::build_season_shell(&world)
            .competitions
            .iter()
            .any(|competition| competition.id == "bra_supercopa"));

        let fixtures: Vec<_> = world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id == supercopa_id)
            .collect();
        assert_eq!(fixtures.len(), 1);
        let played = [fixtures[0].home, fixtures[0].away];
        assert_eq!(supercopa.club_ids.len(), 2);
        assert!(supercopa.club_ids.iter().all(|club| played.contains(club)));

        let league_id = competition_id(&world, "bra_serie_a");
        let league_champion = world
            .honours
            .iter()
            .find(|row| row.season_year == 2026 && row.competition_id == league_id)
            .map(|row| row.champion)
            .expect("previous Série A champion");
        assert!(played.contains(&league_champion));

        let cup_id = competition_id(&world, "bra_copa");
        if let Some(cup_champion) = world
            .honours
            .iter()
            .find(|row| row.season_year == 2026 && row.competition_id == cup_id)
            .map(|row| row.champion)
        {
            if cup_champion != league_champion {
                assert!(played.contains(&cup_champion));
            }
        }

        let first = crate::season_archive::query_season_history(&world, 2026, "bra_supercopa");
        assert!(
            first.fixtures.is_empty(),
            "the archived first season must not contain a Supercopa match"
        );
    }

    #[test]
    fn simulated_history_keeps_supercopa_after_the_first_season() {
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
        assert!(world
            .season_archives
            .iter()
            .any(|archive| archive.season_year == 2025));

        let supercopa_id = competition_id(&world, "bra_supercopa");
        assert!(world
            .fixtures
            .iter()
            .any(|fixture| fixture.competition_id == supercopa_id));
        assert!(crate::view::build_season_shell(&world)
            .competitions
            .iter()
            .any(|competition| competition.id == "bra_supercopa"));

        let first = crate::season_archive::query_season_history(&world, 2025, "bra_supercopa");
        assert!(first.fixtures.is_empty());
    }
}
