//! Season calendar assignment: rest gaps, weekly caps, preferred weekdays with nearby drift.
//!
//! `day_index` 0 maps to 1 January of the season year (Gregorian). Weekdays follow
//! the civil calendar (0 = Sunday … 6 = Saturday), matching JS `getUTCDay`.

use crate::world::{Competition, Fixture};
use stadion_core::{ClubId, CompetitionId, Rng};
use std::collections::{HashMap, HashSet};

/// Hard scheduling rules applied when dating fixtures.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ScheduleConstraints {
    /// Same club cannot play again within this many calendar days.
    /// `2` blocks a gap of 0..=2, so Sunday league and Wednesday cup can share a week.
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
            min_days_between_matches: 2,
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

/// Days from 1 January of `season_year` to 1 January of `calendar_year`.
fn days_from_season_year(season_year: u16, calendar_year: u16) -> i64 {
    let length = |year: u16| -> i64 {
        if year % 4 == 0 && (year % 100 != 0 || year % 400 == 0) {
            366
        } else {
            365
        }
    };
    if calendar_year >= season_year {
        (season_year..calendar_year).map(length).sum()
    } else {
        -(calendar_year..season_year).map(length).sum::<i64>()
    }
}

/// Move a day counted from `calendar_year` into the frame of `season_year`.
fn day_in_season_frame(day: u32, season_year: u16, calendar_year: u16) -> u32 {
    (i64::from(day) + days_from_season_year(season_year, calendar_year)).max(0) as u32
}

fn calendar_year_of(
    calendar_years: &HashMap<CompetitionId, u16>,
    competition_id: CompetitionId,
    season_year: u16,
) -> u16 {
    calendar_years
        .get(&competition_id)
        .copied()
        .unwrap_or(season_year)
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

pub(crate) fn weekday_of(season_year: u16, day_index: u32) -> u8 {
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
    crate::world::format_is_cup(format)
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

fn uses_date_anchors(competition: &Competition) -> bool {
    competition.start_day > 0
        || competition.start_weekday <= 6
        || !competition.start_after.is_empty()
        || competition.end_week_last
        || competition.end_weekday <= 6
        || competition.end_offset_days != 0
        || !competition.round_months.is_empty()
}

fn add_signed_days(day: u32, offset: i16) -> u32 {
    if offset >= 0 {
        day.saturating_add(offset as u32)
    } else {
        day.saturating_sub(u32::from(offset.unsigned_abs()))
    }
}

fn weekday_count_inclusive(season_year: u16, from: u32, to: u32, weekday: u8) -> u32 {
    if to < from {
        return 0;
    }
    let mut day = align_to_weekday(season_year, from, weekday);
    let mut count = 0;
    while day <= to {
        count += 1;
        day = day.saturating_add(7);
    }
    count
}

fn last_weekday_on_or_before(season_year: u16, day: u32, weekday: u8) -> u32 {
    let weekday = weekday % 7;
    let mut cursor = day;
    for _ in 0..7 {
        if weekday_of(season_year, cursor) == weekday {
            return cursor;
        }
        if cursor == 0 {
            break;
        }
        cursor -= 1;
    }
    day
}

fn competition_for_slug<'a>(
    competitions: &'a [Competition],
    slugs: &[String],
    slug: &str,
) -> Option<&'a Competition> {
    competitions
        .iter()
        .find(|competition| slugs.get(competition.id.index()).map(String::as_str) == Some(slug))
}

/// Window after applying optional opening dates, weekday snaps, and a pinned last week.
pub fn resolved_season_window(
    competition: &Competition,
    competitions: &[Competition],
    slugs: &[String],
    season_year: u16,
) -> (u32, u32) {
    resolved_season_window_inner(
        competition,
        competitions,
        slugs,
        season_year,
        &mut Vec::new(),
    )
}

fn resolved_season_window_inner(
    competition: &Competition,
    competitions: &[Competition],
    slugs: &[String],
    season_year: u16,
    stack: &mut Vec<stadion_core::CompetitionId>,
) -> (u32, u32) {
    let (month_start, month_end) = season_window(competition, season_year);
    let mut start = month_start;
    if competition.start_day > 0 {
        let month = competition.start_month.clamp(1, 12);
        let dim = days_in_month(i32::from(season_year), u32::from(month)) as u8;
        let day = competition.start_day.min(dim).max(1);
        start = month_start.saturating_add(u32::from(day.saturating_sub(1)));
    }
    if competition.start_weekday <= 6 {
        start = align_to_weekday(season_year, start, competition.start_weekday);
    }
    if !competition.start_after.is_empty() && !stack.contains(&competition.id) {
        if let Some(previous) = competition_for_slug(competitions, slugs, &competition.start_after)
        {
            stack.push(competition.id);
            let (previous_start, _) =
                resolved_season_window_inner(previous, competitions, slugs, season_year, stack);
            stack.pop();
            start =
                start.max(previous_start.saturating_add(u32::from(competition.start_offset_days)));
            if competition.start_weekday <= 6 {
                start = align_to_weekday(season_year, start, competition.start_weekday);
            }
        }
    }

    let end_year = if competition.end_month < competition.start_month {
        season_year.saturating_add(1)
    } else {
        season_year
    };
    let mut end = month_end;
    if competition.end_week_last && competition.end_weekday <= 6 {
        end = last_weekday_on_or_before(end_year, month_end, competition.end_weekday);
    }
    end = add_signed_days(end, competition.end_offset_days);
    (start, end.max(start))
}

fn distributed_round_day(
    season_year: u16,
    start: u32,
    end: u32,
    round: u16,
    rounds: u16,
    weekday: u8,
) -> u32 {
    if rounds <= 1 {
        return align_to_weekday(season_year, start, weekday).min(end);
    }
    let span = end.saturating_sub(start);
    let raw = start
        + ((u64::from(span) * u64::from(round.saturating_sub(1))) / u64::from(rounds - 1)) as u32;
    let from = raw.saturating_sub(3).max(start);
    let aligned = align_to_weekday(season_year, from, weekday);
    if aligned > end {
        last_weekday_on_or_before(season_year, end, weekday).max(start)
    } else {
        aligned
    }
}

fn cup_round_count(teams: usize) -> u16 {
    let mut field = teams.max(2);
    let mut rounds = 0_u16;
    while field >= 2 && rounds < 16 {
        rounds = rounds.saturating_add(1);
        field /= 2;
    }
    rounds.max(1)
}

fn cup_matchday_index(competition: &Competition, round: u16, leg: u8) -> (u16, u16) {
    let rounds = cup_round_count(competition.club_ids.len());
    let mut index = 0_u16;
    let mut field = competition.club_ids.len().max(2);
    for current in 1..=rounds {
        let legs = competition.knockout_legs_for(current, field);
        if current == round {
            let total = {
                let mut count = 0_u16;
                let mut size = competition.club_ids.len().max(2);
                for step in 1..=rounds {
                    count =
                        count.saturating_add(u16::from(competition.knockout_legs_for(step, size)));
                    size = (size / 2).max(1);
                }
                count.max(1)
            };
            return (
                index.saturating_add(u16::from(leg.saturating_sub(1))),
                total,
            );
        }
        index = index.saturating_add(u16::from(legs));
        field = (field / 2).max(1);
    }
    (index, index.saturating_add(1).max(1))
}

fn cup_month_slot_day(
    competition: &Competition,
    competitions: &[Competition],
    slugs: &[String],
    season_year: u16,
    round: u16,
    leg: u8,
) -> Option<(u32, u8)> {
    let month = *competition
        .round_months
        .get(round.saturating_sub(1) as usize)?;
    if !(1..=12).contains(&month) {
        return None;
    }
    let last_round = cup_round_count(competition.club_ids.len());
    let weekday = if round >= last_round && competition.end_weekday <= 6 {
        competition.end_weekday
    } else {
        competition.preferred_weekday.min(6)
    };
    if round >= last_round && (competition.end_week_last || competition.end_weekday <= 6) {
        let (_, end) = resolved_season_window(competition, competitions, slugs, season_year);
        return Some((end, weekday));
    }

    let (window_start, _) = resolved_season_window(competition, competitions, slugs, season_year);
    let month_start = month_start_index(season_year, month);
    let month_end = month_end_index(season_year, season_year, month);
    let first_from = month_start.max(window_start);
    let mut first = align_to_weekday(season_year, first_from, weekday);
    if first > month_end {
        first = last_weekday_on_or_before(season_year, month_end, weekday).max(month_start);
    }
    if leg <= 1 {
        return Some((first, weekday));
    }
    // A volta cai duas semanas depois. Fases grandes, como a abertura com 64 jogos,
    // podem atravessar o mês seguinte; oitavas, quartas e semis cabem no próprio mês.
    let second = align_to_weekday(season_year, first.saturating_add(14), weekday);
    Some((second.max(first.saturating_add(1)), weekday))
}

fn cup_slot_day(
    competition: &Competition,
    competitions: &[Competition],
    slugs: &[String],
    season_year: u16,
    round: u16,
    leg: u8,
) -> (u32, u8) {
    if let Some(slot) =
        cup_month_slot_day(competition, competitions, slugs, season_year, round, leg)
    {
        return slot;
    }
    let (start, end) = resolved_season_window(competition, competitions, slugs, season_year);
    let (index, total) = cup_matchday_index(competition, round, leg);
    let last = index + 1 >= total;
    let weekday = if last && competition.end_weekday <= 6 {
        competition.end_weekday
    } else {
        competition.preferred_weekday.min(6)
    };
    if total <= 1 {
        let day = if competition.end_week_last || competition.end_weekday <= 6 {
            end
        } else {
            start
        };
        return (day, weekday);
    }
    if last {
        return (end, weekday);
    }
    let span = end.saturating_sub(start);
    let raw = start + ((u64::from(span) * u64::from(index)) / u64::from(total - 1)) as u32;
    (
        align_to_weekday(season_year, raw.min(end), weekday).min(end),
        weekday,
    )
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

fn week_sunday(season_year: u16, day: u32) -> u32 {
    let mut cursor = day;
    for _ in 0..7 {
        if weekday_of(season_year, cursor) == 0 {
            return cursor;
        }
        if cursor == 0 {
            break;
        }
        cursor -= 1;
    }
    day
}

fn mark_cup_week(weeks: &mut Vec<u32>, season_year: u16, day: u32) {
    let sunday = week_sunday(season_year, day);
    if !weeks.contains(&sunday) {
        weeks.push(sunday);
    }
}

/// Weeks reserved for cup ties, including spill from large opening rounds.
fn cup_blocked_weeks(competitions: &[Competition], slugs: &[String], season_year: u16) -> Vec<u32> {
    let mut weeks = Vec::new();
    for competition in competitions {
        if !crate::world::format_is_cup(&competition.format) {
            continue;
        }
        let rounds = cup_round_count(competition.club_ids.len());
        let mut field = competition.club_ids.len().max(2);
        let cap = usize::from(competition.max_matches_per_week.max(1));
        for round in 1..=rounds {
            let legs = competition.knockout_legs_for(round, field);
            let matches = (field / 2).max(1);
            let span = matches.div_ceil(cap).max(1).saturating_add(2);
            for leg in 1..=legs {
                let (slot, _) =
                    cup_slot_day(competition, competitions, slugs, season_year, round, leg);
                for step in 0..span {
                    mark_cup_week(
                        &mut weeks,
                        season_year,
                        slot.saturating_add((step as u32).saturating_mul(7)),
                    );
                }
            }
            field = (field / 2).max(1);
        }
    }
    weeks
}

fn planned_league_round_days(
    competitions: &[Competition],
    slugs: &[String],
    season_year: u16,
    window_start: u32,
    window_end: u32,
    rounds: u16,
    weekday: u8,
) -> Vec<u32> {
    let first = align_to_weekday(season_year, window_start, weekday);
    let last = last_weekday_on_or_before(season_year, window_end, weekday).max(first);
    if rounds <= 1 {
        return vec![first.min(last)];
    }
    let sunday_count = weekday_count_inclusive(season_year, first, last, weekday) as u16;
    if rounds <= sunday_count {
        let mut days = Vec::with_capacity(usize::from(rounds));
        let mut previous: Option<u32> = None;
        for round in 1..=rounds {
            let mut day = distributed_round_day(
                season_year,
                window_start,
                window_end,
                round,
                rounds,
                weekday,
            );
            if let Some(prev) = previous {
                day = align_to_weekday(season_year, day.max(prev.saturating_add(1)), weekday);
            }
            if day > window_end {
                day = last;
            }
            days.push(day);
            previous = Some(day);
        }
        return days;
    }

    let extras = usize::from(rounds - sunday_count);
    let blocked = cup_blocked_weeks(competitions, slugs, season_year);
    let mut sundays = Vec::new();
    let mut sunday = first;
    while sunday <= last {
        sundays.push(sunday);
        sunday = sunday.saturating_add(7);
    }
    let mut eligible = Vec::new();
    let mut fallback = Vec::new();
    for &sunday in &sundays {
        if sunday == first {
            continue;
        }
        let thursday = sunday.saturating_sub(3);
        if thursday <= first || weekday_of(season_year, thursday) != 4 {
            continue;
        }
        fallback.push(thursday);
        if !blocked.contains(&week_sunday(season_year, thursday)) {
            eligible.push(thursday);
        }
    }
    let pool = if eligible.len() >= extras {
        eligible
    } else {
        fallback
    };
    let mut chosen = Vec::new();
    if extras > 0 && !pool.is_empty() {
        let mut by_month: Vec<(u8, Vec<u32>)> = Vec::new();
        for &day in &pool {
            let month = calendar_date(season_year, day)[5..7].parse().unwrap_or(1);
            if let Some((_, days)) = by_month.iter_mut().find(|(item, _)| *item == month) {
                days.push(day);
            } else {
                by_month.push((month, vec![day]));
            }
        }
        let mut cursor = vec![0_usize; by_month.len()];
        while chosen.len() < extras {
            let mut progressed = false;
            for (month_index, (_, days)) in by_month.iter().enumerate() {
                if chosen.len() >= extras {
                    break;
                }
                let pick = cursor[month_index];
                if pick < days.len() {
                    chosen.push(days[pick]);
                    cursor[month_index] += 1;
                    progressed = true;
                }
            }
            if !progressed {
                break;
            }
        }
        chosen.sort_unstable();
    }
    let mut days = Vec::with_capacity(usize::from(rounds));
    for sunday in sundays {
        let thursday = sunday.saturating_sub(3);
        if chosen.contains(&thursday) && days.len() + 1 < usize::from(rounds) {
            days.push(thursday);
        }
        days.push(sunday);
        if days.len() >= usize::from(rounds) {
            break;
        }
    }
    days.truncate(usize::from(rounds));
    if days.len() < usize::from(rounds) {
        days.resize(usize::from(rounds), last);
    }
    days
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

#[cfg(test)]
fn signed_weekday_offset(preferred: u8, actual: u8) -> i8 {
    let delta = (i16::from(actual) - i16::from(preferred % 7) + 7) % 7;
    if delta > 3 {
        (delta - 7) as i8
    } else {
        delta as i8
    }
}

/// Most matches stay on the preferred weekday. Neighbours are the exception.
fn sample_weekday_offset(rng: &mut Rng, spread: u8, weekday: u8, cup: bool) -> i8 {
    if spread == 0 {
        return 0;
    }
    let roll = rng.next_f64();
    if cup || (weekday != 0 && weekday != 6) {
        if spread == 1 {
            if roll < 0.74 {
                return 0;
            }
            return if roll < 0.87 { -1 } else { 1 };
        }
        if roll < 0.70 {
            0
        } else if roll < 0.82 {
            -1
        } else if roll < 0.94 {
            1
        } else if roll < 0.97 {
            -2
        } else {
            2
        }
    } else if weekday == 0 {
        // Sunday league: Saturday is a normal companion, Monday is the leftover.
        if spread == 1 {
            return if roll < 0.68 { 0 } else { -1 };
        }
        if roll < 0.58 {
            0
        } else if roll < 0.88 {
            -1
        } else if roll < 0.97 {
            1
        } else if roll < 0.99 {
            -2
        } else {
            2
        }
    } else if spread == 1 {
        if roll < 0.68 {
            0
        } else {
            1
        }
    } else if roll < 0.55 {
        0
    } else if roll < 0.83 {
        1
    } else if roll < 0.93 {
        -1
    } else if roll < 0.98 {
        2
    } else {
        -2
    }
}

fn preferred_offsets(spread: u8, sampled: i8, weekday: u8, cup: bool) -> Vec<i8> {
    let max = i8::try_from(spread.min(2)).unwrap_or(2);
    let mut offsets = vec![sampled, 0];
    if !cup && weekday == 0 {
        offsets.extend([-1, 1, -2, 2]);
    } else if !cup && weekday == 6 {
        offsets.extend([1, -1, 2, -2]);
    } else {
        for dist in 1..=max {
            offsets.push(-dist);
            offsets.push(dist);
        }
    }
    let mut unique = Vec::new();
    for offset in offsets {
        if offset.abs() <= max && !unique.contains(&offset) {
            unique.push(offset);
        }
    }
    unique
}

fn apply_offset(anchor: u32, offset: i8) -> u32 {
    if offset >= 0 {
        anchor.saturating_add(offset as u32)
    } else {
        anchor.saturating_sub(offset.unsigned_abs() as u32)
    }
}

fn week_load(days: &[u32], anchor: u32) -> u16 {
    days.iter()
        .filter(|&&day| day.abs_diff(anchor) <= 2)
        .count() as u16
}

fn weekday_before(weekday: u8, days: u8) -> u8 {
    (weekday + 7 - (days % 7)) % 7
}

fn weekday_after(weekday: u8, days: u8) -> u8 {
    (weekday + days) % 7
}

fn day_on_weekday(anchor: u32, season_year: u16, weekday: u8) -> u32 {
    let current = weekday_of(season_year, anchor);
    let delta = (i16::from(weekday) - i16::from(current) + 7) % 7;
    let signed = if delta > 3 { delta - 7 } else { delta };
    apply_offset(anchor, signed as i8)
}

fn weekend_split(remaining: u8, lead_min: u8, lead_max: u8, rng: &mut Rng) -> Option<(u8, u8)> {
    let mut options = Vec::new();
    let lead_min = lead_min.max(1);
    let lead_max = lead_max.max(lead_min);
    for lead in lead_min..=lead_max {
        if remaining >= lead && (remaining - lead) % 2 == 0 {
            let saturday = (remaining - lead) / 2;
            options.push((saturday, saturday + lead));
        }
    }
    if options.is_empty() {
        return None;
    }
    let pick = (rng.next_f64() * options.len() as f64).floor() as usize;
    options.get(pick.min(options.len() - 1)).copied()
}

#[allow(clippy::too_many_arguments)]
fn shaped_round_weekdays(
    match_count: usize,
    preferred: u8,
    round_weekday: u8,
    last_round: bool,
    prev_midweek: bool,
    next_midweek: bool,
    competition: &Competition,
    rng: &mut Rng,
) -> Vec<u8> {
    if match_count == 0 {
        return Vec::new();
    }
    if (last_round && competition.last_round_same_day) || round_weekday != preferred {
        return vec![round_weekday; match_count];
    }
    let saturday = weekday_before(preferred, 1);
    let monday = weekday_after(preferred, 1);
    // A Thursday extra sits two days before Saturday and fills the weekly cap
    // with the previous Monday, so the neighbouring weekends drop those days.
    let mut monday_count = usize::from(competition.monday_matches).min(match_count);
    if next_midweek {
        monday_count = 0;
    }
    let remaining = match_count.saturating_sub(monday_count);
    let (saturday_count, sunday_count) = if prev_midweek {
        (0, remaining as u8)
    } else {
        weekend_split(
            remaining as u8,
            competition.sunday_lead_min,
            competition.sunday_lead_max,
            rng,
        )
        .unwrap_or((0, remaining as u8))
    };
    let mut slots = Vec::with_capacity(match_count);
    slots.extend(std::iter::repeat(monday).take(monday_count));
    slots.extend(std::iter::repeat(saturday).take(usize::from(saturday_count)));
    slots.extend(std::iter::repeat(preferred).take(usize::from(sunday_count)));
    while slots.len() < match_count {
        slots.push(preferred);
    }
    slots.truncate(match_count);
    for index in (1..slots.len()).rev() {
        let swap = (rng.next_f64() * (index + 1) as f64).floor() as usize;
        slots.swap(index, swap.min(index));
    }
    slots
}

fn club_last_weekday(
    club: ClubId,
    scheduled: &HashMap<ClubId, Vec<u32>>,
    season_year: u16,
) -> Option<u8> {
    club_days_scheduled(scheduled, club)
        .iter()
        .copied()
        .max()
        .map(|day| weekday_of(season_year, day))
}

fn can_place_league_day(
    fixture: &Fixture,
    day: u32,
    anchor: u32,
    not_before: u32,
    week_cap: u16,
    ctx: &PlaceCtx<'_>,
) -> bool {
    if day < not_before {
        return false;
    }
    if ctx.max_day.is_some_and(|max_day| day > max_day) {
        return false;
    }
    if weekday_of(ctx.season_year, day) == 6
        && (club_last_weekday(fixture.home, ctx.scheduled, ctx.season_year) == Some(1)
            || club_last_weekday(fixture.away, ctx.scheduled, ctx.season_year) == Some(1))
    {
        return false;
    }
    let placed = ctx
        .competition_days
        .get(&fixture.competition_id)
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if week_load(placed, anchor) >= week_cap {
        return false;
    }
    !violates_constraints(fixture, day, ctx.scheduled, ctx.constraints)
}

fn commit_league_day(fixture: &Fixture, day: u32, ctx: &mut PlaceCtx<'_>) {
    remember(ctx.scheduled, fixture, day);
    ctx.competition_days
        .entry(fixture.competition_id)
        .or_default()
        .push(day);
}

#[allow(clippy::too_many_arguments)]
fn place_shaped_league_fixture(
    fixture: &Fixture,
    anchor: u32,
    assigned_weekday: u8,
    not_before: u32,
    week_cap: u16,
    friday_used: &mut u8,
    competition: &Competition,
    ctx: &mut PlaceCtx<'_>,
) -> u32 {
    let assigned = day_on_weekday(anchor, ctx.season_year, assigned_weekday);
    if can_place_league_day(fixture, assigned, anchor, not_before, week_cap, ctx) {
        commit_league_day(fixture, assigned, ctx);
        return assigned;
    }
    let friday = weekday_before(competition.preferred_weekday.min(6), 2);
    if *friday_used < competition.friday_overflow_max {
        let friday_day = day_on_weekday(anchor, ctx.season_year, friday);
        if can_place_league_day(fixture, friday_day, anchor, not_before, week_cap, ctx) {
            *friday_used = friday_used.saturating_add(1);
            commit_league_day(fixture, friday_day, ctx);
            return friday_day;
        }
    }
    let fallback_days = [
        competition.preferred_weekday.min(6),
        weekday_after(competition.preferred_weekday.min(6), 1),
        weekday_before(competition.preferred_weekday.min(6), 1),
        friday,
    ];
    for weekday in fallback_days {
        let day = day_on_weekday(anchor, ctx.season_year, weekday);
        if weekday == friday && *friday_used >= competition.friday_overflow_max {
            continue;
        }
        if can_place_league_day(fixture, day, anchor, not_before, week_cap, ctx) {
            if weekday == friday {
                *friday_used = friday_used.saturating_add(1);
            }
            commit_league_day(fixture, day, ctx);
            return day;
        }
    }
    let max_day = ctx
        .max_day
        .unwrap_or(assigned.saturating_add(ctx.constraints.max_scan_days));
    for dist in 0..=ctx.constraints.max_scan_days {
        let forward = assigned.saturating_add(dist);
        if forward <= max_day
            && can_place_league_day(fixture, forward, anchor, not_before, week_cap, ctx)
        {
            commit_league_day(fixture, forward, ctx);
            return forward;
        }
        if dist > 0 {
            if let Some(back) = assigned.checked_sub(dist) {
                if back >= not_before
                    && can_place_league_day(fixture, back, anchor, not_before, week_cap, ctx)
                {
                    commit_league_day(fixture, back, ctx);
                    return back;
                }
            }
        }
    }
    let day = assigned.max(not_before).min(max_day);
    commit_league_day(fixture, day, ctx);
    day
}

fn find_free_day_near(
    fixture: &Fixture,
    preferred: u32,
    not_before: u32,
    scheduled: &HashMap<ClubId, Vec<u32>>,
    constraints: &ScheduleConstraints,
) -> u32 {
    let start = preferred.max(not_before);
    for dist in 0..constraints.max_scan_days {
        let forward = start.saturating_add(dist);
        if !violates_constraints(fixture, forward, scheduled, constraints) {
            return forward;
        }
        if dist > 0 {
            if let Some(back) = start.checked_sub(dist) {
                if back >= not_before
                    && !violates_constraints(fixture, back, scheduled, constraints)
                {
                    return back;
                }
            }
        }
    }

    let mut candidate = start;
    for _ in 0..constraints.max_scan_days.saturating_mul(2) {
        let clash = fixture_clubs(fixture)
            .into_iter()
            .any(|club| club_days_scheduled(scheduled, club).contains(&candidate));
        if !clash {
            return candidate;
        }
        candidate = candidate.saturating_add(1);
    }
    start
}

fn competition_rules(competition: Option<&Competition>, cup: bool) -> (u8, u8, u16) {
    if let Some(competition) = competition {
        let weekday = if competition.preferred_weekday <= 6 {
            competition.preferred_weekday
        } else if cup {
            3
        } else {
            6
        };
        let spread = competition.weekday_spread.min(3);
        let cap = competition.max_matches_per_week.max(1);
        (weekday, spread, cap)
    } else if cup {
        (3, 2, 24)
    } else {
        (6, 2, 12)
    }
}

/// First leg is the earlier fixture of a home-and-away pair in the same round.
fn cup_leg_of(fixtures: &[Fixture], fixture: &Fixture) -> u8 {
    let second = fixtures.iter().any(|other| {
        other.competition_id == fixture.competition_id
            && other.round == fixture.round
            && other.home == fixture.away
            && other.away == fixture.home
            && other.id.raw() < fixture.id.raw()
    });
    if second {
        2
    } else {
        1
    }
}

fn pair_key(
    competition_id: CompetitionId,
    home: ClubId,
    away: ClubId,
) -> (CompetitionId, u32, u32) {
    let a = home.raw().min(away.raw());
    let b = home.raw().max(away.raw());
    (competition_id, a, b)
}

fn fixture_rng(seed: u32, fixture: &Fixture) -> Rng {
    Rng::new(
        seed ^ fixture.id.raw().wrapping_mul(0x9e37_79b9)
            ^ fixture.competition_id.raw().wrapping_mul(0x85eb_ca6b)
            ^ u32::from(fixture.round).wrapping_mul(0xc2b2_ae35),
    )
}

struct PlaceCtx<'a> {
    season_year: u16,
    seed: u32,
    cup: bool,
    scheduled: &'a mut HashMap<ClubId, Vec<u32>>,
    competition_days: &'a mut HashMap<CompetitionId, Vec<u32>>,
    constraints: &'a ScheduleConstraints,
    /// Inclusive last day a league fixture may use. Cups leave this open.
    max_day: Option<u32>,
}

fn place_fixture(
    fixture: &Fixture,
    anchor: &mut u32,
    not_before: u32,
    weekday: u8,
    spread: u8,
    week_cap: u16,
    ctx: &mut PlaceCtx<'_>,
) -> u32 {
    let placed = ctx
        .competition_days
        .entry(fixture.competition_id)
        .or_default();
    while week_load(placed, *anchor) >= week_cap {
        *anchor = anchor.saturating_add(7);
    }
    *anchor = align_to_weekday(ctx.season_year, (*anchor).max(not_before), weekday);

    let sampled = sample_weekday_offset(
        &mut fixture_rng(ctx.seed, fixture),
        spread,
        weekday,
        ctx.cup,
    );
    let offsets = preferred_offsets(spread, sampled, weekday, ctx.cup);
    for week in 0..8 {
        let base = align_to_weekday(
            ctx.season_year,
            anchor.saturating_add(week * 7).max(not_before),
            weekday,
        );
        if week_load(placed, base) >= week_cap {
            continue;
        }
        for offset in &offsets {
            let target = apply_offset(base, *offset).max(not_before);
            if target.abs_diff(base) > u32::from(spread.min(2)) {
                continue;
            }
            if ctx.max_day.is_some_and(|max_day| target > max_day) {
                continue;
            }
            if !violates_constraints(fixture, target, ctx.scheduled, ctx.constraints) {
                remember(ctx.scheduled, fixture, target);
                placed.push(target);
                return target;
            }
        }
    }

    let mut day = find_free_day_near(fixture, *anchor, not_before, ctx.scheduled, ctx.constraints);
    if let Some(max_day) = ctx.max_day {
        if day > max_day {
            day = max_day.max(not_before);
            while day > not_before
                && violates_constraints(fixture, day, ctx.scheduled, ctx.constraints)
            {
                day = day.saturating_sub(1);
            }
        }
    }
    remember(ctx.scheduled, fixture, day);
    placed.push(day);
    day
}

fn remember(scheduled: &mut HashMap<ClubId, Vec<u32>>, fixture: &Fixture, day: u32) {
    for club in fixture_clubs(fixture) {
        scheduled.entry(club).or_default().push(day);
    }
}

/// Assign `day_index` for every fixture using preferred weekdays, nearby drift,
/// rest gaps, and a per-competition weekly fixture cap.
pub fn assign_fixture_days(
    fixtures: &mut [Fixture],
    competitions: &[Competition],
    season_year: u16,
    seed: u32,
    constraints: &ScheduleConstraints,
) {
    assign_fixture_days_with_slugs(fixtures, competitions, &[], season_year, seed, constraints);
}

/// Same as [`assign_fixture_days`], resolving `startAfter` slugs when they are known.
pub fn assign_fixture_days_with_slugs(
    fixtures: &mut [Fixture],
    competitions: &[Competition],
    slugs: &[String],
    season_year: u16,
    seed: u32,
    constraints: &ScheduleConstraints,
) {
    if fixtures.is_empty() {
        return;
    }

    let mut scheduled: HashMap<ClubId, Vec<u32>> = HashMap::new();
    let mut competition_days: HashMap<CompetitionId, Vec<u32>> = HashMap::new();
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
        (
            f.round,
            f.competition_id.raw(),
            cup_leg_of(fixtures, f),
            f.id.raw(),
        )
    });

    let mut last_cup_day: HashMap<CompetitionId, u32> = HashMap::new();
    let mut last_first_leg_day: HashMap<(CompetitionId, u16), u32> = HashMap::new();
    let mut first_leg_day: HashMap<(CompetitionId, u32, u32), u32> = HashMap::new();
    let mut cup_anchor: HashMap<(CompetitionId, u16, u8), u32> = HashMap::new();

    for &idx in &cup_indices {
        let fixture = fixtures[idx].clone();
        let leg = cup_leg_of(fixtures, &fixture);
        let is_second_leg = leg == 2;
        let key = (fixture.competition_id, fixture.round, leg);
        let competition = competition_by_id(competitions, fixture.competition_id);
        let window_start = competition
            .map(|row| resolved_season_window(row, competitions, slugs, season_year).0)
            .unwrap_or(0);
        let (mut weekday, spread, week_cap) = competition_rules(competition, true);
        let pinned_slot = competition
            .filter(|row| uses_date_anchors(row))
            .map(|row| cup_slot_day(row, competitions, slugs, season_year, fixture.round, leg));
        if let Some((_, slot_weekday)) = pinned_slot {
            weekday = slot_weekday;
        }
        let pair = pair_key(fixture.competition_id, fixture.home, fixture.away);
        let own_first = first_leg_day.get(&pair).copied();
        let round_first = last_first_leg_day
            .get(&(fixture.competition_id, fixture.round))
            .copied();

        let mut not_before = window_start;
        if is_second_leg {
            if let Some(first_day) = own_first {
                not_before =
                    not_before
                        .max(first_day.saturating_add(
                            constraints.min_days_between_matches.saturating_add(1),
                        ));
            }
        }

        let mut anchor = if let Some(&day) = cup_anchor.get(&key) {
            day
        } else if let Some((slot, _)) = pinned_slot {
            let mut day = slot.max(not_before);
            if is_second_leg {
                if let Some(last_first) = last_first_leg_day
                    .get(&(fixture.competition_id, fixture.round))
                    .copied()
                {
                    day = day.max(last_first.saturating_add(constraints.cup_matchday_gap));
                    day = align_to_weekday(season_year, day, weekday);
                }
            }
            cup_anchor.insert(key, day);
            day
        } else if is_second_leg {
            let after_round = round_first
                .or(own_first)
                .or_else(|| last_cup_day.get(&fixture.competition_id).copied())
                .unwrap_or(window_start)
                .saturating_add(constraints.cup_matchday_gap)
                .max(not_before);
            let day = align_to_weekday(season_year, after_round, weekday);
            cup_anchor.insert(key, day);
            day
        } else {
            let previous_anchor = cup_anchor
                .iter()
                .filter(|((id, _, leg), _)| *id == fixture.competition_id && *leg == 1)
                .map(|(_, day)| *day)
                .max();
            let base = match (
                previous_anchor,
                last_cup_day.get(&fixture.competition_id).copied(),
            ) {
                (Some(anchor), Some(last)) => anchor
                    .saturating_add(constraints.cup_matchday_gap)
                    .max(last.saturating_add(1)),
                (Some(anchor), None) => anchor.saturating_add(constraints.cup_matchday_gap),
                (None, Some(last)) => last.saturating_add(constraints.cup_matchday_gap),
                (None, None) => window_start,
            }
            .max(window_start);
            let day = align_to_weekday(season_year, base, weekday);
            cup_anchor.insert(key, day);
            day
        };

        let cup_spread = if pinned_slot.is_some()
            && competition.is_some_and(|row| {
                let (_, total) = cup_matchday_index(row, fixture.round, leg);
                cup_matchday_index(row, fixture.round, leg).0 + 1 >= total
            }) {
            0
        } else {
            spread
        };
        let day = place_fixture(
            &fixture,
            &mut anchor,
            not_before,
            weekday,
            cup_spread,
            week_cap,
            &mut PlaceCtx {
                season_year,
                seed,
                cup: true,
                scheduled: &mut scheduled,
                competition_days: &mut competition_days,
                constraints,
                max_day: None,
            },
        );
        cup_anchor.insert(key, anchor);
        fixtures[idx].day_index = day;
        if !is_second_leg {
            first_leg_day.insert(pair, day);
            last_first_leg_day
                .entry((fixture.competition_id, fixture.round))
                .and_modify(|last| *last = (*last).max(day))
                .or_insert(day);
        }
        if last_cup_day
            .get(&fixture.competition_id)
            .map(|placed| day > *placed)
            .unwrap_or(true)
        {
            last_cup_day.insert(fixture.competition_id, day);
        }
    }

    let mut league_comps: Vec<CompetitionId> = Vec::new();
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
        let competition = competition_by_id(competitions, comp_id);
        let (window_start, window_end) = competition
            .map(|row| resolved_season_window(row, competitions, slugs, season_year))
            .unwrap_or((0, 365));
        let anchored = competition.is_some_and(uses_date_anchors);
        let (weekday, spread, week_cap) = competition_rules(competition, false);
        let indices: Vec<usize> = league_indices
            .iter()
            .copied()
            .filter(|&idx| fixtures[idx].competition_id == comp_id)
            .collect();
        let last_round_number = indices
            .iter()
            .map(|&idx| fixtures[idx].round)
            .max()
            .unwrap_or(1);
        let planned_rounds = if anchored {
            Some(planned_league_round_days(
                competitions,
                slugs,
                season_year,
                window_start,
                window_end,
                last_round_number,
                weekday,
            ))
        } else {
            None
        };
        let mut last_round: Option<u16> = None;
        let mut round_anchor = align_to_weekday(season_year, window_start, weekday);
        let mut last_placed: Option<u32> = None;
        let shaped = competition.is_some_and(Competition::uses_round_shape);
        let mut cursor = 0;
        while cursor < indices.len() {
            let round = fixtures[indices[cursor]].round;
            let round_start = cursor;
            while cursor < indices.len() && fixtures[indices[cursor]].round == round {
                cursor += 1;
            }
            let round_indices = &indices[round_start..cursor];
            if let Some(days) = planned_rounds.as_ref() {
                round_anchor = days
                    .get(usize::from(round.saturating_sub(1)))
                    .copied()
                    .unwrap_or(window_start);
                if round_anchor > window_end {
                    round_anchor = last_weekday_on_or_before(season_year, window_end, weekday);
                }
            } else if last_round.is_some() {
                let after_anchor = round_anchor.saturating_add(constraints.league_matchday_gap);
                let base = last_placed
                    .map(|day| after_anchor.max(day.saturating_add(1)))
                    .unwrap_or(after_anchor)
                    .max(window_start);
                round_anchor = align_to_weekday(season_year, base, weekday);
            } else {
                round_anchor = align_to_weekday(season_year, window_start, weekday);
            }
            last_round = Some(round);
            let round_weekday = if anchored {
                weekday_of(season_year, round_anchor)
            } else {
                weekday
            };
            if shaped {
                let mut rng = Rng::new(
                    seed ^ comp_id.raw().wrapping_mul(0x9e37_79b9)
                        ^ u32::from(round).wrapping_mul(0x85eb_ca6b),
                );
                let prev_midweek = planned_rounds.as_ref().is_some_and(|days| {
                    round > 1
                        && days
                            .get(usize::from(round.saturating_sub(2)))
                            .is_some_and(|&day| weekday_of(season_year, day) != weekday)
                });
                let next_midweek = planned_rounds.as_ref().is_some_and(|days| {
                    days.get(usize::from(round))
                        .is_some_and(|&day| weekday_of(season_year, day) != weekday)
                });
                let slots = competition
                    .map(|row| {
                        shaped_round_weekdays(
                            round_indices.len(),
                            weekday,
                            round_weekday,
                            round == last_round_number,
                            prev_midweek,
                            next_midweek,
                            row,
                            &mut rng,
                        )
                    })
                    .unwrap_or_else(|| vec![round_weekday; round_indices.len()]);
                let mut friday_used = 0_u8;
                let mut remaining: Vec<usize> = round_indices.to_vec();
                let mut slot_order: Vec<usize> = (0..slots.len()).collect();
                slot_order.sort_by_key(|&slot_index| match slots[slot_index] {
                    1 => 0,
                    6 => 1,
                    5 => 2,
                    _ => 3,
                });
                for slot_index in slot_order {
                    let slot = slots[slot_index];
                    let slot_day = day_on_weekday(round_anchor, season_year, slot);
                    let pick = remaining.iter().position(|&idx| {
                        let fixture = &fixtures[idx];
                        // Monday then Saturday leaves no midweek day for a cup tie.
                        if slot == 6
                            && (club_last_weekday(fixture.home, &scheduled, season_year) == Some(1)
                                || club_last_weekday(fixture.away, &scheduled, season_year)
                                    == Some(1))
                        {
                            return false;
                        }
                        can_place_league_day(
                            fixture,
                            slot_day,
                            round_anchor,
                            window_start.saturating_sub(2),
                            week_cap,
                            &PlaceCtx {
                                season_year,
                                seed,
                                cup: false,
                                scheduled: &mut scheduled,
                                competition_days: &mut competition_days,
                                constraints,
                                max_day: Some(window_end),
                            },
                        )
                    });
                    let chosen = pick.unwrap_or(0);
                    let idx = remaining.swap_remove(chosen.min(remaining.len().saturating_sub(1)));
                    let fixture = fixtures[idx].clone();
                    let day = place_shaped_league_fixture(
                        &fixture,
                        round_anchor,
                        slot,
                        window_start.saturating_sub(2),
                        week_cap,
                        &mut friday_used,
                        competition.unwrap(),
                        &mut PlaceCtx {
                            season_year,
                            seed,
                            cup: false,
                            scheduled: &mut scheduled,
                            competition_days: &mut competition_days,
                            constraints,
                            max_day: Some(window_end),
                        },
                    );
                    fixtures[idx].day_index = day;
                    if last_placed.map(|placed| day > placed).unwrap_or(true) {
                        last_placed = Some(day);
                    }
                }
                continue;
            }
            for &idx in round_indices {
                let fixture = fixtures[idx].clone();
                // Date anchors pin the round to Sunday or a Thursday extra.
                // Sunday rounds still drift to Saturday; Monday would sit two days
                // before a Wednesday cup and break the rest gap.
                let round_spread = if anchored && round_weekday != weekday {
                    0
                } else if anchored && weekday == 0 {
                    spread.min(1)
                } else {
                    spread
                };
                let day = place_fixture(
                    &fixture,
                    &mut round_anchor,
                    window_start,
                    round_weekday,
                    round_spread,
                    week_cap,
                    &mut PlaceCtx {
                        season_year,
                        seed,
                        cup: false,
                        scheduled: &mut scheduled,
                        competition_days: &mut competition_days,
                        constraints,
                        max_day: Some(window_end),
                    },
                );
                fixtures[idx].day_index = day;
                if last_placed.map(|placed| day > placed).unwrap_or(true) {
                    last_placed = Some(day);
                }
            }
        }
    }
}

/// Fixture indexes grouped by club, in calendar order, so conflict checks skip other clubs.
fn fixtures_by_club(fixtures: &[Fixture]) -> HashMap<ClubId, Vec<usize>> {
    let mut by_club: HashMap<ClubId, Vec<usize>> = HashMap::new();
    for (index, fixture) in fixtures.iter().enumerate() {
        by_club.entry(fixture.home).or_default().push(index);
        if fixture.away != fixture.home {
            by_club.entry(fixture.away).or_default().push(index);
        }
    }
    by_club
}

#[allow(clippy::too_many_arguments)]
fn club_free_on_day(
    club: ClubId,
    day: u32,
    fixtures: &[Fixture],
    by_club: &HashMap<ClubId, Vec<usize>>,
    ignore: Option<usize>,
    constraints: &ScheduleConstraints,
) -> bool {
    let mut in_week = 1_u32;
    let week_start = day.saturating_sub(6);
    let indexes = by_club.get(&club).map(Vec::as_slice).unwrap_or(&[]);
    for &index in indexes {
        let fixture = &fixtures[index];
        if ignore == Some(index) {
            continue;
        }
        if fixture.day_index.abs_diff(day) <= constraints.min_days_between_matches {
            return false;
        }
        if fixture.day_index >= week_start && fixture.day_index <= day {
            in_week = in_week.saturating_add(1);
        }
    }
    in_week <= constraints.max_matches_per_week
}

fn cup_midweek_days(anchor: u32, season_year: u16, weekday: u8, spread: u8) -> Vec<u32> {
    let base = align_to_weekday(season_year, anchor, weekday);
    let spread = i8::try_from(spread.min(2)).unwrap_or(2);
    let mut days = Vec::new();
    for offset in -spread..=spread {
        days.push(apply_offset(base, offset));
    }
    days
}

fn tie_has_cup_day(
    fixture: &Fixture,
    days: &[u32],
    existing: &[Fixture],
    by_club: &HashMap<ClubId, Vec<usize>>,
    constraints: &ScheduleConstraints,
) -> bool {
    days.iter().copied().any(|day| {
        club_free_on_day(fixture.home, day, existing, by_club, None, constraints)
            && club_free_on_day(fixture.away, day, existing, by_club, None, constraints)
    })
}

fn league_fixture_near_cup(
    existing: &[Fixture],
    by_club: &HashMap<ClubId, Vec<usize>>,
    cup_competitions: &HashSet<CompetitionId>,
    club: ClubId,
    cup_day: u32,
) -> Option<usize> {
    by_club.get(&club)?.iter().copied().find(|&index| {
        let fixture = &existing[index];
        !cup_competitions.contains(&fixture.competition_id)
            && fixture.day_index.abs_diff(cup_day) <= 4
    })
}

fn move_league_fixture_to_weekday(
    existing: &mut [Fixture],
    by_club: &HashMap<ClubId, Vec<usize>>,
    index: usize,
    weekday: u8,
    season_year: u16,
    constraints: &ScheduleConstraints,
) -> bool {
    if existing[index].played {
        return false;
    }
    let current = existing[index].day_index;
    let target = day_on_weekday(current, season_year, weekday);
    if target == current {
        return true;
    }
    let home = existing[index].home;
    let away = existing[index].away;
    if !club_free_on_day(home, target, existing, by_club, Some(index), constraints)
        || !club_free_on_day(away, target, existing, by_club, Some(index), constraints)
    {
        return false;
    }
    existing[index].day_index = target;
    true
}

#[allow(clippy::too_many_arguments)]
fn restore_monday_fixture(
    existing: &mut [Fixture],
    competition_id: CompetitionId,
    round: u16,
    monday: u32,
    season_year: u16,
    constraints: &ScheduleConstraints,
    cup_fixture: &Fixture,
    cup_days: &[u32],
    new_fixtures: &[Fixture],
    by_club: &HashMap<ClubId, Vec<usize>>,
    by_round: &HashMap<(CompetitionId, u16), Vec<usize>>,
) {
    let round_indexes = by_round
        .get(&(competition_id, round))
        .map(Vec::as_slice)
        .unwrap_or(&[]);
    if round_indexes
        .iter()
        .any(|&index| existing[index].day_index == monday)
    {
        return;
    }
    let candidate = round_indexes.iter().copied().find(|&index| {
        let fixture = &existing[index];
        !fixture.played
            && weekday_of(season_year, fixture.day_index) != 1
            && fixture.home != cup_fixture.home
            && fixture.away != cup_fixture.home
            && fixture.home != cup_fixture.away
            && fixture.away != cup_fixture.away
            && club_free_on_day(
                fixture.home,
                monday,
                existing,
                by_club,
                Some(index),
                constraints,
            )
            && club_free_on_day(
                fixture.away,
                monday,
                existing,
                by_club,
                Some(index),
                constraints,
            )
    });
    if let Some(index) = candidate {
        let previous = existing[index].day_index;
        let moved_home = existing[index].home;
        let moved_away = existing[index].away;
        existing[index].day_index = monday;
        let broken = new_fixtures.iter().any(|cup| {
            let involved = cup.home == moved_home
                || cup.away == moved_home
                || cup.home == moved_away
                || cup.away == moved_away;
            involved && !tie_has_cup_day(cup, cup_days, existing, by_club, constraints)
        }) || !tie_has_cup_day(cup_fixture, cup_days, existing, by_club, constraints);
        if broken {
            existing[index].day_index = previous;
        }
    }
}

fn repair_league_days_for_new_cups(
    existing: &mut [Fixture],
    new_fixtures: &[Fixture],
    competitions: &[Competition],
    slugs: &[String],
    season_year: u16,
    constraints: &ScheduleConstraints,
    calendar_years: &HashMap<CompetitionId, u16>,
) {
    let by_club = fixtures_by_club(existing);
    let mut by_round: HashMap<(CompetitionId, u16), Vec<usize>> = HashMap::new();
    for (index, fixture) in existing.iter().enumerate() {
        by_round
            .entry((fixture.competition_id, fixture.round))
            .or_default()
            .push(index);
    }
    let cup_competitions: HashSet<CompetitionId> = competitions
        .iter()
        .filter(|competition| format_is_knockout(&competition.format))
        .map(|competition| competition.id)
        .collect();
    for _pass in 0..4 {
        repair_league_days_for_new_cups_once(
            existing,
            new_fixtures,
            competitions,
            slugs,
            season_year,
            constraints,
            calendar_years,
            &by_club,
            &cup_competitions,
            &by_round,
        );
    }
}

#[allow(clippy::too_many_arguments)]
fn repair_league_days_for_new_cups_once(
    existing: &mut [Fixture],
    new_fixtures: &[Fixture],
    competitions: &[Competition],
    slugs: &[String],
    season_year: u16,
    constraints: &ScheduleConstraints,
    calendar_years: &HashMap<CompetitionId, u16>,
    by_club: &HashMap<ClubId, Vec<usize>>,
    cup_competitions: &HashSet<CompetitionId>,
    by_round: &HashMap<(CompetitionId, u16), Vec<usize>>,
) {
    for fixture in new_fixtures {
        let Some(competition) = competition_by_id(competitions, fixture.competition_id) else {
            continue;
        };
        let (weekday, spread, _) = competition_rules(Some(competition), true);
        let anchor = if uses_date_anchors(competition) {
            let slot_year = calendar_year_of(calendar_years, fixture.competition_id, season_year);
            day_in_season_frame(
                cup_slot_day(
                    competition,
                    competitions,
                    slugs,
                    slot_year,
                    fixture.round,
                    cup_leg_of(new_fixtures, fixture),
                )
                .0,
                season_year,
                slot_year,
            )
        } else {
            fixture.day_index
        };
        for week in 0..10 {
            let week_anchor = anchor.saturating_add(week * 7);
            let days = cup_midweek_days(week_anchor, season_year, weekday, spread);
            if tie_has_cup_day(fixture, &days, existing, by_club, constraints) {
                continue;
            }
            let cup_day = days.get(days.len() / 2).copied().unwrap_or(week_anchor);
            for club in [fixture.home, fixture.away] {
                let Some(index) =
                    league_fixture_near_cup(existing, by_club, cup_competitions, club, cup_day)
                else {
                    continue;
                };
                if weekday_of(season_year, existing[index].day_index) != 1 {
                    continue;
                }
                let competition_id = existing[index].competition_id;
                let round = existing[index].round;
                let monday = existing[index].day_index;
                if !move_league_fixture_to_weekday(
                    existing,
                    by_club,
                    index,
                    0,
                    season_year,
                    constraints,
                ) {
                    continue;
                }
                restore_monday_fixture(
                    existing,
                    competition_id,
                    round,
                    monday,
                    season_year,
                    constraints,
                    fixture,
                    &days,
                    new_fixtures,
                    by_club,
                    by_round,
                );
                if tie_has_cup_day(fixture, &days, existing, by_club, constraints) {
                    break;
                }
            }
        }
    }
}

/// Date newly created cup fixtures against an already-scheduled calendar.
/// Prefers the competition weekday at or after `not_before`, with nearby drift
/// and the competition weekly fixture cap.
pub fn schedule_new_cup_fixtures(
    new_fixtures: &mut [Fixture],
    existing: &mut [Fixture],
    competitions: &[Competition],
    season_year: u16,
    seed: u32,
    not_before: u32,
    constraints: &ScheduleConstraints,
) {
    schedule_new_cup_fixtures_with_slugs(
        new_fixtures,
        existing,
        competitions,
        &[],
        season_year,
        seed,
        not_before,
        constraints,
        &HashMap::new(),
    );
}

/// Same as [`schedule_new_cup_fixtures`], honouring pinned cup dates when slugs are known.
/// `calendar_years` dates an edition defined ahead with the calendar of its own year.
#[allow(clippy::too_many_arguments)]
pub fn schedule_new_cup_fixtures_with_slugs(
    new_fixtures: &mut [Fixture],
    existing: &mut [Fixture],
    competitions: &[Competition],
    slugs: &[String],
    season_year: u16,
    seed: u32,
    not_before: u32,
    constraints: &ScheduleConstraints,
    calendar_years: &HashMap<CompetitionId, u16>,
) {
    schedule_new_cup_fixtures_batch(
        new_fixtures,
        existing,
        competitions,
        slugs,
        season_year,
        seed,
        not_before,
        constraints,
        None,
        false,
        true,
        calendar_years,
    );
}

/// Schedule fixtures from several cup draws together.
/// `earliest_by_fixture` keeps each fixture on or after its own draw date.
#[allow(clippy::too_many_arguments)]
pub fn schedule_drawn_cup_fixtures(
    new_fixtures: &mut [Fixture],
    existing: &mut [Fixture],
    competitions: &[Competition],
    slugs: &[String],
    season_year: u16,
    seed: u32,
    earliest_by_fixture: &HashMap<u32, u32>,
    constraints: &ScheduleConstraints,
    calendar_years: &HashMap<CompetitionId, u16>,
) {
    schedule_new_cup_fixtures_batch(
        new_fixtures,
        existing,
        competitions,
        slugs,
        season_year,
        seed,
        0,
        constraints,
        Some(earliest_by_fixture),
        true,
        true,
        calendar_years,
    );
}

#[allow(clippy::too_many_arguments)]
fn schedule_new_cup_fixtures_batch(
    new_fixtures: &mut [Fixture],
    existing: &mut [Fixture],
    competitions: &[Competition],
    slugs: &[String],
    season_year: u16,
    seed: u32,
    not_before: u32,
    constraints: &ScheduleConstraints,
    earliest_by_fixture: Option<&HashMap<u32, u32>>,
    group_by_competition: bool,
    repair_leagues: bool,
    calendar_years: &HashMap<CompetitionId, u16>,
) {
    if new_fixtures.is_empty() {
        return;
    }

    if repair_leagues {
        repair_league_days_for_new_cups(
            existing,
            new_fixtures,
            competitions,
            slugs,
            season_year,
            constraints,
            calendar_years,
        );
    }

    let mut scheduled: HashMap<ClubId, Vec<u32>> = HashMap::new();
    let mut competition_days: HashMap<CompetitionId, Vec<u32>> = HashMap::new();
    for f in existing.iter() {
        remember(&mut scheduled, f, f.day_index);
        competition_days
            .entry(f.competition_id)
            .or_default()
            .push(f.day_index);
    }

    let mut competition_order: HashMap<CompetitionId, usize> = HashMap::new();
    if group_by_competition {
        for fixture in new_fixtures.iter() {
            let next = competition_order.len();
            competition_order
                .entry(fixture.competition_id)
                .or_insert(next);
        }
    }
    let mut order: Vec<usize> = (0..new_fixtures.len()).collect();
    order.sort_by_key(|&i| {
        let f = &new_fixtures[i];
        (
            competition_order
                .get(&f.competition_id)
                .copied()
                .unwrap_or(0),
            f.round,
            cup_leg_of(new_fixtures, f),
            f.id.raw(),
        )
    });

    let mut slot_day: HashMap<(CompetitionId, u16, u8), u32> = HashMap::new();
    let mut last_cup_day: HashMap<Option<CompetitionId>, u32> = HashMap::new();
    let mut last_first_leg_day: HashMap<(CompetitionId, u16), u32> = HashMap::new();
    let mut first_leg_day: HashMap<(CompetitionId, u32, u32), u32> = HashMap::new();

    for &idx in &order {
        let fixture = new_fixtures[idx].clone();
        let leg = cup_leg_of(new_fixtures, &fixture);
        let is_second_leg = leg == 2;
        let key = (fixture.competition_id, fixture.round, leg);
        let competition = competition_by_id(competitions, fixture.competition_id);
        let (mut weekday, spread, week_cap) = competition_rules(competition, true);
        let slot_year = calendar_year_of(calendar_years, fixture.competition_id, season_year);
        let window = competition.map(|row| {
            let (start, end) = resolved_season_window(row, competitions, slugs, slot_year);
            (
                day_in_season_frame(start, season_year, slot_year),
                day_in_season_frame(end, season_year, slot_year),
            )
        });
        let window_start = window.map(|item| item.0).unwrap_or(0);
        let window_end = window.map(|item| item.1);
        let pinned_slot = competition.filter(|row| uses_date_anchors(row)).map(|row| {
            let (day, weekday) =
                cup_slot_day(row, competitions, slugs, slot_year, fixture.round, leg);
            (day_in_season_frame(day, season_year, slot_year), weekday)
        });
        if let Some((_, slot_weekday)) = pinned_slot {
            weekday = slot_weekday;
        }
        let pair = pair_key(fixture.competition_id, fixture.home, fixture.away);
        let own_first = first_leg_day.get(&pair).copied();
        let round_first = last_first_leg_day
            .get(&(fixture.competition_id, fixture.round))
            .copied();

        let not_before = earliest_by_fixture
            .and_then(|days| days.get(&fixture.id.raw()).copied())
            .unwrap_or(not_before);
        let mut earliest = not_before.max(window_start);
        if is_second_leg {
            if let Some(first_day) = own_first {
                earliest =
                    earliest
                        .max(first_day.saturating_add(
                            constraints.min_days_between_matches.saturating_add(1),
                        ));
            }
        }

        let last_matchday = competition.is_some_and(|row| {
            let (index, total) = cup_matchday_index(row, fixture.round, leg);
            index + 1 >= total
        });
        let mut anchor = if let Some(&day) = slot_day.get(&key) {
            day
        } else if let Some((slot, _)) = pinned_slot {
            let mut day = slot.max(earliest);
            if is_second_leg {
                if let Some(last_first) = last_first_leg_day
                    .get(&(fixture.competition_id, fixture.round))
                    .copied()
                {
                    day = day.max(last_first.saturating_add(constraints.cup_matchday_gap));
                    day = align_to_weekday(season_year, day, weekday);
                }
            }
            slot_day.insert(key, day);
            day
        } else if is_second_leg {
            let after = round_first
                .or(own_first)
                .or(last_cup_day
                    .get(&last_day_key(fixture.competition_id, group_by_competition))
                    .copied())
                .unwrap_or(not_before)
                .saturating_add(constraints.cup_matchday_gap)
                .max(earliest);
            let day = align_to_weekday(season_year, after, weekday);
            slot_day.insert(key, day);
            day
        } else {
            let previous_anchor = slot_day
                .iter()
                .filter(|((id, _, leg), _)| *id == fixture.competition_id && *leg == 1)
                .map(|(_, day)| *day)
                .max();
            let base = match (
                previous_anchor,
                last_cup_day
                    .get(&last_day_key(fixture.competition_id, group_by_competition))
                    .copied(),
            ) {
                (Some(anchor), Some(last)) => anchor
                    .saturating_add(constraints.cup_matchday_gap)
                    .max(last.saturating_add(1)),
                (Some(anchor), None) => anchor.saturating_add(constraints.cup_matchday_gap),
                (None, Some(last)) => last.saturating_add(constraints.cup_matchday_gap),
                (None, None) => not_before,
            }
            .max(not_before);
            let day = align_to_weekday(season_year, base, weekday);
            slot_day.insert(key, day);
            day
        };
        // The cup ends inside its own window. The first Sunday after a window that
        // closes on 31 December would otherwise fall on 3 January of the next year.
        if let Some(end) = window_end {
            if last_matchday {
                let last = last_weekday_on_or_before(season_year, end, weekday).max(window_start);
                if anchor > end || weekday_of(season_year, anchor) != weekday {
                    anchor = last;
                }
                anchor = anchor.min(end).max(earliest.min(end));
            } else if anchor > end {
                anchor = last_weekday_on_or_before(season_year, end, weekday).max(window_start);
            }
            slot_day.insert(key, anchor);
        }

        let cup_spread = if pinned_slot.is_some()
            && competition.is_some_and(|row| {
                let (index, total) = cup_matchday_index(row, fixture.round, leg);
                index + 1 >= total
            }) {
            0
        } else {
            spread
        };
        let day = place_fixture(
            &fixture,
            &mut anchor,
            earliest,
            weekday,
            cup_spread,
            week_cap,
            &mut PlaceCtx {
                season_year,
                seed,
                cup: true,
                scheduled: &mut scheduled,
                competition_days: &mut competition_days,
                constraints,
                max_day: window_end,
            },
        );
        slot_day.insert(key, anchor);
        new_fixtures[idx].day_index = day;
        if !is_second_leg {
            first_leg_day.insert(pair, day);
            last_first_leg_day
                .entry((fixture.competition_id, fixture.round))
                .and_modify(|last| *last = (*last).max(day))
                .or_insert(day);
        }
        let key = last_day_key(fixture.competition_id, group_by_competition);
        if last_cup_day.get(&key).map(|d| day > *d).unwrap_or(true) {
            last_cup_day.insert(key, day);
        }
    }
}

fn last_day_key(
    competition_id: CompetitionId,
    group_by_competition: bool,
) -> Option<CompetitionId> {
    group_by_competition.then_some(competition_id)
}

#[cfg(test)]
mod tests {
    use super::*;
    use stadion_core::{ClubId, CompetitionId, FixtureId};
    use std::collections::HashSet;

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
            home_pens: None,
            away_pens: None,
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
            preferred_weekday: 6,
            weekday_spread: 2,
            max_matches_per_week: 12,
            cup_draw: crate::world::CupDrawRules::default(),
            round_legs: Vec::new(),
            start_day: 0,
            start_weekday: 255,
            start_after: String::new(),
            start_offset_days: 0,
            end_week_last: false,
            end_weekday: 255,
            end_offset_days: 0,
            round_months: Vec::new(),
            monday_matches: 0,
            sunday_lead_min: 0,
            sunday_lead_max: 0,
            friday_overflow_max: 0,
            last_round_same_day: false,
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
            preferred_weekday: 3,
            weekday_spread: 2,
            max_matches_per_week: 24,
            cup_draw: crate::world::CupDrawRules::default(),
            round_legs: Vec::new(),
            start_day: 0,
            start_weekday: 255,
            start_after: String::new(),
            start_offset_days: 0,
            end_week_last: false,
            end_weekday: 255,
            end_offset_days: 0,
            round_months: Vec::new(),
            monday_matches: 0,
            sunday_lead_min: 0,
            sunday_lead_max: 0,
            friday_overflow_max: 0,
            last_round_same_day: false,
        }
    }

    #[test]
    fn calendar_date_epoch_is_jan_first() {
        assert_eq!(calendar_date(2026, 0), "2026-01-01");
        assert_eq!(calendar_date(2026, 1), "2026-01-02");
        assert_eq!(calendar_date(2026, 31), "2026-02-01");
    }

    #[test]
    fn last_sunday_of_november_pins_the_cup_final() {
        let mut cup = cup_comp(1);
        cup.start_month = 1;
        cup.end_month = 11;
        cup.start_day = 15;
        cup.start_weekday = 0;
        cup.end_week_last = true;
        cup.end_weekday = 0;
        let (start, end) = resolved_season_window(&cup, &[cup.clone()], &[], 2026);
        assert_eq!(calendar_date(2026, start), "2026-01-18");
        assert_eq!(calendar_date(2026, end), "2026-11-29");
        assert_eq!(weekday_of(2026, end), 0);
    }

    #[test]
    fn taca_late_rounds_land_in_the_requested_months() {
        let mut cup = cup_comp(1);
        cup.club_ids = (0..16).map(club).collect();
        cup.legs = 2;
        cup.round_legs = vec![2, 2, 2, 1];
        cup.start_month = 1;
        cup.end_month = 11;
        cup.end_week_last = true;
        cup.end_weekday = 0;
        cup.round_months = vec![8, 9, 10, 11];
        let mut fixtures = Vec::new();
        let mut id = 1_u32;
        for round in 1..=3 {
            let pairs = 16 / 2_u32.pow(round as u32);
            for pair in 0..pairs {
                let home = pair * 2;
                let away = pair * 2 + 1;
                fixtures.push(fixture(id, 1, round, home, away));
                id += 1;
                fixtures.push(fixture(id, 1, round, away, home));
                id += 1;
            }
        }
        fixtures.push(fixture(id, 1, 4, 0, 1));
        assign_fixture_days(
            &mut fixtures,
            &[cup],
            2026,
            1,
            &ScheduleConstraints::default(),
        );
        for fixture in &fixtures {
            let date = calendar_date(2026, fixture.day_index);
            let month = &date[5..7];
            match fixture.round {
                1 => assert_eq!(month, "08", "{date}"),
                2 => assert_eq!(month, "09", "{date}"),
                3 => assert_eq!(month, "10", "{date}"),
                4 => {
                    assert_eq!(date, "2026-11-29");
                    assert_eq!(weekday_of(2026, fixture.day_index), 0);
                }
                _ => panic!("unexpected round"),
            }
            if fixture.round < 4 {
                let weekday = weekday_of(2026, fixture.day_index);
                assert!(
                    weekday.abs_diff(3) <= 2,
                    "round {} drifted off Wednesday: {date}",
                    fixture.round
                );
            }
        }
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
        assign_fixture_days(
            &mut fixtures,
            &comps,
            2026,
            1,
            &ScheduleConstraints::default(),
        );

        for fixture in &fixtures {
            let offset = signed_weekday_offset(6, weekday_of(2026, fixture.day_index));
            assert!(offset.abs() <= 3);
        }
        assert!(fixtures[2].day_index >= fixtures[0].day_index + 5);
        assert!(fixtures[3].day_index >= fixtures[1].day_index + 5);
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
            1,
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
        assign_fixture_days(&mut fixtures, &comps, 2026, 1, &constraints);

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
            let offset = signed_weekday_offset(3, weekday_of(2026, day));
            assert!(offset.abs() <= 3);
        }
    }

    #[test]
    fn league_prefers_sunday_and_spreads_nearby_days() {
        let mut comp = league_comp(0);
        comp.preferred_weekday = 0;
        let mut fixtures = vec![
            fixture(1, 0, 1, 0, 1),
            fixture(2, 0, 1, 2, 3),
            fixture(3, 0, 1, 4, 5),
            fixture(4, 0, 1, 6, 7),
            fixture(5, 0, 1, 8, 9),
            fixture(6, 0, 1, 10, 11),
        ];
        assign_fixture_days(
            &mut fixtures,
            &[comp],
            2026,
            42,
            &ScheduleConstraints::default(),
        );
        let mut sunday = 0;
        let mut nearby = 0;
        for fixture in &fixtures {
            let offset = signed_weekday_offset(0, weekday_of(2026, fixture.day_index));
            assert!(offset.abs() <= 3);
            if offset == 0 {
                sunday += 1;
            } else {
                nearby += 1;
            }
        }
        assert!(sunday >= 1);
        assert!(nearby >= 1);
    }

    #[test]
    fn anchored_sunday_league_still_spreads_nearby_days() {
        let mut comp = league_comp(0);
        comp.preferred_weekday = 0;
        comp.start_day = 25;
        comp.start_weekday = 0;
        comp.end_week_last = true;
        comp.end_weekday = 0;
        comp.start_month = 1;
        comp.end_month = 11;
        let mut fixtures = Vec::new();
        for round in 1..=6 {
            for id in 0..10 {
                fixtures.push(fixture(
                    u32::from(round) * 20 + id + 1,
                    0,
                    round,
                    id * 2,
                    id * 2 + 1,
                ));
            }
        }
        assign_fixture_days(
            &mut fixtures,
            &[comp],
            2026,
            42,
            &ScheduleConstraints::default(),
        );
        let mut sunday = 0;
        let mut saturday = 0;
        for fixture in &fixtures {
            match weekday_of(2026, fixture.day_index) {
                0 => sunday += 1,
                6 => saturday += 1,
                other => panic!("anchored Sunday round landed on weekday {other}"),
            }
        }
        assert!(sunday >= 1);
        assert!(saturday >= 1, "anchored round stayed on a single weekday");
    }

    fn sunday_round(seed: u32, round: u16, id_base: u32) -> Vec<Fixture> {
        let mut comp = league_comp(0);
        comp.preferred_weekday = 0;
        comp.max_matches_per_week = 12;
        let mut fixtures = Vec::new();
        for id in 0..10 {
            fixtures.push(fixture(id_base + id + 1, 0, round, id * 2, id * 2 + 1));
        }
        assign_fixture_days(
            &mut fixtures,
            &[comp],
            2026,
            seed,
            &ScheduleConstraints::default(),
        );
        fixtures
    }

    #[test]
    fn sunday_league_round_keeps_the_weekend_shape() {
        let mut saturday_total = 0;
        let mut sunday_total = 0;
        let mut monday_total = 0;
        let mut rare_total = 0;
        let mut shapes = HashSet::new();
        for seed in 1..41 {
            let fixtures = sunday_round(seed, 1, 0);
            let mut saturday = 0;
            let mut sunday = 0;
            let mut monday = 0;
            for fixture in &fixtures {
                match signed_weekday_offset(0, weekday_of(2026, fixture.day_index)) {
                    -1 => saturday += 1,
                    0 => sunday += 1,
                    1 => monday += 1,
                    _ => rare_total += 1,
                }
            }
            saturday_total += saturday;
            sunday_total += sunday;
            monday_total += monday;
            shapes.insert((saturday, sunday, monday));
        }
        assert!(sunday_total > saturday_total);
        assert!(saturday_total >= 80);
        assert!(monday_total >= 10);
        assert!(rare_total <= 20);
        assert!(shapes.len() >= 4);
    }

    #[test]
    fn monday_spill_keeps_the_next_round_on_the_following_sunday() {
        let mut comp = league_comp(0);
        comp.preferred_weekday = 0;
        comp.max_matches_per_week = 12;
        let mut fixtures = Vec::new();
        for round in 1..=2 {
            for id in 0..10 {
                fixtures.push(fixture(
                    u32::from(round) * 20 + id + 1,
                    0,
                    round,
                    id * 2,
                    id * 2 + 1,
                ));
            }
        }
        assign_fixture_days(
            &mut fixtures,
            &[comp],
            2026,
            11,
            &ScheduleConstraints::default(),
        );
        let round_sunday = |round: u16| {
            fixtures
                .iter()
                .filter(|fixture| fixture.round == round)
                .map(|fixture| {
                    let offset = signed_weekday_offset(0, weekday_of(2026, fixture.day_index));
                    if offset >= 0 {
                        fixture.day_index.saturating_sub(offset as u32)
                    } else {
                        fixture
                            .day_index
                            .saturating_add(offset.unsigned_abs() as u32)
                    }
                })
                .min()
                .unwrap()
        };
        assert_eq!(round_sunday(2), round_sunday(1) + 7);
    }

    #[test]
    fn cup_round_respects_weekly_fixture_cap() {
        let mut comp = cup_comp(1);
        comp.max_matches_per_week = 2;
        let mut fixtures = vec![
            fixture(1, 1, 1, 0, 1),
            fixture(2, 1, 1, 2, 3),
            fixture(3, 1, 1, 4, 5),
            fixture(4, 1, 1, 6, 7),
        ];
        assign_fixture_days(
            &mut fixtures,
            &[comp],
            2026,
            7,
            &ScheduleConstraints::default(),
        );
        let mut days: Vec<u32> = fixtures.iter().map(|f| f.day_index).collect();
        days.sort_unstable();
        assert!(days[3] >= days[0] + 7);
    }

    #[test]
    fn cup_prefers_all_first_legs_before_returns() {
        let comp = cup_comp(1);
        let mut fixtures = vec![
            fixture(1, 1, 1, 0, 1),
            fixture(2, 1, 1, 2, 3),
            fixture(3, 1, 1, 4, 5),
            fixture(4, 1, 1, 6, 7),
            fixture(5, 1, 1, 1, 0),
            fixture(6, 1, 1, 3, 2),
            fixture(7, 1, 1, 5, 4),
            fixture(8, 1, 1, 7, 6),
        ];
        assign_fixture_days(
            &mut fixtures,
            &[comp],
            2026,
            11,
            &ScheduleConstraints::default(),
        );
        let first_max = fixtures
            .iter()
            .filter(|fixture| cup_leg_of(&fixtures, fixture) == 1)
            .map(|fixture| fixture.day_index)
            .max()
            .unwrap();
        let second_min = fixtures
            .iter()
            .filter(|fixture| cup_leg_of(&fixtures, fixture) == 2)
            .map(|fixture| fixture.day_index)
            .min()
            .unwrap();
        assert!(
            first_max < second_min,
            "first legs should finish before returns when the calendar has room"
        );
        for fixture in fixtures
            .iter()
            .filter(|fixture| cup_leg_of(&fixtures, fixture) == 2)
        {
            let first = fixtures
                .iter()
                .find(|other| {
                    other.home == fixture.away
                        && other.away == fixture.home
                        && cup_leg_of(&fixtures, other) == 1
                })
                .unwrap();
            assert!(fixture.day_index > first.day_index);
        }
    }

    #[test]
    fn cup_opening_stays_near_wednesday() {
        let comp = cup_comp(1);
        let mut fixtures = Vec::new();
        for id in 0..64 {
            fixtures.push(fixture(id + 1, 1, 1, id * 2, id * 2 + 1));
        }
        assign_fixture_days(
            &mut fixtures,
            &[comp],
            2026,
            11,
            &ScheduleConstraints::default(),
        );
        let mut days: Vec<u32> = fixtures.iter().map(|f| f.day_index).collect();
        days.sort_unstable();
        let wednesday = days
            .iter()
            .filter(|&&day| weekday_of(2026, day) == 3)
            .count();
        assert!(wednesday * 2 >= days.len());
        assert!(days.last().unwrap() - days[0] >= 14);
        for day in &days {
            let offset = signed_weekday_offset(3, weekday_of(2026, *day));
            assert!(offset.abs() <= 2);
        }
        let mut by_day: HashMap<u32, usize> = HashMap::new();
        let mut by_week: HashMap<u32, usize> = HashMap::new();
        for day in &days {
            *by_day.entry(*day).or_default() += 1;
            let offset = signed_weekday_offset(3, weekday_of(2026, *day));
            let anchor = if offset >= 0 {
                day.saturating_sub(offset as u32)
            } else {
                day.saturating_add(offset.unsigned_abs() as u32)
            };
            *by_week.entry(anchor).or_default() += 1;
        }
        let busiest = by_day.values().copied().max().unwrap_or(0);
        assert!(busiest >= 8);
        assert!(by_week.len() >= 2);
        for count in by_week.values() {
            assert!(*count <= 24);
        }
    }
}
