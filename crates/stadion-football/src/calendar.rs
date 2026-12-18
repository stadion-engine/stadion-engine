//! Season calendar assignment: rest gaps, weekly caps, league weekends / cup midweeks.
//!
//! `day_index` 0 maps to 1 January of the season year (Gregorian). Weekdays follow
//! the civil calendar (0 = Sunday … 6 = Saturday), matching JS `getUTCDay`.

use crate::world::{Competition, Fixture};
use stadion_core::ClubId;
use std::collections::{HashMap, HashSet};

/// Hard scheduling rules applied when dating fixtures.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ScheduleConstraints {
    /// Same club cannot play again within this many calendar days.
    /// `3` blocks days at distance 0..=3 → earliest rematch is +4 (Sat → Wed).
    pub min_days_between_matches: u32,
    /// Max fixtures per club in any rolling 7-day window (inclusive).
    pub max_matches_per_week: u32,
    /// Preferred league weekday (Saturday = 6).
    pub league_weekday: u8,
    /// Preferred cup weekday (Wednesday = 3).
    pub cup_weekday: u8,
    /// How far to scan from the preferred day when looking for a free slot.
    pub max_scan_days: u32,
    /// Minimum gap between consecutive league matchdays (same competition).
    pub league_matchday_gap: u32,
    /// Minimum gap between cup legs / cup rounds.
    pub cup_matchday_gap: u32,
}

impl Default for ScheduleConstraints {
    fn default() -> Self {
        Self {
            min_days_between_matches: 3,
            max_matches_per_week: 2,
            league_weekday: 6,
            cup_weekday: 3,
            max_scan_days: 45,
            league_matchday_gap: 7,
            cup_matchday_gap: 7,
        }
    }
}

fn is_leap(year: i32) -> bool {
    year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)
}

fn days_in_month(year: i32, month: u32) -> u32 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 => {
            if is_leap(year) {
                29
            } else {
                28
            }
        }
        _ => 30,
    }
}

/// Sakamoto algorithm: 0 = Sunday … 6 = Saturday.
fn weekday_sun0(year: i32, month: u32, day: u32) -> u8 {
    static T: [i32; 12] = [0, 3, 2, 5, 0, 3, 5, 1, 4, 6, 2, 4];
    let mut y = year;
    if month < 3 {
        y -= 1;
    }
    let w = (y + y / 4 - y / 100 + y / 400 + T[(month as usize) - 1] + day as i32) % 7;
    w as u8
}

/// Map dense campaign day index → Gregorian date (season epoch = Jan 1).
pub fn calendar_date(season_year: u16, day_index: u32) -> String {
    let mut y = i32::from(season_year);
    let mut m = 1_u32;
    let mut d = 1_u32;
    let mut left = day_index;
    while left > 0 {
        let dim = days_in_month(y, m);
        let remaining_in_month = dim - d + 1;
        if left < remaining_in_month {
            d += left;
            left = 0;
        } else {
            left -= remaining_in_month;
            m += 1;
            d = 1;
            if m > 12 {
                m = 1;
                y += 1;
            }
        }
    }
    format!("{:04}-{:02}-{:02}", y, m, d)
}

fn weekday_of(season_year: u16, day_index: u32) -> u8 {
    let iso = calendar_date(season_year, day_index);
    let y: i32 = iso[0..4].parse().unwrap_or(i32::from(season_year));
    let m: u32 = iso[5..7].parse().unwrap_or(1);
    let d: u32 = iso[8..10].parse().unwrap_or(1);
    weekday_sun0(y, m, d)
}

fn align_to_weekday(season_year: u16, from: u32, weekday: u8) -> u32 {
    let weekday = weekday % 7;
    let mut day = from;
    for _ in 0..7 {
        if weekday_of(season_year, day) == weekday {
            return day;
        }
        day = day.saturating_add(1);
    }
    from
}

fn format_is_knockout(format: &str) -> bool {
    format.contains("knockout")
}

fn competition_by_id(
    competitions: &[Competition],
    id: stadion_core::CompetitionId,
) -> Option<&Competition> {
    competitions.iter().find(|competition| competition.id == id)
}

/// Inclusive day-index window for a competition. Months are 1–12.
/// An end month earlier than the start month finishes in the following year.
pub fn season_window(competition: &Competition, season_year: u16) -> (u32, u32) {
    let start_month = match competition.start_month {
        0 => 1,
        month => month.min(12),
    };
    let end_month = match competition.end_month {
        0 => 12,
        month => month.min(12),
    };
    let start = month_start_index(season_year, start_month);
    let end_year = if end_month < start_month {
        season_year.saturating_add(1)
    } else {
        season_year
    };
    let end = month_end_index(season_year, end_year, end_month);
    (start, end.max(start))
}

fn month_start_index(season_year: u16, month: u8) -> u32 {
    let year = i32::from(season_year);
    let mut day = 0_u32;
    for current in 1..u32::from(month) {
        day += days_in_month(year, current);
    }
    day
}

fn month_end_index(origin_year: u16, year: u16, month: u8) -> u32 {
    let mut day = 0_u32;
    let mut cursor = i32::from(origin_year);
    let target_year = i32::from(year);
    while cursor < target_year {
        for current in 1..=12 {
            day += days_in_month(cursor, current);
        }
        cursor += 1;
    }
    for current in 1..=u32::from(month) {
        day += days_in_month(cursor, current);
    }
    day.saturating_sub(1)
}

fn competition_is_cup(
    competitions: &[Competition],
    competition_id: stadion_core::CompetitionId,
) -> bool {
    competitions
        .iter()
        .find(|c| c.id == competition_id)
        .is_some_and(|c| format_is_knockout(&c.format))
}

fn fixture_clubs(fixture: &Fixture) -> [ClubId; 2] {
    [fixture.home, fixture.away]
}

fn club_days_scheduled(scheduled: &HashMap<ClubId, Vec<u32>>, club: ClubId) -> &[u32] {
    scheduled.get(&club).map(Vec::as_slice).unwrap_or(&[])
}

fn violates_constraints(
    fixture: &Fixture,
    day: u32,
    scheduled: &HashMap<ClubId, Vec<u32>>,
    constraints: &ScheduleConstraints,
) -> bool {
    for club in fixture_clubs(fixture) {
        for &existing in club_days_scheduled(scheduled, club) {
            let diff = existing.abs_diff(day);
            if diff <= constraints.min_days_between_matches {
                return true;
            }
        }
        let week_start = day.saturating_sub(6);
        let mut in_week = 1_u32; // counting the candidate itself
        for &existing in club_days_scheduled(scheduled, club) {
            if existing >= week_start && existing <= day {
                in_week = in_week.saturating_add(1);
            }
        }
        if in_week > constraints.max_matches_per_week {
            return true;
        }
    }
    false
}

fn find_free_day(
    fixture: &Fixture,
    preferred: u32,
    season_year: u16,
    prefer_weekday: Option<u8>,
    scheduled: &HashMap<ClubId, Vec<u32>>,
    constraints: &ScheduleConstraints,
) -> u32 {
    let start = if let Some(wd) = prefer_weekday {
        align_to_weekday(season_year, preferred, wd)
    } else {
        preferred
    };

    // Prefer the target weekday when scanning (jump ~7 days) after trying nearby days.
    let mut candidate = start;
    for _ in 0..constraints.max_scan_days {
        if !violates_constraints(fixture, candidate, scheduled, constraints) {
            return candidate;
        }
        candidate = candidate.saturating_add(1);
        if let Some(wd) = prefer_weekday {
            if weekday_of(season_year, candidate) != wd {
                // Soft preference: keep scanning daily so rest gaps can land midweek
                // when the preferred weekday is blocked; still biased by starting aligned.
                continue;
            }
        }
    }

    // Last resort: ignore weekly cap but still avoid same-day club clashes.
    candidate = start;
    for _ in 0..constraints.max_scan_days.saturating_mul(2) {
        let mut clash = false;
        for club in fixture_clubs(fixture) {
            if club_days_scheduled(scheduled, club).contains(&candidate) {
                clash = true;
                break;
            }
        }
        if !clash {
            return candidate;
        }
        candidate = candidate.saturating_add(1);
    }
    start
}

fn remember(scheduled: &mut HashMap<ClubId, Vec<u32>>, fixture: &Fixture, day: u32) {
    for club in fixture_clubs(fixture) {
        scheduled.entry(club).or_default().push(day);
    }
}

/// Assign `day_index` for every fixture using real-world spacing rules.
///
/// Leagues take weekend (Saturday) slots first, spaced ~weekly. Cups then fill
/// midweek (Wednesday) slots so a club tends to alternate league/cup weeks
/// instead of stacking two games on consecutive days.
pub fn assign_fixture_days(
    fixtures: &mut [Fixture],
    competitions: &[Competition],
    season_year: u16,
    constraints: &ScheduleConstraints,
) {
    if fixtures.is_empty() {
        return;
    }

    let mut scheduled: HashMap<ClubId, Vec<u32>> = HashMap::new();
    let mut league_indices: Vec<usize> = Vec::new();
    let mut cup_indices: Vec<usize> = Vec::new();
    for (i, fixture) in fixtures.iter().enumerate() {
        if competition_is_cup(competitions, fixture.competition_id) {
            cup_indices.push(i);
        } else {
            league_indices.push(i);
        }
    }

    league_indices.sort_by_key(|&i| {
        let f = &fixtures[i];
        (f.round, f.competition_id.raw(), f.id.raw())
    });
    cup_indices.sort_by_key(|&i| {
        let f = &fixtures[i];
        (f.round, f.competition_id.raw(), f.id.raw())
    });

    // --- Leagues: Saturday slots inside each competition's month window ---
    let mut league_comps: Vec<stadion_core::CompetitionId> = Vec::new();
    for &idx in &league_indices {
        let id = fixtures[idx].competition_id;
        if !league_comps.contains(&id) {
            league_comps.push(id);
        }
    }
    league_comps.sort_by_key(|id| {
        competition_by_id(competitions, *id)
            .map(|competition| competition.tier)
            .unwrap_or(u8::MAX)
    });

    for comp_id in league_comps {
        let window_start = competition_by_id(competitions, comp_id)
            .map(|competition| season_window(competition, season_year).0)
            .unwrap_or(0);
        let indices: Vec<usize> = league_indices
            .iter()
            .copied()
            .filter(|&idx| fixtures[idx].competition_id == comp_id)
            .collect();
        let mut round_day: HashMap<u16, u32> = HashMap::new();
        let mut last_league_day: Option<u32> = None;
        for idx in indices {
            let round = fixtures[idx].round;
            let preferred = if let Some(&day) = round_day.get(&round) {
                day
            } else {
                let base = last_league_day
                    .map(|day| day.saturating_add(constraints.league_matchday_gap))
                    .unwrap_or(window_start)
                    .max(window_start);
                let day = align_to_weekday(season_year, base, constraints.league_weekday);
                round_day.insert(round, day);
                last_league_day = Some(day);
                day
            };
            let day = find_free_day(
                &fixtures[idx],
                preferred,
                season_year,
                Some(constraints.league_weekday),
                &scheduled,
                constraints,
            );
            fixtures[idx].day_index = day;
            remember(&mut scheduled, &fixtures[idx], day);
            if last_league_day.map(|placed| day > placed).unwrap_or(true) {
                last_league_day = Some(day);
            }
        }
    }

    // --- Cups: midweek slots inside each cup's month window ---
    let mut cup_slot_day: HashMap<(stadion_core::CompetitionId, u16, u8), u32> = HashMap::new();
    let mut placed_pair: HashSet<(stadion_core::CompetitionId, ClubId, ClubId)> = HashSet::new();
    let mut last_cup_day: HashMap<stadion_core::CompetitionId, u32> = HashMap::new();

    for &idx in &cup_indices {
        let fixture = fixtures[idx].clone();
        let reverse = (fixture.away, fixture.home);
        let is_second_leg = placed_pair.contains(&(fixture.competition_id, reverse.0, reverse.1));
        let leg: u8 = if is_second_leg { 2 } else { 1 };
        let key = (fixture.competition_id, fixture.round, leg);
        let window_start = competition_by_id(competitions, fixture.competition_id)
            .map(|competition| season_window(competition, season_year).0)
            .unwrap_or(0);

        let preferred = if let Some(&day) = cup_slot_day.get(&key) {
            day
        } else if is_second_leg {
            let first_key = (fixture.competition_id, fixture.round, 1_u8);
            let after = cup_slot_day
                .get(&first_key)
                .copied()
                .or_else(|| last_cup_day.get(&fixture.competition_id).copied())
                .unwrap_or(window_start)
                .saturating_add(constraints.cup_matchday_gap)
                .max(window_start);
            let day = align_to_weekday(season_year, after, constraints.cup_weekday);
            cup_slot_day.insert(key, day);
            day
        } else {
            let base = last_cup_day
                .get(&fixture.competition_id)
                .map(|day| day.saturating_add(constraints.cup_matchday_gap))
                .unwrap_or(window_start)
                .max(window_start);
            let day = align_to_weekday(season_year, base, constraints.cup_weekday);
            cup_slot_day.insert(key, day);
            day
        };

        let day = find_free_day(
            &fixture,
            preferred,
            season_year,
            Some(constraints.cup_weekday),
            &scheduled,
            constraints,
        );
        fixtures[idx].day_index = day;
        remember(&mut scheduled, &fixtures[idx], day);
        placed_pair.insert((fixture.competition_id, fixture.home, fixture.away));
        if last_cup_day
            .get(&fixture.competition_id)
            .map(|placed| day > *placed)
            .unwrap_or(true)
        {
            last_cup_day.insert(fixture.competition_id, day);
        }
    }
}

/// Date newly created cup fixtures against an already-scheduled calendar.
/// Prefers midweek slots at or after `not_before`, respecting rest and weekly caps.
pub fn schedule_new_cup_fixtures(
    new_fixtures: &mut [Fixture],
    existing: &[Fixture],
    season_year: u16,
    not_before: u32,
    constraints: &ScheduleConstraints,
) {
    if new_fixtures.is_empty() {
        return;
    }

    let mut scheduled: HashMap<ClubId, Vec<u32>> = HashMap::new();
    for f in existing {
        remember(&mut scheduled, f, f.day_index);
    }

    let mut order: Vec<usize> = (0..new_fixtures.len()).collect();
    order.sort_by_key(|&i| {
        let f = &new_fixtures[i];
        (f.round, f.id.raw())
    });

    let mut slot_day: HashMap<(stadion_core::CompetitionId, u16, u8), u32> = HashMap::new();
    let mut placed_pair: HashSet<(stadion_core::CompetitionId, ClubId, ClubId)> = HashSet::new();
    let mut last_cup_day: Option<u32> = None;

    for &idx in &order {
        let fixture = new_fixtures[idx].clone();
        let reverse = (fixture.away, fixture.home);
        let is_second_leg = placed_pair.contains(&(fixture.competition_id, reverse.0, reverse.1));
        let leg: u8 = if is_second_leg { 2 } else { 1 };
        let key = (fixture.competition_id, fixture.round, leg);

        let preferred = if let Some(&day) = slot_day.get(&key) {
            day
        } else if is_second_leg {
            let first_key = (fixture.competition_id, fixture.round, 1_u8);
            let after = slot_day
                .get(&first_key)
                .copied()
                .or(last_cup_day)
                .unwrap_or(not_before)
                .saturating_add(constraints.cup_matchday_gap)
                .max(not_before);
            let day = align_to_weekday(season_year, after, constraints.cup_weekday);
            slot_day.insert(key, day);
            day
        } else {
            let base = last_cup_day
                .map(|d| d.saturating_add(constraints.cup_matchday_gap))
                .unwrap_or(not_before)
                .max(not_before);
            let day = align_to_weekday(season_year, base, constraints.cup_weekday);
            slot_day.insert(key, day);
            day
        };

        let day = find_free_day(
            &fixture,
            preferred.max(not_before),
            season_year,
            Some(constraints.cup_weekday),
            &scheduled,
            constraints,
        );
        new_fixtures[idx].day_index = day;
        remember(&mut scheduled, &new_fixtures[idx], day);
        placed_pair.insert((fixture.competition_id, fixture.home, fixture.away));
        if last_cup_day.map(|d| day > d).unwrap_or(true) {
            last_cup_day = Some(day);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use stadion_core::{ClubId, CompetitionId, FixtureId};

    fn club(n: u32) -> ClubId {
        ClubId::from_raw(n)
    }

    fn fixture(id: u32, comp: u32, round: u16, home: u32, away: u32) -> Fixture {
        Fixture {
            id: FixtureId::from_raw(id),
            competition_id: CompetitionId::from_raw(comp),
            round,
            day_index: 0,
            home: club(home),
            away: club(away),
            played: false,
            home_goals: 0,
            away_goals: 0,
        }
    }

    fn league_comp(id: u32) -> Competition {
        Competition {
            id: CompetitionId::from_raw(id),
            nation_id: None,
            tier: 1,
            legs: 2,
            club_ids: vec![club(0), club(1), club(2), club(3)],
            name: "League".into(),
            format: "league_round_robin".into(),
            phases: Vec::new(),
            parent_slug: String::new(),
            promotion_slots: 0,
            relegation_slots: 0,
            pyramid_id: String::new(),
            start_month: 1,
            end_month: 12,
        }
    }

    fn cup_comp(id: u32) -> Competition {
        Competition {
            id: CompetitionId::from_raw(id),
            nation_id: None,
            tier: 1,
            legs: 1,
            club_ids: vec![club(0), club(1), club(2), club(3)],
            name: "Cup".into(),
            format: "pure_knockout".into(),
            phases: Vec::new(),
            parent_slug: String::new(),
            promotion_slots: 0,
            relegation_slots: 0,
            pyramid_id: String::new(),
            start_month: 1,
            end_month: 12,
        }
    }

    #[test]
    fn calendar_date_epoch_is_jan_first() {
        assert_eq!(calendar_date(2026, 0), "2026-01-01");
        assert_eq!(calendar_date(2026, 1), "2026-01-02");
        assert_eq!(calendar_date(2026, 31), "2026-02-01");
    }

    #[test]
    fn league_rounds_land_on_saturdays_with_weekly_gap() {
        let comps = vec![league_comp(0)];
        let mut fixtures = vec![
            fixture(1, 0, 1, 0, 1),
            fixture(2, 0, 1, 2, 3),
            fixture(3, 0, 2, 0, 2),
            fixture(4, 0, 2, 1, 3),
        ];
        assign_fixture_days(&mut fixtures, &comps, 2026, &ScheduleConstraints::default());

        assert_eq!(weekday_of(2026, fixtures[0].day_index), 6);
        assert_eq!(fixtures[0].day_index, fixtures[1].day_index);
        assert_eq!(weekday_of(2026, fixtures[2].day_index), 6);
        assert!(fixtures[2].day_index >= fixtures[0].day_index + 7);
    }

    #[test]
    fn league_starts_inside_the_datapack_window() {
        let mut comp = league_comp(0);
        comp.start_month = 8;
        comp.end_month = 5;
        let mut fixtures = vec![fixture(1, 0, 1, 0, 1), fixture(2, 0, 1, 2, 3)];
        assign_fixture_days(
            &mut fixtures,
            &[comp.clone()],
            2026,
            &ScheduleConstraints::default(),
        );
        let (start, end) = season_window(&comp, 2026);
        assert!(fixtures[0].day_index >= start);
        assert!(fixtures[0].day_index <= end);
        assert!(calendar_date(2026, fixtures[0].day_index).starts_with("2026-08"));
    }

    #[test]
    fn cup_and_league_respect_rest_and_weekly_cap() {
        let comps = vec![league_comp(0), cup_comp(1)];
        let mut fixtures = vec![
            fixture(1, 0, 1, 0, 1),
            fixture(2, 0, 1, 2, 3),
            fixture(3, 1, 1, 0, 2),
            fixture(4, 1, 1, 1, 3),
        ];
        let constraints = ScheduleConstraints::default();
        assign_fixture_days(&mut fixtures, &comps, 2026, &constraints);

        let mut by_club: HashMap<ClubId, Vec<u32>> = HashMap::new();
        for f in &fixtures {
            by_club.entry(f.home).or_default().push(f.day_index);
            by_club.entry(f.away).or_default().push(f.day_index);
        }
        for days in by_club.values_mut() {
            days.sort_unstable();
            for window in days.windows(2) {
                assert!(window[1] > window[0] + constraints.min_days_between_matches);
            }
            for &day in days.iter() {
                let week_start = day.saturating_sub(6);
                let count = days
                    .iter()
                    .filter(|&&d| d >= week_start && d <= day)
                    .count();
                assert!(count as u32 <= constraints.max_matches_per_week);
            }
        }

        let cup_days: Vec<_> = fixtures
            .iter()
            .filter(|f| f.competition_id.raw() == 1)
            .map(|f| f.day_index)
            .collect();
        for day in cup_days {
            assert_eq!(weekday_of(2026, day), 3);
        }
    }
}
