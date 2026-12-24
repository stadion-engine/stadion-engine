//! Ingest a resolved DataPack JSON into dense [`WorldState`].

use crate::cup_draw::draw_cup_round;
use crate::world::{
    Club, ClubBranding, Competition, CompetitionPhase, CupDrawRules, Fixture, StandingRow,
    WorldState,
};
use serde::Deserialize;
use stadion_core::{generate_round_robin, IdInterner, InternError};
use thiserror::Error;

fn format_is_round_robin(format: &str) -> bool {
    crate::world::format_is_league(format)
}

fn format_is_knockout(format: &str) -> bool {
    crate::world::format_is_cup(format)
}

#[derive(Debug, Error)]
pub enum PackError {
    #[error("expected football pack, got {0}")]
    WrongSport(String),
    #[error("pack has no competitions")]
    NoCompetitions,
    #[error("pack has no teams")]
    NoTeams,
    #[error(transparent)]
    Intern(#[from] InternError),
    #[error("json: {0}")]
    Json(#[from] serde_json::Error),
    #[error("fixed groups: {0}")]
    FixedGroups(String),
}

#[derive(Debug, Deserialize)]
pub struct PackJson {
    pub manifest: PackManifestJson,
    #[serde(default)]
    pub teams: Vec<PackTeamJson>,
    #[serde(default)]
    pub athletes: Vec<PackAthleteJson>,
    #[serde(default)]
    pub competitions: Vec<PackCompetitionJson>,
    #[serde(default)]
    pub graphics: Vec<PackGraphicsJson>,
    #[serde(default, rename = "groupAssignmentMode")]
    pub group_assignment_mode: Option<String>,
    #[serde(default, rename = "strictFixedGroups")]
    pub strict_fixed_groups: bool,
    #[serde(default, rename = "fixedGroups")]
    pub fixed_groups: Vec<crate::world_competitions::FixedGroupSpec>,
}

#[derive(Debug, Deserialize)]
pub struct PackManifestJson {
    pub sport: String,
    #[serde(default)]
    pub scope: Option<PackScopeJson>,
}

#[derive(Debug, Deserialize)]
pub struct PackScopeJson {
    #[serde(default, rename = "countryCode")]
    pub country_code: Option<String>,
    #[serde(default)]
    pub code: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct PackTeamJson {
    pub id: String,
    pub name: String,
    #[serde(default)]
    pub reputation: u16,
    #[serde(default)]
    pub balance: i64,
    #[serde(default, rename = "countryId")]
    pub country_id: Option<String>,
    #[serde(default, rename = "regionId")]
    pub region_id: Option<String>,
}

#[derive(Debug, Deserialize)]
pub struct PackAthleteJson {
    pub id: String,
    #[serde(rename = "teamId")]
    pub team_id: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default, rename = "currentAbility")]
    pub current_ability: u8,
    #[serde(default, rename = "potentialAbility")]
    pub potential_ability: u8,
    #[serde(default)]
    pub attributes: PackAttributesJson,
}

#[derive(Debug, Default, Deserialize)]
pub struct PackAttributesJson {
    #[serde(default)]
    pub finishing: f64,
    #[serde(default)]
    pub shooting: f64,
    #[serde(default)]
    pub passing: f64,
    #[serde(default)]
    pub tackling: f64,
    #[serde(default)]
    pub positioning: f64,
    #[serde(default)]
    pub pace: f64,
    #[serde(default)]
    pub stamina: f64,
}

#[derive(Debug, Deserialize)]
pub struct PackCompetitionJson {
    pub id: String,
    #[serde(default)]
    pub name: Option<String>,
    #[serde(default)]
    pub legs: u8,
    #[serde(default)]
    pub tier: u8,
    #[serde(default, rename = "teamIds")]
    pub team_ids: Vec<String>,
    #[serde(default)]
    pub format: Option<String>,
    #[serde(default)]
    pub calendar: Option<PackCalendarJson>,
    #[serde(default, rename = "promotionSlots")]
    pub promotion_slots: Option<u8>,
    #[serde(default, rename = "relegationSlots")]
    pub relegation_slots: Option<u8>,
    #[serde(default, rename = "pyramidId")]
    pub pyramid_id: Option<String>,
    #[serde(default, rename = "cupDraw")]
    pub cup_draw: Option<PackCupDrawJson>,
}

#[derive(Debug, Default, Deserialize)]
pub struct PackCupDrawJson {
    #[serde(default)]
    pub shuffle: Option<bool>,
    #[serde(default, rename = "avoidSameRegionUntilTeams")]
    pub avoid_same_region_until_teams: Option<u16>,
    #[serde(default, rename = "avoidSameDivisionUntilTeams")]
    pub avoid_same_division_until_teams: Option<u16>,
    #[serde(default, rename = "oppositeDivisions")]
    pub opposite_divisions: Option<bool>,
    #[serde(default, rename = "penaltiesOnDraw")]
    pub penalties_on_draw: Option<bool>,
    #[serde(default, rename = "drawDelayDays")]
    pub draw_delay_days: Option<u8>,
}

#[derive(Debug, Default, Deserialize)]
pub struct PackCalendarJson {
    #[serde(default)]
    pub phases: Vec<PackPhaseJson>,
    /// 1–12. `0` means the caller did not set a window.
    #[serde(default, rename = "startMonth")]
    pub start_month: u8,
    /// 1–12. A month earlier than `startMonth` runs into the next calendar year.
    #[serde(default, rename = "endMonth")]
    pub end_month: u8,
    /// Preferred kickoff weekday: `0`–`6` or `"sunday"`…`"saturday"`.
    #[serde(default, rename = "preferredWeekday")]
    pub preferred_weekday: Option<WeekdayJson>,
    /// Days matches may drift from the preferred weekday.
    #[serde(default, rename = "weekdaySpread")]
    pub weekday_spread: Option<u8>,
    /// Max fixtures of this competition in one preferred-day week.
    #[serde(default, rename = "maxMatchesPerWeek")]
    pub max_matches_per_week: Option<u16>,
    /// `MM-DD` opening date inside `startMonth`.
    #[serde(default, rename = "startDate")]
    pub start_date: Option<String>,
    /// `MM-DD` date on which the edition is defined: participants, fixtures and draw dates.
    #[serde(default, rename = "definitionDate")]
    pub definition_date: Option<String>,
    #[serde(default, rename = "startWeekday")]
    pub start_weekday: Option<WeekdayJson>,
    #[serde(default, rename = "startAfter")]
    pub start_after: Option<String>,
    #[serde(default, rename = "startOffsetDays")]
    pub start_offset_days: Option<u8>,
    #[serde(default, rename = "endWeek")]
    pub end_week: Option<String>,
    #[serde(default, rename = "endWeekday")]
    pub end_weekday: Option<WeekdayJson>,
    #[serde(default, rename = "endOffsetDays")]
    pub end_offset_days: Option<i16>,
    /// Month of each knockout round, opening round first.
    #[serde(default, rename = "roundMonths")]
    pub round_months: Vec<u8>,
    #[serde(default, rename = "mondayMatches")]
    pub monday_matches: Option<u8>,
    #[serde(default, rename = "sundayLeadMin")]
    pub sunday_lead_min: Option<u8>,
    #[serde(default, rename = "sundayLeadMax")]
    pub sunday_lead_max: Option<u8>,
    #[serde(default, rename = "fridayOverflowMax")]
    pub friday_overflow_max: Option<u8>,
    #[serde(default, rename = "lastRoundSameDay")]
    pub last_round_same_day: Option<bool>,
}

#[derive(Debug, Deserialize)]
#[serde(untagged)]
pub enum WeekdayJson {
    Number(u8),
    Name(String),
}

pub fn parse_weekday(value: &WeekdayJson) -> Option<u8> {
    match value {
        WeekdayJson::Number(day) if *day <= 6 => Some(*day),
        WeekdayJson::Name(name) => match name.trim().to_ascii_lowercase().as_str() {
            "sunday" | "sun" | "0" => Some(0),
            "monday" | "mon" | "1" => Some(1),
            "tuesday" | "tue" | "2" => Some(2),
            "wednesday" | "wed" | "3" => Some(3),
            "thursday" | "thu" | "4" => Some(4),
            "friday" | "fri" | "5" => Some(5),
            "saturday" | "sat" | "6" => Some(6),
            _ => None,
        },
        _ => None,
    }
}

pub fn pack_calendar_rules(comp: &PackCompetitionJson) -> (u8, u8, u16) {
    let format = comp.format.as_deref().unwrap_or("league_round_robin");
    let (default_weekday, default_spread, default_cap) =
        crate::world::default_calendar_rules(format);
    let calendar = comp.calendar.as_ref();
    let weekday = calendar
        .and_then(|row| row.preferred_weekday.as_ref())
        .and_then(parse_weekday)
        .unwrap_or(default_weekday);
    let spread = calendar
        .and_then(|row| row.weekday_spread)
        .unwrap_or(default_spread)
        .clamp(0, 3);
    let cap = calendar
        .and_then(|row| row.max_matches_per_week)
        .unwrap_or(default_cap)
        .max(1);
    (weekday, spread, cap)
}

#[derive(Debug, Default, Deserialize)]
pub struct PackPhaseJson {
    #[serde(default)]
    pub name: String,
    #[serde(default)]
    pub order: u16,
    #[serde(default)]
    pub format: String,
    #[serde(default, rename = "teamsQualify")]
    pub teams_qualify: u16,
    #[serde(default, rename = "groupStage")]
    pub group_stage: Option<PackGroupJson>,
    #[serde(default, rename = "knockoutRounds")]
    pub knockout_rounds: Vec<PackKnockoutRoundJson>,
}

#[derive(Debug, Default, Deserialize)]
pub struct PackGroupJson {
    #[serde(default, rename = "groupCount")]
    pub group_count: u8,
    #[serde(default, rename = "teamsPerGroup")]
    pub teams_per_group: u8,
    #[serde(default, rename = "advancePerGroup")]
    pub advance_per_group: u8,
    #[serde(default, rename = "bestRunnersUp")]
    pub best_runners_up: u8,
}

#[derive(Debug, Default, Deserialize)]
pub struct PackKnockoutRoundJson {
    #[serde(default, rename = "twoLegged")]
    pub two_legged: bool,
}

#[derive(Debug, Default, Deserialize)]
pub struct PackGraphicsJson {
    #[serde(default, rename = "teamId")]
    pub team_id: String,
    #[serde(default)]
    pub colors: Option<PackColorsJson>,
    #[serde(default)]
    pub crest: Option<PackCrestJson>,
    #[serde(default)]
    pub kits: Option<PackKitsJson>,
}

#[derive(Debug, Default, Deserialize)]
pub struct PackColorsJson {
    #[serde(default)]
    pub primary: String,
    #[serde(default)]
    pub secondary: String,
    #[serde(default)]
    pub accent: String,
}

#[derive(Debug, Default, Deserialize)]
pub struct PackCrestJson {
    #[serde(default)]
    pub kind: String,
    #[serde(default)]
    pub markup: String,
    #[serde(default)]
    pub src: String,
}

#[derive(Debug, Default, Deserialize)]
pub struct PackKitsJson {
    #[serde(default)]
    pub home: Option<PackKitJson>,
    #[serde(default)]
    pub away: Option<PackKitJson>,
}

#[derive(Debug, Default, Deserialize)]
pub struct PackKitJson {
    #[serde(default)]
    pub markup: String,
}

fn attr_u8(v: f64) -> u8 {
    if !v.is_finite() || v <= 0.0 {
        return 10;
    }
    v.round().clamp(1.0, 20.0) as u8
}

/// Maps a 1–200 current-ability value onto the engine's 1–20 scale.
pub(crate) fn rating_from_wide_ca(ca: i32) -> u8 {
    ((ca as f64) / 9.0).round().clamp(1.0, 20.0) as u8
}

/// Pack CA may already be 1–20, or the 1–200 scale used by generated worlds.
pub(crate) fn rating_on_20(value: u8) -> u8 {
    if value == 0 {
        10
    } else if value <= 20 {
        value
    } else {
        rating_from_wide_ca(i32::from(value))
    }
}

fn pack_attribute(raw: f64, current_ability: u8) -> u8 {
    let packed = attr_u8(raw);
    // Generated packs store CA/2 clamped at 20, so attributes saturate near the cap.
    if current_ability > 20 && packed >= 19 {
        let mapped = i16::from(rating_on_20(current_ability));
        let offset = i16::from(packed) - 20;
        (mapped + offset).clamp(1, 20) as u8
    } else {
        packed
    }
}

fn athlete_from_pack_row(
    id: stadion_core::AthleteId,
    club_id: stadion_core::ClubId,
    row: &PackAthleteJson,
) -> crate::world::Athlete {
    let attrs = &row.attributes;
    let finishing = pack_attribute(attrs.finishing, row.current_ability);
    let ability = if row.current_ability == 0 {
        finishing
    } else {
        rating_on_20(row.current_ability)
    };
    let potential = if row.potential_ability == 0 {
        ability
    } else {
        rating_on_20(row.potential_ability).max(ability)
    };
    crate::world::Athlete {
        id,
        club_id,
        name: row.name.clone().unwrap_or_else(|| row.id.clone()),
        age_days: 25 * 365,
        fatigue: 0,
        ability,
        potential,
        finishing,
        shooting: pack_attribute(attrs.shooting, row.current_ability),
        passing: pack_attribute(attrs.passing, row.current_ability),
        tackling: pack_attribute(attrs.tackling, row.current_ability),
        positioning: pack_attribute(attrs.positioning, row.current_ability),
        pace: pack_attribute(attrs.pace, row.current_ability),
        stamina: pack_attribute(attrs.stamina, row.current_ability),
        wage: u32::from(ability) * 100,
    }
}

/// Materialize pack JSON into a dense world + round-robin fixtures for league comps.
pub fn world_from_pack_json(
    pack: PackJson,
    seed: u32,
    season_year: u16,
) -> Result<WorldState, PackError> {
    if pack.manifest.sport != "football" {
        return Err(PackError::WrongSport(pack.manifest.sport));
    }
    if pack.teams.is_empty() {
        return Err(PackError::NoTeams);
    }
    if pack.competitions.is_empty() {
        return Err(PackError::NoCompetitions);
    }

    let mut world = WorldState::empty(seed, season_year);
    let mut nations = IdInterner::new();
    let mut clubs = IdInterner::new();
    let mut athletes = IdInterner::new();
    let mut comps = IdInterner::new();

    let default_nation_slug = pack
        .manifest
        .scope
        .as_ref()
        .and_then(|s| s.country_code.clone().or(s.code.clone()))
        .unwrap_or_else(|| "UNK".into());
    let default_nation = nations.intern_nation(&default_nation_slug)?;

    for team in &pack.teams {
        let nation = match &team.country_id {
            Some(code) => nations.intern_nation(code)?,
            None => default_nation,
        };
        let id = clubs.intern_club(&team.id)?;
        world.clubs.push(Club {
            id,
            nation_id: nation,
            reputation: team.reputation,
            balance: team.balance,
            name: team.name.clone(),
            strategy_id: "balanced".into(),
            tactics: crate::tactics::FootballTactics::default(),
            preferred_lineup: Vec::new(),
            preferred_bench: Vec::new(),
            has_custom_lineup: false,
            has_custom_bench: false,
            branding: None,
            region_id: team.region_id.clone().unwrap_or_default(),
        });
    }
    world.club_slugs = clubs.slugs().to_vec();
    world.nation_slugs = nations.slugs().to_vec();

    for row in &pack.athletes {
        let club_id = clubs.club(&row.team_id)?;
        let id = athletes.intern_athlete(&row.id)?;
        world.athletes.push(athlete_from_pack_row(id, club_id, row));
    }
    world.athlete_slugs = athletes.slugs().to_vec();

    for comp in &pack.competitions {
        let format = comp.format.as_deref().unwrap_or("league_round_robin");
        let id = comps.intern_competition(&comp.id)?;
        let club_ids: Result<Vec<_>, _> = comp.team_ids.iter().map(|t| clubs.club(t)).collect();
        let club_ids = club_ids?;
        // Domestic comps: all clubs share a nation. Mixed/continental → None.
        let nation_id = club_ids.first().and_then(|first_id| {
            let first_nation = world.clubs.get(first_id.index())?.nation_id;
            let all_same = club_ids.iter().all(|cid| {
                world
                    .clubs
                    .get(cid.index())
                    .is_some_and(|c| c.nation_id == first_nation)
            });
            if all_same {
                Some(first_nation)
            } else {
                None
            }
        });
        world.competitions.push(Competition {
            id,
            nation_id,
            tier: comp.tier,
            club_ids: club_ids.clone(),
            legs: if comp.legs == 0 { 2 } else { comp.legs },
            name: comp.name.clone().unwrap_or_else(|| comp.id.clone()),
            format: format.to_string(),
            phases: phases_of(comp),
            parent_slug: String::new(),
            promotion_slots: comp.promotion_slots.unwrap_or(0),
            relegation_slots: comp.relegation_slots.unwrap_or(0),
            pyramid_id: comp.pyramid_id.clone().unwrap_or_default(),
            start_month: pack_window(comp).0,
            end_month: pack_window(comp).1,
            preferred_weekday: pack_calendar_rules(comp).0,
            weekday_spread: pack_calendar_rules(comp).1,
            max_matches_per_week: pack_calendar_rules(comp).2,
            cup_draw: cup_draw_of(comp),
            round_legs: round_legs_of(comp),
            start_day: 0,
            start_weekday: 255,
            start_after: String::new(),
            start_offset_days: 0,
            end_week_last: false,
            end_weekday: 255,
            end_offset_days: 0,
            round_months: Vec::new(),
            monday_matches: 0,
            sunday_lead_min: 0,
            sunday_lead_max: 0,
            friday_overflow_max: 0,
            last_round_same_day: false,
        });
        if let Some(row) = world.competitions.last_mut() {
            apply_calendar_anchors(row, comp);
        }
        remember_definition_date(&mut world, &comp.id, comp);
        // Points tables only for league formats — pure knockout cups use fixtures only.
        if format_is_round_robin(format) {
            let rows: Vec<_> = club_ids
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
            world.standings.push((id, rows));
        }
    }
    world.competition_slugs = comps.slugs().to_vec();
    apply_graphics(&mut world, &pack.graphics);
    crate::world_competitions::load_pack_fixed_groups(
        &mut world,
        pack.group_assignment_mode.as_deref(),
        pack.strict_fixed_groups,
        pack.fixed_groups,
    )
    .map_err(PackError::FixedGroups)?;
    Ok(world)
}

/// Fold an authored pack onto an existing world. Unknown clubs and competitions
/// are appended; graphics replace the crest on a matching club.
pub fn overlay_pack_json(world: &mut WorldState, pack: PackJson) -> Result<(), PackError> {
    if pack.manifest.sport != "football" && !pack.teams.is_empty() {
        return Err(PackError::WrongSport(pack.manifest.sport));
    }
    if world.clubs.is_empty() && !pack.teams.is_empty() {
        let built = world_from_pack_json(pack, world.seed, world.season_year)?;
        let playable = world.playable_nation_ids.clone();
        let managed = world.managed_club_id;
        let day = world.day_index;
        *world = built;
        world.playable_nation_ids = playable;
        world.managed_club_id = managed;
        world.day_index = day;
        return Ok(());
    }

    let mut nations = IdInterner::new();
    for slug in &world.nation_slugs {
        let _ = nations.intern(slug.clone())?;
    }
    let mut clubs = IdInterner::new();
    for slug in &world.club_slugs {
        let _ = clubs.intern(slug.clone())?;
    }
    let mut athletes = IdInterner::new();
    for slug in &world.athlete_slugs {
        let _ = athletes.intern(slug.clone())?;
    }
    let mut comps = IdInterner::new();
    for slug in &world.competition_slugs {
        let _ = comps.intern(slug.clone())?;
    }

    let default_nation_slug = pack
        .manifest
        .scope
        .as_ref()
        .and_then(|s| s.country_code.clone().or(s.code.clone()))
        .unwrap_or_else(|| "UNK".into());
    let default_nation = nations.intern_nation(&default_nation_slug)?;

    for team in &pack.teams {
        if let Some(raw) = clubs.get(&team.id) {
            if let Some(region) = team.region_id.as_ref().filter(|value| !value.is_empty()) {
                if let Some(club) = world.clubs.get_mut(raw as usize) {
                    club.region_id = region.clone();
                }
            }
            continue;
        }
        let nation = match &team.country_id {
            Some(code) => nations.intern_nation(code)?,
            None => default_nation,
        };
        let id = clubs.intern_club(&team.id)?;
        world.clubs.push(Club {
            id,
            nation_id: nation,
            reputation: team.reputation,
            balance: team.balance,
            name: team.name.clone(),
            strategy_id: "balanced".into(),
            tactics: crate::tactics::FootballTactics::default(),
            preferred_lineup: Vec::new(),
            preferred_bench: Vec::new(),
            has_custom_lineup: false,
            has_custom_bench: false,
            branding: None,
            region_id: team.region_id.clone().unwrap_or_default(),
        });
    }
    world.club_slugs = clubs.slugs().to_vec();
    world.nation_slugs = nations.slugs().to_vec();

    for row in &pack.athletes {
        if athletes.get(&row.id).is_some() {
            continue;
        }
        let Ok(club_id) = clubs.club(&row.team_id) else {
            continue;
        };
        let id = athletes.intern_athlete(&row.id)?;
        world.athletes.push(athlete_from_pack_row(id, club_id, row));
    }
    world.athlete_slugs = athletes.slugs().to_vec();

    for comp in &pack.competitions {
        if comps.get(&comp.id).is_some() {
            if let Some(raw) = comps.get(&comp.id) {
                if let Some(row) = world
                    .competitions
                    .iter_mut()
                    .find(|competition| competition.id.raw() == raw)
                {
                    apply_pack_rules(row, comp);
                }
            }
            continue;
        }
        let format = comp.format.as_deref().unwrap_or("league_round_robin");
        let club_ids: Result<Vec<_>, _> = comp.team_ids.iter().map(|t| clubs.club(t)).collect();
        let Ok(club_ids) = club_ids else {
            continue;
        };
        let id = comps.intern_competition(&comp.id)?;
        let nation_id = club_ids.first().and_then(|first_id| {
            let first_nation = world.clubs.get(first_id.index())?.nation_id;
            let all_same = club_ids.iter().all(|cid| {
                world
                    .clubs
                    .get(cid.index())
                    .is_some_and(|c| c.nation_id == first_nation)
            });
            if all_same {
                Some(first_nation)
            } else {
                None
            }
        });
        world.competitions.push(Competition {
            id,
            nation_id,
            tier: comp.tier,
            club_ids: club_ids.clone(),
            legs: if comp.legs == 0 { 2 } else { comp.legs },
            name: comp.name.clone().unwrap_or_else(|| comp.id.clone()),
            format: format.to_string(),
            phases: phases_of(comp),
            parent_slug: String::new(),
            promotion_slots: comp.promotion_slots.unwrap_or(0),
            relegation_slots: comp.relegation_slots.unwrap_or(0),
            pyramid_id: comp.pyramid_id.clone().unwrap_or_default(),
            start_month: pack_window(comp).0,
            end_month: pack_window(comp).1,
            preferred_weekday: pack_calendar_rules(comp).0,
            weekday_spread: pack_calendar_rules(comp).1,
            max_matches_per_week: pack_calendar_rules(comp).2,
            cup_draw: cup_draw_of(comp),
            round_legs: round_legs_of(comp),
            start_day: 0,
            start_weekday: 255,
            start_after: String::new(),
            start_offset_days: 0,
            end_week_last: false,
            end_weekday: 255,
            end_offset_days: 0,
            round_months: Vec::new(),
            monday_matches: 0,
            sunday_lead_min: 0,
            sunday_lead_max: 0,
            friday_overflow_max: 0,
            last_round_same_day: false,
        });
        if let Some(row) = world.competitions.last_mut() {
            apply_calendar_anchors(row, comp);
        }
        remember_definition_date(world, &comp.id, comp);
        if format_is_round_robin(format) {
            world.standings.push((
                id,
                club_ids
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
                    .collect(),
            ));
        }
    }
    world.competition_slugs = comps.slugs().to_vec();
    apply_graphics(world, &pack.graphics);
    crate::world_competitions::load_pack_fixed_groups(
        world,
        pack.group_assignment_mode.as_deref(),
        pack.strict_fixed_groups,
        pack.fixed_groups,
    )
    .map_err(PackError::FixedGroups)?;
    Ok(())
}

fn parse_month_day(value: &str) -> Option<(u8, u8)> {
    let (month, day) = value.split_once('-')?;
    let month = month.parse::<u8>().ok()?;
    let day = day.parse::<u8>().ok()?;
    if (1..=12).contains(&month) && (1..=31).contains(&day) {
        Some((month, day))
    } else {
        None
    }
}

fn remember_definition_date(world: &mut WorldState, slug: &str, comp: &PackCompetitionJson) {
    let Some(date) = comp
        .calendar
        .as_ref()
        .and_then(|calendar| calendar.definition_date.as_deref())
    else {
        return;
    };
    if parse_month_day(date).is_none() {
        return;
    }
    world.definition_dates.retain(|(known, _)| known != slug);
    world
        .definition_dates
        .push((slug.to_string(), date.to_string()));
}

fn apply_calendar_anchors(row: &mut Competition, comp: &PackCompetitionJson) {
    let Some(calendar) = &comp.calendar else {
        return;
    };
    if let Some(date) = calendar.start_date.as_deref().and_then(parse_month_day) {
        row.start_month = date.0;
        row.start_day = date.1;
    }
    if let Some(weekday) = calendar.start_weekday.as_ref().and_then(parse_weekday) {
        row.start_weekday = weekday;
    }
    if let Some(after) = &calendar.start_after {
        row.start_after = after.clone();
    }
    if let Some(days) = calendar.start_offset_days {
        row.start_offset_days = days;
    }
    row.end_week_last = calendar.end_week.as_deref() == Some("last");
    if let Some(weekday) = calendar.end_weekday.as_ref().and_then(parse_weekday) {
        row.end_weekday = weekday;
    }
    if let Some(days) = calendar.end_offset_days {
        row.end_offset_days = days;
    }
    if !calendar.round_months.is_empty() {
        row.round_months = calendar
            .round_months
            .iter()
            .copied()
            .filter(|month| (1..=12).contains(month))
            .collect();
    }
    if let Some(count) = calendar.monday_matches {
        row.monday_matches = count.min(3);
    }
    if let Some(lead) = calendar.sunday_lead_min {
        row.sunday_lead_min = lead.min(3);
    }
    if let Some(lead) = calendar.sunday_lead_max {
        row.sunday_lead_max = lead.min(3);
    }
    if row.sunday_lead_max < row.sunday_lead_min {
        row.sunday_lead_max = row.sunday_lead_min;
    }
    if let Some(count) = calendar.friday_overflow_max {
        row.friday_overflow_max = count.min(3);
    }
    if let Some(same_day) = calendar.last_round_same_day {
        row.last_round_same_day = same_day;
    }
}

fn pack_window(comp: &PackCompetitionJson) -> (u8, u8) {
    let Some(calendar) = &comp.calendar else {
        return (1, 12);
    };
    let start = match calendar.start_month {
        0 => 1,
        month => month.min(12),
    };
    let end = match calendar.end_month {
        0 => 12,
        month => month.min(12),
    };
    (start, end)
}

fn apply_pack_rules(row: &mut Competition, comp: &PackCompetitionJson) {
    if let Some(slots) = comp.promotion_slots {
        row.promotion_slots = slots;
    }
    if let Some(slots) = comp.relegation_slots {
        row.relegation_slots = slots;
    }
    if let Some(pyramid) = &comp.pyramid_id {
        row.pyramid_id = pyramid.clone();
    }
    if comp.calendar.is_some() {
        let (start, end) = pack_window(comp);
        row.start_month = start;
        row.end_month = end;
        let (weekday, spread, cap) = pack_calendar_rules(comp);
        row.preferred_weekday = weekday;
        row.weekday_spread = spread;
        row.max_matches_per_week = cap;
        apply_calendar_anchors(row, comp);
    }
    if comp.cup_draw.is_some() {
        row.cup_draw = cup_draw_of(comp);
    }
    let legs = round_legs_of(comp);
    if !legs.is_empty() {
        row.round_legs = legs;
    }
    if comp.legs > 0 {
        row.legs = comp.legs;
    }
}

fn cup_draw_of(comp: &PackCompetitionJson) -> CupDrawRules {
    let mut rules = CupDrawRules::default();
    let Some(draw) = &comp.cup_draw else {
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

fn round_legs_of(comp: &PackCompetitionJson) -> Vec<u8> {
    let Some(calendar) = &comp.calendar else {
        return Vec::new();
    };
    let mut phases = calendar.phases.iter().collect::<Vec<_>>();
    phases.sort_by_key(|phase| phase.order);
    let mut legs = Vec::new();
    for phase in phases {
        for round in &phase.knockout_rounds {
            legs.push(if round.two_legged { 2 } else { 1 });
        }
    }
    legs
}

fn phases_of(comp: &PackCompetitionJson) -> Vec<CompetitionPhase> {
    let Some(calendar) = &comp.calendar else {
        return Vec::new();
    };
    calendar
        .phases
        .iter()
        .map(|phase| CompetitionPhase {
            name: if phase.name.is_empty() {
                "Phase".into()
            } else {
                phase.name.clone()
            },
            order: phase.order,
            format: if phase.format.is_empty() {
                "round_robin".into()
            } else {
                phase.format.clone()
            },
            group_count: phase
                .group_stage
                .as_ref()
                .map(|g| g.group_count)
                .unwrap_or(0),
            teams_per_group: phase
                .group_stage
                .as_ref()
                .map(|g| g.teams_per_group)
                .unwrap_or(0),
            advance_per_group: phase
                .group_stage
                .as_ref()
                .map(|g| g.advance_per_group)
                .unwrap_or(0),
            best_runners_up: phase
                .group_stage
                .as_ref()
                .map(|g| g.best_runners_up)
                .unwrap_or(0),
            knockout_rounds: u8::try_from(phase.knockout_rounds.len()).unwrap_or(u8::MAX),
            two_legged: phase.knockout_rounds.iter().any(|round| round.two_legged),
            round_legs: phase
                .knockout_rounds
                .iter()
                .map(|round| if round.two_legged { 2 } else { 1 })
                .collect(),
            teams_qualify: phase.teams_qualify,
        })
        .collect()
}

fn apply_graphics(world: &mut WorldState, graphics: &[PackGraphicsJson]) {
    for entry in graphics {
        let Some(idx) = world
            .club_slugs
            .iter()
            .position(|slug| slug == &entry.team_id)
        else {
            continue;
        };
        let Some(club) = world.clubs.get_mut(idx) else {
            continue;
        };
        let crest_markup = entry
            .crest
            .as_ref()
            .filter(|crest| crest.kind != "image")
            .map(|crest| crest.markup.clone())
            .unwrap_or_default();
        let crest_src = entry
            .crest
            .as_ref()
            .filter(|crest| crest.kind == "image" || !crest.src.is_empty())
            .map(|crest| crest.src.clone())
            .unwrap_or_default();
        if entry.colors.is_none() && crest_markup.is_empty() && crest_src.is_empty() {
            continue;
        }
        let colors = entry.colors.as_ref();
        club.branding = Some(ClubBranding {
            primary: colors
                .map(|c| c.primary.clone())
                .filter(|c| !c.is_empty())
                .unwrap_or_else(|| "#1f2933".into()),
            secondary: colors
                .map(|c| c.secondary.clone())
                .filter(|c| !c.is_empty())
                .unwrap_or_else(|| "#e5e7eb".into()),
            accent: colors
                .map(|c| c.accent.clone())
                .filter(|c| !c.is_empty())
                .unwrap_or_else(|| "#c9a227".into()),
            crest_markup,
            crest_src,
            home_kit_markup: entry
                .kits
                .as_ref()
                .and_then(|kits| kits.home.as_ref())
                .map(|kit| kit.markup.clone())
                .unwrap_or_default(),
            away_kit_markup: entry
                .kits
                .as_ref()
                .and_then(|kits| kits.away.as_ref())
                .map(|kit| kit.markup.clone())
                .unwrap_or_default(),
        });
    }
}

fn competition_should_schedule(world: &WorldState, comp: &Competition) -> bool {
    !crate::depth::super_cup_skipped(world, comp)
        && crate::depth::competition_visible(world, comp)
        && !crate::world_competitions::skip_world_opening(world, comp)
}

/// Generate fixtures for loaded competitions, including view-only top divisions
/// and continental competitions. Lower divisions of view-only nations stay idle.
/// Round-robin leagues get a full calendar; knockout cups get the opening round,
/// or a calendar draw when `drawDelayDays` is set.
///
/// Dates follow each competition's preferred weekday, with nearby days and a
/// weekly fixture cap (see [`crate::ScheduleConstraints`]).
pub fn schedule_world_competitions(world: &mut WorldState) {
    world.cup_draws.clear();
    let mut fixtures = Vec::new();
    let mut serial = 0_u32;
    let mut next_comp_id = world.competitions.len() as u32;
    let mut delayed_openings: Vec<stadion_core::CompetitionId> = Vec::new();
    let mut children: Vec<(String, Competition, Option<Vec<StandingRow>>)> = Vec::new();
    let parent_count = world.competitions.len();
    for index in 0..parent_count {
        let comp = world.competitions[index].clone();
        if !competition_should_schedule(world, &comp) {
            continue;
        }
        let parent_slug = world
            .competition_slugs
            .get(comp.id.index())
            .cloned()
            .unwrap_or_default();
        let legs = if comp.legs == 0 { 2 } else { comp.legs };
        let scheduled = if comp.phases.len() > 1 {
            let plan = crate::league_phase::schedule_opening_phase(
                world,
                &comp,
                &parent_slug,
                &mut next_comp_id,
                world.seed,
            );
            children.extend(
                plan.children
                    .into_iter()
                    .map(|child| (child.slug, child.competition, child.standings)),
            );
            plan.fixtures
        } else if format_is_round_robin(&comp.format) {
            generate_round_robin(comp.id, &comp.club_ids, legs)
        } else if format_is_knockout(&comp.format) {
            if crate::cup_schedule::competition_uses_calendar_draws(&comp) {
                delayed_openings.push(comp.id);
                Vec::new()
            } else {
                draw_cup_round(world, &comp, &comp.club_ids, 1)
            }
        } else {
            continue;
        };
        for f in scheduled {
            fixtures.push(Fixture {
                id: stadion_core::FixtureId::from_raw(serial.wrapping_add(f.id.raw())),
                competition_id: f.competition_id,
                round: f.round,
                day_index: 0,
                home: f.home,
                away: f.away,
                played: false,
                home_goals: 0,
                away_goals: 0,
                home_pens: None,
                away_pens: None,
            });
        }
        serial = serial.wrapping_add(50_000);
    }
    for competition in &world.competitions {
        if competition.parent_slug.is_empty()
            && competition
                .phases
                .iter()
                .any(|phase| phase.order == 1 && phase.format == "league_phase")
            && !world.standings.iter().any(|(id, _)| *id == competition.id)
        {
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
            world.standings.push((competition.id, rows));
        }
    }
    for (slug, comp, rows) in children {
        if let Some(rows) = rows {
            world.standings.push((comp.id, rows));
        }
        world.competition_slugs.push(slug);
        world.competitions.push(comp);
    }
    for competition_id in delayed_openings {
        crate::cup_schedule::queue_opening_draw(world, competition_id);
    }
    let delayed_children: Vec<_> = world
        .competitions
        .iter()
        .filter(|comp| {
            !comp.parent_slug.is_empty()
                && crate::cup_schedule::competition_uses_calendar_draws(comp)
                && !world
                    .fixtures
                    .iter()
                    .any(|fixture| fixture.competition_id == comp.id)
        })
        .map(|comp| comp.id)
        .collect();
    for competition_id in delayed_children {
        crate::cup_schedule::queue_opening_draw(world, competition_id);
    }
    crate::calendar::assign_fixture_days_with_slugs(
        &mut fixtures,
        &world.competitions,
        &world.competition_slugs,
        world.season_year,
        world.seed,
        &crate::calendar::ScheduleConstraints::default(),
    );
    world.fixtures = fixtures;
    crate::cup_schedule::maybe_run_due_cup_draws(world);
    crate::cup_schedule::prepare_pending_cup_draws(world);
    crate::continental_calendar::apply_continental_calendar(world);
    crate::world_competitions::apply_world_calendar(world);
    crate::league_phase::fit_multiphase_calendar(world);
}

pub fn world_from_pack_value(
    value: serde_json::Value,
    seed: u32,
    season_year: u16,
) -> Result<WorldState, PackError> {
    let pack: PackJson = serde_json::from_value(value)?;
    world_from_pack_json(pack, seed, season_year)
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn ingests_mini_league() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [
                { "id": "a", "name": "A", "reputation": 5000, "balance": 1 },
                { "id": "b", "name": "B", "reputation": 5000, "balance": 1 },
                { "id": "c", "name": "C", "reputation": 5000, "balance": 1 },
                { "id": "d", "name": "D", "reputation": 5000, "balance": 1 }
            ],
            "athletes": [
                { "id": "a1", "teamId": "a", "currentAbility": 12, "potentialAbility": 14,
                  "attributes": { "finishing": 12, "shooting": 11, "passing": 10, "tackling": 9, "positioning": 10, "pace": 11, "stamina": 12 } }
            ],
            "competitions": [{
                "id": "league",
                "format": "league_round_robin",
                "legs": 2,
                "tier": 1,
                "teamIds": ["a", "b", "c", "d"]
            }]
        });
        let mut world = world_from_pack_value(pack, 1, 2026).unwrap();
        assert_eq!(world.clubs.len(), 4);
        assert_eq!(world.competitions.len(), 1);
        schedule_world_competitions(&mut world);
        assert_eq!(world.fixtures.len(), 12);
        assert_eq!(world.nation_slugs, vec!["FIC".to_string()]);
        assert_eq!(world.athletes[0].ability, 12);
        assert_eq!(world.athletes[0].finishing, 12);
    }

    #[test]
    fn maps_wide_current_ability_onto_the_twenty_scale() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "FIC" } },
            "teams": [{ "id": "a", "name": "A", "reputation": 7000, "balance": 1 }],
            "athletes": [{
                "id": "a1",
                "teamId": "a",
                "currentAbility": 126,
                "potentialAbility": 144,
                "attributes": { "finishing": 20, "shooting": 20, "passing": 19, "tackling": 20, "positioning": 20, "pace": 20, "stamina": 20 }
            }],
            "competitions": [{
                "id": "league",
                "format": "league_round_robin",
                "legs": 1,
                "tier": 1,
                "teamIds": ["a"]
            }]
        });
        let world = world_from_pack_value(pack, 1, 2026).unwrap();
        let athlete = &world.athletes[0];
        assert_eq!(athlete.ability, 14);
        assert_eq!(athlete.potential, 16);
        assert_eq!(athlete.finishing, 14);
        assert_eq!(athlete.passing, 13);
        assert!(athlete.ability < 20);
    }

    #[test]
    fn spaces_league_and_cup_across_week() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": [
                { "id": "a", "name": "A", "countryId": "BRA" },
                { "id": "b", "name": "B", "countryId": "BRA" },
                { "id": "c", "name": "C", "countryId": "BRA" },
                { "id": "d", "name": "D", "countryId": "BRA" }
            ],
            "athletes": [],
            "competitions": [
                {
                    "id": "bra_league",
                    "format": "league_round_robin",
                    "legs": 1,
                    "tier": 1,
                    "teamIds": ["a", "b", "c", "d"]
                },
                {
                    "id": "bra_copa",
                    "format": "pure_knockout",
                    "legs": 1,
                    "tier": 1,
                    "teamIds": ["a", "b", "c", "d"]
                }
            ]
        });
        let mut world = world_from_pack_value(pack, 1, 2026).unwrap();
        schedule_world_competitions(&mut world);
        let constraints = crate::calendar::ScheduleConstraints::default();
        let mut by_club: std::collections::HashMap<stadion_core::ClubId, Vec<u32>> =
            std::collections::HashMap::new();
        for f in &world.fixtures {
            by_club.entry(f.home).or_default().push(f.day_index);
            by_club.entry(f.away).or_default().push(f.day_index);
        }
        for days in by_club.values_mut() {
            days.sort_unstable();
            for window in days.windows(2) {
                assert!(window[1] > window[0] + constraints.min_days_between_matches);
            }
        }
        let league_days: Vec<_> = world
            .fixtures
            .iter()
            .filter(|f| {
                world.competition_slugs.get(f.competition_id.index()) == Some(&"bra_league".into())
            })
            .map(|f| f.day_index)
            .collect();
        let cup_days: Vec<_> = world
            .fixtures
            .iter()
            .filter(|f| {
                world.competition_slugs.get(f.competition_id.index()) == Some(&"bra_copa".into())
            })
            .map(|f| f.day_index)
            .collect();
        assert!(!league_days.is_empty());
        assert!(!cup_days.is_empty());
        assert!(cup_days.iter().any(|day| !league_days.contains(day)));
    }

    #[test]
    fn schedules_opening_knockout_round_without_standings() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": [
                { "id": "a", "name": "A", "countryId": "BRA" },
                { "id": "b", "name": "B", "countryId": "BRA" },
                { "id": "c", "name": "C", "countryId": "BRA" },
                { "id": "d", "name": "D", "countryId": "BRA" },
                { "id": "e", "name": "E", "countryId": "BRA" },
                { "id": "f", "name": "F", "countryId": "BRA" },
                { "id": "g", "name": "G", "countryId": "BRA" },
                { "id": "h", "name": "H", "countryId": "BRA" }
            ],
            "athletes": [],
            "competitions": [{
                "id": "bra_copa",
                "name": "Copa Nacional do Brasil",
                "format": "pure_knockout",
                "legs": 1,
                "tier": 1,
                "teamIds": ["a", "b", "c", "d", "e", "f", "g", "h"]
            }]
        });
        let mut world = world_from_pack_value(pack, 1, 2026).unwrap();
        assert!(world.standings.is_empty());
        schedule_world_competitions(&mut world);
        assert_eq!(world.fixtures.len(), 4);
        assert!(world.fixtures.iter().all(|f| f.round == 1));
    }

    #[test]
    fn delayed_cup_draw_waits_until_its_calendar_day() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": [
                { "id": "a", "name": "A", "countryId": "BRA" },
                { "id": "b", "name": "B", "countryId": "BRA" },
                { "id": "c", "name": "C", "countryId": "BRA" },
                { "id": "d", "name": "D", "countryId": "BRA" }
            ],
            "athletes": [],
            "competitions": [{
                "id": "bra_copa",
                "name": "Copa Nacional do Brasil",
                "format": "pure_knockout",
                "legs": 1,
                "tier": 1,
                "teamIds": ["a", "b", "c", "d"],
                "cupDraw": { "drawDelayDays": 3, "shuffle": false }
            }]
        });
        let mut world = world_from_pack_value(pack, 1, 2026).unwrap();
        world.live_cup_draws = false;
        schedule_world_competitions(&mut world);
        assert_eq!(
            world.fixtures.len(),
            2,
            "the opening draw is prepared in advance"
        );
        assert!(world
            .fixtures
            .iter()
            .all(|fixture| crate::cup_schedule::fixture_awaits_draw(&world, fixture)));
        assert_eq!(world.cup_draws.len(), 1);
        assert_eq!(world.cup_draws[0].day_index, 4);
        assert_eq!(
            crate::calendar::weekday_of(2026, world.cup_draws[0].day_index),
            1
        );
        assert!(!world.cup_draws[0].done);

        crate::day::advance_days(&mut world, 4);
        assert_eq!(world.day_index, 4);
        assert!(world.cup_draws[0].done);
        assert_eq!(world.fixtures.len(), 2);
        assert!(world.fixtures.iter().all(|fixture| fixture.day_index > 3));

        let last = world
            .fixtures
            .iter()
            .map(|fixture| fixture.day_index)
            .max()
            .unwrap_or(0);
        let days_to_finish = last.saturating_sub(world.day_index) + 1;
        crate::day::advance_days(&mut world, days_to_finish);
        let next = world
            .cup_draws
            .iter()
            .find(|slot| slot.round == 2)
            .expect("next draw");
        let expected = {
            let mut day = last + 3;
            while matches!(crate::calendar::weekday_of(2026, day), 0 | 6) {
                day += 1;
            }
            day
        };
        assert_eq!(next.day_index, expected);
        assert!(!matches!(
            crate::calendar::weekday_of(2026, next.day_index),
            0 | 6
        ));
        assert!(!next.done);
        assert!(world
            .fixtures
            .iter()
            .filter(|fixture| fixture.round == 2)
            .all(|fixture| crate::cup_schedule::fixture_awaits_draw(&world, fixture)));
        assert!(world.fixtures.iter().any(|fixture| fixture.round == 2));
    }

    #[test]
    fn live_campaigns_wait_for_the_draw_ceremony() {
        let pack = json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": [
                { "id": "a", "name": "A", "countryId": "BRA", "regionId": "BRA-SP" },
                { "id": "b", "name": "B", "countryId": "BRA", "regionId": "BRA-RJ" },
                { "id": "c", "name": "C", "countryId": "BRA", "regionId": "BRA-MG" },
                { "id": "d", "name": "D", "countryId": "BRA", "regionId": "BRA-RS" }
            ],
            "athletes": [],
            "competitions": [{
                "id": "bra_copa",
                "name": "Copa Nacional do Brasil",
                "format": "pure_knockout",
                "legs": 1,
                "tier": 1,
                "teamIds": ["a", "b", "c", "d"],
                "cupDraw": { "drawDelayDays": 3, "shuffle": false }
            }]
        });
        let mut world = world_from_pack_value(pack, 1, 2026).unwrap();
        world.live_cup_draws = true;
        schedule_world_competitions(&mut world);
        crate::day::advance_days(&mut world, 3);
        assert_eq!(world.day_index, 3);
        assert!(!world.cup_draws[0].done);
        assert_eq!(world.fixtures.len(), 2);
        assert!(world
            .fixtures
            .iter()
            .all(|fixture| crate::cup_schedule::fixture_awaits_draw(&world, fixture)));
        assert!(crate::view::build_season_shell(&world)
            .fixtures
            .iter()
            .all(|fixture| fixture.competition_id != "bra_copa"));
        assert_eq!(world.cup_draws[0].day_index, 4);

        crate::day::advance_days(&mut world, 1);
        crate::cup_schedule::complete_due_cup_draws(&mut world);
        assert!(world.cup_draws[0].done);
        assert_eq!(world.fixtures.len(), 2);
    }
}
