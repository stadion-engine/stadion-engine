//! SeasonView DTO for the desktop UI (camelCase JSON matching TS `SeasonView`).

use crate::market::estimate_market_value;
use crate::progression::athlete_age_years;
use crate::world::WorldState;
use serde::Serialize;
use stadion_core::ClubId;
use std::collections::BTreeMap;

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
}

#[derive(Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FixtureDayDto {
    pub date: String,
    pub count: u16,
    pub competition_ids: Vec<String>,
    pub competition_names: Vec<String>,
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
    pub crest: ClubCrestDto,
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
        ClubCrestDto::Svg {
            markup: branding.crest_markup.clone(),
        }
    } else if !branding.crest_src.is_empty() {
        ClubCrestDto::Image {
            src: branding.crest_src.clone(),
        }
    } else {
        return None;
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
    if format.contains("knockout") {
        "knockout"
    } else {
        "roundRobin"
    }
}

/// Map dense campaign day index → a display calendar date.
/// Must stay in sync for `current_date` and fixture `scheduled_on`.
fn calendar_date(season_year: u16, day_index: u32) -> String {
    crate::calendar::calendar_date(season_year, day_index)
}

fn fixture_dto(world: &WorldState, fixture: &crate::world::Fixture) -> FixtureViewDto {
    let comp_name = world
        .competitions
        .iter()
        .find(|c| c.id == fixture.competition_id)
        .map(|c| c.name.clone())
        .unwrap_or_default();
    let comp_id = world
        .competition_slugs
        .get(fixture.competition_id.index())
        .cloned()
        .unwrap_or_else(|| fixture.competition_id.to_string());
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
        scheduled_on: calendar_date(world.season_year, fixture.day_index),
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
    if world.playable_nation_ids.is_empty() {
        return true;
    }
    if let Some(nation) = comp.nation_id {
        return world.is_nation_playable(nation);
    }
    // Continental / mixed: keep if any participant is playable.
    comp.club_ids.iter().any(|id| club_is_playable(world, *id))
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
            if c.phases.len() > 1
                && c.parent_slug.is_empty()
                && !world.fixtures.iter().any(|f| f.competition_id == c.id)
            {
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
            CompetitionViewDto {
                id,
                name: c.name.clone(),
                kind: competition_kind(&c.format).into(),
                tier: c.tier,
                reputation: avg_rep,
                participant_ids: c.club_ids.iter().map(|id| club_slug(world, *id)).collect(),
            }
        })
        .collect();

    let current = calendar_date(world.season_year, world.day_index);
    let mut fixtures = Vec::new();
    let mut day_counts: BTreeMap<String, (u16, BTreeMap<String, String>)> = BTreeMap::new();
    let mut last_played = 0_u16;
    let mut total_rounds = 0_u16;
    let mut next_unplayed = u16::MAX;
    let mut any_visible = false;
    let mut any_unplayed = false;
    let mut last_played_date: Option<String> = None;
    let mut match_day = false;

    for fixture in world.fixtures.iter().filter(|fixture| {
        scoped_comp_ids.contains(&fixture.competition_id)
            || club_is_playable(world, fixture.home)
            || club_is_playable(world, fixture.away)
    }) {
        any_visible = true;
        let scheduled = calendar_date(world.season_year, fixture.day_index);
        let dto = fixture_dto(world, fixture);
        let entry = day_counts.entry(scheduled.clone()).or_default();
        entry.0 = entry.0.saturating_add(1);
        entry
            .1
            .entry(dto.competition_id.clone())
            .or_insert_with(|| dto.competition_name.clone());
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
                let involves_managed = match world.managed_club_id {
                    Some(id) => fixture.home == id || fixture.away == id,
                    None => true,
                };
                if involves_managed {
                    match_day = true;
                }
            }
        }
        if detailed {
            fixtures.push(dto);
        }
    }

    let fixture_days = day_counts
        .into_iter()
        .map(|(date, (count, comps))| FixtureDayDto {
            date,
            count,
            competition_ids: comps.keys().cloned().collect(),
            competition_names: comps.values().cloned().collect(),
        })
        .collect();
    let next_round = if any_visible && !any_unplayed {
        total_rounds
    } else if next_unplayed == u16::MAX {
        1
    } else {
        next_unplayed
    };
    let phase = if !any_visible || !any_unplayed {
        "ended"
    } else {
        "playing"
    };

    let managed = world.managed_club_id.map(|id| club_slug(world, id));
    let countries: Vec<_> = world
        .nation_slugs
        .iter()
        .enumerate()
        .filter(|(idx, _)| {
            world.playable_nation_ids.is_empty()
                || world
                    .playable_nation_ids
                    .iter()
                    .any(|id| id.index() == *idx)
        })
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

    let clubs: Vec<_> = world
        .clubs
        .iter()
        .filter(|c| world.playable_nation_ids.is_empty() || world.is_nation_playable(c.nation_id))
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
    }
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
            .map(|(_, rows)| standing_rows(world, rows))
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

/// Fixtures scheduled on one calendar day.
pub fn query_fixtures_on(world: &WorldState, date: &str) -> Vec<FixtureViewDto> {
    world
        .fixtures
        .iter()
        .filter(|fixture| calendar_date(world.season_year, fixture.day_index) == date)
        .filter(|fixture| {
            club_is_playable(world, fixture.home)
                || club_is_playable(world, fixture.away)
                || world.playable_nation_ids.is_empty()
        })
        .map(|fixture| fixture_dto(world, fixture))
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
        })
        .unwrap();
        let view = build_season_view(&world);
        assert!(!view.clubs.is_empty());
        assert!(!view.fixtures.is_empty());
        assert_eq!(view.phase, "playing");
        assert_eq!(view.engine_backend, "rust");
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
                "name": "Copa do Brasil",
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
        })
        .unwrap();
        let view = build_season_view(&world);
        assert_eq!(view.competitions[0].kind, "knockout");
        assert_eq!(view.fixtures.len(), 2);
        assert!(view.standings.is_empty());
        assert!(!view.standings_by_competition_id.contains_key("bra_copa"));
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
        let competition = &shell.competitions[0].id;
        let tables = query_competition_standings(&world, competition).unwrap();
        assert!(tables.contains_key(competition));
    }
}
