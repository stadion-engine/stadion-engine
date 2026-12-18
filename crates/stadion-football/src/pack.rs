//! Ingest a resolved DataPack JSON into dense [`WorldState`].

use crate::world::{
    Athlete, Club, ClubBranding, Competition, CompetitionPhase, Fixture, StandingRow, WorldState,
};
use serde::Deserialize;
use stadion_core::{generate_knockout_round, generate_round_robin, IdInterner, InternError};
use thiserror::Error;

fn format_is_round_robin(format: &str) -> bool {
    format == "league_round_robin" || format.contains("round_robin")
}

fn format_is_knockout(format: &str) -> bool {
    format.contains("knockout")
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
        });
    }
    world.club_slugs = clubs.slugs().to_vec();
    world.nation_slugs = nations.slugs().to_vec();

    for row in &pack.athletes {
        let club_id = clubs.club(&row.team_id)?;
        let id = athletes.intern_athlete(&row.id)?;
        let attrs = &row.attributes;
        let finishing = attr_u8(attrs.finishing);
        let ability = if row.current_ability == 0 {
            finishing
        } else {
            row.current_ability.clamp(1, 20)
        };
        world.athletes.push(Athlete {
            id,
            club_id,
            name: row.name.clone().unwrap_or_else(|| row.id.clone()),
            age_days: 25 * 365,
            fatigue: 0,
            ability,
            potential: row.potential_ability.max(ability),
            finishing,
            shooting: attr_u8(attrs.shooting),
            passing: attr_u8(attrs.passing),
            tackling: attr_u8(attrs.tackling),
            positioning: attr_u8(attrs.positioning),
            pace: attr_u8(attrs.pace),
            stamina: attr_u8(attrs.stamina),
            wage: u32::from(ability) * 100,
        });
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
        });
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
        if clubs.get(&team.id).is_some() {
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
        let attrs = &row.attributes;
        let finishing = attr_u8(attrs.finishing);
        let ability = if row.current_ability == 0 {
            finishing
        } else {
            row.current_ability.clamp(1, 20)
        };
        world.athletes.push(Athlete {
            id,
            club_id,
            name: row.name.clone().unwrap_or_else(|| row.id.clone()),
            age_days: 25 * 365,
            fatigue: 0,
            ability,
            potential: row.potential_ability.max(ability),
            finishing,
            shooting: attr_u8(attrs.shooting),
            passing: attr_u8(attrs.passing),
            tackling: attr_u8(attrs.tackling),
            positioning: attr_u8(attrs.positioning),
            pace: attr_u8(attrs.pace),
            stamina: attr_u8(attrs.stamina),
            wage: u32::from(ability) * 100,
        });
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
        });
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
    Ok(())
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
    }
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
    if world.playable_nation_ids.is_empty() {
        return true;
    }
    if let Some(nation) = comp.nation_id {
        return world.is_nation_playable(nation);
    }
    comp.club_ids.iter().any(|id| {
        world
            .clubs
            .get(id.index())
            .is_some_and(|c| world.is_nation_playable(c.nation_id))
    })
}

/// Generate fixtures for in-scope competitions (playable nations).
/// Round-robin leagues get a full calendar; knockout cups get the opening round only
/// (later rounds are advanced after results — same shape as the TS campaign).
///
/// Dates use real-world spacing: league Saturdays, cup Wednesdays, min rest between
/// club matches, and a rolling weekly match cap (see [`crate::ScheduleConstraints`]).
pub fn schedule_world_competitions(world: &mut WorldState) {
    let mut fixtures = Vec::new();
    let mut serial = 0_u32;
    let mut next_comp_id = world.competitions.len() as u32;
    let mut children: Vec<(String, Competition, Option<Vec<StandingRow>>)> = Vec::new();
    let parent_count = world.competitions.len();
    for index in 0..parent_count {
        let comp = &world.competitions[index];
        if !competition_should_schedule(world, comp) {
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
                comp,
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
            generate_knockout_round(comp.id, &comp.club_ids, legs, 1)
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
            });
        }
        serial = serial.wrapping_add(50_000);
    }
    for (slug, comp, rows) in children {
        if let Some(rows) = rows {
            world.standings.push((comp.id, rows));
        }
        world.competition_slugs.push(slug);
        world.competitions.push(comp);
    }
    crate::calendar::assign_fixture_days(
        &mut fixtures,
        &world.competitions,
        world.season_year,
        &crate::calendar::ScheduleConstraints::default(),
    );
    world.fixtures = fixtures;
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
        // Cups should not share the league Saturday skeleton.
        for &cup in &cup_days {
            assert!(!league_days.contains(&cup));
        }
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
                "name": "Copa do Brasil",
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
}
