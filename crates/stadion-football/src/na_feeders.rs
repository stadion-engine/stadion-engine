//! North American sub-regional cups that feed the continental cup.

use crate::world::{Competition, CompetitionPhase, Fixture, StandingRow, WorldState};
use stadion_core::ClubId;

const FEEDERS: [&str; 4] = [
    "na_subreg_north_cup",
    "na_subreg_central_cup",
    "na_subreg_caribbean_cup",
    "na_subreg_caribbean_shield",
];

pub(crate) fn handles(slug: &str) -> bool {
    FEEDERS.contains(&slug)
}

pub(crate) fn defers_opening(world: &WorldState, slug: &str) -> bool {
    if slug == "na_continental_cup" {
        return continental_field(world, true, world.season_year).is_none();
    }
    if slug == "na_subreg_caribbean_cup" {
        return competition_exists(world, "na_subreg_caribbean_shield")
            && shield_finalists(world).is_none();
    }
    false
}

pub(crate) fn starting_clubs(
    world: &WorldState,
    slug: &str,
    use_table: bool,
    edition_year: u16,
) -> Option<Vec<ClubId>> {
    match slug {
        "na_subreg_north_cup" => Some(fill_feeder(
            world,
            north_cup_clubs(world, use_table, edition_year),
            "north",
            16,
            use_table,
            edition_year,
        )),
        "na_subreg_central_cup" => Some(fill_feeder(
            world,
            region_slot_clubs(world, "central", false, use_table, edition_year),
            "central",
            20,
            use_table,
            edition_year,
        )),
        "na_subreg_caribbean_cup" => {
            let mut clubs = caribbean_directs_for(world, use_table, edition_year);
            if let Some(finalists) = live_shield_finalists(world) {
                for club in finalists {
                    push_unique(&mut clubs, club);
                }
            }
            Some(fill_feeder(
                world,
                clubs,
                "caribbean",
                10,
                use_table,
                edition_year,
            ))
        }
        "na_subreg_caribbean_shield" => Some(fill_feeder(
            world,
            region_slot_clubs(world, "caribbean", true, use_table, edition_year),
            "caribbean",
            16,
            use_table,
            edition_year,
        )),
        "na_continental_cup" => continental_field(world, use_table, edition_year),
        _ => None,
    }
}

pub(crate) fn maybe_advance(world: &mut WorldState) {
    persist_finished_feeders(world);
    open_ready_competitions(world);
    for slug in FEEDERS {
        advance_feeder(world, slug);
    }
    persist_finished_feeders(world);
    assemble_and_open_continental(world);
}

/// Add missing feeders and rebuild an unplayed North American edition.
pub fn repair_unplayed(world: &mut WorldState) {
    if !world
        .competition_slugs
        .iter()
        .any(|slug| slug == "na_continental_cup")
    {
        return;
    }
    let missing_feeders = FEEDERS.iter().any(|slug| !competition_exists(world, slug));
    let cup_played = tree_played(world, "na_continental_cup");
    if cup_played && !missing_feeders {
        return;
    }
    if missing_feeders {
        crate::continental::add_continental_competitions(world, &["NA".into()]);
    }
    if cup_played {
        return;
    }
    let stale_field = competition(world, "na_continental_cup")
        .map(|comp| comp.club_ids.len() != 27)
        .unwrap_or(true);
    let opened_without_byes = phase_started(world, "na_continental_cup", "Primeira Rodada")
        && competition(world, "na_continental_cup")
            .map(|comp| comp.club_ids.len() < 27)
            .unwrap_or(false);
    if missing_feeders || stale_field || opened_without_byes {
        if let Some(field) = continental_field(world, true, world.season_year) {
            set_clubs(world, "na_continental_cup", field);
        }
        let mut roots = vec!["na_continental_cup".to_string()];
        roots.extend(FEEDERS.iter().map(|slug| (*slug).to_string()));
        crate::carried::schedule_selected(world, &roots);
    }
}

fn persist_finished_feeders(world: &mut WorldState) {
    let year = world.season_year;
    if let Some(places) = live_feeder_places(world, "na_subreg_north_cup") {
        store_qualifiers(world, "na_subreg_north_cup", year, places);
    }
    if let Some(places) = live_central_qualifiers(world) {
        store_qualifiers(world, "na_subreg_central_cup", year, places);
    }
    if let Some(places) = live_feeder_places(world, "na_subreg_caribbean_cup") {
        store_qualifiers(world, "na_subreg_caribbean_cup", year, places);
    }
    if let Some(places) = live_shield_finalists(world) {
        store_qualifiers(world, "na_subreg_caribbean_shield", year, places);
    }
}

fn open_ready_competitions(world: &mut WorldState) {
    if !defers_opening(world, "na_subreg_caribbean_cup")
        && competition_exists(world, "na_subreg_caribbean_cup")
        && !phase_started(world, "na_subreg_caribbean_cup", "Fase de Grupos")
    {
        if let Some(clubs) =
            starting_clubs(world, "na_subreg_caribbean_cup", true, world.season_year)
        {
            set_clubs(world, "na_subreg_caribbean_cup", clubs);
        }
        crate::league_phase::open_prepared_phase(world, "na_subreg_caribbean_cup");
    }
}

fn assemble_and_open_continental(world: &mut WorldState) {
    if !competition_exists(world, "na_continental_cup") {
        return;
    }
    if phase_started(world, "na_continental_cup", "Primeira Rodada") {
        return;
    }
    let Some(field) = continental_field(world, true, world.season_year) else {
        return;
    };
    if field.len() < 27 {
        return;
    }
    set_clubs(world, "na_continental_cup", field);
    crate::league_phase::open_prepared_phase(world, "na_continental_cup");
}

fn continental_field(
    world: &WorldState,
    use_table: bool,
    edition_year: u16,
) -> Option<Vec<ClubId>> {
    let north = north_directs(world, use_table, edition_year);
    let north_cup =
        feeder_places(world, "na_subreg_north_cup", edition_year).unwrap_or_else(|| {
            bootstrap_places(world, "na_subreg_north_cup", use_table, edition_year, 3)
        });
    let central = central_qualifiers(world, edition_year).unwrap_or_else(|| {
        bootstrap_places(world, "na_subreg_central_cup", use_table, edition_year, 6)
    });
    let caribbean =
        feeder_places(world, "na_subreg_caribbean_cup", edition_year).unwrap_or_else(|| {
            bootstrap_places(world, "na_subreg_caribbean_cup", use_table, edition_year, 3)
        });
    let mut r16 = north.r16.clone();
    if let Some(club) = north_cup.first().copied() {
        push_unique(&mut r16, club);
    }
    if let Some(club) = central.first().copied() {
        push_unique(&mut r16, club);
    }
    if let Some(club) = caribbean.first().copied() {
        push_unique(&mut r16, club);
    }
    apply_title_holder(world, use_table, edition_year, &mut r16);
    r16.truncate(5);
    let mut r1 = north.r1.clone();
    for club in north_cup
        .iter()
        .skip(1)
        .chain(central.iter().skip(1))
        .chain(caribbean.iter().skip(1))
    {
        push_unique(&mut r1, *club);
    }
    r1.retain(|club| !r16.contains(club));
    fill_from_region(world, use_table, edition_year, "north", &mut r1, &r16, 22);
    fill_from_any_na(world, use_table, &mut r1, &r16, 22);
    fill_from_any_na(world, use_table, &mut r16, &r1, 5);
    if r16.len() < 5 || r1.len() < 22 {
        return None;
    }
    let mut field = r16;
    field.extend(r1.into_iter().take(22));
    Some(field)
}

fn apply_title_holder(
    world: &WorldState,
    use_table: bool,
    edition_year: u16,
    r16: &mut Vec<ClubId>,
) {
    let Some(holder) = previous_champion(world, "na_continental_cup", edition_year) else {
        return;
    };
    if r16.contains(&holder) {
        return;
    }
    r16.retain(|club| *club != holder);
    if r16.len() >= 5 {
        r16.pop();
    }
    r16.push(holder);
    let nation = nation_of(world, holder);
    let already = r16
        .iter()
        .filter(|club| nation_of(world, **club) == nation)
        .count();
    if already > 1 {
        if let Some(extra) = nation_ranked(world, &nation, use_table)
            .into_iter()
            .find(|club| *club != holder && !r16.contains(club))
        {
            let _ = extra;
        }
    }
}

struct NorthDirects {
    r16: Vec<ClubId>,
    r1: Vec<ClubId>,
}

fn north_directs(world: &WorldState, use_table: bool, edition_year: u16) -> NorthDirects {
    let rows = crate::coefficients::access_rows_for(world, "NA", edition_year);
    let mut north: Vec<_> = rows
        .iter()
        .filter(|row| crate::coefficients::sub_region_of(&row.nation) == "north")
        .collect();
    north.sort_by_key(|left| left.rank);
    let mut r16 = Vec::new();
    let mut r1 = Vec::new();
    for (index, row) in north.iter().enumerate() {
        let clubs = nation_ranked(world, &row.nation, use_table);
        let (r16_n, r1_n) = match index {
            0 => (1, 5),
            1 => (1, 4),
            _ => (0, 4),
        };
        r16.extend(clubs.iter().copied().take(r16_n));
        r1.extend(clubs.iter().copied().skip(r16_n).take(r1_n));
    }
    NorthDirects { r16, r1 }
}

fn north_cup_clubs(world: &WorldState, use_table: bool, edition_year: u16) -> Vec<ClubId> {
    let rows = crate::coefficients::access_rows_for(world, "NA", edition_year);
    let mut north: Vec<_> = rows
        .iter()
        .filter(|row| crate::coefficients::sub_region_of(&row.nation) == "north")
        .collect();
    north.sort_by_key(|left| left.rank);
    let mut clubs = Vec::new();
    for (index, row) in north.iter().enumerate() {
        let take = if index < 2 { 6 } else { 4 };
        clubs.extend(
            nation_ranked(world, &row.nation, use_table)
                .into_iter()
                .take(take),
        );
    }
    clubs
}

fn caribbean_directs_for(world: &WorldState, use_table: bool, edition_year: u16) -> Vec<ClubId> {
    region_slot_clubs(world, "caribbean", false, use_table, edition_year)
}

fn region_slot_clubs(
    world: &WorldState,
    region: &str,
    shield: bool,
    use_table: bool,
    edition_year: u16,
) -> Vec<ClubId> {
    let rows = crate::coefficients::access_rows_for(world, "NA", edition_year);
    let mut members: Vec<_> = rows
        .iter()
        .filter(|row| crate::coefficients::sub_region_of(&row.nation) == region)
        .collect();
    members.sort_by_key(|left| left.rank);
    let mut clubs = Vec::new();
    for (index, row) in members.iter().enumerate() {
        let take = if shield {
            usize::from(index >= 5)
        } else if region == "central" {
            if index < 6 {
                3
            } else {
                2
            }
        } else if index < 3 {
            2
        } else if index < 5 {
            1
        } else {
            0
        };
        clubs.extend(
            nation_ranked(world, &row.nation, use_table)
                .into_iter()
                .take(take),
        );
    }
    clubs
}

fn fill_feeder(
    world: &WorldState,
    mut clubs: Vec<ClubId>,
    region: &str,
    target: usize,
    use_table: bool,
    edition_year: u16,
) -> Vec<ClubId> {
    fill_from_region(
        world,
        use_table,
        edition_year,
        region,
        &mut clubs,
        &[],
        target,
    );
    clubs.truncate(target);
    clubs
}

fn nation_ranked(world: &WorldState, nation: &str, use_table: bool) -> Vec<ClubId> {
    let Some(nation_index) = world
        .nation_slugs
        .iter()
        .position(|slug| slug.eq_ignore_ascii_case(nation))
    else {
        return Vec::new();
    };
    let Some(league) = world.competitions.iter().find(|comp| {
        comp.parent_slug.is_empty()
            && comp.nation_id.is_some_and(|id| id.index() == nation_index)
            && crate::world::format_is_league(&comp.format)
            && comp.tier <= 1
    }) else {
        return Vec::new();
    };
    if use_table {
        if let Some(rows) = world.standings(league.id) {
            if rows.iter().any(|row| row.played > 0) {
                let mut rows = rows.to_vec();
                rows.sort_by(|left, right| {
                    right.points.cmp(&left.points).then_with(|| {
                        (i32::from(right.goals_for) - i32::from(right.goals_against))
                            .cmp(&(i32::from(left.goals_for) - i32::from(left.goals_against)))
                    })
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

fn feeder_places(world: &WorldState, slug: &str, edition_year: u16) -> Option<Vec<ClubId>> {
    live_feeder_places(world, slug)
        .or_else(|| stored_qualifiers(world, slug, edition_year.saturating_sub(1)))
}

fn live_feeder_places(world: &WorldState, slug: &str) -> Option<Vec<ClubId>> {
    let champion = phase_winner(world, slug, "Final")?;
    let runner = phase_loser(world, slug, "Final")?;
    let third = phase_winner(world, slug, "Disputa de 3º")?;
    Some(vec![champion, runner, third])
}

fn central_qualifiers(world: &WorldState, edition_year: u16) -> Option<Vec<ClubId>> {
    live_central_qualifiers(world).or_else(|| {
        stored_qualifiers(
            world,
            "na_subreg_central_cup",
            edition_year.saturating_sub(1),
        )
    })
}

fn live_central_qualifiers(world: &WorldState) -> Option<Vec<ClubId>> {
    let champion = phase_winner(world, "na_subreg_central_cup", "Final")?;
    let mut clubs = phase_clubs(world, "na_subreg_central_cup", "Semi")?;
    let repechage = phase_winners(world, "na_subreg_central_cup", "Repescagem")?;
    clubs.retain(|club| *club != champion);
    let mut out = vec![champion];
    out.extend(clubs);
    out.extend(repechage);
    out.truncate(6);
    (out.len() == 6).then_some(out)
}

fn shield_finalists(world: &WorldState) -> Option<Vec<ClubId>> {
    shield_finalists_for(world, world.season_year)
}

fn shield_finalists_for(world: &WorldState, edition_year: u16) -> Option<Vec<ClubId>> {
    live_shield_finalists(world).or_else(|| {
        stored_qualifiers(
            world,
            "na_subreg_caribbean_shield",
            edition_year.saturating_sub(1),
        )
    })
}

fn live_shield_finalists(world: &WorldState) -> Option<Vec<ClubId>> {
    phase_clubs(world, "na_subreg_caribbean_shield", "Final")
}

fn bootstrap_places(
    world: &WorldState,
    slug: &str,
    use_table: bool,
    edition_year: u16,
    take: usize,
) -> Vec<ClubId> {
    starting_clubs_without_results(world, slug, use_table, edition_year)
        .into_iter()
        .take(take)
        .collect()
}

fn starting_clubs_without_results(
    world: &WorldState,
    slug: &str,
    use_table: bool,
    edition_year: u16,
) -> Vec<ClubId> {
    match slug {
        "na_subreg_north_cup" => fill_feeder(
            world,
            north_cup_clubs(world, use_table, edition_year),
            "north",
            16,
            use_table,
            edition_year,
        ),
        "na_subreg_central_cup" => fill_feeder(
            world,
            region_slot_clubs(world, "central", false, use_table, edition_year),
            "central",
            20,
            use_table,
            edition_year,
        ),
        "na_subreg_caribbean_cup" => fill_feeder(
            world,
            caribbean_directs_for(world, use_table, edition_year),
            "caribbean",
            10,
            use_table,
            edition_year,
        ),
        _ => Vec::new(),
    }
}

fn qualifier_slug(slug: &str) -> String {
    format!("{slug}__qualifiers")
}

fn store_qualifiers(world: &mut WorldState, slug: &str, year: u16, places: Vec<ClubId>) {
    let key = qualifier_slug(slug);
    world
        .podiums
        .retain(|record| !(record.season_year == year && record.competition_slug == key));
    world.podiums.push(crate::season_archive::PodiumRecord {
        season_year: year,
        competition_slug: key,
        places,
    });
}

fn stored_qualifiers(world: &WorldState, slug: &str, year: u16) -> Option<Vec<ClubId>> {
    let key = qualifier_slug(slug);
    world
        .podiums
        .iter()
        .find(|record| record.season_year == year && record.competition_slug == key)
        .map(|record| record.places.clone())
        .filter(|places| !places.is_empty())
}

fn advance_feeder(world: &mut WorldState, slug: &str) {
    let Some(parent) = competition(world, slug).cloned() else {
        return;
    };
    if slug == "na_subreg_north_cup" || slug == "na_subreg_caribbean_cup" {
        advance_with_third(world, &parent, slug);
        return;
    }
    if slug == "na_subreg_central_cup" {
        advance_central(world, &parent);
        return;
    }
    advance_linear(world, &parent, slug);
}

fn advance_linear(world: &mut WorldState, parent: &Competition, slug: &str) {
    let phases = sorted_phases(parent);
    for window in phases.windows(2) {
        if !phase_complete(world, slug, &window[0]) {
            return;
        }
        if phase_started(world, slug, &window[1].name) {
            continue;
        }
        let entrants = next_entrants(world, slug, &window[0], &window[1]);
        crate::league_phase::spawn_next_phase(world, parent, slug, &window[1], entrants);
        return;
    }
}

fn advance_with_third(world: &mut WorldState, parent: &Competition, slug: &str) {
    let phases = sorted_phases(parent);
    if phases.is_empty() {
        return;
    }
    if phase_complete(world, slug, &phases[0]) && !phase_started(world, slug, &phases[1].name) {
        let entrants = group_qualifiers(world, slug, &phases[0]);
        crate::league_phase::spawn_next_phase(world, parent, slug, &phases[1], entrants);
        return;
    }
    for window in phases.windows(2) {
        if window[1].name == "Disputa de 3º" {
            continue;
        }
        if !phase_complete(world, slug, &window[0]) {
            return;
        }
        if phase_started(world, slug, &window[1].name) {
            continue;
        }
        let entrants = next_entrants(world, slug, &window[0], &window[1]);
        crate::league_phase::spawn_next_phase(world, parent, slug, &window[1], entrants);
        if window[0].name == "Semi" {
            if let Some(third) = phases.iter().find(|phase| phase.name == "Disputa de 3º") {
                let losers = phase_losers(world, slug, "Semi").unwrap_or_default();
                crate::league_phase::spawn_next_phase(world, parent, slug, third, losers);
            }
        }
        return;
    }
}

fn advance_central(world: &mut WorldState, parent: &Competition) {
    let slug = "na_subreg_central_cup";
    let phases = sorted_phases(parent);
    if phases.len() < 5 {
        return;
    }
    let groups = &phases[0];
    let quarters = phases.iter().find(|phase| phase.name == "Quartas").unwrap();
    let semi = phases.iter().find(|phase| phase.name == "Semi").unwrap();
    let repechage = phases
        .iter()
        .find(|phase| phase.name == "Repescagem")
        .unwrap();
    let final_phase = phases.iter().find(|phase| phase.name == "Final").unwrap();
    if phase_complete(world, slug, groups) && !phase_started(world, slug, "Quartas") {
        let entrants = group_qualifiers(world, slug, groups);
        crate::league_phase::spawn_next_phase(world, parent, slug, quarters, entrants);
        return;
    }
    if phase_complete(world, slug, quarters) && !phase_started(world, slug, "Semi") {
        let winners = phase_winners(world, slug, "Quartas").unwrap_or_default();
        let losers = phase_losers(world, slug, "Quartas").unwrap_or_default();
        crate::league_phase::spawn_next_phase(world, parent, slug, semi, winners);
        crate::league_phase::spawn_next_phase(world, parent, slug, repechage, losers);
        return;
    }
    if phase_complete(world, slug, semi) && !phase_started(world, slug, "Final") {
        let winners = phase_winners(world, slug, "Semi").unwrap_or_default();
        crate::league_phase::spawn_next_phase(world, parent, slug, final_phase, winners);
    }
}

fn next_entrants(
    world: &WorldState,
    slug: &str,
    current: &CompetitionPhase,
    next: &CompetitionPhase,
) -> Vec<ClubId> {
    if current.format == "groups" {
        return group_qualifiers(world, slug, current);
    }
    let mut winners = phase_winners(world, slug, &current.name).unwrap_or_default();
    if next.name == "Final" {
        winners.truncate(2);
    }
    winners
}

fn group_qualifiers(world: &WorldState, slug: &str, phase: &CompetitionPhase) -> Vec<ClubId> {
    let prefix = format!("{slug}__PHASE__{}__GROUP__", phase.name);
    let mut groups: Vec<(u32, Vec<StandingRow>)> = world
        .competition_slugs
        .iter()
        .enumerate()
        .filter_map(|(index, item)| {
            let rest = item.strip_prefix(&prefix)?;
            let number = rest.parse().ok()?;
            let rows = world
                .standings(stadion_core::CompetitionId::from_raw(index as u32))?
                .to_vec();
            Some((number, rows))
        })
        .collect();
    groups.sort_by_key(|(number, _)| *number);
    let mut out = Vec::new();
    for place in 0..phase.advance_per_group.max(1) as usize {
        for (_, rows) in &groups {
            let mut table = rows.clone();
            sort_rows(&mut table);
            if let Some(row) = table.get(place) {
                out.push(row.club_id);
            }
        }
    }
    out
}

fn phase_complete(world: &WorldState, slug: &str, phase: &CompetitionPhase) -> bool {
    let fixtures = phase_fixtures(world, slug, phase);
    !fixtures.is_empty() && fixtures.iter().all(|fixture| fixture.played)
}

fn phase_started(world: &WorldState, slug: &str, phase: &str) -> bool {
    let prefix = format!("{slug}__PHASE__{phase}");
    world
        .competition_slugs
        .iter()
        .any(|item| item == &prefix || item.starts_with(&format!("{prefix}__")))
}

fn phase_fixtures<'a>(
    world: &'a WorldState,
    slug: &str,
    phase: &CompetitionPhase,
) -> Vec<&'a Fixture> {
    let prefix = format!("{slug}__PHASE__{}", phase.name);
    world
        .fixtures
        .iter()
        .filter(|fixture| {
            world
                .competition_slugs
                .get(fixture.competition_id.index())
                .is_some_and(|item| {
                    item == &prefix || item.starts_with(&format!("{prefix}__GROUP__"))
                })
        })
        .collect()
}

fn phase_winners(world: &WorldState, slug: &str, phase: &str) -> Option<Vec<ClubId>> {
    let fixtures = knockout_fixtures(world, slug, phase)?;
    Some(
        tie_sides(world, &fixtures)
            .into_iter()
            .map(|(winner, _)| winner)
            .collect(),
    )
}

fn phase_losers(world: &WorldState, slug: &str, phase: &str) -> Option<Vec<ClubId>> {
    let fixtures = knockout_fixtures(world, slug, phase)?;
    Some(
        tie_sides(world, &fixtures)
            .into_iter()
            .map(|(_, loser)| loser)
            .collect(),
    )
}

fn phase_winner(world: &WorldState, slug: &str, phase: &str) -> Option<ClubId> {
    phase_winners(world, slug, phase)?.into_iter().next()
}

fn phase_loser(world: &WorldState, slug: &str, phase: &str) -> Option<ClubId> {
    phase_losers(world, slug, phase)?.into_iter().next()
}

fn phase_clubs(world: &WorldState, slug: &str, phase: &str) -> Option<Vec<ClubId>> {
    let prefix = format!("{slug}__PHASE__{phase}");
    let comp = world.competitions.iter().find(|comp| {
        world
            .competition_slugs
            .get(comp.id.index())
            .is_some_and(|item| item == &prefix)
    })?;
    if !phase_complete(
        world,
        slug,
        &CompetitionPhase {
            name: phase.into(),
            order: 0,
            format: "knockout".into(),
            group_count: 0,
            teams_per_group: 0,
            advance_per_group: 0,
            best_runners_up: 0,
            knockout_rounds: 1,
            two_legged: false,
            round_legs: Vec::new(),
            teams_qualify: 1,
        },
    ) {
        return None;
    }
    Some(comp.club_ids.clone())
}

fn knockout_fixtures<'a>(
    world: &'a WorldState,
    slug: &str,
    phase: &str,
) -> Option<Vec<&'a Fixture>> {
    let prefix = format!("{slug}__PHASE__{phase}");
    let fixtures: Vec<&Fixture> = world
        .fixtures
        .iter()
        .filter(|fixture| {
            world
                .competition_slugs
                .get(fixture.competition_id.index())
                .is_some_and(|item| item == &prefix)
        })
        .collect();
    if fixtures.is_empty() || fixtures.iter().any(|fixture| !fixture.played) {
        return None;
    }
    Some(fixtures)
}

fn tie_sides(world: &WorldState, fixtures: &[&Fixture]) -> Vec<(ClubId, ClubId)> {
    let mut ties: Vec<(ClubId, ClubId, Vec<usize>)> = Vec::new();
    for (index, fixture) in fixtures.iter().enumerate() {
        if let Some(tie) = ties.iter_mut().find(|(home, away, _)| {
            (*home == fixture.home && *away == fixture.away)
                || (*home == fixture.away && *away == fixture.home)
        }) {
            tie.2.push(index);
        } else {
            ties.push((fixture.home, fixture.away, vec![index]));
        }
    }
    ties.into_iter()
        .map(|(home, away, indexes)| {
            let winner = crate::knockout::tie_winner(fixtures, home, away, &indexes);
            let loser = if winner == home { away } else { home };
            let _ = world;
            (winner, loser)
        })
        .collect()
}

fn sort_rows(rows: &mut [StandingRow]) {
    rows.sort_by(|left, right| {
        right.points.cmp(&left.points).then_with(|| {
            let gd_right = right.goals_for as i32 - right.goals_against as i32;
            let gd_left = left.goals_for as i32 - left.goals_against as i32;
            gd_right
                .cmp(&gd_left)
                .then(right.goals_for.cmp(&left.goals_for))
                .then(left.club_id.raw().cmp(&right.club_id.raw()))
        })
    });
}

fn sorted_phases(parent: &Competition) -> Vec<CompetitionPhase> {
    let mut phases = parent.phases.clone();
    phases.sort_by_key(|phase| phase.order);
    phases
}

fn competition<'a>(world: &'a WorldState, slug: &str) -> Option<&'a Competition> {
    let index = world
        .competition_slugs
        .iter()
        .position(|item| item == slug)?;
    world
        .competitions
        .iter()
        .find(|comp| comp.id.index() == index)
}

fn competition_exists(world: &WorldState, slug: &str) -> bool {
    world.competition_slugs.iter().any(|item| item == slug)
}

fn set_clubs(world: &mut WorldState, slug: &str, clubs: Vec<ClubId>) {
    let Some(index) = world.competition_slugs.iter().position(|item| item == slug) else {
        return;
    };
    if let Some(comp) = world
        .competitions
        .iter_mut()
        .find(|comp| comp.id.index() == index)
    {
        comp.club_ids = clubs;
    }
}

fn previous_champion(world: &WorldState, slug: &str, edition_year: u16) -> Option<ClubId> {
    let previous = edition_year.saturating_sub(1);
    world.honours.iter().rev().find_map(|honour| {
        let honour_slug = world
            .competition_slugs
            .get(honour.competition_id.index())
            .map(String::as_str)
            .unwrap_or("");
        (honour.season_year == previous && honour_slug == slug).then_some(honour.champion)
    })
}

fn fill_from_region(
    world: &WorldState,
    use_table: bool,
    edition_year: u16,
    region: &str,
    list: &mut Vec<ClubId>,
    blocked: &[ClubId],
    target: usize,
) {
    let rows = crate::coefficients::access_rows_for(world, "NA", edition_year);
    let mut members: Vec<_> = rows
        .iter()
        .filter(|row| crate::coefficients::sub_region_of(&row.nation) == region)
        .collect();
    members.sort_by_key(|left| left.rank);
    for row in members {
        for club in nation_ranked(world, &row.nation, use_table) {
            if list.len() >= target {
                return;
            }
            if !list.contains(&club) && !blocked.contains(&club) {
                list.push(club);
            }
        }
    }
}

fn fill_from_any_na(
    world: &WorldState,
    use_table: bool,
    list: &mut Vec<ClubId>,
    blocked: &[ClubId],
    target: usize,
) {
    for nation in crate::continental_calendar::continent_countries("NA") {
        for club in nation_ranked(world, nation, use_table) {
            if list.len() >= target {
                return;
            }
            if !list.contains(&club) && !blocked.contains(&club) {
                list.push(club);
            }
        }
    }
}

fn nation_of(world: &WorldState, club: ClubId) -> String {
    world
        .clubs
        .get(club.index())
        .and_then(|item| world.nation_slugs.get(item.nation_id.index()))
        .cloned()
        .unwrap_or_default()
}

fn tree_played(world: &WorldState, parent: &str) -> bool {
    world.fixtures.iter().any(|fixture| {
        let slug = world
            .competition_slugs
            .get(fixture.competition_id.index())
            .map(String::as_str)
            .unwrap_or("");
        fixture.played && (slug == parent || slug.starts_with(&format!("{parent}__")))
    })
}

fn push_unique(list: &mut Vec<ClubId>, club: ClubId) {
    if !list.contains(&club) {
        list.push(club);
    }
}
