//! Club World Cup and Intercontinental Club Cup on a six-continent campaign.

use crate::campaign::{start_campaign, StartCampaignRequest};
use crate::world::{HonourRecord, StandingRow, WorldState};
use crate::world_competitions::{
    active_world_squads_block_rollover, club_world_cup_field, club_world_cup_groups,
    club_world_cup_ready, fill_club_world_cup, fill_intercontinental, intercontinental_field,
    intercontinental_ready, load_pack_fixed_groups, world_entrants_ready, FixedGroupSpec,
    CLUB_WORLD_CUP_ID, INTERCONTINENTAL_ID, WORLD_PYRAMID,
};
use stadion_core::{ClubId, CompetitionId};

const NATIONS: [&str; 20] = [
    "BRA", "ARG", "URU", "COL", "ENG", "ESP", "GER", "ITA", "FRA", "USA", "MEX", "CAN", "JPN",
    "KOR", "KSA", "EGY", "MAR", "RSA", "AUS", "NZL",
];
const LEVEL1: [&str; 6] = [
    "eu_continental_cup",
    "sa_continental_cup",
    "as_continental_cup",
    "af_continental_cup",
    "na_continental_cup",
    "oc_continental_cup",
];

fn start_six(season_year: u16) -> WorldState {
    start_campaign(StartCampaignRequest {
        seed: 2025_0614,
        season_year,
        generate_nation_codes: NATIONS.iter().map(|code| (*code).to_string()).collect(),
        playable_nation_slugs: vec!["BRA".into()],
        continental_codes: ["SA", "EU", "NA", "AS", "AF", "OC"]
            .into_iter()
            .map(str::to_string)
            .collect(),
        live_cup_draws: false,
        history_years: 0,
        ..Default::default()
    })
    .expect("six-continent campaign")
}

fn competition_id(world: &WorldState, slug: &str) -> CompetitionId {
    let index = world
        .competition_slugs
        .iter()
        .position(|item| item == slug)
        .unwrap_or_else(|| panic!("{slug} missing"));
    CompetitionId::from_raw(index as u32)
}

fn clubs_of_nation(world: &WorldState, nation: &str) -> Vec<ClubId> {
    let Some(nation_id) = world
        .nation_slugs
        .iter()
        .position(|code| code.eq_ignore_ascii_case(nation))
    else {
        return Vec::new();
    };
    world
        .clubs
        .iter()
        .filter(|club| club.nation_id.index() == nation_id)
        .map(|club| club.id)
        .collect()
}

fn seed_continental_honours(world: &mut WorldState, years: &[u16]) {
    let nations = [
        ("eu_continental_cup", ["ENG", "ESP", "ENG", "ESP"]),
        ("sa_continental_cup", ["BRA", "ARG", "BRA", "ARG"]),
        ("as_continental_cup", ["JPN", "KOR", "JPN", "KOR"]),
        ("af_continental_cup", ["EGY", "MAR", "EGY", "MAR"]),
        ("na_continental_cup", ["USA", "MEX", "USA", "MEX"]),
        ("oc_continental_cup", ["AUS", "NZL", "AUS", "NZL"]),
    ];
    for year in years {
        for (slug, cycle) in nations {
            let nation = cycle[(*year as usize) % cycle.len()];
            let club = clubs_of_nation(world, nation)
                .into_iter()
                .next()
                .unwrap_or_else(|| panic!("no club in {nation}"));
            world.honours.push(HonourRecord {
                season_year: *year,
                competition_id: competition_id(world, slug),
                champion: club,
            });
        }
    }
}

fn world_fixture_count(world: &WorldState, root: &str) -> usize {
    world
        .fixtures
        .iter()
        .filter(|fixture| {
            world
                .competition_slugs
                .get(fixture.competition_id.index())
                .is_some_and(|slug| slug == root || slug.starts_with(&format!("{root}__")))
        })
        .count()
}

fn play_root(world: &mut WorldState, root: &str) {
    for _ in 0..16 {
        let pending: Vec<usize> = world
            .fixtures
            .iter()
            .enumerate()
            .filter(|(_, fixture)| {
                !fixture.played
                    && world
                        .competition_slugs
                        .get(fixture.competition_id.index())
                        .is_some_and(|slug| slug == root || slug.starts_with(&format!("{root}__")))
            })
            .map(|(index, _)| index)
            .collect();
        if pending.is_empty() {
            crate::league_phase::maybe_advance_league_phases(world);
            crate::knockout::maybe_advance_knockouts(world);
            crate::world_competitions::maybe_advance_intercontinental(world);
            let still = world.fixtures.iter().any(|fixture| {
                !fixture.played
                    && world
                        .competition_slugs
                        .get(fixture.competition_id.index())
                        .is_some_and(|slug| slug == root || slug.starts_with(&format!("{root}__")))
            });
            if !still {
                break;
            }
            continue;
        }
        for index in pending {
            let (competition_id, home, away) = {
                let fixture = &mut world.fixtures[index];
                fixture.played = true;
                fixture.home_goals = 1;
                fixture.away_goals = 0;
                (fixture.competition_id, fixture.home, fixture.away)
            };
            if let Some(rows) = world.standings_mut(competition_id) {
                apply_table(rows, home, away);
            }
        }
        crate::league_phase::maybe_advance_league_phases(world);
        crate::knockout::maybe_advance_knockouts(world);
        crate::world_competitions::maybe_advance_intercontinental(world);
        crate::world_competitions::apply_world_calendar(world);
    }
}

fn apply_table(rows: &mut [StandingRow], home: ClubId, away: ClubId) {
    for row in rows {
        if row.club_id == home {
            row.played += 1;
            row.won += 1;
            row.goals_for += 1;
            row.points += 3;
        } else if row.club_id == away {
            row.played += 1;
            row.lost += 1;
            row.goals_against += 1;
        }
    }
}

#[test]
fn six_continents_create_world_club_competitions() {
    let world = start_six(2026);
    assert!(world
        .competition_slugs
        .iter()
        .any(|slug| slug == CLUB_WORLD_CUP_ID));
    assert!(world
        .competition_slugs
        .iter()
        .any(|slug| slug == INTERCONTINENTAL_ID));
    let cwc = world
        .competitions
        .iter()
        .find(|comp| world.competition_slugs[comp.id.index()] == CLUB_WORLD_CUP_ID)
        .unwrap();
    assert_eq!(cwc.pyramid_id, WORLD_PYRAMID);
    assert_eq!(cwc.start_month, 6);
    assert_eq!(cwc.start_day, 14);
    assert_eq!(cwc.start_weekday, 255);
    assert_eq!(cwc.end_month, 7);
    assert_eq!(cwc.end_offset_days, -18);
    let ic = world
        .competitions
        .iter()
        .find(|comp| world.competition_slugs[comp.id.index()] == INTERCONTINENTAL_ID)
        .unwrap();
    assert_eq!(ic.start_month, 12);
    assert_eq!(ic.start_day, 10);
    assert_eq!(ic.start_weekday, 255);
    assert_eq!(ic.end_month, 12);
    assert_eq!(ic.end_offset_days, -12);
    let (cwc_start, cwc_end) = crate::calendar::resolved_season_window(
        cwc,
        &world.competitions,
        &world.competition_slugs,
        world.season_year,
    );
    assert_eq!(
        cwc_start,
        crate::world_competitions::day_index_of(2026, 6, 14)
    );
    assert_eq!(
        cwc_end,
        crate::world_competitions::day_index_of(2026, 7, 13)
    );
    let (ic_start, ic_end) = crate::calendar::resolved_season_window(
        ic,
        &world.competitions,
        &world.competition_slugs,
        world.season_year,
    );
    assert_eq!(
        ic_start,
        crate::world_competitions::day_index_of(2026, 12, 10)
    );
    assert_eq!(
        ic_end,
        crate::world_competitions::day_index_of(2026, 12, 19)
    );
}

#[test]
fn club_world_cup_waits_for_continental_champions() {
    let world = start_six(2025);
    assert!(!club_world_cup_ready(&world, 2025));
    assert!(!world_entrants_ready(&world, CLUB_WORLD_CUP_ID, 2025));
    assert!(!intercontinental_ready(&world, 2025));
}

#[test]
fn club_world_cup_field_has_32_slots_and_country_cap() {
    let mut world = start_six(2025);
    seed_continental_honours(&mut world, &[2022, 2023, 2024, 2025]);
    world.world_club_world_cup_host = "NZL".into();
    let field = club_world_cup_field(&world, 2025);
    assert_eq!(field.len(), 32, "field {field:?}");
    let mut by_nation: std::collections::HashMap<String, usize> = std::collections::HashMap::new();
    for club in &field {
        let nation = world
            .clubs
            .get(club.index())
            .and_then(|row| world.nation_slugs.get(row.nation_id.index()))
            .cloned()
            .unwrap_or_default();
        *by_nation.entry(nation).or_default() += 1;
    }
    for (nation, count) in by_nation {
        assert!(count <= 2, "{nation} has {count} clubs");
    }
}

#[test]
fn country_cap_exception_keeps_three_continental_champions() {
    let mut world = start_six(2025);
    let brazilian: Vec<ClubId> = clubs_of_nation(&world, "BRA").into_iter().take(3).collect();
    assert_eq!(brazilian.len(), 3);
    for (year, club) in [2022_u16, 2023, 2024]
        .into_iter()
        .zip(brazilian.iter().copied())
    {
        world.honours.push(HonourRecord {
            season_year: year,
            competition_id: competition_id(&world, "sa_continental_cup"),
            champion: club,
        });
    }
    seed_continental_honours(&mut world, &[2022, 2023, 2024, 2025]);
    let field = club_world_cup_field(&world, 2025);
    let kept = brazilian.iter().filter(|club| field.contains(club)).count();
    assert_eq!(kept, 3);
}

#[test]
fn intercontinental_uses_six_current_champions() {
    let mut world = start_six(2026);
    seed_continental_honours(&mut world, &[2026]);
    let field = intercontinental_field(&world, 2026).expect("six champions");
    assert_eq!(field.len(), 6);
    let unique: std::collections::HashSet<_> = field.into_iter().collect();
    assert_eq!(unique.len(), 6);
}

#[test]
fn club_world_cup_plays_63_matches() {
    let mut world = start_six(2025);
    seed_continental_honours(&mut world, &[2022, 2023, 2024, 2025]);
    fill_club_world_cup(&mut world, 2025);
    crate::pack::schedule_world_competitions(&mut world);
    play_root(&mut world, CLUB_WORLD_CUP_ID);
    assert_eq!(world_fixture_count(&world, CLUB_WORLD_CUP_ID), 63);
}

#[test]
fn intercontinental_plays_five_matches() {
    let mut world = start_six(2026);
    seed_continental_honours(&mut world, &[2026]);
    fill_intercontinental(&mut world, 2026);
    crate::world_competitions::apply_world_calendar(&mut world);
    play_root(&mut world, INTERCONTINENTAL_ID);
    assert_eq!(world_fixture_count(&world, INTERCONTINENTAL_ID), 5);
}

#[test]
fn club_world_cup_stays_active_after_july_rollover() {
    let mut world = start_six(2025);
    seed_continental_honours(&mut world, &[2022, 2023, 2024, 2025]);
    fill_club_world_cup(&mut world, 2025);
    crate::pack::schedule_world_competitions(&mut world);
    world.deferred_world_rollover = true;
    world.day_index = crate::world_competitions::day_index_of(2025, 7, 1);
    assert!(active_world_squads_block_rollover(&world));
    assert!(world_fixture_count(&world, CLUB_WORLD_CUP_ID) > 0);
}

#[test]
fn strict_fixed_groups_reject_duplicates() {
    let mut world = start_six(2025);
    let err = load_pack_fixed_groups(
        &mut world,
        Some("fixed"),
        true,
        vec![
            FixedGroupSpec {
                group_id: "A".into(),
                slot_order: 0,
                team_ids: vec!["a".into(), "b".into(), "c".into(), "d".into()],
            },
            FixedGroupSpec {
                group_id: "B".into(),
                slot_order: 1,
                team_ids: vec!["a".into(), "e".into(), "f".into(), "g".into()],
            },
        ],
    );
    assert!(err.is_err());
    assert!(world.world_fixed_groups.is_empty());
}

#[test]
fn club_world_cup_groups_keep_fixed_order() {
    let mut world = start_six(2025);
    seed_continental_honours(&mut world, &[2022, 2023, 2024, 2025]);
    fill_club_world_cup(&mut world, 2025);
    let clubs = world
        .competitions
        .iter()
        .find(|comp| world.competition_slugs[comp.id.index()] == CLUB_WORLD_CUP_ID)
        .unwrap()
        .club_ids
        .clone();
    let mut groups = Vec::new();
    for (index, chunk) in clubs.chunks(4).enumerate() {
        groups.push(FixedGroupSpec {
            group_id: format!("{}", (b'A' + index as u8) as char),
            slot_order: index,
            team_ids: chunk
                .iter()
                .map(|club| world.club_slugs[club.index()].clone())
                .collect(),
        });
    }
    load_pack_fixed_groups(&mut world, Some("fixed"), true, groups.clone()).unwrap();
    let drawn = club_world_cup_groups(&world, &clubs, 1).unwrap();
    assert_eq!(drawn.len(), 8);
    assert_eq!(
        drawn[0]
            .iter()
            .map(|club| world.club_slugs[club.index()].clone())
            .collect::<Vec<_>>(),
        groups[0].team_ids
    );
}

#[test]
fn world_cups_are_defined_when_champions_exist_on_their_dates() {
    let mut world = start_six(2026);
    seed_continental_honours(&mut world, &[2026]);
    world.day_index = crate::world_competitions::day_index_of(2026, 12, 1);
    crate::definition::define_due_editions(&mut world);
    let ic = world
        .competitions
        .iter()
        .find(|comp| world.competition_slugs[comp.id.index()] == INTERCONTINENTAL_ID)
        .unwrap();
    assert_eq!(ic.club_ids.len(), 6);
    assert!(world_fixture_count(&world, INTERCONTINENTAL_ID) >= 2);

    let mut cwc_world = start_six(2025);
    seed_continental_honours(&mut cwc_world, &[2022, 2023, 2024, 2025]);
    cwc_world.day_index = crate::world_competitions::day_index_of(2025, 6, 1);
    crate::definition::define_due_editions(&mut cwc_world);
    let cwc = cwc_world
        .competitions
        .iter()
        .find(|comp| cwc_world.competition_slugs[comp.id.index()] == CLUB_WORLD_CUP_ID)
        .unwrap();
    assert_eq!(cwc.club_ids.len(), 32);
    assert_eq!(world_fixture_count(&cwc_world, CLUB_WORLD_CUP_ID), 48);
}

#[test]
fn opening_history_plays_world_club_cups() {
    let world = start_campaign(StartCampaignRequest {
        seed: 2025_0614,
        season_year: 2026,
        generate_nation_codes: NATIONS.iter().map(|code| (*code).to_string()).collect(),
        playable_nation_slugs: vec!["BRA".into()],
        continental_codes: ["SA", "EU", "NA", "AS", "AF", "OC"]
            .into_iter()
            .map(str::to_string)
            .collect(),
        live_cup_draws: false,
        history_years: 2,
        history_direction: crate::campaign::HistoryDirection::Past,
        history_reference_nation: Some("BRA".into()),
        ..Default::default()
    })
    .expect("history campaign");
    let ic = competition_id(&world, INTERCONTINENTAL_ID);
    assert!(
        world.honours.iter().any(|honour| {
            honour.competition_id == ic
                && (honour.season_year == 2024 || honour.season_year == 2025)
        }),
        "opening history should decide an Intercontinental Club Cup"
    );
    assert!(
        !world.world_club_ranking.is_empty(),
        "continental editions in history should feed the four-year ranking"
    );
}

#[test]
fn missing_six_continents_skips_world_cups() {
    let world = start_campaign(StartCampaignRequest {
        generate_nation_codes: vec!["BRA".into()],
        playable_nation_slugs: vec!["BRA".into()],
        continental_codes: vec!["SA".into()],
        history_years: 0,
        live_cup_draws: false,
        ..Default::default()
    })
    .unwrap();
    assert!(!world
        .competition_slugs
        .iter()
        .any(|slug| slug == CLUB_WORLD_CUP_ID));
    let _ = LEVEL1;
}
