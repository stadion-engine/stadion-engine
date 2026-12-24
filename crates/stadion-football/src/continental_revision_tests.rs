//! Format checks for the Asian, African, North American and Oceanian revisions.

use crate::campaign::{start_campaign, StartCampaignRequest};
use crate::world::WorldState;
use stadion_core::ClubId;

fn campaign(nations: &[&str], continents: &[&str], playable: &str) -> WorldState {
    start_campaign(StartCampaignRequest {
        seed: 19,
        season_year: 2026,
        generate_nation_codes: nations.iter().map(|code| (*code).to_string()).collect(),
        playable_nation_slugs: vec![playable.into()],
        continental_codes: continents.iter().map(|code| (*code).to_string()).collect(),
        live_cup_draws: false,
        ..Default::default()
    })
    .expect("campaign")
}

fn clubs(world: &WorldState, slug: &str) -> Vec<ClubId> {
    let Some(index) = world.competition_slugs.iter().position(|item| item == slug) else {
        return Vec::new();
    };
    world
        .competitions
        .iter()
        .find(|comp| comp.id.index() == index)
        .map(|comp| comp.club_ids.clone())
        .unwrap_or_default()
}

fn nation_of(world: &WorldState, club: ClubId) -> String {
    world
        .clubs
        .get(club.index())
        .and_then(|item| world.nation_slugs.get(item.nation_id.index()))
        .cloned()
        .unwrap_or_default()
}

fn date(world: &WorldState, day: u32) -> String {
    crate::calendar::calendar_date(world.season_year, day)
}

fn group_sizes(world: &WorldState, prefix: &str) -> Vec<usize> {
    let mut groups: Vec<(u32, usize)> = world
        .competition_slugs
        .iter()
        .enumerate()
        .filter_map(|(index, slug)| {
            let rest = slug.strip_prefix(prefix)?;
            let number = rest.parse().ok()?;
            let size = world
                .competitions
                .iter()
                .find(|comp| comp.id.index() == index)
                .map(|comp| comp.club_ids.len())
                .unwrap_or(0);
            Some((number, size))
        })
        .collect();
    groups.sort_by_key(|(number, _)| *number);
    groups.into_iter().map(|(_, size)| size).collect()
}

#[test]
fn asia_trophy_uses_six_zonal_groups_and_zone_lookup() {
    assert_eq!(crate::coefficients::zone_of("KAZ"), "west");
    assert_eq!(crate::coefficients::zone_of("BTN"), "east");
    assert_eq!(crate::coefficients::zone_of("AFG"), "east");
    let asia = crate::continental_calendar::continent_countries("AS");
    let world = campaign(asia, &["AS"], "JPN");
    let trophy = world
        .competitions
        .iter()
        .find(|comp| {
            world
                .competition_slugs
                .get(comp.id.index())
                .is_some_and(|slug| slug == "as_continental_trophy")
        })
        .expect("trophy");
    let groups = trophy
        .phases
        .iter()
        .find(|phase| phase.format == "groups")
        .expect("groups");
    assert_eq!(groups.group_count, 6);
    assert_eq!(groups.best_runners_up, 2);
    assert_eq!(groups.teams_qualify, 8);
    assert_eq!(trophy.club_ids.len(), 20);

    let mut world = world;
    for _ in 0..280 {
        let sizes = group_sizes(
            &world,
            "as_continental_trophy__PHASE__Fase de Grupos__GROUP__",
        );
        if sizes.len() == 6 {
            let mut west = sizes[..3].to_vec();
            let mut east = sizes[3..].to_vec();
            west.sort_unstable();
            east.sort_unstable();
            assert_eq!(west, vec![3, 3, 4]);
            assert_eq!(east, vec![3, 3, 4]);
            for (index, slug) in world.competition_slugs.iter().enumerate() {
                if !slug.starts_with("as_continental_trophy__PHASE__Fase de Grupos__GROUP__") {
                    continue;
                }
                let number: usize = slug.rsplit("__").next().unwrap().parse().unwrap();
                let zone = if number <= 3 { "west" } else { "east" };
                let comp = world
                    .competitions
                    .iter()
                    .find(|comp| comp.id.index() == index)
                    .unwrap();
                for club in &comp.club_ids {
                    assert_eq!(
                        crate::coefficients::zone_of(&nation_of(&world, *club)),
                        zone,
                        "{slug}"
                    );
                }
            }
            for _ in 0..200 {
                if world
                    .competition_slugs
                    .iter()
                    .any(|slug| slug.starts_with("as_continental_trophy__PHASE__Mata-mata"))
                {
                    break;
                }
                crate::day::advance_days(&mut world, 1);
            }
            let knockout = world
                .competition_slugs
                .iter()
                .position(|slug| slug == "as_continental_trophy__PHASE__Mata-mata")
                .unwrap_or_else(|| {
                    panic!(
                        "trophy knockout missing: {:?}",
                        world
                            .competition_slugs
                            .iter()
                            .filter(|slug| slug.starts_with("as_continental_trophy"))
                            .cloned()
                            .collect::<Vec<_>>()
                    )
                });
            let quarter = world
                .competitions
                .iter()
                .find(|comp| comp.id.index() == knockout)
                .expect("trophy quarter-finals");
            assert_eq!(quarter.club_ids.len(), 8);
            let west = quarter
                .club_ids
                .iter()
                .filter(|club| crate::coefficients::zone_of(&nation_of(&world, **club)) == "west")
                .count();
            assert_eq!(west, 4);
            return;
        }
        crate::day::advance_days(&mut world, 1);
    }
    panic!("trophy groups did not open");
}

#[test]
fn asia_first_knockout_round_stays_inside_each_zone() {
    let asia = crate::continental_calendar::continent_countries("AS");
    let mut world = campaign(asia, &["AS"], "JPN");
    for _ in 0..420 {
        if world
            .competition_slugs
            .iter()
            .any(|slug| slug == "as_continental_cup__PHASE__Mata-mata")
        {
            break;
        }
        crate::day::advance_days(&mut world, 1);
    }
    let knockout = world
        .competition_slugs
        .iter()
        .position(|slug| slug == "as_continental_cup__PHASE__Mata-mata")
        .expect("asian round of 16");
    let round: Vec<_> = world
        .fixtures
        .iter()
        .filter(|fixture| fixture.competition_id.index() == knockout && fixture.round == 1)
        .collect();
    assert!(!round.is_empty(), "round of 16 fixtures");
    for fixture in round {
        assert_eq!(
            crate::coefficients::zone_of(&nation_of(&world, fixture.home)),
            crate::coefficients::zone_of(&nation_of(&world, fixture.away)),
            "round of 16 crossed zones"
        );
    }
}

#[test]
fn africa_keeps_fifty_eight_entries_and_two_legged_finals() {
    let africa = crate::continental_calendar::continent_countries("AF");
    let world = campaign(africa, &["AF"], "EGY");
    for slug in ["af_continental_cup", "af_club_cup"] {
        let comp = world
            .competitions
            .iter()
            .find(|comp| {
                world
                    .competition_slugs
                    .get(comp.id.index())
                    .is_some_and(|item| item == slug)
            })
            .unwrap_or_else(|| panic!("{slug}"));
        let knockout = comp
            .phases
            .iter()
            .find(|phase| phase.format == "knockout")
            .expect("knockout");
        assert_eq!(knockout.round_legs, vec![2, 2, 2], "{slug}");
    }
    let prelim = |round: &str| {
        let mut seen = Vec::new();
        for (index, slug) in world.competition_slugs.iter().enumerate() {
            if !slug.contains(round) {
                continue;
            }
            if let Some(comp) = world
                .competitions
                .iter()
                .find(|comp| comp.id.index() == index)
            {
                for club in &comp.club_ids {
                    if !seen.contains(club) {
                        seen.push(*club);
                    }
                }
            }
        }
        seen.len()
    };
    assert_eq!(prelim("af_t1_prelim_1"), 52);
    assert_eq!(prelim("af_t2_prelim_1"), 52);
    assert_eq!(prelim("af_t1_prelim_2"), 6);
    assert_eq!(prelim("af_t2_prelim_2"), 6);
}

#[test]
fn north_america_feeders_build_the_continental_field() {
    let nations = crate::continental_calendar::continent_countries("NA");
    assert_eq!(nations.len(), 31);
    assert!(!nations.contains(&"GUY"));
    assert!(!nations.contains(&"SUR"));
    let world = campaign(nations, &["NA"], "MEX");
    assert_eq!(clubs(&world, "na_subreg_north_cup").len(), 16);
    assert_eq!(clubs(&world, "na_subreg_central_cup").len(), 20);
    assert_eq!(clubs(&world, "na_subreg_caribbean_shield").len(), 16);
    assert_eq!(clubs(&world, "na_subreg_caribbean_cup").len(), 10);
    assert_eq!(clubs(&world, "na_continental_cup").len(), 27);
    let field = clubs(&world, "na_continental_cup");
    let r16 = &field[..5];
    let r1 = &field[5..];
    assert_eq!(r1.len(), 22);
    let north_r16 = r16
        .iter()
        .filter(|club| crate::coefficients::sub_region_of(&nation_of(&world, **club)) == "north")
        .count();
    assert!(
        north_r16 >= 2,
        "two northern clubs start in the round of 16"
    );
    let r1_phase = world
        .competition_slugs
        .iter()
        .position(|slug| slug == "na_continental_cup__PHASE__Primeira Rodada")
        .expect("first round");
    let opening = world
        .competitions
        .iter()
        .find(|comp| comp.id.index() == r1_phase)
        .expect("first round clubs");
    assert_eq!(opening.club_ids.len(), 22);
    for club in r16 {
        assert!(!opening.club_ids.contains(club));
    }
}

#[test]
fn oceania_prelim_uses_eleven_countries_and_fixed_dates() {
    let nations = crate::continental_calendar::continent_countries("OC");
    assert_eq!(
        nations,
        ["AUS", "NZL", "NCL", "FIJ", "TAH", "PNG", "SOL", "VAN", "SAM", "TGA", "KIR"]
    );
    let world = campaign(nations, &["OC"], "AUS");
    let mut prelim_clubs = 0;
    let mut sizes = Vec::new();
    let mut days = Vec::new();
    for (index, slug) in world.competition_slugs.iter().enumerate() {
        if !slug.starts_with("oc_continental_cup__PHASE__Prelim__") {
            continue;
        }
        if let Some(comp) = world
            .competitions
            .iter()
            .find(|comp| comp.id.index() == index)
        {
            prelim_clubs += comp.club_ids.len();
            if slug.contains("__GROUP__") {
                sizes.push(comp.club_ids.len());
            }
        }
        for fixture in world
            .fixtures
            .iter()
            .filter(|fixture| fixture.competition_id.index() == index)
        {
            days.push(date(&world, fixture.day_index));
        }
    }
    sizes.sort_unstable();
    days.sort();
    days.dedup();
    assert_eq!(prelim_clubs, 7);
    assert_eq!(sizes, vec![3, 4]);
    assert_eq!(days, vec!["2026-01-26", "2026-01-30", "2026-02-03"]);
    let mut world = world;
    for _ in 0..80 {
        let groups = group_sizes(&world, "oc_continental_cup__PHASE__Fase de Grupos__GROUP__");
        if groups.len() == 2 {
            assert_eq!(groups, vec![4, 4]);
            assert_eq!(clubs(&world, "oc_continental_cup").len(), 8);
            return;
        }
        crate::day::advance_days(&mut world, 1);
    }
    panic!("Oceania groups did not open");
}
