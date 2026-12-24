//! Reserved calendar dates for continental competitions.
//!
//! Continental matchdays are fixed across the season. The first two national
//! divisions of the countries in that continent leave those dates free.
//!
//! Every round of the group phase, the league phase and the knockout is played inside
//! a club window of the continent in `data/continental_calendars.json`, so every round
//! has its own part of the season and the final is played before the season of the
//! continent ends.
//!
//! A national league whose natural end is near the continental final finishes one week
//! before that final, and the final of a national cup in the same situation is played on
//! the Sunday one week after it. National competitions that end in another part of the
//! year keep their own calendar.

use crate::calendar::weekday_of;
use crate::calendar_stack::{CalendarStack, ContinentId};
use crate::world::{Competition, CompetitionPhase, Fixture, WorldState};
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

pub(crate) fn continent_countries(code: &str) -> &'static [&'static str] {
    definition_countries(code)
}

fn definition_countries(code: &str) -> &'static [&'static str] {
    match code {
        "SA" => &[
            "ARG", "BOL", "BRA", "CHI", "COL", "ECU", "GUY", "PAR", "PER", "SUR", "URU", "VEN",
        ],
        "EU" => &[
            "ALB", "GER", "AND", "ARM", "AUT", "AZE", "BEL", "BIH", "BLR", "BUL", "CYP", "CRO",
            "CZE", "DEN", "SCO", "SVK", "SVN", "ESP", "EST", "FIN", "FRA", "WAL", "GEO", "GRE",
            "HUN", "ENG", "IRL", "NIR", "ISL", "ITA", "KOS", "LVA", "LIE", "LTU", "LUX", "MKD",
            "MLT", "MDA", "MCO", "MNE", "NED", "NOR", "POL", "POR", "ROU", "RUS", "SMR", "SRB",
            "SWE", "SUI", "TUR", "UKR",
        ],
        "NA" => &[
            "ATG", "BAH", "BRB", "BLZ", "CAN", "CRC", "CUB", "DMA", "DOM", "SLV", "GRN", "GUA",
            "HAI", "HON", "JAM", "MEX", "NCA", "PAN", "SKN", "LCA", "TRI", "USA", "VIN", "CUW",
            "PUR", "BER", "CAY", "ARU", "AIA", "MSR", "TCA",
        ],
        "AS" => &[
            "AFG", "KSA", "BHR", "BAN", "BRU", "BTN", "CAM", "QAT", "KAZ", "CHN", "SGP", "KOR",
            "PRK", "PHI", "YEM", "IND", "IDN", "IRN", "IRQ", "ISR", "JPN", "JOR", "KUW", "LAO",
            "LBN", "MAS", "MDV", "MYA", "MNG", "NEP", "OMA", "PAK", "PLE", "KGZ", "SYR", "SRI",
            "THA", "TPE", "TJK", "TLS", "TKM", "UAE", "UZB", "VIE",
        ],
        "AF" => &[
            "RSA", "ANG", "ALG", "BEN", "BOT", "BFA", "BDI", "CPV", "CMR", "CHA", "COM", "CGO",
            "CIV", "DJI", "EGY", "EQG", "ERI", "SWZ", "ETH", "GAB", "GAM", "GHA", "GUI", "GNB",
            "LES", "LBR", "LBY", "MAD", "MWI", "MLI", "MAR", "MTN", "MRI", "MOZ", "NAM", "NIG",
            "NGA", "KEN", "CAF", "COD", "RWA", "STP", "SEN", "SLE", "SEY", "SOM", "SUD", "SSD",
            "TAN", "TOG", "TUN", "UGA", "ZAM", "ZIM",
        ],
        "OC" => &[
            "AUS", "NZL", "NCL", "FIJ", "TAH", "PNG", "SOL", "VAN", "SAM", "TGA", "KIR",
        ],
        _ => &[],
    }
}

/// A national league or cup follows the continental final when the final is played at
/// most this many days from the natural end of the national competition.
const FINAL_NEAR_DAYS: u32 = 45;

struct ContinentalPlan {
    parent: CompetitionId,
    continent: String,
    preliminary: Vec<u32>,
    groups: Vec<u32>,
    /// Knockout matchdays in order, including both legs. The final is the last entry.
    knockout: Vec<u32>,
    /// Matchdays of the knockout phases that follow the calendar windows.
    /// Empty when the competition has no windows; `knockout` is used then.
    phases: Vec<PhaseDays>,
    /// Matchdays of the edition being played when it belongs to another season year:
    /// carried from an earlier year and still running, or defined ahead for the next
    /// year. Days count from the current season year. Its fixtures use these days.
    other_edition: Option<EditionDays>,
    final_day: u32,
    /// Final of the previous, the current and the next edition, counted from the
    /// current season year. National competitions follow the final nearest to their end.
    finals: [Option<u32>; 3],
    /// Sub-regional cups reserve their dates. The national season follows the continental cup.
    season_final: bool,
}

impl ContinentalPlan {
    /// Every matchday of the plan, including the days of an edition of another year.
    fn reserved_days(&self) -> impl Iterator<Item = u32> + '_ {
        let carried = self.other_edition.iter().flat_map(|edition| {
            edition.groups.iter().copied().chain(
                edition
                    .phases
                    .iter()
                    .flat_map(|phase| phase.rounds.iter().flatten().copied()),
            )
        });
        self.preliminary
            .iter()
            .chain(&self.groups)
            .chain(&self.knockout)
            .copied()
            .chain(std::iter::once(self.final_day))
            .chain(carried)
    }
}

/// Matchdays of one edition taken from the club windows of its continent.
#[derive(Clone)]
struct EditionDays {
    /// One day for each round of the group or league phase.
    groups: Vec<u32>,
    phases: Vec<PhaseDays>,
}

impl EditionDays {
    fn final_day(&self) -> Option<u32> {
        self.phases
            .iter()
            .rev()
            .find(|phase| phase.name == "Final")
            .or_else(|| self.phases.last())?
            .rounds
            .last()?
            .last()
            .copied()
    }

    fn shift(&mut self, days: i64) {
        let moved = |day: &mut u32| *day = (i64::from(*day) + days).max(0) as u32;
        self.groups.iter_mut().for_each(moved);
        self.phases
            .iter_mut()
            .flat_map(|phase| phase.rounds.iter_mut().flatten())
            .for_each(moved);
    }
}

/// Matchdays of one knockout phase: one entry per round, one day per leg.
#[derive(Clone)]
struct PhaseDays {
    name: &'static str,
    rounds: Vec<Vec<u32>>,
}

struct KnockoutJob {
    phase: &'static str,
    window: &'static str,
    legs: usize,
}

/// Calendar windows of one knockout phase, in round order. The last entry holds the
/// last round of the phase.
struct PhaseWindows {
    phase: &'static str,
    rounds: &'static [&'static str],
}

/// Club windows of `data/continental_calendars.json` used by a continental competition.
/// Rounds that name the same window divide it in round order.
struct CompetitionWindows {
    /// Window of each round of the group or league phase.
    groups: &'static [&'static str],
    knockout: &'static [PhaseWindows],
}

/// Windows of each continental competition. A competition without an entry keeps the
/// generic spread over its months.
fn competition_windows(slug: &str) -> Option<CompetitionWindows> {
    const EU_KNOCKOUT: &[PhaseWindows] = &[
        PhaseWindows {
            phase: "Repescagem",
            rounds: &["EU_KO_PO"],
        },
        PhaseWindows {
            phase: "Mata-mata",
            rounds: &["EU_KO_R16", "EU_KO_QF", "EU_KO_SF", "EU_FINALS"],
        },
    ];
    let windows = match slug {
        "sa_continental_cup" | "sa_club_cup" => CompetitionWindows {
            groups: &[
                "SA_GS_1_3",
                "SA_GS_1_3",
                "SA_GS_1_3",
                "SA_GS_4_6",
                "SA_GS_4_6",
                "SA_GS_4_6",
            ],
            knockout: &[PhaseWindows {
                phase: "Mata-mata",
                rounds: &["SA_KO_PO_R16", "SA_KO_QF", "SA_KO_SF", "SA_FINALS"],
            }],
        },
        "eu_continental_cup" | "eu_club_cup" => CompetitionWindows {
            groups: &[
                "EU_LP_MD1",
                "EU_LP_MD2",
                "EU_LP_MD3_4",
                "EU_LP_MD3_4",
                "EU_LP_MD5_6",
                "EU_LP_MD5_6",
                "EU_LP_MD7_8",
                "EU_LP_MD7_8",
            ],
            knockout: EU_KNOCKOUT,
        },
        // The third level plays six matches and ends its league phase in December.
        "eu_continental_trophy" => CompetitionWindows {
            groups: &[
                "EU_LP_MD1",
                "EU_LP_MD2",
                "EU_LP_MD3_4",
                "EU_LP_MD3_4",
                "EU_LP_MD5_6",
                "EU_LP_MD5_6",
            ],
            knockout: EU_KNOCKOUT,
        },
        "na_subreg_north_cup" => CompetitionWindows {
            groups: &["NA_SUBREG_SUMMER", "NA_SUBREG_SUMMER", "NA_SUBREG_SUMMER"],
            knockout: &[
                PhaseWindows {
                    phase: "Quartas",
                    rounds: &["NA_SUBREG_FALL_1"],
                },
                PhaseWindows {
                    phase: "Semi",
                    rounds: &["NA_SUBREG_FALL_2"],
                },
                PhaseWindows {
                    phase: "Disputa de 3º",
                    rounds: &["NA_SUBREG_FINALS"],
                },
                PhaseWindows {
                    phase: "Final",
                    rounds: &["NA_SUBREG_FINALS"],
                },
            ],
        },
        "na_subreg_central_cup" => CompetitionWindows {
            groups: &[
                "NA_SUBREG_SUMMER",
                "NA_SUBREG_SUMMER",
                "NA_SUBREG_SUMMER",
                "NA_SUBREG_SUMMER",
                "NA_SUBREG_SUMMER",
            ],
            knockout: &[
                PhaseWindows {
                    phase: "Quartas",
                    rounds: &["NA_SUBREG_FALL_1"],
                },
                PhaseWindows {
                    phase: "Semi",
                    rounds: &["NA_SUBREG_FALL_2"],
                },
                PhaseWindows {
                    phase: "Repescagem",
                    rounds: &["NA_SUBREG_FALL_2"],
                },
                PhaseWindows {
                    phase: "Final",
                    rounds: &["NA_SUBREG_FINALS"],
                },
            ],
        },
        "na_subreg_caribbean_cup" => CompetitionWindows {
            groups: &[
                "NA_SUBREG_FALL_1",
                "NA_SUBREG_FALL_1",
                "NA_SUBREG_FALL_1",
                "NA_SUBREG_FALL_1",
                "NA_SUBREG_FALL_1",
            ],
            knockout: &[
                PhaseWindows {
                    phase: "Semi",
                    rounds: &["NA_SUBREG_FALL_2"],
                },
                PhaseWindows {
                    phase: "Disputa de 3º",
                    rounds: &["NA_SUBREG_FINALS"],
                },
                PhaseWindows {
                    phase: "Final",
                    rounds: &["NA_SUBREG_FINALS"],
                },
            ],
        },
        "na_subreg_caribbean_shield" => CompetitionWindows {
            groups: &["NA_SUBREG_SUMMER", "NA_SUBREG_SUMMER", "NA_SUBREG_SUMMER"],
            knockout: &[
                PhaseWindows {
                    phase: "Quartas",
                    rounds: &["NA_SUBREG_SUMMER"],
                },
                PhaseWindows {
                    phase: "Semi",
                    rounds: &["NA_SUBREG_SUMMER"],
                },
                PhaseWindows {
                    phase: "Final",
                    rounds: &["NA_SUBREG_SUMMER"],
                },
            ],
        },
        "na_continental_cup" => CompetitionWindows {
            groups: &[],
            knockout: &[
                PhaseWindows {
                    phase: "Primeira Rodada",
                    rounds: &["NA_CUP_R1"],
                },
                PhaseWindows {
                    phase: "Mata-mata",
                    rounds: &["NA_CUP_R16", "NA_CUP_QF", "NA_CUP_SF", "NA_CUP_FINAL"],
                },
            ],
        },
        "as_continental_cup" => CompetitionWindows {
            groups: &[
                "AS_GS_1",
                "AS_GS_1",
                "AS_GS_2",
                "AS_GS_2",
                "AS_GS_3",
                "AS_GS_3",
                "AS_GS_L1_7_8",
                "AS_GS_L1_7_8",
            ],
            knockout: &[PhaseWindows {
                phase: "Mata-mata",
                rounds: &[
                    "AS_KO_R16",
                    "AS_KO_FINALS_STAGE",
                    "AS_KO_FINALS_STAGE",
                    "AS_KO_FINALS_STAGE",
                ],
            }],
        },
        "as_club_cup" => CompetitionWindows {
            groups: &[
                "AS_GS_1", "AS_GS_1", "AS_GS_2", "AS_GS_2", "AS_GS_3", "AS_GS_3",
            ],
            knockout: &[PhaseWindows {
                phase: "Mata-mata",
                rounds: &[
                    "AS_GS_L1_7_8",
                    "AS_KO_R16",
                    "AS_KO_FINALS_STAGE",
                    "AS_KO_FINALS_STAGE",
                ],
            }],
        },
        "as_continental_trophy" => CompetitionWindows {
            groups: &["AS_GS_1", "AS_GS_2", "AS_GS_3"],
            knockout: &[PhaseWindows {
                phase: "Mata-mata",
                rounds: &["AS_KO_R16", "AS_KO_FINALS_STAGE", "AS_KO_FINALS_STAGE"],
            }],
        },
        "af_continental_cup" | "af_club_cup" => CompetitionWindows {
            groups: &[
                "AF_GS_1_2",
                "AF_GS_1_2",
                "AF_GS_3_4",
                "AF_GS_3_4",
                "AF_GS_5_6",
                "AF_GS_5_6",
            ],
            knockout: &[PhaseWindows {
                phase: "Mata-mata",
                rounds: &["AF_KO_QF", "AF_KO_SF", "AF_FINALS"],
            }],
        },
        // The whole tournament of Oceania is played in one block: groups, then knockout.
        "oc_continental_cup" => CompetitionWindows {
            groups: &[
                "OC_MAIN_TOURNAMENT",
                "OC_MAIN_TOURNAMENT",
                "OC_MAIN_TOURNAMENT",
            ],
            knockout: &[PhaseWindows {
                phase: "Mata-mata",
                rounds: &["OC_MAIN_TOURNAMENT", "OC_MAIN_TOURNAMENT"],
            }],
        },
        _ => return None,
    };
    Some(windows)
}

/// Window ids used by the knockout phase `phase` of `slug`, in round order.
#[cfg(test)]
pub(crate) fn knockout_window_ids(slug: &str, phase: &str) -> Option<&'static [&'static str]> {
    competition_windows(slug)?
        .knockout
        .iter()
        .find(|item| item.phase == phase)
        .map(|item| item.rounds)
}

/// Window id of each round of the group or league phase of `slug`.
#[cfg(test)]
pub(crate) fn group_window_ids(slug: &str) -> Option<&'static [&'static str]> {
    competition_windows(slug).map(|windows| windows.groups)
}

fn phase_uses_group_windows(phase: &CompetitionPhase) -> bool {
    matches!(
        phase.format.as_str(),
        "groups" | "split_groups" | "all_groups" | "regional_leagues" | "league_phase"
    )
}

/// First and last civil dates of the reserved windows of `phase` on `parent`.
pub(crate) fn phase_reserved_span(
    parent: &Competition,
    parent_slug: &str,
    phase: &CompetitionPhase,
    season_year: u16,
) -> Option<(String, String)> {
    let windows = competition_windows(parent_slug)?;
    let ids: Vec<&str> = if phase_uses_group_windows(phase) {
        windows.groups.to_vec()
    } else {
        windows
            .knockout
            .iter()
            .find(|item| item.phase == phase.name)
            .map(|item| item.rounds.to_vec())?
    };
    if ids.is_empty() {
        return None;
    }
    let continent = continent_of(parent).and_then(ContinentId::from_code)?;
    let stack = CalendarStack::embedded();
    let config = stack.continent(continent)?;
    let mut first_day: Option<u32> = None;
    let mut last_day: Option<u32> = None;
    for id in ids {
        let window = config
            .reserved_match_windows
            .iter()
            .find(|window| window.id == id)?;
        let year = u16::try_from(civil_year(
            season_year,
            parent,
            u32::from(window.start.month),
        ))
        .ok()?;
        let offset = day_index_of(season_year, i32::from(year), 1, 1);
        let (first, last) = stack.club_window_span(config, window, year);
        let start = offset + first as u32;
        let end = offset + last as u32;
        first_day = Some(first_day.map_or(start, |day| day.min(start)));
        last_day = Some(last_day.map_or(end, |day| day.max(end)));
    }
    Some((
        crate::calendar::calendar_date(season_year, first_day?),
        crate::calendar::calendar_date(season_year, last_day?),
    ))
}

/// Days of the legs of a round inside the days of its window. The last leg is played
/// on the last `weekday` of the window and the earlier legs one week apart before it.
/// A window without such days plays the legs one week apart on another weekday, and
/// otherwise on the days nearest to one week apart, never less than three days.
/// Returns nothing when the window cannot hold the legs.
fn leg_days(season_year: u16, days: &[u32], legs: usize, weekday: u8) -> Vec<u32> {
    // Last days first: the days on `weekday`, then the other days of the window.
    let (preferred, others): (Vec<u32>, Vec<u32>) = days
        .iter()
        .rev()
        .copied()
        .partition(|&day| weekday_of(season_year, day) == weekday);
    let last_legs: Vec<u32> = preferred.into_iter().chain(others).collect();
    for exact_week in [true, false] {
        for &last in &last_legs {
            let mut picked = vec![last];
            while picked.len() < legs {
                let next = picked[0];
                let earlier = if exact_week {
                    next.checked_sub(7).filter(|day| days.contains(day))
                } else {
                    days.iter()
                        .copied()
                        .filter(|&day| day + 3 <= next)
                        .min_by_key(|&day| (next - day).abs_diff(7))
                };
                match earlier {
                    Some(day) => picked.insert(0, day),
                    None => break,
                }
            }
            if picked.len() == legs {
                return picked;
            }
        }
    }
    Vec::new()
}

/// Days of `count` group or league matchdays inside the days of their window.
/// The matchdays are spread over the days on `weekday`, from the first to the last.
/// A window with too few of them also uses its other days, as far apart as possible.
/// Returns nothing when the window cannot keep the matchdays three days apart.
fn matchdays_in(season_year: u16, days: &[u32], count: usize, weekday: u8) -> Vec<u32> {
    if count == 0 {
        return Vec::new();
    }
    let preferred: Vec<u32> = days
        .iter()
        .copied()
        .filter(|&day| weekday_of(season_year, day) == weekday)
        .collect();
    if preferred.len() >= count {
        if count == 1 {
            return vec![preferred[0]];
        }
        // Evenly spaced positions between the first and the last day, rounded to nearest.
        let last = preferred.len() - 1;
        let gaps = count - 1;
        return (0..count)
            .map(|index| preferred[(2 * index * last + gaps) / (2 * gaps)])
            .collect();
    }
    let mut picked = preferred;
    while picked.len() < count {
        let distance = |day: u32| {
            picked
                .iter()
                .map(|other| other.abs_diff(day))
                .min()
                .unwrap_or(u32::MAX)
        };
        let best = days
            .iter()
            .copied()
            .filter(|day| !picked.contains(day))
            .max_by_key(|&day| (distance(day), std::cmp::Reverse(day)));
        match best {
            Some(day) if distance(day) >= 3 => picked.push(day),
            _ => return Vec::new(),
        }
    }
    picked.sort_unstable();
    picked
}

/// Day of a single-match final inside the days of its window. The main competition
/// plays on the last Saturday. Each lower level plays before the level above it: on the
/// Wednesday before when the window holds one, otherwise on an earlier Saturday.
fn final_day_in(season_year: u16, days: &[u32], level: u8) -> Option<u32> {
    let latest = *days.last()?;
    let on = |day: u32, weekday: u8| weekday_of(season_year, day) == weekday;
    let mut day = days
        .iter()
        .rev()
        .copied()
        .find(|&day| on(day, 6))
        .unwrap_or(latest);
    for _ in 1..level {
        let midweek = days
            .iter()
            .rev()
            .copied()
            .find(|&earlier| on(earlier, 3) && earlier + 3 <= day);
        let weekend = days
            .iter()
            .rev()
            .copied()
            .find(|&earlier| on(earlier, 6) && earlier + 7 <= day);
        match midweek.or(weekend) {
            Some(earlier) => day = earlier,
            None => break,
        }
    }
    Some(day)
}

/// Days between 1 January of `from_year` and 1 January of `to_year`.
fn days_between_years(from_year: u16, to_year: u16) -> i64 {
    let year_days = |year: u16| -> i64 {
        (1..=12)
            .map(|month| i64::from(days_in_month(i32::from(year), month)))
            .sum()
    };
    if to_year >= from_year {
        (from_year..to_year).map(year_days).sum()
    } else {
        -(to_year..from_year).map(year_days).sum::<i64>()
    }
}

/// Everything the matchdays of an edition depend on: competition, edition year, play
/// weekday, first and last month of the competition and legs of each knockout round.
type EditionKey = (String, u16, u8, u8, u8, Vec<u8>);

/// Matchdays of the edition of `edition_year` of `parent` from the club windows of its
/// continent. Days count from 1 January of `edition_year`.
/// Returns nothing when the competition has no windows or a window cannot hold its rounds.
fn edition_days(
    world: &WorldState,
    parent: &Competition,
    weekday: u8,
    edition_year: u16,
) -> Option<EditionDays> {
    let slug = slug_of(world, parent.id);
    let mapping = competition_windows(slug)?;
    let mut legs = Vec::new();
    for item in mapping.knockout {
        let phase = parent
            .phases
            .iter()
            .find(|phase| phase.name == item.phase)?;
        for round_index in 0..item.rounds.len() {
            let default = if phase.two_legged { 2 } else { 1 };
            legs.push(
                phase
                    .round_legs
                    .get(round_index)
                    .copied()
                    .unwrap_or(default)
                    .max(1),
            );
        }
    }
    // The calendar files never change while the game runs, so the days of an edition
    // are computed once. The daily calendar asks for them several times a day.
    static CACHE: std::sync::OnceLock<std::sync::Mutex<HashMap<EditionKey, Option<EditionDays>>>> =
        std::sync::OnceLock::new();
    let cache = CACHE.get_or_init(Default::default);
    let key: EditionKey = (
        slug.to_string(),
        edition_year,
        weekday,
        parent.start_month,
        parent.end_month,
        legs,
    );
    if let Some(days) = cache.lock().ok().and_then(|cache| cache.get(&key).cloned()) {
        return days;
    }
    let days = compute_edition_days(slug, &mapping, parent, &key.5, weekday, edition_year);
    if let Ok(mut cache) = cache.lock() {
        cache.insert(key, days.clone());
    }
    days
}

/// Matchdays of an edition, from the windows of `mapping`. `legs` holds the number of
/// legs of each knockout round, in the order of the windows.
fn compute_edition_days(
    slug: &str,
    mapping: &CompetitionWindows,
    parent: &Competition,
    legs: &[u8],
    weekday: u8,
    edition_year: u16,
) -> Option<EditionDays> {
    let stack = crate::calendar_stack::CalendarStack::embedded();
    let config = continent_of(parent)
        .and_then(crate::calendar_stack::ContinentId::from_code)
        .and_then(|id| stack.continent(id))?;
    let level = crate::continental::continental_level(slug);

    // Every round of the competition in order, so rounds that name the same window
    // divide it: the groups first, then each knockout round.
    let order: Vec<&str> = mapping
        .groups
        .iter()
        .chain(
            mapping
                .knockout
                .iter()
                .flat_map(|phase| phase.rounds.iter()),
        )
        .copied()
        .collect();
    // Days of the parts `first..first + parts` of the window `order[position]`.
    let part_days = |position: usize, parts: usize| -> Option<Vec<u32>> {
        let id = order[position];
        let window = config
            .reserved_match_windows
            .iter()
            .find(|window| window.id == id)?;
        let year = u16::try_from(civil_year(
            edition_year,
            parent,
            u32::from(window.start.month),
        ))
        .ok()?;
        let total = order.iter().filter(|other| **other == id).count();
        let first = order[..position]
            .iter()
            .filter(|other| **other == id)
            .count();
        let (start, end) = stack.club_window_span(config, window, year);
        let span = end - start + 1;
        let from = start + span * first / total;
        let to = start + span * (first + parts) / total;
        let year_start = day_index_of(edition_year, i32::from(year), 1, 1);
        Some(
            stack
                .club_window_days(config, window, year)
                .into_iter()
                .filter(|day| (from..to).contains(day))
                .map(|day| year_start + day as u32)
                .collect(),
        )
    };

    if slug == "na_subreg_caribbean_shield" {
        return place_shield_edition(slug, &mapping, parent, legs, weekday, edition_year);
    }

    let mut groups = Vec::new();
    let mut position = 0;
    while position < mapping.groups.len() {
        let id = mapping.groups[position];
        let count = mapping.groups[position..]
            .iter()
            .take_while(|other| **other == id)
            .count();
        let days = matchdays_in(edition_year, &part_days(position, count)?, count, weekday);
        if days.len() != count {
            return None;
        }
        groups.extend(days);
        position += count;
    }

    let mut jobs = Vec::new();
    let mut legs = legs.iter().copied();
    for item in mapping.knockout {
        for &window in item.rounds {
            jobs.push(KnockoutJob {
                phase: item.phase,
                window,
                legs: usize::from(legs.next()?),
            });
        }
    }

    let mut placed = vec![Vec::new(); jobs.len()];
    let mut job_index = 0;
    let mut previous = groups.last().copied();
    while job_index < jobs.len() {
        let window = jobs[job_index].window;
        let mut end = job_index + 1;
        while end < jobs.len() && jobs[end].window == window {
            end += 1;
        }
        let block = end - job_index;
        if slug.starts_with("na_subreg_") && block > 1 {
            let days = part_days(position, block)?;
            position += block;
            let round_days = place_shared_window(
                edition_year,
                &days,
                &jobs[job_index..end],
                weekday,
                level,
                previous,
            )?;
            for (offset, days) in round_days.into_iter().enumerate() {
                previous = days.last().copied().or(previous);
                placed[job_index + offset] = days;
            }
        } else {
            for index in job_index..end {
                let days = part_days(position, 1)?;
                position += 1;
                let job = &jobs[index];
                let last_round = index + 1 == jobs.len();
                let final_round =
                    job.phase != "Disputa de 3º" && (job.phase == "Final" || last_round);
                let round_days = if final_round && job.legs == 1 {
                    vec![final_day_in(edition_year, &days, level)?]
                } else {
                    let placed_days = leg_days(edition_year, &days, job.legs, weekday);
                    if last_round && job.legs == 2 && placed_days.len() < 2 {
                        days.iter().copied().take(2).collect()
                    } else {
                        placed_days
                    }
                };
                if round_days.is_empty() {
                    return None;
                }
                previous = round_days.last().copied().or(previous);
                placed[index] = round_days;
            }
        }
        job_index = end;
    }

    let mut phases = Vec::new();
    let mut cursor = 0;
    for item in mapping.knockout {
        let count = item.rounds.len();
        phases.push(PhaseDays {
            name: item.phase,
            rounds: placed[cursor..cursor + count].to_vec(),
        });
        cursor += count;
    }
    Some(EditionDays { groups, phases })
}

/// The shield plays groups and knockout in `NA_SUBREG_SUMMER`. The eight matchdays are
/// spread over the whole window so the two-legged rounds and the final all fit.
fn place_shield_edition(
    _slug: &str,
    mapping: &CompetitionWindows,
    parent: &Competition,
    legs: &[u8],
    weekday: u8,
    edition_year: u16,
) -> Option<EditionDays> {
    let stack = crate::calendar_stack::CalendarStack::embedded();
    let config = continent_of(parent)
        .and_then(crate::calendar_stack::ContinentId::from_code)
        .and_then(|id| stack.continent(id))?;
    let window = config
        .reserved_match_windows
        .iter()
        .find(|window| window.id == "NA_SUBREG_SUMMER")?;
    let year = u16::try_from(civil_year(
        edition_year,
        parent,
        u32::from(window.start.month),
    ))
    .ok()?;
    let year_start = day_index_of(edition_year, i32::from(year), 1, 1);
    let days: Vec<u32> = stack
        .club_window_days(config, window, year)
        .into_iter()
        .map(|day| year_start + day as u32)
        .collect();
    let group_rounds = mapping.groups.len();
    let knockout_legs: usize = legs.iter().map(|&count| usize::from(count)).sum();
    let picked = matchdays_in(edition_year, &days, group_rounds + knockout_legs, weekday);
    if picked.len() != group_rounds + knockout_legs {
        return None;
    }
    let groups = picked[..group_rounds].to_vec();
    let mut cursor = group_rounds;
    let mut phases = Vec::new();
    let mut leg_iter = legs.iter().copied();
    for item in mapping.knockout {
        let mut rounds = Vec::new();
        for _ in item.rounds {
            let count = usize::from(leg_iter.next()?);
            rounds.push(picked[cursor..cursor + count].to_vec());
            cursor += count;
        }
        phases.push(PhaseDays {
            name: item.phase,
            rounds,
        });
    }
    Some(EditionDays { groups, phases })
}

/// Places every round that shares one club window, keeping three days between matchdays.
/// A third-place match is played before the final of the same window.
fn place_shared_window(
    edition_year: u16,
    days: &[u32],
    jobs: &[KnockoutJob],
    weekday: u8,
    _level: u8,
    previous: Option<u32>,
) -> Option<Vec<Vec<u32>>> {
    let days: Vec<u32> = days
        .iter()
        .copied()
        .filter(|day| previous.map_or(true, |before| *day >= before + 3))
        .collect();
    if days.is_empty() {
        return None;
    }
    let mut placed = vec![Vec::new(); jobs.len()];
    let final_at = jobs
        .iter()
        .position(|job| job.phase == "Final" && job.legs == 1);
    if let Some(final_at) = final_at {
        // These windows hold only this competition, so the final stays at the end of the
        // window and the earlier rounds keep the days before it.
        let third_at = jobs.iter().position(|job| job.phase == "Disputa de 3º");
        let final_day = days.iter().rev().copied().find(|&day| {
            third_at.map_or(true, |_| days.iter().any(|&earlier| earlier + 3 <= day))
        })?;
        let final_day = days
            .iter()
            .rev()
            .copied()
            .find(|&day| {
                weekday_of(edition_year, day) == 3
                    && third_at.map_or(true, |_| days.iter().any(|&earlier| earlier + 3 <= day))
            })
            .unwrap_or(final_day);
        placed[final_at] = vec![final_day];
        let mut limit = final_day;
        if let Some(third_at) = third_at {
            let third_day = days
                .iter()
                .rev()
                .copied()
                .find(|&day| day + 3 <= final_day && weekday_of(edition_year, day) == weekday)
                .or_else(|| {
                    days.iter()
                        .rev()
                        .copied()
                        .find(|&day| day + 3 <= final_day)
                })?;
            placed[third_at] = vec![third_day];
            limit = third_day;
        }
        let early: Vec<usize> = (0..jobs.len())
            .filter(|&index| index != final_at && jobs[index].phase != "Disputa de 3º")
            .collect();
        if !early.is_empty() {
            let early_days: Vec<u32> = days
                .iter()
                .copied()
                .filter(|&day| day + 3 <= limit)
                .collect();
            let legs: Vec<usize> = early.iter().map(|&index| jobs[index].legs).collect();
            let rounds = place_leg_sequence(edition_year, &early_days, &legs, weekday)?;
            for (index, round) in early.into_iter().zip(rounds) {
                placed[index] = round;
            }
        }
        return placed.iter().all(|round| !round.is_empty()).then_some(placed);
    }
    let legs: Vec<usize> = jobs.iter().map(|job| job.legs).collect();
    place_leg_sequence(edition_year, &days, &legs, weekday)
}

fn place_leg_sequence(
    edition_year: u16,
    days: &[u32],
    legs: &[usize],
    weekday: u8,
) -> Option<Vec<Vec<u32>>> {
    let total: usize = legs.iter().sum();
    let picked = matchdays_in(edition_year, days, total, weekday);
    if picked.len() != total {
        return None;
    }
    let mut cursor = 0;
    let mut rounds = Vec::new();
    for &count in legs {
        rounds.push(picked[cursor..cursor + count].to_vec());
        cursor += count;
    }
    Some(rounds)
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
            let rounds = if teams % 2 == 0 { teams - 1 } else { teams };
            rounds * legs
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

    // Competitions with club windows play their rounds inside them. An edition that is
    // counted from another year is moved to the days of the current season year.
    let edition = |year: u16| {
        let mut days = edition_days(world, parent, weekday, year)?;
        days.shift(days_between_years(season_year, year));
        Some(days)
    };
    let current = edition(season_year);
    // An edition carried from an earlier season year keeps the dates of its own season,
    // and so does an edition defined before the season year changes: the rounds that
    // are created later are played in the year of the edition.
    let slug = slug_of(world, parent.id);
    let other_edition = crate::carried::carried_season_year(world, parent.id)
        .filter(|year| *year < season_year)
        .or_else(|| {
            world
                .defined_editions
                .iter()
                .find(|(root, _)| root == slug)
                .map(|(_, year)| *year)
                .filter(|year| *year > season_year)
        })
        .and_then(edition);
    // Without windows the final is played on the same date every year.
    let mut finals = [
        u32::try_from(i64::from(final_day) + days_between_years(season_year, season_year - 1)).ok(),
        Some(final_day),
        u32::try_from(i64::from(final_day) + days_between_years(season_year, season_year + 1)).ok(),
    ];
    let mut groups = groups;
    let mut knockout = slots;
    let mut final_day = final_day;
    let mut phases = Vec::new();
    if let Some(current) = current {
        if let Some(last) = current.final_day() {
            final_day = last;
        }
        // The final of an edition that ended before the season year is not counted.
        let final_of = |year: Option<u16>| {
            let year = year?;
            let days = edition_days(world, parent, weekday, year)?;
            let day = i64::from(days.final_day()?) + days_between_years(season_year, year);
            u32::try_from(day).ok()
        };
        finals = [
            final_of(season_year.checked_sub(1)),
            Some(final_day),
            final_of(season_year.checked_add(1)),
        ];
        knockout = current
            .phases
            .iter()
            .flat_map(|phase| phase.rounds.iter().flatten().copied())
            .collect();
        if current.groups.len() == group_rounds {
            groups = current.groups;
        }
        phases = current.phases;
    }

    Some(ContinentalPlan {
        parent: parent.id,
        continent,
        preliminary,
        groups,
        knockout,
        phases,
        other_edition,
        final_day,
        finals,
        season_final: !slug.starts_with("na_subreg_"),
    })
}

/// Continental finals and reserved dates of the continent of a nation.
pub(crate) struct ContinentalLimits {
    /// Last final of the previous, the current and the next edition of the continent.
    finals: [Option<u32>; 3],
    pub(crate) reserved: HashSet<u32>,
}

impl ContinentalLimits {
    fn add(&mut self, plan: &ContinentalPlan) {
        if plan.season_final {
            for (known, day) in self.finals.iter_mut().zip(plan.finals) {
                *known = (*known).max(day);
            }
        }
        self.reserved.extend(plan.reserved_days());
    }

    /// The continental final that a national competition ending naturally on
    /// `natural_end` follows, when one is played near that day.
    pub(crate) fn final_near(&self, natural_end: u32) -> Option<u32> {
        self.finals
            .iter()
            .flatten()
            .copied()
            .min_by_key(|day| day.abs_diff(natural_end))
            .filter(|day| day.abs_diff(natural_end) <= FINAL_NEAR_DAYS)
    }
}

fn limits_by_continent(plans: &[ContinentalPlan]) -> HashMap<String, ContinentalLimits> {
    let mut limits: HashMap<String, ContinentalLimits> = HashMap::new();
    for plan in plans {
        limits
            .entry(plan.continent.clone())
            .or_insert_with(|| ContinentalLimits {
                finals: [None; 3],
                reserved: HashSet::new(),
            })
            .add(plan);
    }
    limits
}

/// Continental finals and reserved dates for each nation code.
pub(crate) fn continental_limits_by_nation(
    world: &WorldState,
) -> HashMap<String, ContinentalLimits> {
    let mut limits = HashMap::new();
    for (continent, value) in limits_by_continent(&plans(world)) {
        for code in definition_countries(&continent) {
            limits.insert(
                (*code).to_string(),
                ContinentalLimits {
                    finals: value.finals,
                    reserved: value.reserved.clone(),
                },
            );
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
    if let Some(day) = crate::preliminary::fixture_day(world, fixture) {
        return Some(day);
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
        let groups = plan
            .other_edition
            .as_ref()
            .map_or(&plan.groups, |edition| &edition.groups);
        return groups
            .get(usize::from(fixture.round.saturating_sub(1)))
            .copied();
    }
    let phase_name = slug
        .strip_prefix(parent_slug)
        .and_then(|rest| rest.strip_prefix("__PHASE__"));
    let window_phases = plan
        .other_edition
        .as_ref()
        .map_or(&plan.phases, |edition| &edition.phases);
    if let Some(phase) =
        phase_name.and_then(|name| window_phases.iter().find(|phase| phase.name == name))
    {
        // A smaller field plays fewer rounds, and its last round is still the final.
        let total = phase.rounds.len();
        let played = knockout_round_count(comp.club_ids.len()).min(total);
        let index = (usize::from(fixture.round.saturating_sub(1)) + total - played).min(total - 1);
        let days = &phase.rounds[index];
        let leg = usize::from(fixture_leg(legs, fixture));
        return days.get(leg - 1).or(days.last()).copied();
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
    latest: Option<u32>,
) {
    let original = fixtures[index].day_index;
    let home = fixtures[index].home;
    let away = fixtures[index].away;
    let mut candidates = Vec::new();
    // A continental date beside a world window can need more than three weeks
    // before the next free weekend.
    for distance in 1..=42_u32 {
        candidates.push(original.saturating_sub(distance));
        candidates.push(original + distance);
    }
    candidates.sort_by_key(|day| {
        let weekday = weekday_of(season_year, *day);
        let weekend = if weekday == 0 || weekday == 6 { 0 } else { 1 };
        (weekend, day.abs_diff(original))
    });
    for day in candidates {
        if latest.is_some_and(|latest| day > latest) {
            continue;
        }
        if reserved.contains(&day) || world_blocks_domestic(season_year, day) {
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
    let defined_dates = crate::definition::snapshot_defined_dates(world);
    crate::daily_cache::run_if_changed(
        world,
        crate::daily_cache::Stage::Calendar,
        apply_continental_calendar_now,
    );
    crate::definition::restore_defined_dates(world, &defined_dates);
    // Restoring puts a cup defined ahead back on the day its scheduler chose.
    // Earlier rounds stay before the final, and the final still follows the
    // continental final of the cup's own year.
    keep_national_cup_rounds_before_finals(world);
    place_national_cup_finals(world, true);
}

/// Rounds of a continental edition defined ahead that were created after the day
/// started, such as the knockout round that follows the group phase, receive the
/// matchdays of their own edition. `earlier` holds the dates of the fixtures that
/// existed when the day started, and those fixtures keep their dates.
pub fn place_new_rounds_defined_ahead(
    world: &mut WorldState,
    earlier: &crate::definition::DefinedDates,
) {
    if world.defined_editions.is_empty() {
        return;
    }
    let ahead: HashSet<CompetitionId> = world
        .competitions
        .iter()
        .filter(|comp| {
            is_continental(comp)
                && crate::definition::is_defined_ahead(world, base_slug(slug_of(world, comp.id)))
        })
        .map(|comp| comp.id)
        .collect();
    if ahead.is_empty() {
        return;
    }
    let created: Vec<usize> = world
        .fixtures
        .iter()
        .enumerate()
        .filter(|(_, fixture)| {
            !fixture.played && ahead.contains(&fixture.competition_id) && !earlier.holds(fixture)
        })
        .map(|(index, _)| index)
        .collect();
    if created.is_empty() {
        return;
    }
    let plans = plans(world);
    let pair_legs = leg_index(&world.fixtures);
    let competition_positions = crate::daily_cache::competition_positions(world);
    for index in created {
        let target = plans
            .iter()
            .filter(|plan| plan.other_edition.is_some())
            .find_map(|plan| {
                continental_target(
                    world,
                    plan,
                    &world.fixtures[index],
                    &pair_legs,
                    &competition_positions,
                )
            });
        if let Some(day) = target {
            world.fixtures[index].day_index = day;
        }
    }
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
    // Reserved dates and finals of each continent. The final of a continent is the
    // last final of its competitions.
    let limits = limits_by_continent(&plans);
    let limits_of = |nation: &str| {
        limits.iter().find(|(continent, _)| {
            definition_countries(continent)
                .iter()
                .any(|code| code.eq_ignore_ascii_case(nation))
        })
    };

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
        if !(top_division(comp) || national_cup(comp)) || multiphase_national(world, comp) {
            continue;
        }
        let Some(nation) = comp.nation_id.and_then(|id| nation_code(world, id.index())) else {
            continue;
        };
        if let Some((_, limits)) = limits_of(nation) {
            if limits.reserved.contains(&fixture.day_index) {
                league_moves.push((index, &limits.reserved));
            }
        }
    }
    for (index, reserved) in league_moves {
        let latest = competition_of(world.fixtures[index].competition_id)
            .filter(|comp| national_cup(comp))
            .map(|comp| natural_end(world, comp));
        move_off_reserved(
            &mut world.fixtures,
            &by_club,
            index,
            reserved,
            season_year,
            latest,
        );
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
    let all_reserved: HashSet<u32> = limits
        .values()
        .flat_map(|limits| limits.reserved.iter().copied())
        .collect();
    for index in rest_moves {
        let latest = competition_of(world.fixtures[index].competition_id)
            .filter(|comp| national_cup(comp))
            .map(|comp| natural_end(world, comp));
        move_off_reserved(
            &mut world.fixtures,
            &by_club,
            index,
            &all_reserved,
            season_year,
            latest,
        );
    }
    // A national division finishes one week before the continental final, on the
    // division's preferred weekday, when that final is played near the natural end of
    // the division. Any other division keeps its own calendar.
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
            let Some((continent, limits)) = limits_of(nation) else {
                continue;
            };
            if let Some(final_day) = limits.final_near(natural_end(world, comp)) {
                division_ids.push((
                    comp.id,
                    comp.preferred_weekday.min(6),
                    final_day,
                    continent.clone(),
                ));
            }
        }
    }
    for (competition_id, weekday, final_day, continent) in division_ids {
        let reserved = limits.get(&continent).map(|limits| &limits.reserved);
        let mut target_end = {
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
        // A continental match within two days, such as the final of a lower level,
        // would take its clubs out of the last round: the round is played a week earlier.
        for _ in 0..3 {
            let continental_nearby = reserved.is_some_and(|reserved| {
                (target_end.saturating_sub(2)..=target_end + 2).any(|day| reserved.contains(&day))
            });
            if !continental_nearby {
                break;
            }
            target_end = target_end.saturating_sub(7);
        }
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
                            None,
                        );
                    }
                }
            }
        }
    }
    keep_national_cup_rounds_before_finals(world);
    place_national_cup_finals(world, false);
    keep_national_cup_rounds_before_finals(world);
}

/// Day of a national cup final that follows a nearby continental final.
/// Sunday, one week later, unless the world calendar takes that Sunday.
fn preferred_national_cup_final_day(
    season_year: u16,
    continental_final: u32,
    reserved: &HashSet<u32>,
) -> Option<u32> {
    let sunday = first_weekday_on_or_after(season_year, continental_final.saturating_add(7), 0);
    if !world_blocks_domestic(season_year, sunday) {
        return Some(sunday);
    }
    let earliest = continental_final.saturating_sub(28);
    (earliest..=continental_final.saturating_sub(3)).rev().find(|&day| {
        matches!(weekday_of(season_year, day), 0 | 2 | 3 | 4 | 6)
            && !reserved.contains(&day)
            && !world_blocks_domestic(season_year, day)
    })
}

/// Cup rounds before the final stay inside the cup window and finish before that final.
/// A reserved continental date beside a blocked world window would otherwise push a
/// second leg past the final.
fn keep_national_cup_rounds_before_finals(world: &mut WorldState) {
    let plans = plans(world);
    if plans.is_empty() {
        return;
    }
    let season_year = world.season_year;
    let limits = limits_by_continent(&plans);
    let limits_of = |nation: &str| {
        limits.iter().find(|(continent, _)| {
            definition_countries(continent)
                .iter()
                .any(|code| code.eq_ignore_ascii_case(nation))
        })
    };
    let pair_legs = leg_index(&world.fixtures);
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

    let cups: Vec<(CompetitionId, u32, HashSet<u32>, u32)> = world
        .competitions
        .iter()
        .filter(|comp| national_cup(comp))
        .filter_map(|comp| {
            let nation = comp.nation_id.and_then(|id| nation_code(world, id.index()))?;
            let (_, limits) = limits_of(nation)?;
            let continental_final = limits.final_near(natural_end(world, comp))?;
            let preferred =
                preferred_national_cup_final_day(season_year, continental_final, &limits.reserved)?;
            Some((
                comp.id,
                preferred,
                limits.reserved.clone(),
                natural_end(world, comp),
            ))
        })
        .collect();

    for (competition_id, preferred_final, reserved, cup_end) in cups {
        let Some(indexes) = by_competition.get(&competition_id) else {
            continue;
        };
        let last_round = indexes
            .iter()
            .map(|&index| world.fixtures[index].round)
            .max()
            .unwrap_or(0);
        let planned_last = world
            .competitions
            .iter()
            .find(|comp| comp.id == competition_id)
            .map(|comp| cup_round_count(comp.club_ids.len()))
            .unwrap_or(last_round);
        let final_round = last_round >= planned_last;
        let placed_final = indexes.iter().find_map(|&index| {
            let fixture = &world.fixtures[index];
            (final_round && fixture.round == last_round).then_some(fixture.day_index)
        });
        let final_day = placed_final.unwrap_or(preferred_final);
        let deadline = final_day.saturating_sub(3).min(cup_end);
        let mut ordered = indexes.clone();
        ordered.sort_by_key(|&index| {
            let fixture = &world.fixtures[index];
            (fixture.round, fixture_leg(&pair_legs, fixture), fixture.id.raw())
        });
        for index in ordered {
            if world.fixtures[index].played {
                continue;
            }
            let round = world.fixtures[index].round;
            if final_round && round == last_round {
                continue;
            }
            let day = world.fixtures[index].day_index;
            // Reserved dates in the middle of the season are moved nearby. Pulling
            // those rounds back from the final would pile the whole cup into May.
            if day <= deadline && day <= cup_end {
                continue;
            }
            let earliest = cup_round_earliest(
                &world.fixtures,
                indexes,
                &pair_legs,
                index,
            );
            if let Some(free) = free_cup_day_before(
                &world.fixtures,
                &by_club,
                index,
                earliest,
                deadline,
                &reserved,
                season_year,
            ) {
                world.fixtures[index].day_index = free;
            }
        }
    }
}

fn cup_round_earliest(
    fixtures: &[Fixture],
    indexes: &[usize],
    legs: &LegIndex,
    index: usize,
) -> u32 {
    let fixture = &fixtures[index];
    let leg = fixture_leg(legs, fixture);
    if leg == 2 {
        let first = indexes.iter().find_map(|&other| {
            let candidate = &fixtures[other];
            (candidate.round == fixture.round
                && candidate.home == fixture.away
                && candidate.away == fixture.home)
                .then_some(candidate.day_index)
        });
        return first.unwrap_or(0).saturating_add(3);
    }
    indexes
        .iter()
        .filter(|&&other| fixtures[other].round < fixture.round)
        .map(|&other| fixtures[other].day_index)
        .max()
        .unwrap_or(0)
        .saturating_add(3)
}

fn free_cup_day_before(
    fixtures: &[Fixture],
    by_club: &HashMap<ClubId, Vec<usize>>,
    index: usize,
    earliest: u32,
    latest: u32,
    reserved: &HashSet<u32>,
    season_year: u16,
) -> Option<u32> {
    if earliest > latest {
        return None;
    }
    let home = fixtures[index].home;
    let away = fixtures[index].away;
    let mut days: Vec<u32> = (earliest..=latest).collect();
    days.sort_by_key(|day| {
        let weekday = weekday_of(season_year, *day);
        let weekend = if weekday == 0 || weekday == 6 { 0 } else { 1 };
        (weekend, std::cmp::Reverse(*day))
    });
    days.into_iter().find(|&day| {
        !reserved.contains(&day)
            && !world_blocks_domestic(season_year, day)
            && !club_busy(fixtures, by_club, home, day, index)
            && !club_busy(fixtures, by_club, away, day, index)
    })
}

/// National cup finals, when the continental final is played near the natural end
/// of the cup: Sunday, one week after the continental final. When the world calendar
/// takes that Sunday, the final is played before the continental final instead.
/// `defined_ahead_only` places the finals of editions defined before the season change.
fn place_national_cup_finals(world: &mut WorldState, defined_ahead_only: bool) {
    let plans = plans(world);
    if plans.is_empty() {
        return;
    }
    let season_year = world.season_year;
    let limits = limits_by_continent(&plans);
    let limits_of = |nation: &str| {
        limits.iter().find(|(continent, _)| {
            definition_countries(continent)
                .iter()
                .any(|code| code.eq_ignore_ascii_case(nation))
        })
    };
    let pair_legs = leg_index(&world.fixtures);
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
    let mut world_blocked: HashMap<u32, bool> = HashMap::new();
    for index in 0..world.fixtures.len() {
        if world.fixtures[index].played {
            continue;
        }
        let fixture = world.fixtures[index].clone();
        let Some(comp) = world
            .competitions
            .iter()
            .find(|comp| comp.id == fixture.competition_id)
        else {
            continue;
        };
        if !national_cup(comp) {
            continue;
        }
        if defined_ahead_only
            && !crate::definition::is_defined_ahead(world, base_slug(slug_of(world, comp.id)))
        {
            continue;
        }
        let last_round = cup_round_count(comp.club_ids.len());
        if fixture.round < last_round {
            continue;
        }
        let Some(nation) = comp.nation_id.and_then(|id| nation_code(world, id.index())) else {
            continue;
        };
        let Some((_, limits)) = limits_of(nation) else {
            continue;
        };
        let Some(final_day) = limits.final_near(natural_end(world, comp)) else {
            continue;
        };
        let legs = comp.knockout_legs_for(fixture.round, 2);
        if legs > 1 && fixture_leg(&pair_legs, &fixture) == 1 {
            continue;
        }
        let mut blocked = |day: u32| {
            *world_blocked
                .entry(day)
                .or_insert_with(|| world_blocks_domestic(season_year, day))
        };
        let sunday = first_weekday_on_or_after(season_year, final_day + 7, 0);
        if !blocked(sunday) {
            world.fixtures[index].day_index = sunday;
            continue;
        }
        // Last free day from Tuesday to Thursday or on the weekend that leaves three days
        // before the continental final and two days around the other matches of the
        // finalists.
        let rested = |fixtures: &[Fixture], day: u32| {
            [fixture.home, fixture.away].iter().all(|club| {
                by_club.get(club).into_iter().flatten().all(|&other| {
                    other == index
                        || fixtures[other].competition_id == fixture.competition_id
                        || fixtures[other].day_index.abs_diff(day) > 2
                })
            })
        };
        let earliest = final_day.saturating_sub(28);
        let before = (earliest..=final_day.saturating_sub(3)).rev().find(|&day| {
            matches!(weekday_of(season_year, day), 0 | 2 | 3 | 4 | 6)
                && !limits.reserved.contains(&day)
                && !blocked(day)
                && rested(&world.fixtures, day)
        });
        let Some(day) = before else {
            continue;
        };
        world.fixtures[index].day_index = day;
        // The first leg of a final in two legs is played at least three days earlier.
        if legs > 1 {
            let first_leg = by_competition
                .get(&fixture.competition_id)
                .into_iter()
                .flatten()
                .copied()
                .find(|&other| {
                    let leg = &world.fixtures[other];
                    other != index
                        && !leg.played
                        && leg.round == fixture.round
                        && leg.home == fixture.away
                        && leg.away == fixture.home
                });
            if let Some(first_leg) = first_leg {
                if world.fixtures[first_leg].day_index + 3 > day {
                    let earlier = (earliest.saturating_sub(7)..=day.saturating_sub(3))
                        .rev()
                        .find(|&day| !limits.reserved.contains(&day) && !blocked(day));
                    if let Some(earlier) = earlier {
                        world.fixtures[first_leg].day_index = earlier;
                    }
                }
            }
        }
    }
}

/// Natural last day of a national competition, counted from the current season year.
/// An edition carried from an earlier season year, or defined before the season
/// change, ends in the year it was defined for.
fn natural_end(world: &WorldState, comp: &Competition) -> u32 {
    let season_year = world.season_year;
    let year = crate::carried::carried_season_year(world, comp.id)
        .filter(|year| *year < season_year)
        .unwrap_or_else(|| crate::definition::edition_calendar_year(world, comp));
    let (_, end) = crate::calendar::resolved_season_window(
        comp,
        &world.competitions,
        &world.competition_slugs,
        year,
    );
    (i64::from(end) + days_between_years(season_year, year)).max(0) as u32
}

/// Whether the world calendar forbids domestic fixtures on a day counted from
/// 1 January of `season_year`.
pub(crate) fn world_blocks_domestic(season_year: u16, day: u32) -> bool {
    let mut year = season_year;
    let mut day = i64::from(day);
    loop {
        let length = days_between_years(year, year.saturating_add(1));
        if day < length {
            break;
        }
        day -= length;
        year = year.saturating_add(1);
    }
    crate::calendar_stack::CalendarStack::embedded()
        .world_masks(year)
        .domestic_block
        .is_set(day as usize)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::campaign::{start_campaign, StartCampaignRequest};

    /// Days of a club window in `year`, on the weekdays the window allows.
    fn window_days(continent: ContinentId, id: &str, year: u16) -> Vec<u32> {
        let window = CalendarStack::embedded()
            .continent(continent)
            .and_then(|config| {
                config
                    .reserved_match_windows
                    .iter()
                    .find(|window| window.id == id)
            })
            .unwrap_or_else(|| panic!("{id} is missing"));
        let day = |date: crate::calendar_stack::MonthDay| {
            day_index_of(
                year,
                i32::from(year),
                u32::from(date.month),
                u32::from(date.day),
            )
        };
        (day(window.start)..=day(window.end))
            .filter(|&day| window.weekdays().contains(&weekday_of(year, day)))
            .collect()
    }

    fn date(year: u16, day: u32) -> String {
        crate::calendar::calendar_date(year, day)
    }

    #[test]
    fn two_legs_are_played_one_week_apart_at_the_end_of_the_window() {
        let days = window_days(ContinentId::Europe, "EU_KO_PO", 2027);
        let wednesday: Vec<String> = leg_days(2027, &days, 2, 3)
            .into_iter()
            .map(|day| date(2027, day))
            .collect();
        assert_eq!(wednesday, ["2027-02-17", "2027-02-24"]);
        let thursday: Vec<String> = leg_days(2027, &days, 2, 4)
            .into_iter()
            .map(|day| date(2027, day))
            .collect();
        assert_eq!(thursday, ["2027-02-18", "2027-02-25"]);

        // In 2033 the round of 16 window holds a single Wednesday: both legs are
        // played on Thursday, the weekday that keeps them one week apart.
        let days = window_days(ContinentId::Europe, "EU_KO_R16", 2033);
        let legs: Vec<String> = leg_days(2033, &days, 2, 3)
            .into_iter()
            .map(|day| date(2033, day))
            .collect();
        assert_eq!(legs, ["2033-03-03", "2033-03-10"]);
        let single: Vec<String> = leg_days(2033, &days, 1, 3)
            .into_iter()
            .map(|day| date(2033, day))
            .collect();
        assert_eq!(single, ["2033-03-09"]);

        // Without two days one week apart, the legs use the days nearest to that.
        let legs: Vec<String> = leg_days(2033, &days[..3], 2, 3)
            .into_iter()
            .map(|day| date(2033, day))
            .collect();
        assert_eq!(legs, ["2033-03-03", "2033-03-09"]);
        // A window that cannot keep the legs three days apart holds none of them.
        assert!(leg_days(2033, &days[1..], 2, 3).is_empty());
        assert!(leg_days(2033, &[], 2, 3).is_empty());
    }

    #[test]
    fn finals_of_lower_levels_are_played_before_the_main_final() {
        let europe = window_days(ContinentId::Europe, "EU_FINALS", 2027);
        let finals: Vec<String> = (1..=3)
            .map(|level| date(2027, final_day_in(2027, &europe, level).unwrap()))
            .collect();
        assert_eq!(finals, ["2027-05-29", "2027-05-26", "2027-05-19"]);

        // The African window holds two Saturdays, one for each level.
        let africa = window_days(ContinentId::Africa, "AF_FINALS", 2027);
        let finals: Vec<String> = (1..=2)
            .map(|level| date(2027, final_day_in(2027, &africa, level).unwrap()))
            .collect();
        assert_eq!(finals, ["2027-05-29", "2027-05-22"]);

        // The South American window holds one Saturday, shared by both finals.
        let south_america = window_days(ContinentId::SouthAmerica, "SA_FINALS", 2026);
        let finals: Vec<String> = (1..=2)
            .map(|level| date(2026, final_day_in(2026, &south_america, level).unwrap()))
            .collect();
        assert_eq!(finals, ["2026-11-28", "2026-11-28"]);
        assert_eq!(final_day_in(2026, &[], 1), None);
    }

    fn six_continent_world() -> WorldState {
        let nations = [
            "BRA", "ARG", "URU", "COL", "ENG", "ESP", "GER", "ITA", "FRA", "POR", "MEX", "CRC",
            "CAN", "JPN", "KOR", "KSA", "QAT", "IRN", "EGY", "MAR", "RSA", "NGA", "NZL", "FIJ",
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

    fn continental_parents(world: &WorldState) -> Vec<&Competition> {
        world
            .competitions
            .iter()
            .filter(|comp| {
                comp.parent_slug.is_empty() && is_continental(comp) && comp.format != "super_cup"
            })
            .collect()
    }

    fn play_weekday(world: &WorldState, parent: &Competition) -> u8 {
        if parent_slug_is_lower_europe(world, parent) {
            4
        } else {
            3
        }
    }

    /// Days on which the window `id` holds matches in the edition of `edition_year`,
    /// counted from 1 January of `edition_year`, with the first and last day of the window.
    fn edition_window(parent: &Competition, id: &str, edition_year: u16) -> (Vec<u32>, u32, u32) {
        let stack = CalendarStack::embedded();
        let config = continent_of(parent)
            .and_then(ContinentId::from_code)
            .and_then(|continent| stack.continent(continent))
            .unwrap();
        let window = config
            .reserved_match_windows
            .iter()
            .find(|window| window.id == id)
            .unwrap_or_else(|| panic!("{id} is missing"));
        let year = civil_year(edition_year, parent, u32::from(window.start.month)) as u16;
        let offset = day_index_of(edition_year, i32::from(year), 1, 1);
        let (first, last) = stack.club_window_span(config, window, year);
        let days = stack
            .club_window_days(config, window, year)
            .into_iter()
            .map(|day| offset + day as u32)
            .collect();
        (days, offset + first as u32, offset + last as u32)
    }

    #[test]
    fn applying_the_calendar_again_moves_no_fixture() {
        // A calendar that moved fixtures every day would never settle on a date.
        let mut world = six_continent_world();
        for _ in 0..3 {
            let before: Vec<u32> = world
                .fixtures
                .iter()
                .map(|fixture| fixture.day_index)
                .collect();
            apply_continental_calendar_now(&mut world);
            for (fixture, old) in world.fixtures.iter().zip(&before) {
                assert!(
                    fixture.played || fixture.day_index == *old,
                    "{} round {} moved from {} to {} on {}",
                    slug_of(&world, fixture.competition_id),
                    fixture.round,
                    date(world.season_year, *old),
                    date(world.season_year, fixture.day_index),
                    date(world.season_year, world.day_index)
                );
            }
            crate::day::advance_days(&mut world, 120);
        }
    }

    #[test]
    fn rounds_of_every_continent_stay_inside_their_windows() {
        let world = six_continent_world();
        let parents = continental_parents(&world);
        let continents: std::collections::BTreeSet<&str> = parents
            .iter()
            .filter_map(|parent| continent_of(parent))
            .collect();
        assert_eq!(
            continents.into_iter().collect::<Vec<_>>(),
            ["AF", "AS", "EU", "NA", "OC", "SA"]
        );
        for parent in parents {
            let slug = slug_of(&world, parent.id);
            let weekday = play_weekday(&world, parent);
            // Twenty editions cover every weekday of 1 January, leap years and every
            // year of the national-team tournaments.
            for year in 2026..2046_u16 {
                let edition = edition_days(&world, parent, weekday, year)
                    .unwrap_or_else(|| panic!("{slug} {year}: a window cannot hold its rounds"));
                let group_ids = group_window_ids(slug).unwrap();
                assert_eq!(edition.groups.len(), group_ids.len(), "{slug} {year}");
                let mut previous: Option<u32> = None;
                let mut last_window_end = 0;
                let mut check = |day: u32, id: &str, label: String, gap: u32| {
                    let (days, first, last) = edition_window(parent, id, year);
                    assert!(
                        (first..=last).contains(&day) && days.contains(&day),
                        "{slug} {label}: {} is not a matchday of {id}",
                        date(year, day)
                    );
                    // Rounds follow each other with rest between them.
                    assert!(
                        previous.map_or(true, |before| day >= before + gap),
                        "{slug} {label}: {} is too close to {}",
                        date(year, day),
                        date(year, previous.unwrap_or(0))
                    );
                    previous = Some(day);
                    last_window_end = last;
                };
                for (round, &day) in edition.groups.iter().enumerate() {
                    check(
                        day,
                        group_ids[round],
                        format!("group round {}", round + 1),
                        3,
                    );
                }
                for phase in &edition.phases {
                    let ids = knockout_window_ids(slug, phase.name).unwrap();
                    assert_eq!(
                        phase.rounds.len(),
                        ids.len(),
                        "{slug} {year} {}",
                        phase.name
                    );
                    for (round, days) in phase.rounds.iter().enumerate() {
                        for &day in days {
                            let label = format!("{} round {}", phase.name, round + 1);
                            check(day, ids[round], label, 3);
                        }
                    }
                }
                let final_day = edition.final_day().unwrap();
                assert_eq!(Some(final_day), previous, "{slug} {year}");
                if crate::continental::continental_level(slug) == 1 {
                    // The main final is on Saturday whenever its window holds one.
                    let later_saturday =
                        (final_day + 1..=last_window_end).any(|day| weekday_of(year, day) == 6);
                    assert!(
                        weekday_of(year, final_day) == 6 || !later_saturday,
                        "{slug} final on {}",
                        date(year, final_day)
                    );
                }
            }
        }
    }

    #[test]
    fn the_plan_of_the_season_uses_the_days_of_the_windows() {
        let world = six_continent_world();
        let year = world.season_year;
        for plan in plans(&world) {
            let parent = world
                .competitions
                .iter()
                .find(|competition| competition.id == plan.parent)
                .unwrap();
            let slug = slug_of(&world, plan.parent);
            let edition = edition_days(&world, parent, play_weekday(&world, parent), year).unwrap();
            assert!(plan.other_edition.is_none(), "{slug}");
            assert_eq!(plan.groups, edition.groups, "{slug}");
            assert_eq!(Some(plan.final_day), edition.final_day(), "{slug}");
            assert_eq!(plan.knockout.last(), Some(&plan.final_day), "{slug}");
            assert_eq!(plan.finals[1], Some(plan.final_day), "{slug}");
            // Competitions that cross the year still have the final of the edition before.
            assert_eq!(plan.finals[0].is_some(), crosses_year(parent), "{slug}");
            assert!(plan.finals[2] > plan.finals[1], "{slug}");
        }
    }

    fn group_dates(world: &WorldState, slug: &str, year: u16) -> Vec<String> {
        let parent = continental_parents(world)
            .into_iter()
            .find(|parent| slug_of(world, parent.id) == slug)
            .unwrap_or_else(|| panic!("{slug} is missing"));
        edition_days(world, parent, play_weekday(world, parent), year)
            .unwrap()
            .groups
            .into_iter()
            .map(|day| date(year, day))
            .collect()
    }

    #[test]
    fn group_and_league_phases_are_played_on_the_dates_of_their_windows() {
        let world = six_continent_world();
        assert_eq!(
            group_dates(&world, "sa_continental_cup", 2026),
            [
                "2026-04-08",
                "2026-04-15",
                "2026-04-22",
                "2026-04-29",
                "2026-05-13",
                "2026-05-27"
            ]
        );
        assert_eq!(
            group_dates(&world, "eu_continental_cup", 2026),
            [
                "2026-09-16",
                "2026-09-30",
                "2026-10-21",
                "2026-11-04",
                "2026-11-25",
                "2026-12-09",
                "2027-01-20",
                "2027-01-27"
            ]
        );
        // The second level plays on Thursday and the third level ends in December.
        assert_eq!(
            group_dates(&world, "eu_continental_trophy", 2026),
            [
                "2026-09-17",
                "2026-10-01",
                "2026-10-22",
                "2026-11-05",
                "2026-11-26",
                "2026-12-03"
            ]
        );
        // Oceania plays the whole tournament inside one block.
        assert_eq!(
            group_dates(&world, "oc_continental_cup", 2026),
            ["2026-04-15", "2026-04-29", "2026-05-06"]
        );
        let oceania = plans(&world)
            .into_iter()
            .find(|plan| plan.continent == "OC")
            .unwrap();
        let knockout: Vec<String> = oceania
            .knockout
            .iter()
            .map(|&day| date(2026, day))
            .collect();
        assert_eq!(knockout, ["2026-05-13", "2026-05-23"]);
    }

    #[test]
    fn a_national_team_tournament_moves_the_club_window_it_covers() {
        let world = six_continent_world();
        // Africa plays its tournament of nations in January and February of 2027, so
        // the last two group rounds of the edition of 2026 are played after it.
        let african = group_dates(&world, "af_continental_cup", 2026);
        assert_eq!(african[4..], ["2027-02-17", "2027-02-24"]);
        // Without the tournament the same rounds are played inside the written window.
        let african = group_dates(&world, "af_continental_cup", 2027);
        assert_eq!(african[4..], ["2028-01-26", "2028-02-09"]);
        // Asia plays its tournament in 2027 as well and not in 2028.
        let asian = group_dates(&world, "as_continental_cup", 2026);
        assert_eq!(asian[6..], ["2027-02-10", "2027-02-24"]);
        let asian = group_dates(&world, "as_continental_cup", 2027);
        assert_eq!(asian[6..], ["2028-02-02", "2028-02-16"]);
    }

    #[test]
    fn north_american_feeders_stay_inside_their_windows() {
        let nations = crate::continental_calendar::continent_countries("NA");
        let world = start_campaign(StartCampaignRequest {
            seed: 11,
            season_year: 2026,
            generate_nation_codes: nations.iter().map(|code| (*code).to_string()).collect(),
            playable_nation_slugs: vec!["MEX".into()],
            continental_codes: vec!["NA".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .expect("campaign");
        for slug in [
            "na_subreg_north_cup",
            "na_subreg_central_cup",
            "na_subreg_caribbean_cup",
            "na_subreg_caribbean_shield",
            "na_continental_cup",
        ] {
            let parent = continental_parents(&world)
                .into_iter()
                .find(|parent| slug_of(&world, parent.id) == slug)
                .unwrap_or_else(|| panic!("{slug} is missing"));
            let weekday = play_weekday(&world, parent);
            for year in 2026..2046_u16 {
                let edition = edition_days(&world, parent, weekday, year)
                    .unwrap_or_else(|| panic!("{slug} {year}: a window cannot hold its rounds"));
                let mut previous: Option<u32> = None;
                let group_ids = group_window_ids(slug).unwrap();
                assert_eq!(edition.groups.len(), group_ids.len(), "{slug} {year}");
                for (round, &day) in edition.groups.iter().enumerate() {
                    let (days, first, last) = edition_window(parent, group_ids[round], year);
                    assert!(
                        (first..=last).contains(&day) && days.contains(&day),
                        "{slug} group {}: {} is outside {}",
                        round + 1,
                        date(year, day),
                        group_ids[round]
                    );
                    assert!(
                        previous.map_or(true, |before| day >= before + 3),
                        "{slug} group {} is too close",
                        round + 1
                    );
                    previous = Some(day);
                }
                for phase in &edition.phases {
                    let ids = knockout_window_ids(slug, phase.name).unwrap();
                    for (round, days) in phase.rounds.iter().enumerate() {
                        for &day in days {
                            let (window_days, first, last) =
                                edition_window(parent, ids[round], year);
                            assert!(
                                (first..=last).contains(&day) && window_days.contains(&day),
                                "{slug} {} {} is outside {}",
                                phase.name,
                                date(year, day),
                                ids[round]
                            );
                            assert!(
                                previous.map_or(true, |before| day >= before + 3),
                                "{slug} {} on {} is too close to {}",
                                phase.name,
                                date(year, day),
                                date(year, previous.unwrap_or(0))
                            );
                            previous = Some(day);
                        }
                    }
                }
                assert_eq!(edition.final_day(), previous, "{slug} {year}");
            }
        }
    }
}
