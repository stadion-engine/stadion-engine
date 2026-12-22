//! Reserved calendar dates for continental competitions.
//!
//! Continental matchdays are fixed across the season. The first two national
//! divisions of the countries in that continent leave those dates free.
//! National cup finals follow the continental final by one week, on Sunday.

use crate::calendar::weekday_of;
use crate::world::{Competition, Fixture, WorldState};
use stadion_core::{ClubId, CompetitionId};
use std::collections::{HashMap, HashSet};

fn slug_of(world: &WorldState, id: CompetitionId) -> &str {
    world
        .competition_slugs
        .get(id.index())
        .map(String::as_str)
        .unwrap_or("")
}

fn is_continental(comp: &Competition) -> bool {
    crate::depth::is_continental_pyramid(&comp.pyramid_id)
}

fn base_slug(slug: &str) -> &str {
    slug.split("__PHASE__").next().unwrap_or(slug)
}

fn continent_of(comp: &Competition) -> Option<&str> {
    comp.pyramid_id
        .trim()
        .strip_prefix("continental:")
        .or_else(|| comp.pyramid_id.trim().strip_prefix("Continental:"))
}

fn crosses_year(comp: &Competition) -> bool {
    comp.end_month < comp.start_month
}

fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) => 29,
        2 => 28,
        _ => 30,
    }
}

/// Day index of a civil date, counted from 1 January of the season year.
fn day_index_of(season_year: u16, year: i32, month: u32, day: u32) -> u32 {
    let mut index = 0_u32;
    let mut y = i32::from(season_year);
    let mut m = 1_u32;
    while y < year || (y == year && m < month) {
        index += days_in_month(y, m);
        m += 1;
        if m > 12 {
            m = 1;
            y += 1;
        }
    }
    index + day.saturating_sub(1)
}

fn civil_year(season_year: u16, comp: &Competition, month: u32) -> i32 {
    if crosses_year(comp) && month < u32::from(comp.start_month) {
        i32::from(season_year) + 1
    } else {
        i32::from(season_year)
    }
}

fn month_day(season_year: u16, comp: &Competition, month: u32, day: u32) -> u32 {
    day_index_of(
        season_year,
        civil_year(season_year, comp, month),
        month,
        day,
    )
}

fn first_weekday_on_or_after(season_year: u16, from: u32, weekday: u8) -> u32 {
    (from..from + 7)
        .find(|&day| weekday_of(season_year, day) == weekday)
        .unwrap_or(from)
}

fn last_weekday_of_month(season_year: u16, comp: &Competition, month: u32, weekday: u8) -> u32 {
    let year = civil_year(season_year, comp, month);
    let end = day_index_of(season_year, year, month, days_in_month(year, month));
    (0..7)
        .map(|offset| end.saturating_sub(offset))
        .find(|&day| weekday_of(season_year, day) == weekday)
        .unwrap_or(end)
}

fn spread_wednesdays(season_year: u16, start: u32, end: u32, count: usize) -> Vec<u32> {
    spread_on_weekday(season_year, start, end, count, 3)
}

fn spread_on_weekday(
    season_year: u16,
    start: u32,
    end: u32,
    count: usize,
    weekday: u8,
) -> Vec<u32> {
    if count == 0 {
        return Vec::new();
    }
    let first = first_weekday_on_or_after(season_year, start, weekday);
    let last = {
        let mut day = end;
        while day > first && weekday_of(season_year, day) != weekday {
            day -= 1;
        }
        day.max(first)
    };
    if count == 1 {
        return vec![first];
    }
    let weeks = last.saturating_sub(first) / 7;
    (0..count)
        .map(|index| {
            let week = (weeks as usize * index) / (count - 1);
            first + (week as u32) * 7
        })
        .collect()
}

fn definition_countries(code: &str) -> &'static [&'static str] {
    match code {
        "SA" => &[
            "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
        ],
        "EU" => &[
            "ALB", "GER", "AND", "ARM", "AUT", "AZE", "BEL", "BLR", "BUL", "CYP", "CRO", "DEN",
            "SCO", "SVK", "SVN", "ESP", "EST", "FIN", "FRA", "WAL", "GEO", "GRE", "HUN", "ENG",
            "IRL", "NIR", "ISL", "ITA", "KOS", "LVA", "LIE", "LTU", "LUX", "MKD", "MLT", "MDA",
            "MCO", "MNE", "NOR", "POL", "POR", "ROU", "RUS", "SMR", "SRB", "SWE", "SUI", "TUR",
            "UKR",
        ],
        "NA" => &[
            "BAH", "BRB", "BLZ", "CAN", "CRC", "CUB", "DMA", "SLV", "GRN", "GUA", "HAI", "HON",
            "JAM", "MEX", "NCA", "PAN", "LCA",
        ],
        "AS" => &[
            "AFG", "KSA", "BHR", "BAN", "BRU", "BTN", "CAM", "QAT", "KAZ", "CHN", "SGP", "KOR",
            "PRK", "PHI", "YEM", "IND", "IDN", "IRN", "IRQ", "ISR", "JPN", "JOR", "KUW", "LAO",
            "LBN", "MAS", "MDV", "MYA", "MNG", "NEP", "OMA", "PAK", "PLE", "KGZ", "SYR", "SRI",
            "THA", "TPE", "TJK", "TLS", "TKM", "UZB", "VIE",
        ],
        "AF" => &[
            "RSA", "ANG", "ALG", "BEN", "BOT", "BFA", "BDI", "CPV", "CMR", "CHA", "COM", "CGO",
            "CIV", "DJI", "EGY", "ERI", "SWZ", "ETH", "GAB", "GAM", "GHA", "GUI", "GNB", "LES",
            "LBR", "LBY", "MAD", "MWI", "MLI", "MAR", "MTN", "MRI", "MOZ", "NAM", "NIG", "NGA",
            "KEN", "COD", "RWA", "SEN", "SLE", "SEY", "SOM", "SUD", "SSD", "TAN", "TOG", "TUN",
            "UGA", "ZAM", "ZIM",
        ],
        "OC" => &[
            "AUS", "FIJ", "KIR", "FSM", "NRU", "NZL", "PLW", "SAM", "TGA", "TUV", "VAN",
        ],
        _ => &[],
    }
}

struct ContinentalPlan {
    parent: CompetitionId,
    continent: String,
    preliminary: Vec<u32>,
    groups: Vec<u32>,
    /// Knockout matchdays in order, including both legs. The final is the last entry.
    knockout: Vec<u32>,
    final_day: u32,
}

fn knockout_round_count(teams: usize) -> usize {
    let mut field = teams.max(2);
    let mut rounds = 0;
    while field >= 2 && rounds < 8 {
        rounds += 1;
        field /= 2;
    }
    rounds.max(1)
}

fn parent_slug_is_lower_europe(world: &WorldState, parent: &Competition) -> bool {
    matches!(
        slug_of(world, parent.id),
        "eu_club_cup" | "eu_continental_trophy"
    )
}

fn build_plan(world: &WorldState, parent: &Competition) -> Option<ContinentalPlan> {
    let continent = continent_of(parent)?.to_string();
    let season_year = world.season_year;
    let cross = crosses_year(parent);

    let group_phase = parent.phases.iter().find(|phase| {
        matches!(
            phase.format.as_str(),
            "groups" | "league_phase" | "regional_leagues"
        )
    });
    let has_groups = group_phase.is_some();
    let league_phase = group_phase
        .is_some_and(|phase| phase.format == "league_phase" || phase.format == "regional_leagues");
    let group_rounds = if let Some(phase) = group_phase {
        if league_phase {
            usize::from(phase.knockout_rounds.max(1))
        } else {
            let teams = usize::from(phase.teams_per_group.max(2));
            let legs = if parent.legs > 1 { 2 } else { 1 };
            (teams - 1) * legs
        }
    } else {
        0
    };

    let (group_start_month, group_end_month) = if league_phase {
        (9, 1)
    } else if cross {
        (9, 12)
    } else {
        (3, 6)
    };
    // The lower European competitions play on Thursday, apart from the main competition.
    let weekday = if parent_slug_is_lower_europe(world, parent) {
        4
    } else {
        3
    };
    let groups = if has_groups {
        spread_on_weekday(
            season_year,
            month_day(season_year, parent, group_start_month, 1),
            month_day(
                season_year,
                parent,
                group_end_month,
                days_in_month(
                    civil_year(season_year, parent, group_end_month),
                    group_end_month,
                ),
            ),
            group_rounds,
            weekday,
        )
    } else {
        Vec::new()
    };

    let preliminary_phase = parent.phases.iter().any(|phase| {
        phase.order < group_phase.map(|group| group.order).unwrap_or(u16::MAX)
            && (phase.format == "knockout" || phase.name.to_lowercase().contains("prelim"))
    });
    let preliminary = if preliminary_phase {
        let month = if cross { 7 } else { 2 };
        let start = month_day(season_year, parent, month, 1);
        spread_wednesdays(season_year, start, start + 21, 2)
    } else {
        Vec::new()
    };

    let knockout_phase = parent.phases.iter().find(|phase| {
        matches!(
            phase.format.as_str(),
            "knockout" | "merge_knockout" | "seeded_knockout"
        ) && (!has_groups || phase.order > group_phase.map(|p| p.order).unwrap_or(0))
    });
    let knockout_teams = if has_groups {
        group_phase
            .map(|phase| {
                usize::from(phase.group_count) * usize::from(phase.advance_per_group.max(1))
                    + usize::from(phase.best_runners_up)
            })
            .unwrap_or(parent.club_ids.len())
    } else {
        parent.club_ids.len()
    };
    let rounds = if knockout_phase.is_some() || !has_groups {
        knockout_round_count(knockout_teams)
    } else {
        0
    };
    let two_legged = knockout_phase
        .map(|phase| phase.two_legged)
        .unwrap_or(parent.legs > 1);

    let final_day =
        last_weekday_of_month(season_year, parent, u32::from(parent.end_month.max(1)), 6);

    let knockout_start_month = if !has_groups {
        u32::from(parent.start_month.max(1))
    } else if cross {
        2
    } else {
        8
    };
    let knockout_start = month_day(season_year, parent, knockout_start_month, 1);

    let mut slots = Vec::new();
    let mut matchdays = 0_usize;
    for round in 1..=rounds {
        let legs = if round == rounds {
            1
        } else if two_legged {
            2
        } else {
            1
        };
        matchdays += legs;
    }
    if matchdays > 0 {
        let before_final = matchdays.saturating_sub(1);
        if before_final > 0 {
            let end = final_day.saturating_sub(21);
            slots.extend(spread_on_weekday(
                season_year,
                knockout_start,
                end.max(knockout_start),
                before_final,
                weekday,
            ));
        }
        slots.push(final_day);
    }

    Some(ContinentalPlan {
        parent: parent.id,
        continent,
        preliminary,
        groups,
        knockout: slots,
        final_day,
    })
}

/// Continental final day and reserved dates for each nation code.
pub(crate) fn continental_limits_by_nation(
    world: &WorldState,
) -> HashMap<String, (u32, HashSet<u32>)> {
    let mut limits: HashMap<String, (u32, HashSet<u32>)> = HashMap::new();
    let plans = plans(world);
    let mut by_continent: HashMap<String, (u32, HashSet<u32>)> = HashMap::new();
    for plan in &plans {
        let entry = by_continent
            .entry(plan.continent.clone())
            .or_insert((0, HashSet::new()));
        entry.0 = entry.0.max(plan.final_day);
        entry.1.extend(plan.preliminary.iter().copied());
        entry.1.extend(plan.groups.iter().copied());
        entry.1.extend(plan.knockout.iter().copied());
        entry.1.insert(plan.final_day);
    }
    for (continent, value) in by_continent {
        for code in definition_countries(&continent) {
            limits.insert((*code).to_string(), value.clone());
        }
    }
    limits
}

fn plans(world: &WorldState) -> Vec<ContinentalPlan> {
    world
        .competitions
        .iter()
        .filter(|comp| {
            comp.parent_slug.is_empty() && is_continental(comp) && comp.format != "super_cup"
        })
        .filter_map(|comp| build_plan(world, comp))
        .collect()
}

/// Fixtures keyed by competition, round and ordered clubs, with the smallest id first.
type LegIndex = HashMap<(u32, u16, u32, u32), u32>;

fn leg_index(fixtures: &[Fixture]) -> LegIndex {
    let mut index = LegIndex::new();
    for fixture in fixtures {
        let key = (
            fixture.competition_id.raw(),
            fixture.round,
            fixture.home.raw(),
            fixture.away.raw(),
        );
        index
            .entry(key)
            .and_modify(|id| *id = (*id).min(fixture.id.raw()))
            .or_insert(fixture.id.raw());
    }
    index
}

fn fixture_leg(legs: &LegIndex, fixture: &Fixture) -> u8 {
    let reverse = (
        fixture.competition_id.raw(),
        fixture.round,
        fixture.away.raw(),
        fixture.home.raw(),
    );
    let second = legs.get(&reverse).is_some_and(|&id| id < fixture.id.raw());
    if second {
        2
    } else {
        1
    }
}

fn contains_ignore_ascii_case(haystack: &str, needle: &str) -> bool {
    if !haystack.is_ascii() {
        return haystack.to_lowercase().contains(needle);
    }
    haystack
        .as_bytes()
        .windows(needle.len())
        .any(|window| window.eq_ignore_ascii_case(needle.as_bytes()))
}

fn continental_target(
    world: &WorldState,
    plan: &ContinentalPlan,
    fixture: &Fixture,
    legs: &LegIndex,
    competitions: &HashMap<CompetitionId, usize>,
) -> Option<u32> {
    let slug = slug_of(world, fixture.competition_id);
    let parent_slug = slug_of(world, plan.parent);
    if base_slug(slug) != parent_slug {
        return None;
    }
    let comp = competitions
        .get(&fixture.competition_id)
        .and_then(|&position| world.competitions.get(position))?;
    let league_phase = slug == parent_slug
        && comp
            .phases
            .iter()
            .any(|phase| phase.format == "league_phase");
    if slug.contains("__GROUP__")
        || league_phase
        || (slug == parent_slug && crate::world::format_is_league(&comp.format))
    {
        return plan
            .groups
            .get(usize::from(fixture.round.saturating_sub(1)))
            .copied();
    }
    if contains_ignore_ascii_case(slug, "prelim") {
        let leg = fixture_leg(legs, fixture);
        let index = usize::from(fixture.round.saturating_sub(1)) * 2 + usize::from(leg - 1);
        return plan.preliminary.get(index).copied();
    }
    if comp.format.contains("knockout") || (slug.contains("Knockout") || slug.contains("Mata-mata"))
    {
        let parent = competitions
            .get(&plan.parent)
            .and_then(|&position| world.competitions.get(position))?;
        let has_groups = parent.phases.iter().any(|phase| phase.format == "groups");
        let teams = if has_groups {
            parent
                .phases
                .iter()
                .find(|phase| phase.format == "groups")
                .map(|phase| {
                    usize::from(phase.group_count) * usize::from(phase.advance_per_group.max(1))
                        + usize::from(phase.best_runners_up)
                })
                .unwrap_or(8)
        } else {
            parent.club_ids.len()
        };
        let rounds = knockout_round_count(teams);
        let two_legged = parent
            .phases
            .iter()
            .find(|phase| phase.format == "knockout")
            .map(|phase| phase.two_legged)
            .unwrap_or(parent.legs > 1);
        let mut index = 0_usize;
        for round in 1..fixture.round {
            index += if round as usize == rounds {
                1
            } else if two_legged {
                2
            } else {
                1
            };
        }
        if fixture.round as usize >= rounds {
            return Some(plan.final_day);
        }
        if two_legged && fixture_leg(legs, fixture) == 2 {
            index += 1;
        }
        return plan.knockout.get(index).copied();
    }
    None
}

fn nation_code(world: &WorldState, nation: usize) -> Option<&str> {
    world.nation_slugs.get(nation).map(String::as_str)
}

fn top_division(comp: &Competition) -> bool {
    comp.nation_id.is_some()
        && comp.tier >= 1
        && comp.tier <= 2
        && crate::world::format_is_league(&comp.format)
        && !crate::depth::is_regional_pyramid(&comp.pyramid_id)
        && !is_continental(comp)
}

/// Multi-phase national leagues and their phase rows have their dates set by the phase calendar.
fn multiphase_national(world: &WorldState, comp: &Competition) -> bool {
    if comp.pyramid_id.starts_with("continental:") {
        return false;
    }
    if comp.parent_slug.is_empty() {
        return comp.phases.len() > 1 && crate::world::format_is_league(&comp.format);
    }
    world.competitions.iter().any(|parent| {
        parent.parent_slug.is_empty()
            && parent.phases.len() > 1
            && crate::world::format_is_league(&parent.format)
            && world
                .competition_slugs
                .get(parent.id.index())
                .is_some_and(|slug| slug == &comp.parent_slug)
    })
}

fn national_cup(comp: &Competition) -> bool {
    comp.parent_slug.is_empty()
        && comp.nation_id.is_some()
        && crate::world::format_is_cup(&comp.format)
        && comp.format != "super_cup"
        && !crate::depth::is_regional_pyramid(&comp.pyramid_id)
        && !is_continental(comp)
}

fn club_busy(
    fixtures: &[Fixture],
    by_club: &HashMap<ClubId, Vec<usize>>,
    club: ClubId,
    day: u32,
    ignore: usize,
) -> bool {
    by_club.get(&club).is_some_and(|indices| {
        indices
            .iter()
            .any(|&index| index != ignore && fixtures[index].day_index.abs_diff(day) <= 2)
    })
}

fn move_off_reserved(
    fixtures: &mut [Fixture],
    by_club: &HashMap<ClubId, Vec<usize>>,
    index: usize,
    reserved: &HashSet<u32>,
    season_year: u16,
) {
    let original = fixtures[index].day_index;
    let home = fixtures[index].home;
    let away = fixtures[index].away;
    let mut candidates = Vec::new();
    for distance in 1..=21_u32 {
        candidates.push(original.saturating_sub(distance));
        candidates.push(original + distance);
    }
    candidates.sort_by_key(|day| {
        let weekday = weekday_of(season_year, *day);
        let weekend = if weekday == 0 || weekday == 6 { 0 } else { 1 };
        (weekend, day.abs_diff(original))
    });
    for day in candidates {
        if reserved.contains(&day) {
            continue;
        }
        if club_busy(fixtures, by_club, home, day, index)
            || club_busy(fixtures, by_club, away, day, index)
        {
            continue;
        }
        fixtures[index].day_index = day;
        return;
    }
}

fn cup_round_count(teams: usize) -> u16 {
    knockout_round_count(teams) as u16
}

/// Place continental fixtures on their reserved dates and keep national calendars clear of them.
pub fn apply_continental_calendar(world: &mut WorldState) {
    crate::daily_cache::run_if_changed(
        world,
        crate::daily_cache::Stage::Calendar,
        apply_continental_calendar_now,
    );
}

fn apply_continental_calendar_now(world: &mut WorldState) {
    let plans = plans(world);
    if plans.is_empty() {
        return;
    }
    let season_year = world.season_year;
    let pair_legs = leg_index(&world.fixtures);
    let competition_positions = crate::daily_cache::competition_positions(world);
    let mut by_club: HashMap<ClubId, Vec<usize>> = HashMap::new();
    let mut by_competition: HashMap<CompetitionId, Vec<usize>> = HashMap::new();
    for (index, fixture) in world.fixtures.iter().enumerate() {
        by_club.entry(fixture.home).or_default().push(index);
        if fixture.away != fixture.home {
            by_club.entry(fixture.away).or_default().push(index);
        }
        by_competition
            .entry(fixture.competition_id)
            .or_default()
            .push(index);
    }

    for plan in &plans {
        let parent_slug = slug_of(world, plan.parent);
        let matching: Vec<CompetitionId> = by_competition
            .keys()
            .copied()
            .filter(|&competition_id| base_slug(slug_of(world, competition_id)) == parent_slug)
            .collect();
        for competition_id in matching {
            for &index in &by_competition[&competition_id] {
                if world.fixtures[index].played {
                    continue;
                }
                if let Some(day) = continental_target(
                    world,
                    plan,
                    &world.fixtures[index],
                    &pair_legs,
                    &competition_positions,
                ) {
                    world.fixtures[index].day_index = day;
                }
            }
        }
    }
    let mut reserved_by_continent: HashMap<String, HashSet<u32>> = HashMap::new();
    let mut final_by_continent: HashMap<String, u32> = HashMap::new();
    for plan in &plans {
        let reserved = reserved_by_continent
            .entry(plan.continent.clone())
            .or_default();
        reserved.extend(plan.preliminary.iter().copied());
        reserved.extend(plan.groups.iter().copied());
        reserved.extend(plan.knockout.iter().copied());
        reserved.insert(plan.final_day);
        final_by_continent.insert(plan.continent.clone(), plan.final_day);
    }

    let competitions = &world.competitions;
    let competition_of = |id: CompetitionId| {
        competition_positions
            .get(&id)
            .and_then(|&position| competitions.get(position))
    };
    let mut league_moves = Vec::new();
    for (index, fixture) in world.fixtures.iter().enumerate() {
        if fixture.played {
            continue;
        }
        let Some(comp) = competition_of(fixture.competition_id) else {
            continue;
        };
        if !top_division(comp) || multiphase_national(world, comp) {
            continue;
        }
        let Some(nation) = comp.nation_id.and_then(|id| nation_code(world, id.index())) else {
            continue;
        };
        for (continent, reserved) in &reserved_by_continent {
            if !definition_countries(continent)
                .iter()
                .any(|code| code.eq_ignore_ascii_case(nation))
            {
                continue;
            }
            if reserved.contains(&fixture.day_index) {
                league_moves.push((index, reserved.clone()));
            }
        }
    }
    for (index, reserved) in league_moves {
        move_off_reserved(&mut world.fixtures, &by_club, index, &reserved, season_year);
    }
    // Continental participants need rest around their continental match.
    let mut continental_by_club: HashMap<ClubId, Vec<u32>> = HashMap::new();
    for fixture in &world.fixtures {
        let continental = competition_of(fixture.competition_id).is_some_and(is_continental);
        if continental {
            continental_by_club
                .entry(fixture.home)
                .or_default()
                .push(fixture.day_index);
            continental_by_club
                .entry(fixture.away)
                .or_default()
                .push(fixture.day_index);
        }
    }
    let mut rest_moves = Vec::new();
    for (index, fixture) in world.fixtures.iter().enumerate() {
        if fixture.played {
            continue;
        }
        let Some(comp) = competition_of(fixture.competition_id) else {
            continue;
        };
        if is_continental(comp)
            || multiphase_national(world, comp)
            || (!top_division(comp) && !national_cup(comp))
        {
            continue;
        }
        let too_close = [fixture.home, fixture.away].iter().any(|club| {
            continental_by_club
                .get(club)
                .is_some_and(|days| days.iter().any(|day| day.abs_diff(fixture.day_index) <= 2))
        });
        if too_close {
            rest_moves.push(index);
        }
    }
    let all_reserved: HashSet<u32> = reserved_by_continent
        .values()
        .flat_map(|days| days.iter().copied())
        .collect();
    for index in rest_moves {
        move_off_reserved(
            &mut world.fixtures,
            &by_club,
            index,
            &all_reserved,
            season_year,
        );
    }
    // National divisions finish one week before the continental final,
    // on the division's preferred weekday.
    let mut division_ids = Vec::new();
    for comp in competitions {
        if comp.parent_slug.is_empty()
            && comp.phases.len() <= 1
            && comp.nation_id.is_some()
            && crate::world::format_is_league(&comp.format)
            && !crate::depth::is_regional_pyramid(&comp.pyramid_id)
            && !is_continental(comp)
        {
            let Some(nation) = comp.nation_id.and_then(|id| nation_code(world, id.index())) else {
                continue;
            };
            if let Some((continent, final_day)) =
                final_by_continent.iter().find(|(continent, _)| {
                    definition_countries(continent)
                        .iter()
                        .any(|code| code.eq_ignore_ascii_case(nation))
                })
            {
                division_ids.push((
                    comp.id,
                    comp.preferred_weekday.min(6),
                    *final_day,
                    continent.clone(),
                ));
            }
        }
    }
    for (competition_id, weekday, final_day, continent) in division_ids {
        let target_end = {
            let mut day = final_day.saturating_sub(1);
            let earliest = final_day.saturating_sub(7);
            let mut found = None;
            while day >= earliest {
                if weekday_of(season_year, day) == weekday {
                    found = Some(day);
                    break;
                }
                if day == 0 {
                    break;
                }
                day -= 1;
            }
            found.unwrap_or(final_day.saturating_sub(7))
        };
        let mut rounds: std::collections::BTreeMap<u16, Vec<usize>> =
            std::collections::BTreeMap::new();
        for &index in by_competition.get(&competition_id).into_iter().flatten() {
            rounds
                .entry(world.fixtures[index].round)
                .or_default()
                .push(index);
        }
        if rounds.len() < 2 {
            continue;
        }
        let anchors: Vec<(u16, u32)> = rounds
            .iter()
            .map(|(round, indexes)| {
                let anchor = indexes
                    .iter()
                    .map(|&index| world.fixtures[index].day_index)
                    .min()
                    .unwrap_or(0);
                (*round, anchor)
            })
            .collect();
        let first = anchors.first().map(|item| item.1).unwrap_or(0);
        let current_last = rounds
            .values()
            .last()
            .into_iter()
            .flatten()
            .map(|&index| world.fixtures[index].day_index)
            .max()
            .unwrap_or(first);
        if current_last == target_end || target_end <= first {
            continue;
        }
        let last_round = anchors.last().map(|item| item.0).unwrap_or(1);
        let first_round = anchors.first().map(|item| item.0).unwrap_or(1);
        let round_span = u32::from(last_round.saturating_sub(first_round)).max(1);
        let reserved = reserved_by_continent.get(&continent);
        for (round, indexes) in &rounds {
            if indexes.iter().any(|&index| world.fixtures[index].played) {
                continue;
            }
            let anchor = indexes
                .iter()
                .map(|&index| world.fixtures[index].day_index)
                .min()
                .unwrap_or(first);
            let latest = indexes
                .iter()
                .map(|&index| world.fixtures[index].day_index)
                .max()
                .unwrap_or(anchor);
            let position = u32::from(round.saturating_sub(first_round));
            let desired_latest = if *round == last_round {
                target_end
            } else {
                first
                    + ((target_end.saturating_sub(first) as u64 * u64::from(position))
                        / u64::from(round_span)) as u32
            };
            let mut desired_anchor = desired_latest.saturating_sub(latest.saturating_sub(anchor));
            if *round != last_round {
                desired_anchor = first_weekday_on_or_after(
                    season_year,
                    desired_anchor,
                    weekday_of(season_year, anchor),
                );
            }
            let shift = i64::from(desired_anchor) - i64::from(anchor);
            if shift == 0 {
                continue;
            }
            for &index in indexes {
                let moved = (i64::from(world.fixtures[index].day_index) + shift).max(0) as u32;
                world.fixtures[index].day_index = moved;
            }
            if let Some(reserved) = reserved {
                for &index in indexes {
                    if reserved.contains(&world.fixtures[index].day_index) {
                        move_off_reserved(
                            &mut world.fixtures,
                            &by_club,
                            index,
                            reserved,
                            season_year,
                        );
                    }
                }
            }
        }
    }
    // National cup finals: Sunday, one week after the continental final.
    for index in 0..world.fixtures.len() {
        if world.fixtures[index].played {
            continue;
        }
        let fixture = world.fixtures[index].clone();
        let Some(comp) = competition_of(fixture.competition_id) else {
            continue;
        };
        if !national_cup(comp) {
            continue;
        }
        let last_round = cup_round_count(comp.club_ids.len());
        if fixture.round < last_round {
            continue;
        }
        let Some(nation) = comp.nation_id.and_then(|id| nation_code(world, id.index())) else {
            continue;
        };
        let Some((_, final_day)) = final_by_continent.iter().find(|(continent, _)| {
            definition_countries(continent)
                .iter()
                .any(|code| code.eq_ignore_ascii_case(nation))
        }) else {
            continue;
        };
        let legs = comp.knockout_legs_for(fixture.round, 2);
        if legs > 1 && fixture_leg(&pair_legs, &fixture) == 1 {
            continue;
        }
        let sunday = first_weekday_on_or_after(season_year, final_day + 7, 0);
        world.fixtures[index].day_index = sunday;
    }
}
