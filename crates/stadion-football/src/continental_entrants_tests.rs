//! A continental super cup is played only by the recorded champions of the season
//! before it. These tests run worlds that mix calendar-year countries with
//! countries whose season crosses the year.

use crate::campaign::{start_campaign, HistoryDirection, StartCampaignRequest};
use crate::world::WorldState;
use stadion_core::{ClubId, CompetitionId};

const SOUTH_AMERICA: [&str; 12] = [
    "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
];
/// Countries whose season crosses the year, plus a calendar-year country of another continent.
const CROSS_YEAR: [&str; 5] = ["ENG", "ESP", "GER", "ITA", "USA"];

/// One generated past year (2026), then the live season of 2027 starts on January 1.
fn world_after_one_past_year() -> WorldState {
    start_campaign(StartCampaignRequest {
        seed: 533_941_141,
        season_year: 2027,
        generate_nation_codes: SOUTH_AMERICA
            .iter()
            .chain(CROSS_YEAR.iter())
            .map(|code| (*code).to_string())
            .collect(),
        playable_nation_slugs: vec!["BRA".into()],
        continental_codes: vec!["SA".into(), "EU".into()],
        history_years: 1,
        history_direction: HistoryDirection::Past,
        history_reference_nation: Some("BRA".into()),
        live_cup_draws: true,
        ..Default::default()
    })
    .map(|mut world| {
        world.live_cup_draws = false;
        world
    })
    .expect("campaign")
}

fn competition_id(world: &WorldState, slug: &str) -> CompetitionId {
    let index = world
        .competition_slugs
        .iter()
        .position(|item| item == slug)
        .unwrap_or_else(|| panic!("{slug} is missing"));
    world
        .competitions
        .iter()
        .find(|competition| competition.id.raw() as usize == index)
        .unwrap_or_else(|| panic!("{slug} is missing"))
        .id
}

fn club_ids(world: &WorldState, slug: &str) -> Vec<ClubId> {
    let id = competition_id(world, slug);
    let mut clubs = world
        .competitions
        .iter()
        .find(|competition| competition.id == id)
        .map(|competition| competition.club_ids.clone())
        .unwrap_or_default();
    clubs.sort_by_key(|club| club.index());
    clubs
}

fn champion(world: &WorldState, slug: &str, season_year: u16) -> Option<ClubId> {
    let id = competition_id(world, slug);
    world
        .honours
        .iter()
        .find(|honour| honour.competition_id == id && honour.season_year == season_year)
        .map(|honour| honour.champion)
}

/// Fixtures of `slug` as (sorted pair of clubs, played).
fn fixtures(world: &WorldState, slug: &str) -> Vec<([ClubId; 2], bool)> {
    let ids: Vec<CompetitionId> = world
        .competitions
        .iter()
        .filter(|competition| {
            world
                .competition_slugs
                .get(competition.id.index())
                .is_some_and(|item| item == slug)
                || competition.parent_slug == slug
        })
        .map(|competition| competition.id)
        .collect();
    world
        .fixtures
        .iter()
        .filter(|fixture| ids.contains(&fixture.competition_id))
        .map(|fixture| {
            let mut pair = [fixture.home, fixture.away];
            pair.sort_by_key(|club| club.index());
            (pair, fixture.played)
        })
        .collect()
}

fn sorted_pair(first: ClubId, second: ClubId) -> [ClubId; 2] {
    let mut pair = [first, second];
    pair.sort_by_key(|club| club.index());
    pair
}

fn date(world: &WorldState) -> String {
    crate::calendar::calendar_date(world.season_year, world.day_index)
}

fn names(world: &WorldState, clubs: &[ClubId]) -> Vec<String> {
    clubs
        .iter()
        .map(|club| world.clubs[club.index()].name.clone())
        .collect()
}

/// The clubs and fixtures of a super cup are either absent or exactly the two champions.
fn assert_only_champions(
    world: &WorldState,
    super_cup: &str,
    main: &str,
    secondary: &str,
    year: u16,
) {
    let clubs = club_ids(world, super_cup);
    let games = fixtures(world, super_cup);
    let unplayed: Vec<_> = games.iter().filter(|(_, played)| !played).collect();
    let champions = champion(world, main, year - 1).zip(champion(world, secondary, year - 1));
    let Some((first, second)) = champions else {
        assert!(
            clubs.is_empty(),
            "{super_cup} on {}: clubs {:?} before the champions of {} are known",
            date(world),
            names(world, &clubs),
            year - 1
        );
        assert!(
            unplayed.is_empty(),
            "{super_cup} on {}: fixtures before the champions of {} are known",
            date(world),
            year - 1
        );
        return;
    };
    let expected = sorted_pair(first, second);
    assert!(
        clubs.is_empty() || clubs == expected,
        "{super_cup} on {}: clubs {:?}, champions {:?}",
        date(world),
        names(world, &clubs),
        names(world, &expected)
    );
    for (pair, _) in &unplayed {
        assert_eq!(
            *pair,
            expected,
            "{super_cup} on {}: fixture {:?}, champions {:?}",
            date(world),
            names(world, pair),
            names(world, &expected)
        );
    }
}

#[test]
fn south_american_super_cup_is_played_by_the_champions_of_the_generated_year() {
    let mut world = world_after_one_past_year();
    assert_eq!(world.season_year, 2027);
    let main = champion(&world, "sa_continental_cup", 2026).expect("2026 main champion");
    let secondary = champion(&world, "sa_club_cup", 2026).expect("2026 secondary champion");
    assert_ne!(main, secondary);
    let expected = sorted_pair(main, secondary);

    // Both champions were known before the season started, so the single match is defined.
    assert_eq!(club_ids(&world, "sa_continental_supercup"), expected);
    let games = fixtures(&world, "sa_continental_supercup");
    assert_eq!(games.len(), 1, "one match on {}", date(&world));
    assert!(games.iter().all(|(pair, _)| *pair == expected));

    let mut played_days = 0;
    while date(&world).as_str() < "2027-03-15" {
        crate::day::advance_days(&mut world, 1);
        played_days += 1;
        assert_eq!(
            club_ids(&world, "sa_continental_supercup"),
            expected,
            "clubs changed on {}",
            date(&world)
        );
        let games = fixtures(&world, "sa_continental_supercup");
        assert_eq!(games.len(), 1, "one match on {}", date(&world));
        assert!(
            games.iter().all(|(pair, _)| *pair == expected),
            "fixture changed on {}",
            date(&world)
        );
    }
    assert!(played_days > 0);
    assert!(
        fixtures(&world, "sa_continental_supercup")
            .iter()
            .all(|(_, played)| *played),
        "the single match is played by March"
    );
}

/// Whether the carried competition `slug` belongs to South America.
fn is_south_american(world: &WorldState, slug: &str) -> bool {
    let id = competition_id(world, slug);
    let Some(competition) = world.competitions.iter().find(|item| item.id == id) else {
        return false;
    };
    if competition
        .pyramid_id
        .to_ascii_lowercase()
        .starts_with("continental:")
    {
        return competition.pyramid_id.to_ascii_uppercase().ends_with(":SA");
    }
    competition
        .nation_id
        .and_then(|nation| world.nation_slugs.get(nation.index()))
        .is_some_and(|code| SOUTH_AMERICA.contains(&code.to_ascii_uppercase().as_str()))
}

#[test]
fn a_competition_finishing_in_another_continent_keeps_south_american_entrants() {
    let mut world = world_after_one_past_year();
    let cups = [
        "sa_continental_cup",
        "sa_club_cup",
        "sa_continental_supercup",
    ];
    let carried_slugs = |world: &WorldState| -> Vec<String> {
        world
            .carried_competitions
            .iter()
            .map(|item| item.slug.clone())
            .collect()
    };
    let mut finished_elsewhere = 0;
    while date(&world).as_str() < "2027-07-01" {
        let carried = carried_slugs(&world);
        let before: Vec<Vec<ClubId>> = cups.iter().map(|slug| club_ids(&world, slug)).collect();
        crate::day::advance_days(&mut world, 1);
        let now = carried_slugs(&world);
        let finished: Vec<&String> = carried.iter().filter(|slug| !now.contains(slug)).collect();
        if finished.is_empty() || finished.iter().any(|slug| is_south_american(&world, slug)) {
            continue;
        }
        finished_elsewhere += 1;
        for (slug, clubs) in cups.iter().zip(&before) {
            assert_eq!(
                &club_ids(&world, slug),
                clubs,
                "{slug} entrants changed on {} when {finished:?} finished in another continent",
                date(&world)
            );
        }
    }
    assert!(
        finished_elsewhere > 0,
        "the world needs a competition of another continent that finishes early in 2027"
    );
}

/// First and last date of a European club window in 2027.
fn european_window(id: &str) -> (String, String) {
    let window = crate::calendar_stack::CalendarStack::embedded()
        .continent(crate::calendar_stack::ContinentId::Europe)
        .and_then(|config| {
            config
                .reserved_match_windows
                .iter()
                .find(|window| window.id == id)
        })
        .unwrap_or_else(|| panic!("{id} is missing"));
    let date =
        |day: crate::calendar_stack::MonthDay| format!("2027-{:02}-{:02}", day.month, day.day);
    (date(window.start), date(window.end))
}

#[test]
fn european_knockout_follows_the_club_windows_and_the_super_cup_gets_its_champions() {
    let mut world = world_after_one_past_year();
    let (super_cup, main, secondary) = (
        "eu_continental_supercup",
        "eu_continental_cup",
        "eu_club_cup",
    );

    // On January 1 the European season of 2026-27 is still running: no champion, no entrant.
    assert!(champion(&world, main, 2026).is_none());
    assert!(club_ids(&world, super_cup).is_empty());
    assert!(fixtures(&world, super_cup).is_empty());

    // Dates on which each knockout round of the two competitions was played.
    let mut played: std::collections::BTreeMap<(String, u16), std::collections::BTreeSet<u32>> =
        std::collections::BTreeMap::new();
    let mut waited = 0;
    while date(&world).as_str() < "2027-08-20" {
        let today = world.day_index;
        crate::day::advance_days(&mut world, 1);
        assert_eq!(world.season_year, 2027);
        for fixture in world
            .fixtures
            .iter()
            .filter(|fixture| fixture.played && fixture.day_index == today)
        {
            let slug = &world.competition_slugs[fixture.competition_id.index()];
            if slug.starts_with("eu_") && slug.contains("__PHASE__") {
                played
                    .entry((slug.clone(), fixture.round))
                    .or_default()
                    .insert(fixture.day_index);
            }
        }
        // Never a club that is not a champion, in either continent.
        assert_only_champions(&world, super_cup, main, secondary, 2027);
        assert_only_champions(
            &world,
            "sa_continental_supercup",
            "sa_continental_cup",
            "sa_club_cup",
            2027,
        );
        let known =
            champion(&world, main, 2026).is_some() && champion(&world, secondary, 2026).is_some();
        if !known {
            waited += 1;
            assert!(
                world
                    .postponed_editions
                    .iter()
                    .any(|(slug, year)| slug == super_cup && *year == 2027),
                "{super_cup} waits for its champions on {}",
                date(&world)
            );
            assert!(
                date(&world).as_str() <= "2027-05-30",
                "the European champions are known when the season ends in May"
            );
        }
    }
    assert!(
        waited > 100,
        "the European season ends months after January"
    );

    // Every round is played inside its club window, with the legs one week apart.
    let iso = |day: u32| crate::calendar::calendar_date(2027, day);
    let rounds = [
        ("Repescagem", 1, "EU_KO_PO", 2),
        ("Mata-mata", 1, "EU_KO_R16", 2),
        ("Mata-mata", 2, "EU_KO_QF", 2),
        ("Mata-mata", 3, "EU_KO_SF", 2),
        ("Mata-mata", 4, "EU_FINALS", 1),
    ];
    for (competition, weekday) in [(main, 3), (secondary, 4)] {
        for (phase, round, window, legs) in rounds {
            let key = (format!("{competition}__PHASE__{phase}"), round);
            let days: Vec<u32> = played
                .get(&key)
                .unwrap_or_else(|| panic!("{key:?} was not played"))
                .iter()
                .copied()
                .collect();
            let (start, end) = european_window(window);
            assert_eq!(days.len(), legs, "{key:?}: {days:?}");
            for &day in &days {
                assert!(
                    iso(day) >= start && iso(day) <= end,
                    "{key:?} on {} is outside {window} ({start} to {end})",
                    iso(day)
                );
            }
            if legs == 2 {
                assert_eq!(days[1] - days[0], 7, "{key:?}: {days:?}");
                for &day in &days {
                    assert_eq!(crate::calendar::weekday_of(2027, day), weekday, "{key:?}");
                }
            }
        }
    }
    let final_of = |competition: &str| {
        played[&(format!("{competition}__PHASE__Mata-mata"), 4)]
            .iter()
            .next()
            .copied()
            .unwrap()
    };
    // The main final is played on Saturday; the second competition plays before it.
    assert_eq!(iso(final_of(main)), "2027-05-29");
    assert_eq!(crate::calendar::weekday_of(2027, final_of(main)), 6);
    assert!(final_of(secondary) < final_of(main));

    // The super cup of August is played by the two champions of 2026-27.
    let first = champion(&world, main, 2026).expect("main champion of 2026-27");
    let second = champion(&world, secondary, 2026).expect("secondary champion of 2026-27");
    assert_eq!(club_ids(&world, super_cup), sorted_pair(first, second));
    let games = fixtures(&world, super_cup);
    assert_eq!(games.len(), 1, "one match on {}", date(&world));
    assert_eq!(games[0], (sorted_pair(first, second), true));
}

#[test]
fn a_super_cup_without_previous_champions_has_no_clubs() {
    let mut world = start_campaign(StartCampaignRequest {
        seed: 7,
        season_year: 2026,
        generate_nation_codes: SOUTH_AMERICA
            .iter()
            .chain(CROSS_YEAR.iter())
            .map(|code| (*code).to_string())
            .collect(),
        playable_nation_slugs: vec!["BRA".into()],
        continental_codes: vec!["SA".into(), "EU".into()],
        live_cup_draws: false,
        ..Default::default()
    })
    .expect("campaign");
    for _ in 0..60 {
        for slug in ["sa_continental_supercup", "eu_continental_supercup"] {
            assert!(
                club_ids(&world, slug).is_empty(),
                "{slug} has clubs on {} without previous champions",
                date(&world)
            );
            assert!(fixtures(&world, slug).is_empty(), "{slug} has fixtures");
        }
        crate::day::advance_days(&mut world, 1);
    }
}

/// Six continents with leagues that end near the continental final and leagues that
/// end in another part of the year.
fn world_with_every_kind_of_season() -> WorldState {
    let nations = [
        "BRA", "ARG", "URU", "COL", "ENG", "ESP", "GER", "ITA", "FRA", "POR", "SWE", "NOR", "MEX",
        "CRC", "CAN", "USA", "JPN", "KOR", "KSA", "QAT", "IRN", "EGY", "MAR", "RSA", "NGA", "NZL",
        "FIJ", "AUS",
    ];
    start_campaign(StartCampaignRequest {
        seed: 11,
        season_year: 2026,
        generate_nation_codes: nations.iter().map(|code| (*code).to_string()).collect(),
        playable_nation_slugs: vec!["BRA".into()],
        continental_codes: ["SA", "EU", "NA", "AS", "AF", "OC"]
            .iter()
            .map(|code| (*code).to_string())
            .collect(),
        live_cup_draws: false,
        ..Default::default()
    })
    .expect("campaign")
}

#[test]
fn national_seasons_follow_the_continental_final_only_when_it_is_near() {
    let mut world = world_with_every_kind_of_season();
    let year = world.season_year;
    let day_date = |day: u32| crate::calendar::calendar_date(year, day);
    let limits = crate::continental_calendar::continental_limits_by_nation(&world);

    // Top national leagues and cups of the first season, with the natural end of each
    // one and the continental final it follows, counted from 1 January of 2026.
    struct National {
        slug: String,
        cup: bool,
        natural_end: u32,
        continental_final: Option<u32>,
        last_match: Option<u32>,
    }
    let mut nationals: Vec<National> = world
        .competitions
        .iter()
        .filter(|comp| {
            comp.parent_slug.is_empty()
                && comp.tier == 1
                && comp.nation_id.is_some()
                && comp.format != "super_cup"
                && !comp.pyramid_id.starts_with("continental:")
                && !crate::depth::is_regional_pyramid(&comp.pyramid_id)
        })
        .map(|comp| {
            let (_, natural_end) = crate::calendar::resolved_season_window(
                comp,
                &world.competitions,
                &world.competition_slugs,
                year,
            );
            let nation = comp
                .nation_id
                .and_then(|id| world.nation_slugs.get(id.index()))
                .map(|code| code.to_ascii_uppercase())
                .unwrap_or_default();
            National {
                slug: world.competition_slugs[comp.id.index()].clone(),
                cup: crate::world::format_is_cup(&comp.format),
                natural_end,
                continental_final: limits
                    .get(&nation)
                    .and_then(|limits| limits.final_near(natural_end)),
                last_match: None,
            }
        })
        .collect();

    // Dates of each round of the continental group and league phases, and of the
    // knockout of Oceania.
    let mut continental_rounds: std::collections::BTreeMap<(String, bool, u16), Vec<String>> =
        std::collections::BTreeMap::new();
    let first_day = world.day_index;
    for elapsed in 0..565 {
        let today = first_day + elapsed;
        for fixture in world
            .fixtures
            .iter()
            .filter(|fixture| fixture.day_index == world.day_index)
        {
            let slug = &world.competition_slugs[fixture.competition_id.index()];
            let root = slug.split("__").next().unwrap_or(slug);
            if root.ends_with("_continental_cup") && !slug.contains("Prelim") {
                let knockout = ["Mata-mata", "Repescagem", "Primeira Rodada"]
                    .iter()
                    .any(|phase| slug.contains(phase));
                let dates = continental_rounds
                    .entry((root.to_string(), knockout, fixture.round))
                    .or_default();
                let today = date(&world);
                if dates.last() != Some(&today) {
                    dates.push(today);
                }
            }
            if let Some(national) = nationals.iter_mut().find(|national| national.slug == root) {
                // Matches more than a week after the natural end belong to the next season.
                if today <= national.natural_end + 7 {
                    national.last_match = Some(today);
                }
            }
        }
        crate::day::advance_days(&mut world, 1);
    }

    let mut leagues_near = Vec::new();
    let mut leagues_far = Vec::new();
    let mut finals_after = 0;
    let mut finals_before = 0;
    for national in &nationals {
        let slug = &national.slug;
        let last = national
            .last_match
            .unwrap_or_else(|| panic!("{slug} played no match"));
        match (national.cup, national.continental_final) {
            (false, Some(continental_final)) => {
                // The league ends on the weekend before the continental final, or one
                // weekend earlier.
                assert!(
                    last + 6 <= continental_final && last + 21 >= continental_final,
                    "{slug} ends on {} and the continental final is on {}",
                    day_date(last),
                    day_date(continental_final)
                );
                leagues_near.push(slug.as_str());
            }
            (false, None) => {
                // The league keeps its own calendar and ends in its last week.
                assert!(
                    last <= national.natural_end && last + 7 >= national.natural_end,
                    "{slug} ends on {} and its calendar ends on {}",
                    day_date(last),
                    day_date(national.natural_end)
                );
                leagues_far.push(slug.as_str());
            }
            (true, Some(continental_final)) => {
                assert!(
                    !crate::continental_calendar::world_blocks_domestic(year, last),
                    "{slug} has its final on {}, a date of the world calendar",
                    day_date(last)
                );
                if last > continental_final {
                    // Sunday, one week after the continental final.
                    assert_eq!(crate::calendar::weekday_of(year, last), 0, "{slug}");
                    assert!(
                        (continental_final + 7..continental_final + 14).contains(&last),
                        "{slug} has its final on {}",
                        day_date(last)
                    );
                    finals_after += 1;
                } else {
                    // The world calendar takes that Sunday: the final is played before.
                    assert!(
                        last + 3 <= continental_final && last + 28 >= continental_final,
                        "{slug} has its final on {} and the continental final is on {}",
                        day_date(last),
                        day_date(continental_final)
                    );
                    finals_before += 1;
                }
            }
            // A cup that ends in another part of the year keeps its own final.
            (true, None) => {}
        }
    }
    for slug in [
        "bra_serie_a",
        "arg_div_1",
        "eng_div_1",
        "esp_div_1",
        "mex_div_1",
        "jpn_div_1",
        "egy_div_1",
        "rsa_div_1",
        "aus_div_1",
    ] {
        assert!(
            leagues_near.contains(&slug),
            "{slug} follows the continental final"
        );
    }
    for slug in [
        "swe_div_1",
        "nor_div_1",
        "can_div_1",
        "usa_div_1",
        "kor_div_1",
        "nzl_div_1",
        "fij_div_1",
    ] {
        assert!(leagues_far.contains(&slug), "{slug} keeps its own calendar");
    }
    assert!(
        finals_after > 0,
        "South American cup finals follow the continental final"
    );
    assert!(
        finals_before > 0,
        "European cup finals are played before June"
    );

    let last_match = |slug: &str| {
        nationals
            .iter()
            .find(|national| national.slug == slug)
            .and_then(|national| national.last_match)
            .map(day_date)
            .unwrap_or_default()
    };
    assert_eq!(last_match("bra_serie_a"), "2026-11-22");
    assert_eq!(last_match("bra_copa"), "2026-12-06");
    assert_eq!(last_match("swe_div_1"), "2026-11-29");
    assert_eq!(last_match("eng_div_1"), "2027-05-22");
    assert_eq!(last_match("eng_cup"), "2027-05-25");
    // The final of the second African level takes the weekend before the main final.
    assert_eq!(last_match("egy_div_1"), "2027-05-15");

    // The matches are played on the days of the club windows, also after the season
    // year changes in the middle of an edition.
    let round_dates = |slug: &str, knockout: bool, round: u16| {
        continental_rounds
            .get(&(slug.to_string(), knockout, round))
            .cloned()
            .unwrap_or_default()
    };
    assert_eq!(
        round_dates("sa_continental_cup", false, 1),
        ["2026-04-08", "2027-04-07"]
    );
    assert_eq!(
        round_dates("sa_continental_cup", false, 6),
        ["2026-05-27", "2027-05-26"]
    );
    assert_eq!(round_dates("eu_continental_cup", false, 1), ["2026-09-16"]);
    assert_eq!(round_dates("eu_continental_cup", false, 6), ["2026-12-09"]);
    assert_eq!(round_dates("eu_continental_cup", false, 7), ["2027-01-20"]);
    assert_eq!(round_dates("eu_continental_cup", false, 8), ["2027-01-27"]);
    assert_eq!(round_dates("as_continental_cup", false, 6), ["2026-12-02"]);
    // Asia and Africa play their tournaments of nations at the start of 2027: the
    // last rounds of the edition are played after them.
    assert_eq!(round_dates("as_continental_cup", false, 7), ["2027-02-10"]);
    assert_eq!(round_dates("as_continental_cup", false, 8), ["2027-02-24"]);
    assert_eq!(round_dates("af_continental_cup", false, 1), ["2026-10-21"]);
    assert_eq!(round_dates("af_continental_cup", false, 5), ["2027-02-17"]);
    assert_eq!(round_dates("af_continental_cup", false, 6), ["2027-02-24"]);
    // Oceania plays groups, semi-finals and final inside the block of its tournament.
    assert_eq!(
        round_dates("oc_continental_cup", false, 1),
        ["2026-04-15", "2027-04-14"]
    );
    assert_eq!(
        round_dates("oc_continental_cup", false, 3),
        ["2026-05-06", "2027-05-05"]
    );
    assert_eq!(
        round_dates("oc_continental_cup", true, 1),
        ["2026-05-13", "2027-05-12"]
    );
    assert_eq!(
        round_dates("oc_continental_cup", true, 2),
        ["2026-05-23", "2027-05-22"]
    );

    // The South American edition of 2027 is defined on the continental rollover. Its round
    // of 16 is created after the group phase ends and is played inside its window of
    // 2027, also while the season year is still 2026.
    assert_eq!(world.season_year, 2026);
    assert_eq!(
        round_dates("sa_continental_cup", true, 1),
        ["2026-08-12", "2026-08-19"]
    );
    let knockout = competition_id(&world, "sa_continental_cup__PHASE__Mata-mata");
    let round_of_16: std::collections::BTreeSet<String> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id == knockout && fixture.round == 1)
        .map(|fixture| {
            assert!(!fixture.played, "the round of 16 of 2027 was played early");
            day_date(fixture.day_index)
        })
        .collect();
    assert_eq!(
        round_of_16.into_iter().collect::<Vec<_>>(),
        ["2027-08-11", "2027-08-18"]
    );
    // The North American edition of 2027 is played from start to end before the
    // season year changes: every round is inside its window of 2027.
    assert_eq!(
        round_dates("na_continental_cup", true, 1),
        [
            "2026-02-18",
            "2026-02-25",
            "2026-04-29",
            "2026-05-06",
            "2027-02-17",
            "2027-02-24",
            "2027-04-28",
            "2027-05-05"
        ]
    );
    assert_eq!(
        round_dates("na_continental_cup", true, 2),
        ["2026-05-28", "2027-05-29"]
    );
}
