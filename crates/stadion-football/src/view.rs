//! SeasonView DTO for the desktop UI (camelCase JSON matching TS `SeasonView`).

use crate::market::estimate_market_value;
use crate::progression::athlete_age_years;
use crate::world::WorldState;
use serde::Serialize;
use stadion_core::ClubId;
use std::collections::{BTreeMap, BTreeSet, HashMap};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SeasonViewDto {
    pub seed: u32,
    pub teams: usize,
    pub season_year: u16,
    pub competitions: Vec<CompetitionViewDto>,
    pub standings: Vec<StandingViewDto>,
    pub standings_by_competition_id: BTreeMap<String, Vec<StandingViewDto>>,
    pub clubs: Vec<ClubViewDto>,
    pub fixtures: Vec<FixtureViewDto>,
    pub market_events: Vec<MarketEventViewDto>,
    pub finance_ledger: Vec<serde_json::Value>,
    pub phase: String,
    pub next_round: u16,
    pub total_rounds: u16,
    pub last_played_round: u16,
    pub current_date: String,
    pub season_start_date: String,
    pub winter_date: String,
    pub transfer_window_open: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub managed_club_id: Option<String>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub countries: Vec<CountryViewDto>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub playable_nation_ids: Vec<String>,
    pub engine_backend: String,
    /// One entry per match day. The fixture list itself is loaded per day.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub fixture_days: Vec<FixtureDayDto>,
    /// Unplayed fixtures exist on `current_date`.
    #[serde(default)]
    pub match_day: bool,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_played_date: Option<String>,
    /// Cup draws placed on the calendar.
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub draw_days: Vec<CupDrawDayDto>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CupDrawTieDto {
    pub home_id: String,
    pub away_id: String,
    pub home_name: String,
    pub away_name: String,
    pub scheduled_on: String,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CupDrawClubDto {
    pub id: String,
    pub name: String,
    pub region_id: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub division: Option<u8>,
    pub reputation: u16,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CupDrawPotDto {
    pub index: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub division: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub division_name: Option<String>,
    pub clubs: Vec<CupDrawClubDto>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CupDrawDayDto {
    pub date: String,
    pub competition_id: String,
    pub competition_name: String,
    pub round: u16,
    pub done: bool,
    pub ties: Vec<CupDrawTieDto>,
    pub legs: u8,
    pub entrant_count: u16,
    pub pots: Vec<CupDrawPotDto>,
    pub rules: CupDrawRulesDto,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub bye: Option<CupDrawClubDto>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FixtureDayDto {
    pub date: String,
    pub count: u16,
    pub competition_ids: Vec<String>,
    pub competition_names: Vec<String>,
    /// Match count of each competition on this day. `count` is the day total.
    #[serde(default)]
    pub counts_by_competition_id: BTreeMap<String, u16>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketTargetDto {
    pub club_id: String,
    pub club_name: String,
    pub athlete_id: String,
    pub name: String,
    pub position: String,
    pub current_ability: u8,
    pub potential_ability: u8,
    pub age: u16,
    pub form: f64,
    pub fatigue: u8,
    pub market_value: u32,
    pub wage: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketBoardDto {
    pub club_id: String,
    pub sell: Vec<SquadPlayerDto>,
    pub buy: Vec<MarketTargetDto>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CountryViewDto {
    pub id: String,
    pub name: String,
    pub code: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompetitionViewDto {
    pub id: String,
    pub name: String,
    pub kind: String,
    pub tier: u8,
    pub reputation: u16,
    pub participant_ids: Vec<String>,
    /// Highest knockout round that already has fixtures. Zero before the draw.
    #[serde(default)]
    pub scheduled_rounds: u16,
    /// Last calendar day already assigned in this competition.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub last_fixture_date: Option<String>,
    /// Preferred kickoff weekday, `0` = Sunday … `6` = Saturday.
    #[serde(default)]
    pub preferred_weekday: u8,
    /// Pack format, used to pick the generic competition logo.
    #[serde(default)]
    pub format: String,
    /// Pyramid scope such as `country:BRA` or `region:BRA-RS`.
    #[serde(default, skip_serializing_if = "String::is_empty")]
    pub pyramid_id: String,
    /// Nation code when the competition belongs to one country.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub nation_code: Option<String>,
    /// Pack and engine rules shown on the competition rules tab.
    pub rules: CompetitionRulesDto,
    /// Planned phases of a multi-stage competition, including those not yet drawn.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub calendar: Option<CompetitionCalendarDto>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompetitionCalendarDto {
    pub r#type: String,
    pub start_month: u8,
    pub end_month: u8,
    pub phases: Vec<CompetitionPhaseViewDto>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompetitionPhaseViewDto {
    pub r#type: String,
    pub name: String,
    pub order: u16,
    pub format: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub group_stage: Option<CompetitionPhaseGroupStageDto>,
    pub teams_qualify: u16,
    pub points_carry_over: bool,
    /// Knockout rounds in this phase, including rounds not drawn yet.
    #[serde(default)]
    pub knockout_rounds: u8,
    /// First reserved day of this phase, when the calendar already knows it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub window_start: Option<String>,
    /// Last reserved day of this phase, when the calendar already knows it.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub window_end: Option<String>,
    /// Day the draw of this phase is queued, when it is already on the calendar.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub defined_on: Option<String>,
    /// Last scheduled day of the previous phase, after which this one is defined.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub defined_after: Option<String>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompetitionPhaseGroupStageDto {
    pub group_count: u8,
    pub teams_per_group: u8,
    pub advance_per_group: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub best_runners_up: Option<u8>,
    pub format: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CompetitionRulesDto {
    pub format: String,
    pub legs: u8,
    pub club_count: u16,
    pub points_win: u8,
    pub points_draw: u8,
    pub points_loss: u8,
    /// Ordered table tie-breakers used by the engine.
    pub tiebreakers: Vec<String>,
    pub start_month: u8,
    pub end_month: u8,
    pub start_date: String,
    pub end_date: String,
    pub preferred_weekday: u8,
    pub weekday_spread: u8,
    pub max_matches_per_week: u16,
    pub monday_matches: u8,
    pub sunday_lead_min: u8,
    pub sunday_lead_max: u8,
    pub friday_overflow_max: u8,
    pub last_round_same_day: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub start_day: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub start_weekday: Option<u8>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub start_after: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub start_after_name: Option<String>,
    pub start_offset_days: u8,
    pub end_week_last: bool,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub end_weekday: Option<u8>,
    pub end_offset_days: i16,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub round_months: Vec<u8>,
    #[serde(skip_serializing_if = "Vec::is_empty")]
    pub round_legs: Vec<u8>,
    pub promotion_slots: u8,
    pub relegation_slots: u8,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub promotion_to: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub relegation_to: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub cup_draw: Option<CupDrawRulesDto>,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CupDrawRulesDto {
    pub shuffle: bool,
    pub avoid_same_region_until_teams: u16,
    pub avoid_same_division_until_teams: u16,
    pub opposite_divisions: bool,
    pub penalties_on_draw: bool,
    pub draw_delay_days: u8,
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct StandingViewDto {
    pub participant_id: String,
    pub name: String,
    pub played: u16,
    pub won: u16,
    pub drawn: u16,
    pub lost: u16,
    pub score_for: u16,
    pub score_against: u16,
    pub points: u16,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClubTacticsAxesDto {
    pub mentality: f64,
    pub pressing: f64,
    pub defensive_line: f64,
    pub width: f64,
    pub vertical_spread: f64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SquadPlayerDto {
    pub athlete_id: String,
    pub name: String,
    pub position: String,
    pub current_ability: u8,
    pub potential_ability: u8,
    pub age: u16,
    pub form: f64,
    pub fatigue: u8,
    pub market_value: u32,
    pub wage: u32,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LineupPlayerDto {
    pub athlete_id: String,
    pub name: String,
    pub position: String,
    pub current_ability: u8,
    pub form: f64,
    pub attributes: BTreeMap<String, u8>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LineupSlotDto {
    pub athlete_id: String,
    pub position: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClubViewDto {
    pub id: String,
    pub name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub nation_id: Option<String>,
    pub reputation: u16,
    pub strategy_id: String,
    pub tactics_axes: ClubTacticsAxesDto,
    pub lineup: Vec<LineupPlayerDto>,
    pub preferred_lineup: Vec<LineupSlotDto>,
    pub has_custom_lineup: bool,
    pub preferred_bench: Vec<String>,
    pub has_custom_bench: bool,
    pub squad: Vec<SquadPlayerDto>,
    pub balance: i64,
    pub transfer_budget: i64,
    pub wage_budget: i64,
    pub wage_bill: u32,
    pub squad_value: u32,
    /// Present when the pack (or the nation catalog) supplied a crest.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub graphics: Option<ClubGraphicsDto>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClubGraphicsDto {
    pub primary: String,
    pub secondary: String,
    pub accent: String,
    /// Absent when the UI rebuilds the procedural crest from the club and its colors.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub crest: Option<ClubCrestDto>,
    pub home_kit_markup: String,
    pub away_kit_markup: String,
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "lowercase")]
pub enum ClubCrestDto {
    Svg { markup: String },
    Image { src: String },
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct MarketEventViewDto {
    pub kind: String,
    pub athlete_id: String,
    pub athlete_name: String,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub to_id: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub from_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub to_name: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub fee: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub wage: Option<u32>,
    pub detail: String,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FixtureViewDto {
    pub id: String,
    pub competition_id: String,
    pub competition_name: String,
    pub round: u16,
    pub home_id: String,
    pub away_id: String,
    pub home_name: String,
    pub away_name: String,
    pub home_score: Option<u32>,
    pub away_score: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub home_pens: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub away_pens: Option<u32>,
    /// `1` first leg, `2` return. Absent on single-match ties and league fixtures.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub leg: Option<u8>,
    /// First-leg score oriented to this return fixture's home/away.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub first_leg_home: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub first_leg_away: Option<u32>,
    pub scheduled_on: String,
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
        .map(|c| c.name.clone())
        .unwrap_or_else(|| club_slug(world, id))
}

fn parse_position(raw: &str) -> &'static str {
    match raw.to_ascii_lowercase().as_str() {
        "gk" | "goalkeeper" => "gk",
        "df" | "defender" | "cb" | "fb" | "wb" => "df",
        "mf" | "midfielder" | "cm" | "dm" | "am" | "wm" => "mf",
        "fw" | "forward" | "st" | "winger" => "fw",
        _ => "mf",
    }
}

fn athlete_to_lineup_dto(
    world: &WorldState,
    athlete_id: stadion_core::AthleteId,
    position: &str,
) -> Option<LineupPlayerDto> {
    let a = world.athletes.get(athlete_id.index())?;
    let aid = world
        .athlete_slugs
        .get(a.id.index())
        .cloned()
        .unwrap_or_else(|| a.id.to_string());
    let mut attributes = BTreeMap::new();
    attributes.insert("finishing".into(), a.finishing);
    attributes.insert("shooting".into(), a.shooting);
    attributes.insert("passing".into(), a.passing);
    attributes.insert("tackling".into(), a.tackling);
    attributes.insert("positioning".into(), a.positioning);
    attributes.insert("pace".into(), a.pace);
    attributes.insert("stamina".into(), a.stamina);
    Some(LineupPlayerDto {
        athlete_id: aid,
        name: a.name.clone(),
        position: parse_position(position).into(),
        current_ability: a.ability,
        form: 1.0,
        attributes,
    })
}

fn build_club(
    world: &WorldState,
    club_id: ClubId,
    squad_athletes: &[&crate::world::Athlete],
    detailed: bool,
) -> ClubViewDto {
    let club = &world.clubs[club_id.index()];
    let slug = club_slug(world, club_id);

    let positions = [
        "gk", "df", "df", "df", "df", "mf", "mf", "mf", "fw", "fw", "fw",
    ];
    let (lineup, preferred) = if !detailed {
        (Vec::new(), Vec::new())
    } else if club.has_custom_lineup && club.preferred_lineup.len() == 11 {
        let preferred: Vec<_> = club
            .preferred_lineup
            .iter()
            .map(|s| LineupSlotDto {
                athlete_id: world
                    .athlete_slugs
                    .get(s.athlete_id.index())
                    .cloned()
                    .unwrap_or_else(|| s.athlete_id.to_string()),
                position: parse_position(&s.position).into(),
            })
            .collect();
        let lineup: Vec<_> = club
            .preferred_lineup
            .iter()
            .filter_map(|s| athlete_to_lineup_dto(world, s.athlete_id, &s.position))
            .collect();
        (lineup, preferred)
    } else {
        let mut lineup = Vec::new();
        let mut preferred = Vec::new();
        for (i, position) in positions.iter().enumerate() {
            if let Some(a) = squad_athletes.get(i) {
                if let Some(dto) = athlete_to_lineup_dto(world, a.id, position) {
                    preferred.push(LineupSlotDto {
                        athlete_id: dto.athlete_id.clone(),
                        position: (*position).into(),
                    });
                    lineup.push(dto);
                }
            }
        }
        (lineup, preferred)
    };

    let preferred_bench: Vec<String> = if detailed && club.has_custom_bench {
        club.preferred_bench
            .iter()
            .map(|id| {
                world
                    .athlete_slugs
                    .get(id.index())
                    .cloned()
                    .unwrap_or_else(|| id.to_string())
            })
            .collect()
    } else {
        Vec::new()
    };

    let mut wage_bill = 0_u32;
    let mut squad_value = 0_u32;
    let squad: Vec<_> = if !detailed {
        Vec::new()
    } else {
        squad_athletes
            .iter()
            .map(|a| {
                let aid = world
                    .athlete_slugs
                    .get(a.id.index())
                    .cloned()
                    .unwrap_or_else(|| a.id.to_string());
                let mv = estimate_market_value(a);
                wage_bill = wage_bill.saturating_add(a.wage);
                squad_value = squad_value.saturating_add(mv);
                SquadPlayerDto {
                    athlete_id: aid,
                    name: a.name.clone(),
                    position: "mf".into(),
                    current_ability: a.ability,
                    potential_ability: a.potential,
                    age: athlete_age_years(a),
                    form: 1.0,
                    fatigue: a.fatigue,
                    market_value: mv,
                    wage: a.wage,
                }
            })
            .collect()
    };

    ClubViewDto {
        id: slug,
        name: club.name.clone(),
        nation_id: world.nation_slugs.get(club.nation_id.index()).cloned(),
        reputation: club.reputation,
        strategy_id: club.strategy_id.clone(),
        tactics_axes: ClubTacticsAxesDto {
            mentality: club.tactics.mentality,
            pressing: club.tactics.pressing,
            defensive_line: club.tactics.defensive_line,
            width: club.tactics.width,
            vertical_spread: club.tactics.vertical_spread,
        },
        lineup,
        preferred_lineup: preferred,
        has_custom_lineup: club.has_custom_lineup,
        preferred_bench,
        has_custom_bench: club.has_custom_bench,
        squad,
        balance: club.balance,
        transfer_budget: club.balance / 4,
        wage_budget: i64::from(wage_bill.saturating_mul(2)),
        wage_bill,
        squad_value,
        graphics: club.branding.as_ref().and_then(graphics_dto),
    }
}

fn graphics_dto(branding: &crate::world::ClubBranding) -> Option<ClubGraphicsDto> {
    let crest = if !branding.crest_markup.is_empty() {
        Some(ClubCrestDto::Svg {
            markup: branding.crest_markup.clone(),
        })
    } else if !branding.crest_src.is_empty() {
        Some(ClubCrestDto::Image {
            src: branding.crest_src.clone(),
        })
    } else {
        None
    };
    let empty_kit =
        "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 64 64\" aria-hidden=\"true\"></svg>";
    Some(ClubGraphicsDto {
        primary: branding.primary.clone(),
        secondary: branding.secondary.clone(),
        accent: branding.accent.clone(),
        crest,
        home_kit_markup: if branding.home_kit_markup.is_empty() {
            empty_kit.into()
        } else {
            branding.home_kit_markup.clone()
        },
        away_kit_markup: if branding.away_kit_markup.is_empty() {
            empty_kit.into()
        } else {
            branding.away_kit_markup.clone()
        },
    })
}

fn competition_kind(format: &str) -> &'static str {
    if crate::world::format_is_cup(format) {
        "knockout"
    } else {
        "roundRobin"
    }
}

fn weekday_if_set(value: u8) -> Option<u8> {
    (value <= 6).then_some(value)
}

fn competition_name_for_slug(world: &WorldState, slug: &str) -> Option<String> {
    world
        .competition_slugs
        .iter()
        .position(|item| item == slug)
        .and_then(|index| world.competitions.get(index))
        .map(|competition| competition.name.clone())
}

fn neighbor_league_name(
    world: &WorldState,
    competition: &crate::world::Competition,
    tier: u8,
) -> Option<String> {
    if competition.pyramid_id.is_empty() {
        return None;
    }
    world
        .competitions
        .iter()
        .find(|other| {
            other.pyramid_id == competition.pyramid_id
                && other.tier == tier
                && other.parent_slug.is_empty()
                && !crate::world::format_is_cup(&other.format)
        })
        .map(|other| other.name.clone())
}

fn competition_rules(
    world: &WorldState,
    competition: &crate::world::Competition,
) -> CompetitionRulesDto {
    let (start, end) = crate::calendar::resolved_season_window(
        competition,
        &world.competitions,
        &world.competition_slugs,
        world.season_year,
    );
    let cup = crate::world::format_is_cup(&competition.format);
    CompetitionRulesDto {
        format: competition.format.clone(),
        legs: competition.legs.max(1),
        club_count: competition.club_ids.len() as u16,
        points_win: 3,
        points_draw: 1,
        points_loss: 0,
        tiebreakers: vec!["points".into(), "goalDifference".into(), "goalsFor".into()],
        start_month: competition.start_month,
        end_month: competition.end_month,
        start_date: calendar_date(world.season_year, start),
        end_date: calendar_date(world.season_year, end),
        preferred_weekday: competition.preferred_weekday,
        weekday_spread: competition.weekday_spread,
        max_matches_per_week: competition.max_matches_per_week,
        monday_matches: competition.monday_matches,
        sunday_lead_min: competition.sunday_lead_min,
        sunday_lead_max: competition.sunday_lead_max,
        friday_overflow_max: competition.friday_overflow_max,
        last_round_same_day: competition.last_round_same_day,
        start_day: (competition.start_day > 0).then_some(competition.start_day),
        start_weekday: weekday_if_set(competition.start_weekday),
        start_after: (!competition.start_after.is_empty()).then(|| competition.start_after.clone()),
        start_after_name: competition_name_for_slug(world, &competition.start_after),
        start_offset_days: competition.start_offset_days,
        end_week_last: competition.end_week_last,
        end_weekday: weekday_if_set(competition.end_weekday),
        end_offset_days: competition.end_offset_days,
        round_months: competition.round_months.clone(),
        round_legs: competition.round_legs.clone(),
        promotion_slots: competition.promotion_slots,
        relegation_slots: competition.relegation_slots,
        promotion_to: (competition.promotion_slots > 0 && competition.tier > 1)
            .then(|| neighbor_league_name(world, competition, competition.tier - 1))
            .flatten(),
        relegation_to: (competition.relegation_slots > 0)
            .then(|| neighbor_league_name(world, competition, competition.tier.saturating_add(1)))
            .flatten(),
        cup_draw: cup.then_some(CupDrawRulesDto {
            shuffle: competition.cup_draw.shuffle,
            avoid_same_region_until_teams: competition.cup_draw.avoid_same_region_until_teams,
            avoid_same_division_until_teams: competition.cup_draw.avoid_same_division_until_teams,
            opposite_divisions: competition.cup_draw.opposite_divisions,
            penalties_on_draw: competition.cup_draw.penalties_on_draw,
            draw_delay_days: competition.cup_draw.draw_delay_days,
        }),
    }
}

/// Map dense campaign day index → a display calendar date.
/// Must stay in sync for `current_date` and fixture `scheduled_on`.
fn calendar_date(season_year: u16, day_index: u32) -> String {
    crate::calendar::calendar_date(season_year, day_index)
}

fn phase_is_groups(format: &str) -> bool {
    matches!(
        format,
        "groups" | "split_groups" | "all_groups" | "regional_leagues"
    )
}

fn phase_is_table(format: &str) -> bool {
    matches!(format, "league_phase" | "round_robin" | "league")
}

fn prelim_competition_ids(
    world: &WorldState,
    parent_slug: &str,
) -> Vec<stadion_core::CompetitionId> {
    let prefix = format!("{parent_slug}__PHASE__Prelim__");
    world
        .competition_slugs
        .iter()
        .enumerate()
        .filter(|(_, slug)| slug.starts_with(&prefix))
        .map(|(index, _)| stadion_core::CompetitionId::from_raw(index as u32))
        .collect()
}

fn phase_competition_ids(
    world: &WorldState,
    parent: &crate::world::Competition,
    parent_slug: &str,
    phase: &crate::world::CompetitionPhase,
    first_phase: bool,
) -> Vec<stadion_core::CompetitionId> {
    let prefix = format!("{parent_slug}__PHASE__{}", phase.name);
    let mut ids = Vec::new();
    if first_phase {
        ids.push(parent.id);
    }
    for (index, slug) in world.competition_slugs.iter().enumerate() {
        if slug == &prefix || slug.starts_with(&format!("{prefix}__")) {
            ids.push(stadion_core::CompetitionId::from_raw(index as u32));
        }
    }
    ids
}

fn last_fixture_day(world: &WorldState, ids: &[stadion_core::CompetitionId]) -> Option<u32> {
    world
        .fixtures
        .iter()
        .filter(|fixture| ids.contains(&fixture.competition_id))
        .map(|fixture| fixture.day_index)
        .max()
}

fn pending_draw_day(world: &WorldState, ids: &[stadion_core::CompetitionId]) -> Option<u32> {
    world
        .cup_draws
        .iter()
        .filter(|slot| !slot.done && ids.contains(&slot.competition_id))
        .map(|slot| slot.day_index)
        .min()
}

fn days_in_month(year: i32, month: u8) -> u8 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        2 => 28,
        _ => 30,
    }
}

fn month_span_dates(
    season_year: u16,
    competition: &crate::world::Competition,
    months: &[u8],
) -> Option<(String, String)> {
    let first = *months.first()?;
    let last = *months.last()?;
    if first == 0 || last == 0 || first > 12 || last > 12 {
        return None;
    }
    let start_year =
        if competition.end_month < competition.start_month && first < competition.start_month {
            i32::from(season_year) + 1
        } else {
            i32::from(season_year)
        };
    let end_year =
        if competition.end_month < competition.start_month && last < competition.start_month {
            i32::from(season_year) + 1
        } else {
            i32::from(season_year)
        };
    Some((
        format!("{start_year:04}-{first:02}-01"),
        format!(
            "{end_year:04}-{last:02}-{:02}",
            days_in_month(end_year, last)
        ),
    ))
}

fn prelim_round_ids(
    world: &WorldState,
    parent_slug: &str,
    round_id: &str,
) -> Vec<stadion_core::CompetitionId> {
    let slug = format!("{parent_slug}__PHASE__Prelim__{round_id}");
    world
        .competition_slugs
        .iter()
        .enumerate()
        .filter(|(_, item)| *item == &slug || item.starts_with(&format!("{slug}__")))
        .map(|(index, _)| stadion_core::CompetitionId::from_raw(index as u32))
        .collect()
}

fn prelim_round_end_day(world: &WorldState, parent_slug: &str, round_id: &str) -> Option<u32> {
    let ids = prelim_round_ids(world, parent_slug, round_id);
    last_fixture_day(world, &ids).or_else(|| {
        crate::preliminary::preliminary_round_day_span(world, parent_slug, round_id)
            .map(|(_, end)| end)
    })
}

fn preliminary_phase_views(world: &WorldState, parent_slug: &str) -> Vec<CompetitionPhaseViewDto> {
    let rounds = crate::preliminary::preliminary_rounds_for(parent_slug);
    rounds
        .iter()
        .enumerate()
        .map(|(index, round)| {
            let ids = prelim_round_ids(world, parent_slug, &round.id);
            let span =
                crate::preliminary::preliminary_round_day_span(world, parent_slug, &round.id);
            let (window_start, window_end) = span
                .map(|(start, end)| {
                    (
                        Some(calendar_date(world.season_year, start)),
                        Some(calendar_date(world.season_year, end)),
                    )
                })
                .unwrap_or((None, None));
            let defined_on =
                pending_draw_day(world, &ids).map(|day| calendar_date(world.season_year, day));
            let defined_after = index.checked_sub(1).and_then(|previous| {
                prelim_round_end_day(world, parent_slug, &rounds[previous].id)
                    .map(|day| calendar_date(world.season_year, day))
            });
            let groups = round.format == "centralized_groups";
            let format = if groups {
                "groups".to_string()
            } else {
                "preliminary_knockout".to_string()
            };
            CompetitionPhaseViewDto {
                r#type: format.clone(),
                name: round.id.clone(),
                order: index as u16,
                format,
                group_stage: None,
                teams_qualify: u16::try_from(round.winners).unwrap_or(u16::MAX),
                points_carry_over: false,
                knockout_rounds: u8::from(!groups),
                window_start,
                window_end,
                defined_on,
                defined_after,
            }
        })
        .collect()
}

fn competition_calendar(
    world: &WorldState,
    competition: &crate::world::Competition,
    slug: &str,
) -> Option<CompetitionCalendarDto> {
    if competition.phases.is_empty() {
        return None;
    }
    let mut phases = competition.phases.clone();
    phases.sort_by_key(|phase| phase.order);
    let prelims = preliminary_phase_views(world, slug);
    let last_prelim_end = prelims
        .last()
        .and_then(|phase| prelim_round_end_day(world, slug, &phase.name))
        .map(|day| calendar_date(world.season_year, day));
    let mut views = phases
        .iter()
        .enumerate()
        .map(|(index, phase)| {
            let first_phase = index == 0;
            let ids = phase_competition_ids(world, competition, slug, phase, first_phase);
            let reserved = crate::continental_calendar::phase_reserved_span(
                competition,
                slug,
                phase,
                world.season_year,
            );
            let month_span = if reserved.is_none()
                && !phase_is_groups(&phase.format)
                && !phase_is_table(&phase.format)
            {
                month_span_dates(world.season_year, competition, &competition.round_months)
            } else {
                None
            };
            let (window_start, window_end) = reserved
                .or(month_span)
                .map(|(start, end)| (Some(start), Some(end)))
                .unwrap_or((None, None));
            let defined_on =
                pending_draw_day(world, &ids).map(|day| calendar_date(world.season_year, day));
            let defined_after = if first_phase {
                last_prelim_end.clone().or_else(|| {
                    let prelim_ids = prelim_competition_ids(world, slug);
                    last_fixture_day(world, &prelim_ids)
                        .map(|day| calendar_date(world.season_year, day))
                })
            } else {
                let previous = &phases[index - 1];
                let previous_ids =
                    phase_competition_ids(world, competition, slug, previous, index == 1);
                last_fixture_day(world, &previous_ids)
                    .map(|day| calendar_date(world.season_year, day))
            };
            CompetitionPhaseViewDto {
                r#type: phase.format.clone(),
                name: phase.name.clone(),
                order: phase.order,
                format: phase.format.clone(),
                group_stage: phase_is_groups(&phase.format).then_some(
                    CompetitionPhaseGroupStageDto {
                        group_count: phase.group_count,
                        teams_per_group: phase.teams_per_group,
                        advance_per_group: phase.advance_per_group,
                        best_runners_up: (phase.best_runners_up > 0)
                            .then_some(phase.best_runners_up),
                        format: "round_robin".into(),
                    },
                ),
                teams_qualify: phase.teams_qualify,
                points_carry_over: false,
                knockout_rounds: phase.knockout_rounds,
                window_start,
                window_end,
                defined_on,
                defined_after,
            }
        })
        .collect::<Vec<_>>();
    let mut ordered = prelims;
    ordered.append(&mut views);
    Some(CompetitionCalendarDto {
        r#type: "phased".into(),
        start_month: competition.start_month,
        end_month: competition.end_month,
        phases: ordered,
    })
}

struct CupTieIndex {
    legs: HashMap<u32, u8>,
    first_leg_of: HashMap<u32, u32>,
    fixture_index: HashMap<u32, usize>,
}

/// Two-legged knockout ties: earlier fixture id is the first leg.
fn cup_tie_index(world: &WorldState) -> CupTieIndex {
    let mut by_pair: HashMap<(u32, u16, u32, u32), u32> = HashMap::new();
    for fixture in &world.fixtures {
        by_pair.insert(
            (
                fixture.competition_id.raw(),
                fixture.round,
                fixture.home.raw(),
                fixture.away.raw(),
            ),
            fixture.id.raw(),
        );
    }
    let mut legs = HashMap::new();
    let mut first_leg_of = HashMap::new();
    for fixture in &world.fixtures {
        let reverse = (
            fixture.competition_id.raw(),
            fixture.round,
            fixture.away.raw(),
            fixture.home.raw(),
        );
        if let Some(&other_id) = by_pair.get(&reverse) {
            if other_id < fixture.id.raw() {
                legs.insert(fixture.id.raw(), 2);
                first_leg_of.insert(fixture.id.raw(), other_id);
            } else {
                legs.insert(fixture.id.raw(), 1);
            }
        }
    }
    let mut fixture_index = HashMap::new();
    for (index, fixture) in world.fixtures.iter().enumerate() {
        fixture_index.entry(fixture.id.raw()).or_insert(index);
    }
    CupTieIndex {
        legs,
        first_leg_of,
        fixture_index,
    }
}

/// First-leg score on the return fixture, oriented to its home and away clubs.
fn return_first_leg_score(
    world: &WorldState,
    fixture: &crate::world::Fixture,
    ties: &CupTieIndex,
) -> Option<(u32, u32)> {
    let first_id = *ties.first_leg_of.get(&fixture.id.raw())?;
    let first = world.fixtures.get(*ties.fixture_index.get(&first_id)?)?;
    if !first.played {
        return None;
    }
    Some((first.away_goals, first.home_goals))
}

fn fixture_dto(
    world: &WorldState,
    fixture: &crate::world::Fixture,
    ties: &CupTieIndex,
) -> FixtureViewDto {
    let comp_name = world
        .competitions
        .get(fixture.competition_id.index())
        .filter(|c| c.id == fixture.competition_id)
        .or_else(|| {
            world
                .competitions
                .iter()
                .find(|c| c.id == fixture.competition_id)
        })
        .map(|c| c.name.clone())
        .unwrap_or_default();
    let comp_id = world
        .competition_slugs
        .get(fixture.competition_id.index())
        .cloned()
        .unwrap_or_else(|| fixture.competition_id.to_string());
    let first_leg = return_first_leg_score(world, fixture, ties);
    FixtureViewDto {
        id: format!("fx-{}", fixture.id.raw()),
        competition_id: comp_id,
        competition_name: comp_name,
        round: fixture.round,
        home_id: club_slug(world, fixture.home),
        away_id: club_slug(world, fixture.away),
        home_name: club_name(world, fixture.home),
        away_name: club_name(world, fixture.away),
        home_score: if fixture.played {
            Some(fixture.home_goals)
        } else {
            None
        },
        away_score: if fixture.played {
            Some(fixture.away_goals)
        } else {
            None
        },
        home_pens: if fixture.played {
            fixture.home_pens
        } else {
            None
        },
        away_pens: if fixture.played {
            fixture.away_pens
        } else {
            None
        },
        leg: ties.legs.get(&fixture.id.raw()).copied(),
        first_leg_home: first_leg.map(|(home, _)| home),
        first_leg_away: first_leg.map(|(_, away)| away),
        scheduled_on: crate::carried::fixture_display_date(world, fixture),
    }
}

fn standing_rows(world: &WorldState, rows: &[crate::world::StandingRow]) -> Vec<StandingViewDto> {
    let mut view_rows: Vec<_> = rows
        .iter()
        .map(|r| StandingViewDto {
            participant_id: club_slug(world, r.club_id),
            name: club_name(world, r.club_id),
            played: r.played,
            won: r.won,
            drawn: r.drawn,
            lost: r.lost,
            score_for: r.goals_for,
            score_against: r.goals_against,
            points: r.points,
        })
        .collect();
    view_rows.sort_by(|a, b| {
        b.points
            .cmp(&a.points)
            .then(
                (b.score_for as i32 - b.score_against as i32)
                    .cmp(&(a.score_for as i32 - a.score_against as i32)),
            )
            .then(b.score_for.cmp(&a.score_for))
    });
    view_rows
}

fn squad_player(world: &WorldState, athlete: &crate::world::Athlete) -> SquadPlayerDto {
    let aid = world
        .athlete_slugs
        .get(athlete.id.index())
        .cloned()
        .unwrap_or_else(|| athlete.id.to_string());
    SquadPlayerDto {
        athlete_id: aid,
        name: athlete.name.clone(),
        position: "mf".into(),
        current_ability: athlete.ability,
        potential_ability: athlete.potential,
        age: athlete_age_years(athlete),
        form: 1.0,
        fatigue: athlete.fatigue,
        market_value: estimate_market_value(athlete),
        wage: athlete.wage,
    }
}

fn club_is_playable(world: &WorldState, club_id: ClubId) -> bool {
    world
        .clubs
        .get(club_id.index())
        .is_some_and(|c| world.is_nation_playable(c.nation_id))
}

fn competition_in_view(world: &WorldState, comp: &crate::world::Competition) -> bool {
    crate::depth::competition_visible(world, comp)
}

/// Full season document. Prefer [`build_season_shell`] plus the query functions on the desktop.
pub fn build_season_view(world: &WorldState) -> SeasonViewDto {
    build_season_document(world, true)
}

/// Clock, competitions, and club cards. Squads, tables, and fixtures stay behind queries.
pub fn build_season_shell(world: &WorldState) -> SeasonViewDto {
    build_season_document(world, false)
}

fn build_season_document(world: &WorldState, detailed: bool) -> SeasonViewDto {
    let mut athletes_by_club: Vec<Vec<&crate::world::Athlete>> =
        (0..world.clubs.len()).map(|_| Vec::new()).collect();
    if detailed {
        for athlete in &world.athletes {
            if let Some(bucket) = athletes_by_club.get_mut(athlete.club_id.index()) {
                bucket.push(athlete);
            }
        }
        for squad in &mut athletes_by_club {
            squad.sort_by_key(|a| std::cmp::Reverse(a.ability));
        }
    }

    let scoped_comp_ids: std::collections::BTreeSet<_> = world
        .competitions
        .iter()
        .filter(|c| {
            // Phase and group rows belong to their parent competition and are not separate entries.
            if !c.parent_slug.is_empty() {
                return false;
            }
            competition_in_view(world, c)
        })
        .map(|c| c.id)
        .collect();

    let mut standings_by = BTreeMap::new();
    let mut primary_standings = Vec::new();
    let mut primary_tier = u8::MAX;

    if detailed {
        for (comp_id, rows) in &world.standings {
            if !scoped_comp_ids.contains(comp_id) {
                continue;
            }
            let slug = world
                .competition_slugs
                .get(comp_id.index())
                .cloned()
                .unwrap_or_else(|| comp_id.to_string());
            let mut view_rows: Vec<_> = rows
                .iter()
                .map(|r| StandingViewDto {
                    participant_id: club_slug(world, r.club_id),
                    name: club_name(world, r.club_id),
                    played: r.played,
                    won: r.won,
                    drawn: r.drawn,
                    lost: r.lost,
                    score_for: r.goals_for,
                    score_against: r.goals_against,
                    points: r.points,
                })
                .collect();
            view_rows.sort_by(|a, b| {
                b.points
                    .cmp(&a.points)
                    .then(
                        (b.score_for as i32 - b.score_against as i32)
                            .cmp(&(a.score_for as i32 - a.score_against as i32)),
                    )
                    .then(b.score_for.cmp(&a.score_for))
            });
            if let Some(comp) = world.competitions.iter().find(|c| c.id == *comp_id) {
                if comp.tier < primary_tier {
                    primary_tier = comp.tier;
                    primary_standings = view_rows.clone();
                }
            }
            standings_by.insert(slug, view_rows);
        }
    }

    let mut fixture_progress: BTreeMap<stadion_core::CompetitionId, (u16, u32)> = BTreeMap::new();
    for fixture in &world.fixtures {
        if !scoped_comp_ids.contains(&fixture.competition_id) {
            continue;
        }
        let entry = fixture_progress
            .entry(fixture.competition_id)
            .or_insert((0, 0));
        entry.0 = entry.0.max(fixture.round);
        entry.1 = entry.1.max(fixture.day_index);
    }

    let competitions: Vec<_> = world
        .competitions
        .iter()
        .filter(|c| scoped_comp_ids.contains(&c.id))
        .map(|c| {
            let id = world
                .competition_slugs
                .get(c.id.index())
                .cloned()
                .unwrap_or_else(|| c.id.to_string());
            let avg_rep = if c.club_ids.is_empty() {
                5000
            } else {
                let sum: u32 = c
                    .club_ids
                    .iter()
                    .filter_map(|id| {
                        world
                            .clubs
                            .get(id.index())
                            .map(|cl| u32::from(cl.reputation))
                    })
                    .sum();
                (sum / c.club_ids.len() as u32) as u16
            };
            let progress = fixture_progress.get(&c.id).copied();
            CompetitionViewDto {
                id,
                name: c.name.clone(),
                kind: competition_kind(&c.format).into(),
                tier: c.tier,
                reputation: avg_rep,
                participant_ids: c.club_ids.iter().map(|id| club_slug(world, *id)).collect(),
                scheduled_rounds: progress.map(|(round, _)| round).unwrap_or(0),
                last_fixture_date: progress.map(|(_, day)| calendar_date(world.season_year, day)),
                preferred_weekday: c.preferred_weekday,
                format: c.format.clone(),
                pyramid_id: c.pyramid_id.clone(),
                nation_code: c
                    .nation_id
                    .and_then(|id| world.nation_slugs.get(id.index()).cloned()),
                rules: competition_rules(world, c),
                calendar: competition_calendar(world, c, competition_slug(world, c.id).as_str()),
            }
        })
        .collect();

    let current = calendar_date(world.season_year, world.day_index);
    let mut fixtures = Vec::new();
    let cup_legs = cup_tie_index(world);
    type DayCount = (u16, BTreeMap<String, String>, BTreeMap<String, u16>);
    let mut day_counts: BTreeMap<String, DayCount> = BTreeMap::new();
    let mut last_played = 0_u16;
    let mut total_rounds = 0_u16;
    let mut next_unplayed = u16::MAX;
    let mut any_visible = false;
    let mut any_unplayed = false;
    let mut last_played_date: Option<String> = None;
    let mut match_day = false;

    for fixture in world.fixtures.iter().filter(|fixture| {
        !crate::cup_schedule::fixture_awaits_draw(world, fixture)
            && (scoped_comp_ids.contains(&fixture.competition_id)
                || club_is_playable(world, fixture.home)
                || club_is_playable(world, fixture.away))
    }) {
        any_visible = true;
        let scheduled = crate::carried::fixture_display_date(world, fixture);
        let dto = fixture_dto(world, fixture, &cup_legs);
        let entry = day_counts.entry(scheduled.clone()).or_default();
        entry.0 = entry.0.saturating_add(1);
        entry
            .1
            .entry(dto.competition_id.clone())
            .or_insert_with(|| dto.competition_name.clone());
        let competition_count = entry.2.entry(dto.competition_id.clone()).or_default();
        *competition_count = competition_count.saturating_add(1);
        total_rounds = total_rounds.max(fixture.round);
        if fixture.played {
            last_played = last_played.max(fixture.round);
            last_played_date = Some(match &last_played_date {
                Some(prev) if prev.as_str() > scheduled.as_str() => prev.clone(),
                _ => scheduled.clone(),
            });
        } else {
            any_unplayed = true;
            next_unplayed = next_unplayed.min(fixture.round);
            if scheduled == current {
                if let Some(id) = world.managed_club_id {
                    if fixture.home == id || fixture.away == id {
                        match_day = true;
                    }
                }
            }
        }
        if detailed {
            fixtures.push(dto);
        }
    }

    let fixture_days = day_counts
        .into_iter()
        .map(
            |(date, (count, comps, counts_by_competition_id))| FixtureDayDto {
                date,
                count,
                competition_ids: comps.keys().cloned().collect(),
                competition_names: comps.values().cloned().collect(),
                counts_by_competition_id,
            },
        )
        .collect();
    let next_round = if any_visible && !any_unplayed {
        total_rounds
    } else if next_unplayed == u16::MAX {
        1
    } else {
        next_unplayed
    };
    let pending_draws = world.cup_draws.iter().any(|slot| !slot.done);
    let phase = if crate::postponed::has_postponed_editions(world) {
        "playing"
    } else if !any_visible || (!any_unplayed && !pending_draws) {
        "ended"
    } else {
        "playing"
    };

    let managed = world.managed_club_id.map(|id| club_slug(world, id));
    let countries: Vec<_> = world
        .nation_slugs
        .iter()
        .enumerate()
        .filter(|_| true)
        .map(|(_, slug)| CountryViewDto {
            id: slug.clone(),
            name: slug.clone(),
            code: slug.clone(),
        })
        .collect();
    let playable_nation_ids: Vec<_> = world
        .playable_nation_ids
        .iter()
        .filter_map(|id| world.nation_slugs.get(id.index()).cloned())
        .collect();

    let visible_clubs = crate::depth::visible_club_ids(world);
    let clubs: Vec<_> = world
        .clubs
        .iter()
        .filter(|c| visible_clubs.contains(&c.id))
        .map(|c| {
            let squad = athletes_by_club
                .get(c.id.index())
                .map(|s| s.as_slice())
                .unwrap_or(&[]);
            build_club(world, c.id, squad, detailed)
        })
        .collect();

    SeasonViewDto {
        seed: world.seed,
        teams: clubs.len(),
        season_year: world.season_year,
        competitions,
        standings: primary_standings,
        standings_by_competition_id: standings_by,
        clubs,
        fixtures,
        market_events: world
            .market_events
            .iter()
            .map(|e| MarketEventViewDto {
                kind: e.kind.clone(),
                athlete_id: e.athlete_id.clone(),
                athlete_name: e.athlete_name.clone(),
                from_id: e.from_id.clone(),
                to_id: e.to_id.clone(),
                from_name: e.from_name.clone(),
                to_name: e.to_name.clone(),
                fee: Some(e.fee),
                wage: e.wage,
                detail: e.detail.clone(),
            })
            .collect(),
        finance_ledger: Vec::new(),
        phase: phase.into(),
        next_round,
        total_rounds,
        last_played_round: last_played,
        current_date: calendar_date(world.season_year, world.day_index),
        season_start_date: calendar_date(world.season_year, 0),
        winter_date: calendar_date(world.season_year, 180),
        // MVP: keep the window open while fixtures remain so market UI works.
        transfer_window_open: phase == "playing",
        managed_club_id: managed,
        countries,
        playable_nation_ids,
        engine_backend: "rust".into(),
        fixture_days,
        match_day,
        last_played_date,
        draw_days: cup_draw_days(world),
    }
}

fn cup_draw_days(world: &WorldState) -> Vec<CupDrawDayDto> {
    let ties = cup_tie_index(world);
    let divisions = crate::cup_draw::club_divisions(world);
    world
        .cup_draws
        .iter()
        .map(|slot| {
            let competition = world
                .competitions
                .iter()
                .find(|comp| comp.id == slot.competition_id);
            let competition_id = competition_slug(world, slot.competition_id);
            let competition_name = competition
                .map(|comp| comp.name.clone())
                .unwrap_or_else(|| competition_id.clone());
            let mut drawn = Vec::new();
            {
                for fixture in world.fixtures.iter().filter(|fixture| {
                    fixture.competition_id == slot.competition_id && fixture.round == slot.round
                }) {
                    if ties.legs.get(&fixture.id.raw()) == Some(&2) {
                        continue;
                    }
                    drawn.push(CupDrawTieDto {
                        home_id: club_slug(world, fixture.home),
                        away_id: club_slug(world, fixture.away),
                        home_name: world
                            .clubs
                            .get(fixture.home.index())
                            .map(|club| club.name.clone())
                            .unwrap_or_default(),
                        away_name: world
                            .clubs
                            .get(fixture.away.index())
                            .map(|club| club.name.clone())
                            .unwrap_or_default(),
                        scheduled_on: crate::carried::fixture_display_date(world, fixture),
                    });
                }
            }
            let entrants =
                crate::cup_schedule::entrants_for_round(world, slot.competition_id, slot.round);
            let field = if entrants.is_empty() {
                drawn.len().saturating_mul(2)
            } else {
                entrants.len()
            };
            let legs = competition
                .map(|comp| comp.knockout_legs_for(slot.round, field))
                .unwrap_or(1);
            let pots = cup_draw_pots(world, competition, &entrants, &divisions);
            let paired: BTreeSet<String> = drawn
                .iter()
                .flat_map(|tie| [tie.home_id.clone(), tie.away_id.clone()])
                .collect();
            let bye = if !drawn.is_empty() && entrants.len() % 2 == 1 {
                entrants.iter().find_map(|club| {
                    let id = club_slug(world, *club);
                    (!paired.contains(&id)).then(|| cup_draw_club(world, *club, &divisions))
                })
            } else {
                None
            };
            let rules = competition
                .map(|comp| CupDrawRulesDto {
                    shuffle: comp.cup_draw.shuffle,
                    avoid_same_region_until_teams: comp.cup_draw.avoid_same_region_until_teams,
                    avoid_same_division_until_teams: comp.cup_draw.avoid_same_division_until_teams,
                    opposite_divisions: comp.cup_draw.opposite_divisions,
                    penalties_on_draw: comp.cup_draw.penalties_on_draw,
                    draw_delay_days: comp.cup_draw.draw_delay_days,
                })
                .unwrap_or(CupDrawRulesDto {
                    shuffle: true,
                    avoid_same_region_until_teams: 0,
                    avoid_same_division_until_teams: 0,
                    opposite_divisions: false,
                    penalties_on_draw: true,
                    draw_delay_days: 0,
                });
            CupDrawDayDto {
                date: calendar_date(world.season_year, slot.day_index),
                competition_id,
                competition_name,
                round: slot.round,
                done: slot.done,
                ties: drawn,
                legs,
                entrant_count: field as u16,
                pots,
                rules,
                bye,
            }
        })
        .collect()
}

fn cup_draw_club(
    world: &WorldState,
    club_id: ClubId,
    divisions: &HashMap<ClubId, u8>,
) -> CupDrawClubDto {
    let club = world.clubs.get(club_id.index());
    CupDrawClubDto {
        id: club_slug(world, club_id),
        name: club.map(|row| row.name.clone()).unwrap_or_default(),
        region_id: club.map(|row| row.region_id.clone()).unwrap_or_default(),
        division: divisions.get(&club_id).copied(),
        reputation: club.map(|row| row.reputation).unwrap_or(0),
    }
}

fn cup_draw_pots(
    world: &WorldState,
    competition: Option<&crate::world::Competition>,
    entrants: &[ClubId],
    divisions: &HashMap<ClubId, u8>,
) -> Vec<CupDrawPotDto> {
    let mut grouped: BTreeMap<u8, Vec<CupDrawClubDto>> = BTreeMap::new();
    for &club_id in entrants {
        let club = cup_draw_club(world, club_id, divisions);
        grouped
            .entry(club.division.unwrap_or(u8::MAX))
            .or_default()
            .push(club);
    }
    grouped
        .into_iter()
        .enumerate()
        .map(|(index, (division_key, mut clubs))| {
            clubs.sort_by(|a, b| {
                b.reputation
                    .cmp(&a.reputation)
                    .then_with(|| a.name.cmp(&b.name))
            });
            let division = (division_key != u8::MAX).then_some(division_key);
            let division_name = division.and_then(|tier| {
                competition.and_then(|cup| {
                    neighbor_league_name(world, cup, tier).or_else(|| {
                        world.competitions.iter().find_map(|other| {
                            (other.tier == tier
                                && other.parent_slug.is_empty()
                                && !crate::world::format_is_cup(&other.format)
                                && other.nation_id == cup.nation_id)
                                .then(|| other.name.clone())
                        })
                    })
                })
            });
            CupDrawPotDto {
                index: (index as u8).saturating_add(1),
                division,
                division_name,
                clubs,
            }
        })
        .collect()
}

fn competition_slug(world: &WorldState, id: stadion_core::CompetitionId) -> String {
    world
        .competition_slugs
        .get(id.index())
        .cloned()
        .unwrap_or_else(|| id.to_string())
}

fn club_by_slug(world: &WorldState, slug: &str) -> Option<ClubId> {
    world
        .club_slugs
        .iter()
        .position(|item| item == slug)
        .map(|index| {
            world
                .clubs
                .get(index)
                .map(|club| club.id)
                .unwrap_or(ClubId::from_raw(index as u32))
        })
}

/// Standings for one competition, including group and phase children.
pub fn query_competition_standings(
    world: &WorldState,
    competition_slug_query: &str,
) -> Option<BTreeMap<String, Vec<StandingViewDto>>> {
    let mut tables = BTreeMap::new();
    let mut found = false;
    for comp in &world.competitions {
        let slug = competition_slug(world, comp.id);
        let child = slug == competition_slug_query
            || slug.starts_with(&format!("{competition_slug_query}__"))
            || comp.parent_slug == competition_slug_query;
        if !child {
            continue;
        }
        found = true;
        let rows = world
            .standings
            .iter()
            .find(|(id, _)| *id == comp.id)
            .map(|(_, rows)| {
                if slug.starts_with(crate::world_competitions::CLUB_WORLD_CUP_ID)
                    && slug.contains("__GROUP__")
                {
                    let mut ordered = rows.clone();
                    crate::world_competitions::sort_club_world_cup_table(
                        world,
                        comp.id,
                        &mut ordered,
                    );
                    standing_rows(world, &ordered)
                } else {
                    standing_rows(world, rows)
                }
            })
            .unwrap_or_default();
        tables.insert(slug, rows);
    }
    found.then_some(tables)
}

/// One club, with its squad and lineup.
pub fn query_club(world: &WorldState, club_slug_query: &str) -> Option<ClubViewDto> {
    let club_id = club_by_slug(world, club_slug_query)?;
    let mut squad: Vec<_> = world
        .athletes
        .iter()
        .filter(|athlete| athlete.club_id == club_id)
        .collect();
    squad.sort_by_key(|athlete| std::cmp::Reverse(athlete.ability));
    Some(build_club(world, club_id, &squad, true))
}

fn fixture_is_visible(world: &WorldState, fixture: &crate::world::Fixture) -> bool {
    world
        .competitions
        .get(fixture.competition_id.index())
        .filter(|comp| comp.id == fixture.competition_id)
        .or_else(|| {
            world
                .competitions
                .iter()
                .find(|comp| comp.id == fixture.competition_id)
        })
        .is_some_and(|comp| crate::depth::competition_visible(world, comp))
        && !crate::cup_schedule::fixture_awaits_draw(world, fixture)
}

/// Fixtures scheduled on one calendar day.
pub fn query_fixtures_on(world: &WorldState, date: &str) -> Vec<FixtureViewDto> {
    let cup_legs = cup_tie_index(world);
    world
        .fixtures
        .iter()
        .filter(|fixture| crate::carried::fixture_display_date(world, fixture) == date)
        .filter(|fixture| fixture_is_visible(world, fixture))
        .map(|fixture| fixture_dto(world, fixture, &cup_legs))
        .collect()
}

/// Every visible fixture, used by custom dashboards that list a season slice.
pub fn query_all_visible_fixtures(world: &WorldState) -> Vec<FixtureViewDto> {
    let cup_legs = cup_tie_index(world);
    world
        .fixtures
        .iter()
        .filter(|fixture| fixture_is_visible(world, fixture))
        .map(|fixture| fixture_dto(world, fixture, &cup_legs))
        .collect()
}

/// Every fixture of each competition round that has a match on `date`.
pub fn query_fixtures_for_rounds_on(world: &WorldState, date: &str) -> Vec<FixtureViewDto> {
    let cup_legs = cup_tie_index(world);
    let mut rounds = BTreeSet::new();
    for fixture in &world.fixtures {
        if !fixture_is_visible(world, fixture) {
            continue;
        }
        if crate::carried::fixture_display_date(world, fixture) == date {
            rounds.insert((fixture.competition_id, fixture.round));
        }
    }
    world
        .fixtures
        .iter()
        .filter(|fixture| fixture_is_visible(world, fixture))
        .filter(|fixture| rounds.contains(&(fixture.competition_id, fixture.round)))
        .map(|fixture| fixture_dto(world, fixture, &cup_legs))
        .collect()
}

/// Cheapest 24 players elsewhere, plus the acting club's squad.
pub fn query_market_board(world: &WorldState, club_slug_query: &str) -> Option<MarketBoardDto> {
    let club_id = club_by_slug(world, club_slug_query)?;
    let sell: Vec<_> = world
        .athletes
        .iter()
        .filter(|athlete| athlete.club_id == club_id)
        .map(|athlete| squad_player(world, athlete))
        .collect();
    let mut buy: Vec<_> = world
        .athletes
        .iter()
        .filter(|athlete| athlete.club_id != club_id)
        .map(|athlete| {
            let player = squad_player(world, athlete);
            MarketTargetDto {
                club_id: club_slug(world, athlete.club_id),
                club_name: club_name(world, athlete.club_id),
                athlete_id: player.athlete_id,
                name: player.name,
                position: player.position,
                current_ability: player.current_ability,
                potential_ability: player.potential_ability,
                age: player.age,
                form: player.form,
                fatigue: player.fatigue,
                market_value: player.market_value,
                wage: player.wage,
            }
        })
        .collect();
    buy.sort_by(|a, b| {
        a.market_value
            .cmp(&b.market_value)
            .then(b.current_ability.cmp(&a.current_ability))
    });
    buy.truncate(24);
    Some(MarketBoardDto {
        club_id: club_slug_query.to_string(),
        sell,
        buy,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::campaign::{start_campaign, StartCampaignRequest};

    #[test]
    fn season_view_has_clubs_and_fixtures() {
        let world = start_campaign(StartCampaignRequest {
            seed: 1,
            season_year: 2026,
            merged_pack: None,
            managed_club_slug: Some("bra-porto-alegre-fc".into()),
            playable_nation_slugs: vec![],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let view = build_season_view(&world);
        assert!(!view.clubs.is_empty());
        assert!(!view.fixtures.is_empty());
        assert_eq!(view.phase, "playing");
        assert_eq!(view.engine_backend, "rust");
    }

    #[test]
    fn south_american_continental_calendar_lists_three_preliminary_rounds() {
        let nations = [
            "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
        ];
        let world = start_campaign(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            generate_nation_codes: nations.iter().map(|code| (*code).to_string()).collect(),
            playable_nation_slugs: vec!["BRA".into()],
            continental_codes: vec!["SA".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let shell = build_season_shell(&world);
        let cup = shell
            .competitions
            .iter()
            .find(|competition| competition.id == "sa_continental_cup")
            .expect("south american continental cup");
        let phases = &cup.calendar.as_ref().expect("calendar").phases;
        let names: Vec<&str> = phases.iter().map(|phase| phase.name.as_str()).collect();
        assert_eq!(
            names,
            [
                "sa_t1_qr1",
                "sa_t1_qr2",
                "sa_t1_qr3",
                "Fase de Grupos",
                "Mata-mata"
            ]
        );
        assert_eq!(phases[0].format, "preliminary_knockout");
        assert_eq!(phases[1].format, "preliminary_knockout");
        assert_eq!(phases[2].format, "preliminary_knockout");
        let qr1 = crate::preliminary::preliminary_round_day_span(
            &world,
            "sa_continental_cup",
            "sa_t1_qr1",
        )
        .expect("qr1 window");
        let qr2 = crate::preliminary::preliminary_round_day_span(
            &world,
            "sa_continental_cup",
            "sa_t1_qr2",
        )
        .expect("qr2 window");
        let qr3 = crate::preliminary::preliminary_round_day_span(
            &world,
            "sa_continental_cup",
            "sa_t1_qr3",
        )
        .expect("qr3 window");
        assert_eq!(
            phases[0].window_start.as_deref(),
            Some(calendar_date(world.season_year, qr1.0).as_str())
        );
        assert_eq!(
            phases[0].window_end.as_deref(),
            Some(calendar_date(world.season_year, qr1.1).as_str())
        );
        assert_eq!(
            phases[1].window_start.as_deref(),
            Some(calendar_date(world.season_year, qr2.0).as_str())
        );
        assert_eq!(
            phases[2].window_end.as_deref(),
            Some(calendar_date(world.season_year, qr3.1).as_str())
        );
        assert!(qr1.1 < qr2.0);
        assert!(qr2.1 < qr3.0);
        assert_eq!(
            phases[1].defined_after.as_deref(),
            Some(calendar_date(world.season_year, qr1.1).as_str())
        );
        assert_eq!(
            phases[3].defined_after.as_deref(),
            Some(calendar_date(world.season_year, qr3.1).as_str())
        );
        let club_cup = shell
            .competitions
            .iter()
            .find(|competition| competition.id == "sa_club_cup")
            .expect("south american club cup");
        let club_names: Vec<&str> = club_cup
            .calendar
            .as_ref()
            .expect("club cup calendar")
            .phases
            .iter()
            .map(|phase| phase.name.as_str())
            .collect();
        assert_eq!(club_names[0], "sa_t2_qr1");
        assert!(!club_names.iter().any(|name| name.starts_with("sa_t1_")));
    }

    #[test]
    fn current_date_tracks_day_index_after_advance() {
        let mut world = start_campaign(StartCampaignRequest {
            seed: 1,
            season_year: 2026,
            merged_pack: None,
            managed_club_slug: Some("bra-porto-alegre-fc".into()),
            playable_nation_slugs: vec![],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let before = build_season_view(&world);
        assert_eq!(before.current_date, "2026-01-01");
        crate::day::advance_days(&mut world, 1);
        let after = build_season_view(&world);
        assert_eq!(after.current_date, calendar_date(2026, 1));
        assert_ne!(after.current_date, before.current_date);
        // Next unplayed fixtures should sit on/after the new current date.
        let next = after
            .fixtures
            .iter()
            .find(|f| f.home_score.is_none())
            .expect("fixtures remain");
        assert!(next.scheduled_on >= after.current_date);
    }

    #[test]
    fn knockout_cup_exposes_kind_and_opening_fixtures() {
        let pack = serde_json::json!({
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
                "teamIds": ["a", "b", "c", "d"]
            }]
        });
        let world = start_campaign(StartCampaignRequest {
            seed: 1,
            season_year: 2026,
            merged_pack: Some(pack),
            managed_club_slug: Some("a".into()),
            playable_nation_slugs: vec!["BRA".into()],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let view = build_season_view(&world);
        assert_eq!(view.competitions[0].kind, "knockout");
        assert_eq!(view.competitions[0].format, "pure_knockout");
        assert_eq!(view.competitions[0].nation_code.as_deref(), Some("BRA"));
        assert_eq!(view.competitions[0].scheduled_rounds, 1);
        assert!(view.competitions[0].last_fixture_date.is_some());
        assert_eq!(view.fixtures.len(), 2);
        assert!(view.fixtures.iter().all(|fixture| fixture.leg.is_none()));
        assert!(view.standings.is_empty());
        assert!(!view.standings_by_competition_id.contains_key("bra_copa"));
    }

    #[test]
    fn two_legged_cup_fixtures_expose_first_and_return_legs() {
        let pack = serde_json::json!({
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
                "legs": 2,
                "teamIds": ["a", "b", "c", "d"]
            }]
        });
        let world = start_campaign(StartCampaignRequest {
            seed: 1,
            season_year: 2026,
            merged_pack: Some(pack),
            managed_club_slug: Some("a".into()),
            playable_nation_slugs: vec!["BRA".into()],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let view = build_season_view(&world);
        let first: Vec<_> = view
            .fixtures
            .iter()
            .filter(|fixture| fixture.leg == Some(1))
            .collect();
        let second: Vec<_> = view
            .fixtures
            .iter()
            .filter(|fixture| fixture.leg == Some(2))
            .collect();
        assert_eq!(first.len(), 2);
        assert_eq!(second.len(), 2);
        for opening in &first {
            let reply = second.iter().find(|fixture| {
                fixture.home_id == opening.away_id && fixture.away_id == opening.home_id
            });
            assert!(reply.is_some(), "each first leg has a return");
        }
        assert!(view
            .fixtures
            .iter()
            .all(|fixture| fixture.first_leg_home.is_none() && fixture.first_leg_away.is_none()));
    }

    #[test]
    fn return_leg_exposes_the_first_leg_score() {
        let pack = serde_json::json!({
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
                "legs": 2,
                "teamIds": ["a", "b", "c", "d"]
            }]
        });
        let mut world = start_campaign(StartCampaignRequest {
            seed: 1,
            season_year: 2026,
            merged_pack: Some(pack),
            managed_club_slug: Some("a".into()),
            playable_nation_slugs: vec!["BRA".into()],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let first_ids: Vec<u32> = world
            .fixtures
            .iter()
            .filter(|fixture| {
                world.fixtures.iter().any(|other| {
                    other.competition_id == fixture.competition_id
                        && other.round == fixture.round
                        && other.home == fixture.away
                        && other.away == fixture.home
                        && other.id.raw() > fixture.id.raw()
                })
            })
            .map(|fixture| fixture.id.raw())
            .collect();
        assert_eq!(first_ids.len(), 2);
        for fixture in &mut world.fixtures {
            if first_ids.contains(&fixture.id.raw()) {
                fixture.played = true;
                fixture.home_goals = 2;
                fixture.away_goals = 1;
            }
        }
        let view = build_season_view(&world);
        let returns: Vec<_> = view
            .fixtures
            .iter()
            .filter(|fixture| fixture.leg == Some(2))
            .collect();
        assert_eq!(returns.len(), 2);
        for fixture in returns {
            assert_eq!(fixture.first_leg_home, Some(1));
            assert_eq!(fixture.first_leg_away, Some(2));
        }
        assert!(view
            .fixtures
            .iter()
            .filter(|fixture| fixture.leg == Some(1))
            .all(|fixture| fixture.first_leg_home.is_none()));
    }

    #[test]
    fn shell_omits_squads_and_fixtures_until_queried() {
        let world = start_campaign(StartCampaignRequest {
            seed: 1,
            season_year: 2026,
            merged_pack: None,
            managed_club_slug: Some("bra-porto-alegre-fc".into()),
            playable_nation_slugs: vec![],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let shell = build_season_shell(&world);
        assert!(shell.fixtures.is_empty());
        assert!(shell.standings.is_empty());
        assert!(shell.clubs.iter().all(|club| club.squad.is_empty()));
        assert!(!shell.fixture_days.is_empty());
        let date = shell.fixture_days[0].date.clone();
        let day = query_fixtures_on(&world, &date);
        assert!(!day.is_empty());
        assert!(day.iter().all(|fixture| fixture.scheduled_on == date));
        let all = query_all_visible_fixtures(&world);
        assert!(all.len() >= day.len());
        let round = query_fixtures_for_rounds_on(&world, &date);
        assert!(round.len() >= day.len());
        assert!(day
            .iter()
            .all(|fixture| round.iter().any(|row| row.id == fixture.id)));
        let keys: std::collections::BTreeSet<_> = day
            .iter()
            .map(|fixture| (fixture.competition_id.clone(), fixture.round))
            .collect();
        assert!(round
            .iter()
            .all(|fixture| { keys.contains(&(fixture.competition_id.clone(), fixture.round)) }));
        let first = &shell.fixture_days[0];
        let per_competition: u16 = first.counts_by_competition_id.values().copied().sum();
        assert_eq!(per_competition, first.count);
        let competition = &shell.competitions[0].id;
        let tables = query_competition_standings(&world, competition).unwrap();
        assert!(tables.contains_key(competition));
    }

    #[test]
    fn observer_shell_is_never_a_match_day() {
        let mut observer = start_campaign(StartCampaignRequest {
            seed: 1,
            season_year: 2026,
            merged_pack: None,
            managed_club_slug: None,
            playable_nation_slugs: vec!["BRA".into()],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let mut manager = start_campaign(StartCampaignRequest {
            seed: 1,
            season_year: 2026,
            merged_pack: None,
            managed_club_slug: Some("bra-porto-alegre-fc".into()),
            playable_nation_slugs: vec![],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();

        let mut saw_fixture_day = false;
        let mut saw_managed_match = false;
        for _ in 0..90 {
            let observer_today = observer
                .fixtures
                .iter()
                .any(|fixture| !fixture.played && fixture.day_index == observer.day_index);
            if observer_today {
                saw_fixture_day = true;
                assert!(!build_season_shell(&observer).match_day);
            }

            let managed = manager.managed_club_id.expect("managed club");
            let manager_today = manager.fixtures.iter().any(|fixture| {
                !fixture.played
                    && fixture.day_index == manager.day_index
                    && (fixture.home == managed || fixture.away == managed)
            });
            assert_eq!(build_season_shell(&manager).match_day, manager_today);
            saw_managed_match |= manager_today;

            if saw_fixture_day && saw_managed_match {
                break;
            }
            crate::day::advance_days(&mut observer, 1);
            crate::day::advance_days(&mut manager, 1);
        }
        assert!(saw_fixture_day);
        assert!(saw_managed_match);
    }

    #[test]
    fn fixture_day_keeps_each_league_count() {
        let pack = serde_json::json!({
            "manifest": { "sport": "football", "scope": { "countryCode": "BRA" } },
            "teams": [
                { "id": "a1", "name": "A1", "countryId": "BRA" },
                { "id": "a2", "name": "A2", "countryId": "BRA" },
                { "id": "a3", "name": "A3", "countryId": "BRA" },
                { "id": "a4", "name": "A4", "countryId": "BRA" },
                { "id": "b1", "name": "B1", "countryId": "BRA" },
                { "id": "b2", "name": "B2", "countryId": "BRA" },
                { "id": "b3", "name": "B3", "countryId": "BRA" },
                { "id": "b4", "name": "B4", "countryId": "BRA" }
            ],
            "athletes": [],
            "competitions": [
                {
                    "id": "serie_a",
                    "name": "Série A",
                    "format": "league_round_robin",
                    "legs": 1,
                    "tier": 1,
                    "teamIds": ["a1", "a2", "a3", "a4"]
                },
                {
                    "id": "serie_b",
                    "name": "Série B",
                    "format": "league_round_robin",
                    "legs": 1,
                    "tier": 2,
                    "teamIds": ["b1", "b2", "b3", "b4"]
                }
            ]
        });
        let world = start_campaign(StartCampaignRequest {
            seed: 1,
            season_year: 2026,
            merged_pack: Some(pack),
            managed_club_slug: Some("a1".into()),
            playable_nation_slugs: vec!["BRA".into()],
            generate_nation_codes: vec![],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let shell = build_season_shell(&world);
        let first = shell
            .fixture_days
            .iter()
            .find(|day| day.competition_ids.iter().any(|id| id == "serie_a"))
            .expect("serie a match day");
        let serie_a = first
            .counts_by_competition_id
            .get("serie_a")
            .copied()
            .unwrap_or(0);
        let serie_b = first
            .counts_by_competition_id
            .get("serie_b")
            .copied()
            .unwrap_or(0);
        assert_eq!(first.count, serie_a + serie_b);
        assert!(serie_a >= 1);
        let serie_a_total: u16 = shell
            .fixture_days
            .iter()
            .map(|day| {
                day.counts_by_competition_id
                    .get("serie_a")
                    .copied()
                    .unwrap_or(0)
            })
            .sum();
        let serie_b_total: u16 = shell
            .fixture_days
            .iter()
            .map(|day| {
                day.counts_by_competition_id
                    .get("serie_b")
                    .copied()
                    .unwrap_or(0)
            })
            .sum();
        assert_eq!(serie_a_total, 6);
        assert_eq!(serie_b_total, 6);
    }

    #[test]
    fn shell_leagues_keep_participants_for_cup_division_badges() {
        let mut world = start_campaign(StartCampaignRequest {
            seed: 42,
            season_year: 2026,
            merged_pack: None,
            managed_club_slug: Some("bra_sao_paulo".into()),
            playable_nation_slugs: vec!["BRA".into()],
            generate_nation_codes: vec!["BRA".into()],
            user_packs: vec![],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap();
        let copa_id = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "bra_copa")
            .expect("bra_copa") as u32;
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
        let shell = build_season_shell(&world);
        let serie_a = shell
            .competitions
            .iter()
            .find(|competition| competition.id == "bra_serie_a")
            .expect("serie a");
        assert_eq!(serie_a.kind, "roundRobin");
        assert_eq!(serie_a.tier, 1);
        assert_eq!(serie_a.participant_ids.len(), 20);
        assert_eq!(serie_a.rules.promotion_slots, 0);
        assert_eq!(serie_a.rules.relegation_slots, 4);
        assert_eq!(serie_a.rules.start_date, "2026-01-25");
        assert_eq!(serie_a.rules.end_date, "2026-11-22");
        assert_eq!(serie_a.rules.monday_matches, 1);
        assert!(serie_a.rules.last_round_same_day);
        assert_eq!(
            serie_a.rules.tiebreakers,
            vec!["points", "goalDifference", "goalsFor"]
        );
        let serie_b = shell
            .competitions
            .iter()
            .find(|competition| competition.id == "bra_serie_b")
            .expect("serie b");
        assert_eq!(serie_b.rules.promotion_slots, 4);
        assert_eq!(
            serie_b.rules.promotion_to.as_deref(),
            Some("Divisão 1 · Brasil")
        );
        let pending = start_campaign(StartCampaignRequest {
            seed: 42,
            season_year: 2026,
            merged_pack: None,
            managed_club_slug: Some("bra_sao_paulo".into()),
            playable_nation_slugs: vec!["BRA".into()],
            generate_nation_codes: vec!["BRA".into()],
            user_packs: vec![],
            live_cup_draws: true,
            ..Default::default()
        })
        .unwrap();
        let mut pending = pending;
        let draw_day = pending
            .cup_draws
            .iter()
            .find(|slot| slot.round == 1)
            .expect("opening draw")
            .day_index;
        assert!(!matches!(
            crate::calendar::weekday_of(2026, draw_day),
            0 | 6
        ));
        let skip = draw_day.saturating_sub(pending.day_index);
        if skip > 0 {
            crate::day::advance_days(&mut pending, skip);
        }
        let pending_shell = build_season_shell(&pending);
        let pending_draw = pending_shell
            .draw_days
            .iter()
            .find(|draw| draw.competition_id == "bra_copa")
            .expect("pending cup draw");
        assert!(!pending_draw.done);
        assert!(
            !pending_draw.ties.is_empty(),
            "pending draw should already have its pairings"
        );
        assert!(pending_draw.entrant_count >= 64);
        assert!(!pending_draw.pots.is_empty());
        assert!(pending_draw.pots.iter().any(|pot| pot.division == Some(1)));
        crate::cup_schedule::complete_due_cup_draws(&mut pending);
        let drawn_shell = build_season_shell(&pending);
        let drawn = drawn_shell
            .draw_days
            .iter()
            .find(|draw| draw.competition_id == "bra_copa")
            .expect("completed cup draw");
        assert!(drawn.done);
        assert!(!drawn.ties.is_empty());
        assert!(drawn
            .ties
            .iter()
            .all(|tie| tie.scheduled_on.as_str() >= "2026-02-01"));

        let cup = shell
            .competitions
            .iter()
            .find(|competition| competition.id == "bra_copa")
            .expect("cup");
        assert_eq!(cup.rules.round_months, vec![2, 4, 6, 8, 9, 10, 11]);
        assert_eq!(cup.rules.end_date, "2026-11-29");
        assert_eq!(
            cup.rules
                .cup_draw
                .as_ref()
                .map(|rules| rules.draw_delay_days),
            Some(3)
        );
        let draw_day = world
            .cup_draws
            .iter()
            .find(|slot| competition_slug(&world, slot.competition_id) == "bra_copa")
            .map(|slot| slot.day_index)
            .unwrap_or(world.day_index);
        let days_until_draw = draw_day.saturating_sub(world.day_index);
        crate::day::advance_days(&mut world, days_until_draw);
        crate::cup_schedule::complete_due_cup_draws(&mut world);
        let shell = build_season_shell(&world);
        let cup_day = shell
            .fixture_days
            .iter()
            .find(|day| day.competition_ids.iter().any(|id| id == "bra_copa"))
            .expect("cup day");
        let fixtures = query_fixtures_on(&world, &cup_day.date);
        let cup = fixtures
            .iter()
            .find(|fixture| fixture.competition_id == "bra_copa")
            .expect("cup fixture");
        let league_clubs: std::collections::BTreeSet<_> = shell
            .competitions
            .iter()
            .filter(|competition| competition.kind == "roundRobin")
            .flat_map(|competition| competition.participant_ids.iter().cloned())
            .collect();
        assert!(league_clubs.contains(&cup.home_id));
        assert!(league_clubs.contains(&cup.away_id));
    }
}
