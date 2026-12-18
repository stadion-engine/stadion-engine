//! Build a campaign universe inside the Rust process.
//!
//! National pyramids come from the shipped catalog (clubs, competitions, crests).
//! Athletes are generated here from the campaign seed, so the desktop never
//! serializes a squad across the bridge. Authored user packs are folded on top.

use crate::pack::{overlay_pack_json, PackError};
use crate::tactics::tactics_from_strategy;
use crate::world::{Athlete, Club, ClubBranding, Competition, StandingRow, WorldState};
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
        add_nation(
            &mut world,
            nation,
            seed,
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

fn add_nation(
    world: &mut WorldState,
    nation: &CatalogNation,
    seed: u32,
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

    let mut club_ids = Vec::with_capacity(nation.clubs.len());
    for club in &nation.clubs {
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
                crest_markup: club.crest.clone(),
                crest_src: String::new(),
                home_kit_markup: String::new(),
                away_kit_markup: String::new(),
            }),
        });
        generate_squad(
            world,
            athletes,
            id,
            &club.id,
            club.reputation,
            &nation.culture,
            &mut athlete_rng,
        );
    }

    for comp in &nation.competitions {
        let id = comps.intern_competition(&comp.id)?;
        let team_ids: Vec<_> = comp
            .team_ids
            .iter()
            .filter_map(|slug| club_ids.iter().find(|(s, _)| s == slug).map(|(_, id)| *id))
            .collect();
        if team_ids.len() < 2 {
            continue;
        }
        let round_robin = comp.format.contains("round_robin");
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
        });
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

fn generate_squad(
    world: &mut WorldState,
    athletes: &mut IdInterner,
    club_id: stadion_core::ClubId,
    club_slug: &str,
    reputation: u16,
    culture: &str,
    rng: &mut Rng,
) {
    let pools = names();
    let pool = pools
        .get(culture)
        .or_else(|| pools.get("english"))
        .expect("english name pool");
    let squad = 18 + (rng.next_f64() * 5.0).floor() as u32;
    for index in 0..squad {
        let current = {
            let mean = js_round(42.0 + (f64::from(reputation) / 9500.0) * 120.0);
            let jitter = js_round((rng.next_f64() - 0.5) * 24.0);
            (mean + jitter).clamp(38, 180)
        };
        let _potential = (current + js_round(rng.next_f64() * 24.0)).min(200);
        let age = 17 + (rng.next_f64() * 18.0).floor() as u16;
        let _month = 1 + (rng.next_f64() * 12.0).floor() as u32;
        let _day = 1 + (rng.next_f64() * 28.0).floor() as u32;
        let mean_attr = js_round(current as f64 / 2.0);
        let name = format!("{} {}", pick(&pool.first, rng), pick(&pool.last, rng));
        let _contract = (rng.next_f64() * 4.0).floor() as u32;
        let attr = |rng: &mut Rng| {
            let jitter = js_round((rng.next_f64() - 0.5) * 8.0);
            (mean_attr + jitter).clamp(1, 20) as u8
        };
        let finishing = attr(rng);
        let shooting = attr(rng);
        let passing = attr(rng);
        let tackling = attr(rng);
        let positioning = attr(rng);
        let pace = attr(rng);
        let stamina = attr(rng);
        let ability = (current as u8).clamp(1, 20);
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
            potential: ability,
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
        assert_eq!(serie_a.start_month, 4);
        assert_eq!(serie_a.end_month, 12);
        let premier = competition(&world, "eng_div_1");
        let championship = competition(&world, "eng_div_2");
        assert_eq!(premier.relegation_slots, 3);
        assert_eq!(championship.promotion_slots, 3);
        assert_eq!(premier.start_month, 8);
        assert_eq!(premier.end_month, 5);
    }
}
