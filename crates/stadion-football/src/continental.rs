//! Continental club competitions built from the clubs of the national leagues.

use crate::world::{Competition, CompetitionPhase, StandingRow, WorldState};
use stadion_core::{ClubId, CompetitionId};

struct ContinentalDef {
    code: &'static str,
    id: &'static str,
    name: &'static str,
    countries: &'static [&'static str],
    total_teams: usize,
    group_count: u8,
    teams_per_group: u8,
    advance_per_group: u8,
    legs: u8,
    start_month: u8,
    end_month: u8,
}

const DEFS: &[ContinentalDef] = &[
    ContinentalDef {
        code: "SA",
        id: "sa_continental_cup",
        name: "Copa dos Campeões da América do Sul",
        countries: &[
            "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
        ],
        total_teams: 16,
        group_count: 4,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 2,
        start_month: 3,
        end_month: 11,
    },
    ContinentalDef {
        code: "EU",
        id: "eu_continental_cup",
        name: "European Champions Cup",
        countries: &[
            "ALB", "GER", "AND", "ARM", "AUT", "AZE", "BEL", "BLR", "BUL", "CYP", "CRO", "DEN",
            "SCO", "SVK", "SVN", "ESP", "EST", "FIN", "FRA", "WAL", "GEO", "GRE", "HUN", "ENG",
            "IRL", "NIR", "ISL", "ITA", "KOS", "LVA", "LIE", "LTU", "LUX", "MKD", "MLT", "MDA",
            "MCO", "MNE", "NOR", "POL", "POR", "ROU", "RUS", "SMR", "SRB", "SWE", "SUI", "TUR",
            "UKR",
        ],
        total_teams: 32,
        group_count: 8,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 2,
        start_month: 9,
        end_month: 5,
    },
    ContinentalDef {
        code: "NA",
        id: "na_continental_cup",
        name: "Copa de Campeones Norte-Centroamérica",
        countries: &[
            "BAH", "BRB", "BLZ", "CAN", "CRC", "CUB", "DMA", "SLV", "GRN", "GUA", "HAI", "HON",
            "JAM", "MEX", "NCA", "PAN", "LCA",
        ],
        total_teams: 16,
        group_count: 4,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 2,
        start_month: 2,
        end_month: 10,
    },
    ContinentalDef {
        code: "AS",
        id: "as_continental_cup",
        name: "Asian Continental Champions Cup",
        countries: &[
            "AFG", "KSA", "BHR", "BAN", "BRU", "BTN", "CAM", "QAT", "KAZ", "CHN", "SGP", "KOR",
            "PRK", "PHI", "YEM", "IND", "IDN", "IRN", "IRQ", "ISR", "JPN", "JOR", "KUW", "LAO",
            "LBN", "MAS", "MDV", "MYA", "MNG", "NEP", "OMA", "PAK", "PLE", "KGZ", "SYR", "SRI",
            "THA", "TPE", "TJK", "TLS", "TKM", "UZB", "VIE",
        ],
        total_teams: 16,
        group_count: 4,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 2,
        start_month: 9,
        end_month: 5,
    },
    ContinentalDef {
        code: "AF",
        id: "af_continental_cup",
        name: "African Continental Champions Cup",
        countries: &[
            "RSA", "ANG", "ALG", "BEN", "BOT", "BFA", "BDI", "CPV", "CMR", "CHA", "COM", "CGO",
            "CIV", "DJI", "EGY", "ERI", "SWZ", "ETH", "GAB", "GAM", "GHA", "GUI", "GNB", "LES",
            "LBR", "LBY", "MAD", "MWI", "MLI", "MAR", "MTN", "MRI", "MOZ", "NAM", "NIG", "NGA",
            "KEN", "COD", "RWA", "SEN", "SLE", "SEY", "SOM", "SUD", "SSD", "TAN", "TOG", "TUN",
            "UGA", "ZAM", "ZIM",
        ],
        total_teams: 16,
        group_count: 4,
        teams_per_group: 4,
        advance_per_group: 2,
        legs: 2,
        start_month: 9,
        end_month: 5,
    },
    ContinentalDef {
        code: "OC",
        id: "oc_continental_cup",
        name: "Oceania Champions Cup",
        countries: &[
            "AUS", "FIJ", "KIR", "FSM", "NRU", "NZL", "PLW", "SAM", "TGA", "TUV", "VAN",
        ],
        total_teams: 8,
        group_count: 0,
        teams_per_group: 0,
        advance_per_group: 0,
        legs: 1,
        start_month: 3,
        end_month: 9,
    },
];

fn definition(code: &str) -> Option<&'static ContinentalDef> {
    DEFS.iter()
        .find(|def| def.code.eq_ignore_ascii_case(code.trim()))
}

fn nation_index(world: &WorldState, code: &str) -> Option<usize> {
    world
        .nation_slugs
        .iter()
        .position(|slug| slug.eq_ignore_ascii_case(code))
}

fn top_division(world: &WorldState, nation: usize) -> Option<&Competition> {
    world
        .competitions
        .iter()
        .filter(|comp| {
            comp.parent_slug.is_empty()
                && comp.nation_id.is_some_and(|id| id.index() == nation)
                && comp.format.contains("round_robin")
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
                    right
                        .points
                        .cmp(&left.points)
                        .then_with(|| {
                            (i32::from(right.goals_for) - i32::from(right.goals_against))
                                .cmp(&(i32::from(left.goals_for) - i32::from(left.goals_against)))
                        })
                        .then(right.goals_for.cmp(&left.goals_for))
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

fn league_weight(world: &WorldState, league: &Competition) -> u32 {
    let mut reps: Vec<u32> = league
        .club_ids
        .iter()
        .filter_map(|club| {
            world
                .clubs
                .get(club.index())
                .map(|club| u32::from(club.reputation))
        })
        .collect();
    reps.sort_unstable_by(|left, right| right.cmp(left));
    reps.into_iter().take(4).sum()
}

fn allocate_slots(
    world: &WorldState,
    leagues: &[(usize, &Competition)],
    total: usize,
) -> Vec<usize> {
    let count = leagues.len();
    if count == 0 {
        return Vec::new();
    }
    let mut slots = vec![0usize; count];
    if count >= total {
        let mut order: Vec<usize> = (0..count).collect();
        order.sort_by(|&left, &right| {
            league_weight(world, leagues[right].1)
                .cmp(&league_weight(world, leagues[left].1))
                .then(left.cmp(&right))
        });
        for index in order.into_iter().take(total) {
            slots[index] = 1;
        }
        return slots;
    }

    slots.fill(1);
    let mut remaining = total - count;
    let weights: Vec<u32> = leagues
        .iter()
        .map(|(_, league)| league_weight(world, league).max(1))
        .collect();
    while remaining > 0 {
        let mut best = None;
        let mut best_score = f64::MIN;
        for index in 0..count {
            let capacity = leagues[index].1.club_ids.len();
            if slots[index] >= capacity || slots[index] >= 4 {
                continue;
            }
            let score = f64::from(weights[index]) / (slots[index] as f64 + 1.0);
            if score > best_score {
                best_score = score;
                best = Some(index);
            }
        }
        let Some(index) = best else {
            break;
        };
        slots[index] += 1;
        remaining -= 1;
    }
    slots
}

fn qualifiers(world: &WorldState, def: &ContinentalDef, use_table: bool) -> Vec<ClubId> {
    let leagues: Vec<(usize, &Competition)> = def
        .countries
        .iter()
        .filter_map(|code| nation_index(world, code))
        .filter_map(|nation| top_division(world, nation).map(|league| (nation, league)))
        .collect();
    let slots = allocate_slots(world, &leagues, def.total_teams);
    let mut picked = Vec::new();
    for ((_, league), slots) in leagues.iter().zip(slots) {
        for club in ranked_clubs(world, league, use_table)
            .into_iter()
            .take(slots)
        {
            if !picked.contains(&club) {
                picked.push(club);
            }
        }
    }
    picked
}

fn phases(def: &ContinentalDef) -> Vec<CompetitionPhase> {
    if def.group_count == 0 {
        return vec![CompetitionPhase {
            name: "Knockout".into(),
            order: 1,
            format: "knockout".into(),
            group_count: 0,
            teams_per_group: 0,
            advance_per_group: 0,
            best_runners_up: 0,
            knockout_rounds: 3,
            two_legged: def.legs > 1,
            round_legs: Vec::new(),
            teams_qualify: 1,
        }];
    }
    let advance = u16::from(def.group_count) * u16::from(def.advance_per_group);
    vec![
        CompetitionPhase {
            name: "Group Stage".into(),
            order: 1,
            format: "groups".into(),
            group_count: def.group_count,
            teams_per_group: def.teams_per_group,
            advance_per_group: def.advance_per_group,
            best_runners_up: 0,
            knockout_rounds: 0,
            two_legged: def.legs > 1,
            round_legs: Vec::new(),
            teams_qualify: advance,
        },
        CompetitionPhase {
            name: "Knockout".into(),
            order: 2,
            format: "knockout".into(),
            group_count: 0,
            teams_per_group: 0,
            advance_per_group: 0,
            best_runners_up: 0,
            knockout_rounds: if advance >= 8 { 3 } else { 2 },
            two_legged: def.legs > 1,
            round_legs: Vec::new(),
            teams_qualify: 1,
        },
    ]
}

/// Add the requested continental competitions, using clubs from national top divisions.
pub fn add_continental_competitions(world: &mut WorldState, codes: &[String]) {
    for code in codes {
        let Some(def) = definition(code) else {
            continue;
        };
        let clubs = qualifiers(world, def, false);
        if clubs.len() < 4 {
            continue;
        }
        if let Some(index) = world
            .competition_slugs
            .iter()
            .position(|slug| slug == def.id)
        {
            if let Some(comp) = world
                .competitions
                .iter_mut()
                .find(|comp| comp.id.raw() as usize == index)
            {
                comp.club_ids = clubs;
                comp.nation_id = None;
                comp.pyramid_id = format!("continental:{}", def.code);
            }
            continue;
        }
        let Some(template) = world
            .competitions
            .iter()
            .find(|comp| comp.parent_slug.is_empty())
            .cloned()
        else {
            continue;
        };
        let id = CompetitionId::from_raw(world.competitions.len() as u32);
        let mut comp = template;
        comp.id = id;
        comp.nation_id = None;
        comp.tier = 1;
        comp.legs = def.legs;
        comp.club_ids = clubs;
        comp.name = def.name.into();
        comp.format = if def.group_count == 0 {
            "pure_knockout".into()
        } else {
            "league_cup_hybrid".into()
        };
        comp.phases = phases(def);
        comp.parent_slug.clear();
        comp.promotion_slots = 0;
        comp.relegation_slots = 0;
        comp.pyramid_id = format!("continental:{}", def.code);
        comp.start_month = def.start_month;
        comp.end_month = def.end_month;
        comp.start_after.clear();
        comp.preferred_weekday = 2;
        world.competitions.push(comp);
        world.competition_slugs.push(def.id.into());
    }
}

/// Refresh continental entrants from the final tables of the season that just ended.
pub fn refresh_continental_qualifiers(world: &mut WorldState) {
    let present: Vec<&'static ContinentalDef> = DEFS
        .iter()
        .filter(|def| world.competition_slugs.iter().any(|slug| slug == def.id))
        .collect();
    for def in present {
        let clubs = qualifiers(world, def, true);
        if clubs.len() < 4 {
            continue;
        }
        let Some(index) = world
            .competition_slugs
            .iter()
            .position(|slug| slug == def.id)
        else {
            continue;
        };
        if let Some(comp) = world
            .competitions
            .iter_mut()
            .find(|comp| comp.id.raw() as usize == index)
        {
            comp.club_ids = clubs;
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::campaign::{start_campaign, StartCampaignRequest};
    use crate::view::{build_season_shell, query_competition_standings};

    fn south_america(playable: &[&str]) -> crate::world::WorldState {
        let nations = [
            "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
        ];
        start_campaign(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            generate_nation_codes: nations.iter().map(|code| (*code).to_string()).collect(),
            playable_nation_slugs: playable.iter().map(|code| (*code).to_string()).collect(),
            continental_codes: vec!["SA".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .unwrap()
    }

    #[test]
    fn brazil_only_playable_loads_south_american_continental_cup() {
        let world = south_america(&["BRA"]);
        let view = build_season_shell(&world);
        let parent = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "sa_continental_cup")
            .and_then(|index| {
                world
                    .competitions
                    .iter()
                    .find(|comp| comp.id.raw() as usize == index)
            })
            .expect("continental cup");
        assert_eq!(parent.club_ids.len(), 16);
        assert_eq!(parent.pyramid_id, "continental:SA");

        assert!(view
            .competitions
            .iter()
            .any(|comp| comp.id == "sa_continental_cup"));
        assert!(!view
            .competitions
            .iter()
            .any(|comp| comp.id.starts_with("sa_continental_cup__PHASE__")));
        let tables = query_competition_standings(&world, "sa_continental_cup")
            .expect("continental standings");
        let group_clubs: std::collections::BTreeSet<_> = tables
            .iter()
            .filter(|(id, _)| id.contains("__GROUP__"))
            .flat_map(|(_, rows)| rows.iter().map(|row| row.participant_id.clone()))
            .collect();
        assert_eq!(
            tables.keys().filter(|id| id.contains("__GROUP__")).count(),
            4
        );
        assert_eq!(group_clubs.len(), 16);

        let nations: std::collections::BTreeSet<_> = group_clubs
            .iter()
            .filter_map(|slug| {
                world
                    .club_slugs
                    .iter()
                    .position(|item| item == slug)
                    .and_then(|index| world.clubs.get(index))
                    .and_then(|club| world.nation_slugs.get(club.nation_id.index()).cloned())
            })
            .collect();
        assert!(nations.contains("BRA"));
        assert!(nations.contains("ARG"));
        assert!(nations.len() >= 8, "nations: {nations:?}");

        let countries: Vec<_> = view
            .countries
            .iter()
            .map(|country| country.code.clone())
            .collect();
        assert!(countries.contains(&"ARG".to_string()));
        assert!(view.competitions.iter().any(|comp| comp.id == "arg_div_1"));
        assert!(!view.competitions.iter().any(|comp| comp.id == "arg_div_2"));
        assert!(view
            .competitions
            .iter()
            .any(|comp| comp.id == "bra_serie_b"));

        let groups = world
            .competition_slugs
            .iter()
            .filter(|slug| slug.starts_with("sa_continental_cup__PHASE__Group Stage__GROUP__"))
            .count();
        assert_eq!(groups, 4);
    }

    #[test]
    fn view_only_league_plays_and_has_a_table() {
        let mut world = south_america(&["BRA"]);
        crate::day::advance_days(&mut world, 400);
        let tables = query_competition_standings(&world, "arg_div_1").expect("argentina table");
        let rows = tables.get("arg_div_1").expect("rows");
        assert!(rows.iter().any(|row| row.played > 0));
    }

    #[test]
    fn next_season_requalifies_continental_cup_without_duplicate_groups() {
        let mut world = south_america(&["BRA"]);
        crate::day::advance_days(&mut world, 400);
        if !crate::next_season::season_ended(&world) {
            crate::day::advance_days(&mut world, 200);
        }
        assert!(
            crate::history::query_honours(&world)
                .iter()
                .any(|row| row.competition_id == "sa_continental_cup"),
            "continental champion should be recorded"
        );
        crate::next_season::start_next_season(&mut world).expect("next season");
        assert!(crate::history::query_honours(&world)
            .iter()
            .any(|row| row.competition_id == "sa_continental_cup" && row.season_year == 2026));
        let groups = world
            .competition_slugs
            .iter()
            .filter(|slug| slug.starts_with("sa_continental_cup__PHASE__Group Stage__GROUP__"))
            .count();
        assert_eq!(groups, 4);
        let index = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "sa_continental_cup")
            .unwrap();
        let cup = world
            .competitions
            .iter()
            .find(|comp| comp.id.raw() as usize == index)
            .unwrap();
        assert_eq!(cup.club_ids.len(), 16);
    }

    #[test]
    fn making_a_view_only_nation_playable_restores_lower_divisions() {
        let mut world = south_america(&["BRA"]);
        assert!(!world
            .competition_slugs
            .iter()
            .any(|slug| slug == "arg_div_2"));
        crate::campaign::set_playable_nations_by_slug(&mut world, &["BRA".into(), "ARG".into()])
            .unwrap();
        assert!(world
            .competition_slugs
            .iter()
            .any(|slug| slug == "arg_div_2"));
    }

    #[test]
    fn background_draws_leave_the_followed_club_draw_for_the_ceremony() {
        let mut world = start_campaign(StartCampaignRequest {
            seed: 7,
            season_year: 2026,
            generate_nation_codes: [
                "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
            ]
            .iter()
            .map(|code| (*code).to_string())
            .collect(),
            playable_nation_slugs: vec!["BRA".into()],
            continental_codes: vec!["SA".into()],
            live_cup_draws: true,
            ..Default::default()
        })
        .unwrap();
        let first_draw = world
            .cup_draws
            .iter()
            .map(|slot| slot.day_index)
            .min()
            .unwrap();
        crate::day::advance_days(&mut world, first_draw);
        let club = world
            .cup_draws
            .iter()
            .filter(|slot| !slot.done && slot.day_index <= world.day_index)
            .find_map(|slot| {
                let slug = world.competition_slugs.get(slot.competition_id.index())?;
                if !slug.starts_with("bra_") {
                    return None;
                }
                crate::cup_schedule::entrants_for_round(&world, slot.competition_id, slot.round)
                    .first()
                    .and_then(|club| world.club_slugs.get(club.index()).cloned())
            })
            .expect("Brazilian cup entrant");
        crate::cup_schedule::complete_background_cup_draws(&mut world, Some(&club));
        let pending: Vec<_> = world
            .cup_draws
            .iter()
            .filter(|slot| !slot.done && slot.day_index <= world.day_index)
            .collect();
        assert!(
            !pending.is_empty(),
            "the followed club draw stays for the ceremony"
        );
        let club_id = world
            .club_slugs
            .iter()
            .position(|slug| slug == &club)
            .unwrap();
        for slot in pending {
            assert!(crate::cup_schedule::entrants_for_round(
                &world,
                slot.competition_id,
                slot.round
            )
            .iter()
            .any(|entrant| entrant.index() == club_id));
        }
        let done = world.cup_draws.iter().filter(|slot| slot.done).count();
        assert!(done > 1, "other cup draws finish in the background");
    }

    #[test]
    fn continental_calendar_reserves_dates_and_ends_in_november() {
        let mut world = south_america(&["BRA"]);
        crate::day::advance_days(&mut world, 370);
        let slug = |id: stadion_core::CompetitionId| {
            world
                .competition_slugs
                .get(id.index())
                .cloned()
                .unwrap_or_default()
        };
        let date = |day: u32| crate::calendar::calendar_date(world.season_year, day);

        let continental: Vec<_> = world
            .fixtures
            .iter()
            .filter(|fixture| slug(fixture.competition_id).starts_with("sa_continental_cup"))
            .collect();
        assert!(!continental.is_empty());

        let group_dates: std::collections::BTreeSet<_> = continental
            .iter()
            .filter(|fixture| slug(fixture.competition_id).contains("__GROUP__"))
            .map(|fixture| date(fixture.day_index))
            .collect();
        assert_eq!(group_dates.len(), 6, "group dates: {group_dates:?}");
        assert!(group_dates.iter().next().unwrap().starts_with("2026-03"));
        assert!(group_dates
            .iter()
            .next_back()
            .unwrap()
            .starts_with("2026-06"));
        for day in continental
            .iter()
            .filter(|fixture| slug(fixture.competition_id).contains("__GROUP__"))
            .map(|fixture| fixture.day_index)
        {
            assert_eq!(crate::calendar::weekday_of(world.season_year, day), 3);
        }

        let knockout_dates: std::collections::BTreeSet<_> = continental
            .iter()
            .filter(|fixture| slug(fixture.competition_id).contains("Knockout"))
            .map(|fixture| date(fixture.day_index))
            .collect();
        assert!(
            knockout_dates.iter().next().unwrap().as_str() >= "2026-08-01",
            "knockout dates: {knockout_dates:?}"
        );

        let finals: Vec<_> = continental
            .iter()
            .filter(|fixture| {
                slug(fixture.competition_id).contains("Knockout") && fixture.round == 3
            })
            .collect();
        assert_eq!(finals.len(), 1, "the continental final is a single match");
        assert_eq!(date(finals[0].day_index), "2026-11-28");
        assert_eq!(
            crate::calendar::weekday_of(world.season_year, finals[0].day_index),
            6
        );

        let continental_days: std::collections::BTreeSet<_> = continental
            .iter()
            .map(|fixture| fixture.day_index)
            .collect();
        for fixture in &world.fixtures {
            let name = slug(fixture.competition_id);
            if name.starts_with("sa_continental_cup")
                || !continental_days.contains(&fixture.day_index)
            {
                continue;
            }
            let league = world.competitions.iter().any(|comp| {
                comp.id == fixture.competition_id
                    && comp.parent_slug.is_empty()
                    && comp.nation_id.is_some()
                    && comp.format.contains("round_robin")
                    && comp.tier <= 2
                    && !crate::depth::is_regional_pyramid(&comp.pyramid_id)
            });
            assert!(
                !league,
                "{name} uses reserved continental date {}",
                date(fixture.day_index)
            );
        }

        for comp in world.competitions.iter().filter(|comp| {
            comp.parent_slug.is_empty()
                && comp.nation_id.is_some()
                && comp.format.contains("round_robin")
                && !crate::depth::is_regional_pyramid(&comp.pyramid_id)
        }) {
            let last = world
                .fixtures
                .iter()
                .filter(|fixture| fixture.competition_id == comp.id)
                .map(|fixture| fixture.day_index)
                .max();
            if let Some(last) = last {
                assert_eq!(
                    date(last),
                    "2026-11-22",
                    "{} should finish one week before the continental final",
                    slug(comp.id)
                );
            }
        }

        for comp in world.competitions.iter().filter(|comp| {
            comp.parent_slug.is_empty()
                && comp.nation_id.is_some()
                && comp.format.contains("knockout")
                && comp.format != "super_cup"
        }) {
            let rounds: Vec<_> = world
                .fixtures
                .iter()
                .filter(|fixture| fixture.competition_id == comp.id)
                .collect();
            let Some(final_round) = rounds.iter().map(|fixture| fixture.round).max() else {
                continue;
            };
            let finals = rounds
                .iter()
                .filter(|fixture| fixture.round == final_round)
                .count();
            assert_eq!(
                finals,
                1,
                "{} final should be a single match",
                slug(comp.id)
            );
        }

        for name in ["bra_copa", "arg_copa"] {
            let final_round = world
                .fixtures
                .iter()
                .filter(|fixture| slug(fixture.competition_id) == name)
                .map(|fixture| fixture.round)
                .max()
                .unwrap();
            let days: Vec<_> = world
                .fixtures
                .iter()
                .filter(|fixture| {
                    slug(fixture.competition_id) == name && fixture.round == final_round
                })
                .map(|fixture| date(fixture.day_index))
                .collect();
            assert_eq!(
                days.iter().max().map(String::as_str),
                Some("2026-12-06"),
                "{name} final: {days:?}"
            );
        }
    }

    #[test]
    fn view_only_clubs_have_smaller_squads() {
        let world = south_america(&["BRA"]);
        let squad = |nation: &str| {
            let nation_index = world
                .nation_slugs
                .iter()
                .position(|slug| slug == nation)
                .unwrap();
            let club = world
                .clubs
                .iter()
                .find(|club| club.nation_id.index() == nation_index)
                .unwrap();
            world
                .athletes
                .iter()
                .filter(|athlete| athlete.club_id == club.id)
                .count()
        };
        assert!(squad("ARG") <= 11);
        assert!(squad("BRA") >= 18);
    }
}
