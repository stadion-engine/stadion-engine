//! Calendar hierarchy, loaded strictly in the order World -> Continental -> National.
//!
//! * Layer 0 (`world_calendar.json`): international windows, the Intercontinental slot and the
//!   four-year tournaments. No lower layer may use these days.
//! * Layer 1 (`continental_calendars.json`): club windows, national-team tournaments
//!   and the rollover date of each continent.
//! * Layer 2 (`national_overrides.json`, `national_fallback_ranges.json`): rollover
//!   date, season window and blackout windows of each country.
//!
//! Countries are grouped by geographic continent (`SA`, `EU`, `NA`, `AS`, `AF`, `OC`),
//! the same grouping the continental competitions of the engine use.
//!
//! Three different events are kept apart:
//! * 01-01 is only the Gregorian tick. It allocates the masks of the new year.
//! * 07-01 is only the world football rollover.
//! * Each continent and each country has its own rollover date.

use serde::Deserialize;
use std::collections::HashMap;
use std::sync::OnceLock;

/// 384-bit annual calendar mask (0 = Jan 01 .. 364/365 = Dec 31).
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct YearMask(pub [u64; 6]);

impl YearMask {
    #[inline]
    pub fn set_day(&mut self, day_index: usize) {
        debug_assert!(day_index < 384);
        self.0[day_index / 64] |= 1u64 << (day_index % 64);
    }

    #[inline]
    pub fn is_set(&self, day_index: usize) -> bool {
        debug_assert!(day_index < 384);
        ((self.0[day_index / 64] >> (day_index % 64)) & 1) == 1
    }

    #[inline]
    pub fn union(self, other: Self) -> Self {
        Self([
            self.0[0] | other.0[0],
            self.0[1] | other.0[1],
            self.0[2] | other.0[2],
            self.0[3] | other.0[3],
            self.0[4] | other.0[4],
            self.0[5] | other.0[5],
        ])
    }

    #[inline]
    pub fn intersects(self, other: Self) -> bool {
        (self.0[0] & other.0[0])
            | (self.0[1] & other.0[1])
            | (self.0[2] & other.0[2])
            | (self.0[3] & other.0[3])
            | (self.0[4] & other.0[4])
            | (self.0[5] & other.0[5])
            != 0
    }

    /// Number of days set.
    pub fn count(&self) -> u32 {
        self.0.iter().map(|word| word.count_ones()).sum()
    }

    /// Set every day from `first` to `last`, both included.
    fn set_span(&mut self, first: usize, last: usize) {
        for day in first..=last.min(383) {
            self.set_day(day);
        }
    }
}

/// Deterministic FNV-1a 32-bit hash identical to `scripts/validate_calendar_stack.py`.
#[inline]
pub fn fnv1a_32(input: &str) -> u32 {
    let mut hash: u32 = 0x811C_9DC5;
    for &byte in input.as_bytes() {
        hash ^= byte as u32;
        hash = hash.wrapping_mul(0x0100_0193);
    }
    hash
}

/// Assigns a staggered rollover day index from `valid_candidate_days` respecting `max_per_day`.
pub fn assign_fallback_rollover(
    country_code: &str,
    valid_candidate_days: &[usize],
    day_loads: &mut [u16; 366],
    max_per_day: u16,
) -> Option<usize> {
    if valid_candidate_days.is_empty() {
        return None;
    }
    let n = valid_candidate_days.len();
    let start_idx = (fnv1a_32(country_code) as usize) % n;

    for offset in 0..n {
        let day = valid_candidate_days[(start_idx + offset) % n];
        if day_loads[day] < max_per_day {
            // Smooth local load within +0..+3 candidate slots.
            let mut best = day;
            for k in 1..4.min(n) {
                let alt = valid_candidate_days[(start_idx + offset + k) % n];
                if day_loads[alt] < day_loads[best] {
                    best = alt;
                }
            }
            day_loads[best] += 1;
            return Some(best);
        }
    }
    None
}

/// Year without 29 February, used to count rollover loads by month and day.
const REFERENCE_YEAR: u16 = 2027;

pub fn is_leap(year: u16) -> bool {
    year % 4 == 0 && (year % 100 != 0 || year % 400 == 0)
}

pub fn days_in_year(year: u16) -> u32 {
    if is_leap(year) {
        366
    } else {
        365
    }
}

fn days_in_month(year: u16, month: u8) -> u8 {
    match month {
        1 | 3 | 5 | 7 | 8 | 10 | 12 => 31,
        4 | 6 | 9 | 11 => 30,
        2 if is_leap(year) => 29,
        _ => 28,
    }
}

/// A month and a day, written `MM-DD` in the calendar files.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, PartialOrd, Ord, Deserialize)]
#[serde(try_from = "String")]
pub struct MonthDay {
    pub month: u8,
    pub day: u8,
}

impl MonthDay {
    pub const fn new(month: u8, day: u8) -> Self {
        Self { month, day }
    }

    /// Day index in `year`, counted from 0 on 1 January.
    pub fn day_of_year(self, year: u16) -> usize {
        let mut index = 0_usize;
        for month in 1..self.month {
            index += usize::from(days_in_month(year, month));
        }
        index + usize::from(self.day.min(days_in_month(year, self.month))) - 1
    }

    pub fn from_day_of_year(year: u16, day_index: usize) -> Self {
        let mut left = day_index;
        for month in 1..=12_u8 {
            let length = usize::from(days_in_month(year, month));
            if left < length {
                return Self::new(month, left as u8 + 1);
            }
            left -= length;
        }
        Self::new(12, 31)
    }
}

impl TryFrom<String> for MonthDay {
    type Error = String;

    fn try_from(text: String) -> Result<Self, Self::Error> {
        let invalid = || format!("invalid MM-DD date: {text}");
        let (month, day) = text.split_once('-').ok_or_else(invalid)?;
        let month: u8 = month.parse().map_err(|_| invalid())?;
        let day: u8 = day.parse().map_err(|_| invalid())?;
        if text.len() != 5 || !(1..=12).contains(&month) || day == 0 || day > 31 {
            return Err(invalid());
        }
        Ok(Self { month, day })
    }
}

impl std::fmt::Display for MonthDay {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "{:02}-{:02}", self.month, self.day)
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
pub struct DateWindow {
    pub start: MonthDay,
    pub end: MonthDay,
}

impl DateWindow {
    /// Day indexes of the window inside `year`. A window that ends before it starts
    /// crosses the year and covers both ends of the same year.
    fn spans(&self, year: u16) -> Vec<(usize, usize)> {
        let first = self.start.day_of_year(year);
        let last = self.end.day_of_year(year);
        if first <= last {
            vec![(first, last)]
        } else {
            vec![(0, last), (first, days_in_year(year) as usize - 1)]
        }
    }

    fn mask(&self, year: u16) -> YearMask {
        let mut mask = YearMask::default();
        for (first, last) in self.spans(year) {
            mask.set_span(first, last);
        }
        mask
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Deserialize)]
pub enum ContinentId {
    #[serde(rename = "EU")]
    Europe,
    #[serde(rename = "SA")]
    SouthAmerica,
    #[serde(rename = "AS")]
    Asia,
    #[serde(rename = "AF")]
    Africa,
    #[serde(rename = "NA")]
    NorthAmerica,
    #[serde(rename = "OC")]
    Oceania,
}

impl ContinentId {
    pub const ALL: [Self; 6] = [
        Self::Europe,
        Self::SouthAmerica,
        Self::Asia,
        Self::Africa,
        Self::NorthAmerica,
        Self::Oceania,
    ];

    fn index(self) -> usize {
        Self::ALL.iter().position(|item| *item == self).unwrap_or(0)
    }

    /// Continent code used by the continental competitions of the engine.
    pub fn code(self) -> &'static str {
        match self {
            Self::Europe => "EU",
            Self::SouthAmerica => "SA",
            Self::Asia => "AS",
            Self::Africa => "AF",
            Self::NorthAmerica => "NA",
            Self::Oceania => "OC",
        }
    }

    pub fn from_code(code: &str) -> Option<Self> {
        Self::ALL
            .into_iter()
            .find(|item| item.code().eq_ignore_ascii_case(code))
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum SeasonCycleType {
    CrossYear,
    CalendarYear,
    AperturaClausuraCross,
    AperturaClausuraCivil,
    SouthernHemisphere,
}

impl SeasonCycleType {
    /// Whether the season starts in one year and ends in the next.
    pub fn crosses_year(self) -> bool {
        !matches!(self, Self::CalendarYear | Self::AperturaClausuraCivil)
    }
}

// ---------------------------------------------------------------------------
// Layer 0 — world
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldReservedWindow {
    pub id: String,
    pub priority: u8,
    pub start: MonthDay,
    pub end: MonthDay,
    pub scope: String,
    #[serde(default)]
    pub release_buffer_days: u16,
    #[serde(default)]
    pub recovery_buffer_days: u16,
    #[serde(default)]
    pub block_domestic_top_divisions: bool,
    pub block_continental_clubs: bool,
    #[serde(default)]
    pub year_mod4: Option<u16>,
}

impl WorldReservedWindow {
    fn plays_in(&self, year: u16) -> bool {
        self.year_mod4.map_or(true, |rest| year % 4 == rest)
    }

    /// No domestic fixture may be played inside a global hard block.
    fn blocks_domestic(&self) -> bool {
        self.block_domestic_top_divisions || self.scope.starts_with("global_hard_block")
    }

    /// The window in `year`. A global hard block is widened by its release and
    /// recovery buffers; the buffers of other windows only concern the participants.
    fn mask(&self, year: u16) -> YearMask {
        let first = self.start.day_of_year(year);
        let last = self.end.day_of_year(year);
        let (release, recovery) = if self.scope.starts_with("global_hard_block") {
            (
                usize::from(self.release_buffer_days),
                usize::from(self.recovery_buffer_days),
            )
        } else {
            (0, 0)
        };
        let mut mask = YearMask::default();
        mask.set_span(
            first.saturating_sub(release),
            (last + recovery).min(days_in_year(year) as usize - 1),
        );
        mask
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct DatedEvent {
    pub date: MonthDay,
    #[serde(default)]
    pub deferred_rollover_for_active_world_squads: bool,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CalendarBase {
    pub global_calendar_year_tick: DatedEvent,
    pub world_football_season_rollover: DatedEvent,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldReservedDates {
    pub recurring_annual: Vec<WorldReservedWindow>,
    pub quadrennial: Vec<WorldReservedWindow>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NationalRolloverConstraints {
    pub max_countries_per_rollover_day: u16,
    pub forbidden_national_rollover_dates: Vec<MonthDay>,
    pub avoid_world_intl_windows_for_rollover: bool,
    pub min_pre_season_days: u16,
    pub min_off_season_days: u16,
    pub default_total_countries_target: u16,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct WorldCalendarConfig {
    pub calendar_base: CalendarBase,
    pub reserved_dates: WorldReservedDates,
    pub national_rollover_constraints: NationalRolloverConstraints,
}

// ---------------------------------------------------------------------------
// Layer 1 — continental
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContinentalReservedWindow {
    pub id: String,
    pub start: MonthDay,
    pub end: MonthDay,
    pub slot_type: String,
}

impl ContinentalReservedWindow {
    fn window(&self) -> DateWindow {
        DateWindow {
            start: self.start,
            end: self.end,
        }
    }

    /// Weekdays (0 = Sunday) on which the window holds matches.
    pub(crate) fn weekdays(&self) -> &'static [u8] {
        match self.slot_type.as_str() {
            "midweek_tue_thu" => &[2, 3, 4],
            "weekend_final" => &[6, 0],
            "midweek_or_sat_final" | "single_final" => &[2, 3, 4, 6],
            _ => &[0, 1, 2, 3, 4, 5, 6],
        }
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NationalTeamTournament {
    pub id: String,
    pub start: MonthDay,
    pub end: MonthDay,
    #[serde(default)]
    pub year_mod4: Option<u16>,
    #[serde(default)]
    pub year_mod2: Option<u16>,
}

impl NationalTeamTournament {
    pub fn plays_in(&self, year: u16) -> bool {
        self.year_mod4.is_some_and(|rest| year % 4 == rest)
            || self.year_mod2.is_some_and(|rest| year % 2 == rest)
    }
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ContinentCalendarConfig {
    pub id: ContinentId,
    pub default_cycle_type: SeasonCycleType,
    pub continental_rollover_date: MonthDay,
    pub continental_base_window: DateWindow,
    pub reserved_match_windows: Vec<ContinentalReservedWindow>,
    #[serde(default)]
    pub national_team_tournament: Option<NationalTeamTournament>,
    #[serde(default)]
    pub winter_break_window: Option<DateWindow>,
    pub allow_domestic_on_continental_midweek_for_non_participants: bool,
}

#[derive(Clone, Debug, Deserialize)]
pub struct ContinentalCalendars {
    pub continents: Vec<ContinentCalendarConfig>,
}

// ---------------------------------------------------------------------------
// Layer 2 — national
// ---------------------------------------------------------------------------

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NationalOverrideConfig {
    pub country_code: String,
    pub continent: ContinentId,
    pub cycle_type: SeasonCycleType,
    pub rollover_date: MonthDay,
    pub season_window: DateWindow,
    pub blackout_windows: Vec<DateWindow>,
}

#[derive(Clone, Debug, Deserialize)]
pub struct NationalOverrides {
    pub countries: Vec<NationalOverrideConfig>,
}

#[derive(Clone, Copy, Debug, Deserialize)]
pub struct DayRange {
    pub min: u16,
    pub max: u16,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NationalFallbackProfile {
    pub id: String,
    pub continent: ContinentId,
    pub expected_countries: u16,
    pub examples: Vec<String>,
    pub cycle_type: SeasonCycleType,
    pub rollover_range: DateWindow,
    pub season_start_offset_days: DayRange,
    pub season_end_range: DateWindow,
    pub default_blackout_windows: Vec<DateWindow>,
}

#[derive(Clone, Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct NationalFallbackRanges {
    pub max_countries_per_rollover_day: u16,
    pub profiles: Vec<NationalFallbackProfile>,
}

/// Where the calendar of a country came from.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum NationalSource {
    Override,
    Fallback(String),
}

/// A country of the engine before its calendar is resolved.
#[derive(Clone, Debug)]
pub struct NationInput {
    /// Code used by the engine catalog.
    pub code: String,
    /// Continent of the country in the engine, when the engine lists it.
    pub continent: Option<ContinentId>,
    /// Whether the top division of the catalog crosses the year.
    pub crosses_year: bool,
}

/// Resolved calendar of one country.
#[derive(Clone, Debug)]
pub struct NationalCalendar {
    pub code: String,
    pub source: NationalSource,
    /// Continent of the country. Its club windows apply to the clubs of the country.
    pub continent: ContinentId,
    pub cycle_type: SeasonCycleType,
    pub rollover: MonthDay,
    pub season_window: DateWindow,
    pub blackout_windows: Vec<DateWindow>,
}

#[derive(Debug, thiserror::Error, PartialEq, Eq)]
pub enum CalendarError {
    #[error("calendar file {0}: {1}")]
    Parse(&'static str, String),
    #[error("layer 0 x layer 1: {continent:?}.{window} uses world days in {year}")]
    WorldOverlap {
        continent: ContinentId,
        window: String,
        year: u16,
    },
    #[error("continental rollover {0} is not allowed: {1}")]
    ContinentalRollover(MonthDay, String),
    #[error("country {0}: {1}")]
    National(String, String),
}

/// Events of the calendar, in the order in which they run on a day.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum CalendarEvent {
    /// 01-01. Only the Gregorian year changes and the masks of a new year are built.
    GregorianYearTick,
    /// 07-01. Only the world season changes: rankings and four-year cycles.
    WorldSeasonRollover,
    /// The continental season of one continent changes.
    ContinentalRollover(ContinentId),
    /// The season of one country changes. The code is the engine code.
    NationalRollover(String),
}

/// Codes written differently in the calendar files and in the engine catalog.
const CODE_ALIASES: &[(&str, &str)] = &[
    ("URY", "URU"),
    ("CHL", "CHI"),
    ("PRY", "PAR"),
    ("DEU", "GER"),
    ("PRT", "POR"),
    ("NLD", "NED"),
    ("DNK", "DEN"),
    ("CHE", "SUI"),
    ("GRC", "GRE"),
    ("CRI", "CRC"),
    ("HND", "HON"),
    ("GTM", "GUA"),
    ("SAU", "KSA"),
    ("ARE", "UAE"),
    ("DZA", "ALG"),
    ("ZAF", "RSA"),
    ("AGO", "ANG"),
    ("BGR", "BUL"),
    ("HRV", "CRO"),
    ("NIC", "NCA"),
    ("HTI", "HAI"),
    ("TTO", "TRI"),
    ("GRD", "GRN"),
    ("KWT", "KUW"),
    ("OMN", "OMA"),
    ("MYS", "MAS"),
    ("VNM", "VIE"),
    ("PHL", "PHI"),
    ("KHM", "CAM"),
    ("BGD", "BAN"),
    ("LKA", "SRI"),
    ("NPL", "NEP"),
    ("MMR", "MYA"),
    ("SDN", "SUD"),
    ("MRT", "MTN"),
    ("GIN", "GUI"),
    ("TGO", "TOG"),
    ("COG", "CGO"),
    ("TZA", "TAN"),
    ("ZMB", "ZAM"),
    ("ZWE", "ZIM"),
    ("BWA", "BOT"),
    ("MDG", "MAD"),
    ("MUS", "MRI"),
    ("SLB", "SOL"),
    ("VUT", "VAN"),
];

/// Countries of the catalog that no calendar file and no continental list names.
const EXTRA_CONTINENTS: &[(&str, ContinentId)] = &[
    ("ATG", ContinentId::NorthAmerica),
    ("SKN", ContinentId::NorthAmerica),
    ("VIN", ContinentId::NorthAmerica),
    ("CUW", ContinentId::NorthAmerica),
    ("PUR", ContinentId::NorthAmerica),
    ("BER", ContinentId::NorthAmerica),
    ("CAY", ContinentId::NorthAmerica),
    ("ARU", ContinentId::NorthAmerica),
    ("AIA", ContinentId::NorthAmerica),
    ("MSR", ContinentId::NorthAmerica),
    ("TCA", ContinentId::NorthAmerica),
    ("CAF", ContinentId::Africa),
    ("EQG", ContinentId::Africa),
    ("STP", ContinentId::Africa),
    ("FSM", ContinentId::Oceania),
    ("MHL", ContinentId::Oceania),
    ("NRU", ContinentId::Oceania),
    ("PLW", ContinentId::Oceania),
    ("TUV", ContinentId::Oceania),
    ("NCL", ContinentId::Oceania),
    ("TAH", ContinentId::Oceania),
];

/// Engine code of a country code written in the calendar files.
pub fn engine_code(calendar_code: &str) -> &str {
    CODE_ALIASES
        .iter()
        .find(|(from, _)| *from == calendar_code)
        .map(|(_, to)| *to)
        .unwrap_or(calendar_code)
}

/// The four calendar files, parsed and checked.
#[derive(Clone, Debug)]
pub struct CalendarStack {
    pub world: WorldCalendarConfig,
    pub continental: ContinentalCalendars,
    pub overrides: NationalOverrides,
    pub fallbacks: NationalFallbackRanges,
}

/// Masks of the world layer for one year.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct WorldYearMasks {
    /// Days that no continental club window may use.
    pub club_block: YearMask,
    /// Days on which no domestic fixture is played.
    pub domestic_block: YearMask,
}

/// Masks of one continent for one year.
#[derive(Clone, Copy, Debug, Default, PartialEq, Eq)]
pub struct ContinentYearMasks {
    /// Every day of the club windows.
    pub club_windows: YearMask,
    /// Days of the club windows on which matches are played.
    pub club_matchdays: YearMask,
    /// Days of the national-team tournament, when it is played in the year.
    pub national_team_tournament: YearMask,
}

/// All masks of one year.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct YearMasks {
    pub year: u16,
    pub world: WorldYearMasks,
    continents: [ContinentYearMasks; 6],
}

impl YearMasks {
    pub fn continent(&self, id: ContinentId) -> &ContinentYearMasks {
        &self.continents[id.index()]
    }
}

fn weekday_of(year: u16, day_index: usize) -> u8 {
    crate::calendar::weekday_of(year, day_index as u32)
}

/// First and last day of the national-team tournament of a continent in `year`,
/// when the tournament is played in that year.
fn tournament_span(config: &ContinentCalendarConfig, year: u16) -> Option<(usize, usize)> {
    let tournament = config.national_team_tournament.as_ref()?;
    tournament.plays_in(year).then(|| {
        (
            tournament.start.day_of_year(year),
            tournament.end.day_of_year(year),
        )
    })
}

impl CalendarStack {
    /// Parse the four files. World is read first, then continental, then national.
    pub fn from_json(
        world: &str,
        continental: &str,
        overrides: &str,
        fallbacks: &str,
    ) -> Result<Self, CalendarError> {
        fn parse<T: serde::de::DeserializeOwned>(
            name: &'static str,
            text: &str,
        ) -> Result<T, CalendarError> {
            serde_json::from_str(text)
                .map_err(|error| CalendarError::Parse(name, error.to_string()))
        }
        let stack = Self {
            world: parse("world_calendar.json", world)?,
            continental: parse("continental_calendars.json", continental)?,
            overrides: parse("national_overrides.json", overrides)?,
            fallbacks: parse("national_fallback_ranges.json", fallbacks)?,
        };
        stack.check_continental_rollovers()?;
        Ok(stack)
    }

    /// The calendar files shipped with the engine.
    pub fn embedded() -> &'static Self {
        static STACK: OnceLock<CalendarStack> = OnceLock::new();
        STACK.get_or_init(|| {
            Self::from_json(
                include_str!("../../../data/world_calendar.json"),
                include_str!("../../../data/continental_calendars.json"),
                include_str!("../../../data/national_overrides.json"),
                include_str!("../../../data/national_fallback_ranges.json"),
            )
            .expect("calendar files")
        })
    }

    pub fn gregorian_tick(&self) -> MonthDay {
        self.world.calendar_base.global_calendar_year_tick.date
    }

    pub fn world_rollover(&self) -> MonthDay {
        self.world.calendar_base.world_football_season_rollover.date
    }

    pub fn continent(&self, id: ContinentId) -> Option<&ContinentCalendarConfig> {
        self.continental
            .continents
            .iter()
            .find(|item| item.id == id)
    }

    /// Dates on which no country may roll over: the tick, the world rollover and
    /// the rollover of each continent.
    pub fn forbidden_national_rollovers(&self) -> Vec<MonthDay> {
        let mut dates = self
            .world
            .national_rollover_constraints
            .forbidden_national_rollover_dates
            .clone();
        for date in [self.gregorian_tick(), self.world_rollover()] {
            if !dates.contains(&date) {
                dates.push(date);
            }
        }
        for continent in &self.continental.continents {
            if !dates.contains(&continent.continental_rollover_date) {
                dates.push(continent.continental_rollover_date);
            }
        }
        dates
    }

    fn check_continental_rollovers(&self) -> Result<(), CalendarError> {
        let world = [self.gregorian_tick(), self.world_rollover()];
        let mut seen: Vec<MonthDay> = Vec::new();
        for continent in &self.continental.continents {
            let date = continent.continental_rollover_date;
            if world.contains(&date) {
                return Err(CalendarError::ContinentalRollover(
                    date,
                    format!("{:?} uses a world date", continent.id),
                ));
            }
            if seen.contains(&date) {
                return Err(CalendarError::ContinentalRollover(
                    date,
                    format!("{:?} shares the date with another continent", continent.id),
                ));
            }
            seen.push(date);
        }
        Ok(())
    }

    /// Layer 0 masks of `year`.
    pub fn world_masks(&self, year: u16) -> WorldYearMasks {
        let mut masks = WorldYearMasks::default();
        let dates = &self.world.reserved_dates;
        for window in dates.recurring_annual.iter().chain(&dates.quadrennial) {
            if !window.plays_in(year) {
                continue;
            }
            let mask = window.mask(year);
            if window.block_continental_clubs {
                masks.club_block = masks.club_block.union(mask);
            }
            if window.blocks_domestic() {
                masks.domestic_block = masks.domestic_block.union(mask);
            }
        }
        masks
    }

    /// Days of the international windows without buffers, in the reference year.
    fn international_core_days(&self) -> YearMask {
        let mut mask = YearMask::default();
        for window in &self.world.reserved_dates.recurring_annual {
            if window.id.starts_with("WORLD_INTL_") {
                let first = window.start.day_of_year(REFERENCE_YEAR);
                let last = window.end.day_of_year(REFERENCE_YEAR);
                mask.set_span(first, last);
            }
        }
        mask
    }

    /// First and last day of a club window in `year`.
    ///
    /// In a year with the national-team tournament of the continent, a window that
    /// loses days to the tournament is extended by the days it lost. The extension
    /// stops on the day before the next club window of the continent or the next world date.
    pub fn club_window_span(
        &self,
        config: &ContinentCalendarConfig,
        window: &ContinentalReservedWindow,
        year: u16,
    ) -> (usize, usize) {
        let first = window.start.day_of_year(year);
        let last = window.end.day_of_year(year).max(first);
        let Some((from, to)) = tournament_span(config, year) else {
            return (first, last);
        };
        let lost = (first..=last)
            .filter(|day| (from..=to).contains(day))
            .count();
        if lost == 0 {
            return (first, last);
        }
        let next_window = config
            .reserved_match_windows
            .iter()
            .map(|other| other.start.day_of_year(year))
            .filter(|&start| start > last)
            .min();
        let limit = next_window.map_or(days_in_year(year) as usize - 1, |start| start - 1);
        // The extension also stops before the next world date.
        let world = self.world_masks(year);
        let mut end = last;
        while end < (last + lost).min(limit) && !world.club_block.is_set(end + 1) {
            end += 1;
        }
        (first, end)
    }

    /// Days of `year` on which a club window holds matches: the weekdays of its slot
    /// type, outside the world dates and the national-team tournament of the continent.
    pub fn club_window_days(
        &self,
        config: &ContinentCalendarConfig,
        window: &ContinentalReservedWindow,
        year: u16,
    ) -> Vec<usize> {
        let (first, last) = self.club_window_span(config, window, year);
        let world = self.world_masks(year);
        let tournament = tournament_span(config, year);
        let weekdays = window.weekdays();
        (first..=last)
            .filter(|&day| {
                // A four-year tournament silences the club days it covers.
                !world.club_block.is_set(day)
                    && !tournament.is_some_and(|(from, to)| (from..=to).contains(&day))
                    && weekdays.contains(&weekday_of(year, day))
            })
            .collect()
    }

    /// Masks of `year` for every layer above the countries. A club window that
    /// uses a recurring world day is an error: the world layer always wins.
    pub fn year_masks(&self, year: u16) -> Result<YearMasks, CalendarError> {
        let world = self.world_masks(year);
        let mut recurring = YearMask::default();
        for window in &self.world.reserved_dates.recurring_annual {
            recurring = recurring.union(window.mask(year));
        }
        let mut continents = [ContinentYearMasks::default(); 6];
        for config in &self.continental.continents {
            let masks = &mut continents[config.id.index()];
            for window in &config.reserved_match_windows {
                if window.window().mask(year).intersects(recurring) {
                    return Err(CalendarError::WorldOverlap {
                        continent: config.id,
                        window: window.id.clone(),
                        year,
                    });
                }
                // The window of the year, moved past the national-team tournament.
                let (first, last) = self.club_window_span(config, window, year);
                masks.club_windows.set_span(first, last);
                for day in self.club_window_days(config, window, year) {
                    masks.club_matchdays.set_day(day);
                }
            }
            if let Some(tournament) = &config.national_team_tournament {
                if tournament.plays_in(year) {
                    masks.national_team_tournament = DateWindow {
                        start: tournament.start,
                        end: tournament.end,
                    }
                    .mask(year);
                }
            }
        }
        Ok(YearMasks {
            year,
            world,
            continents,
        })
    }

    fn fallback_profile(
        &self,
        nation: &NationInput,
        assigned: &HashMap<String, u16>,
    ) -> Option<&NationalFallbackProfile> {
        let profiles = &self.fallbacks.profiles;
        if let Some(profile) = profiles.iter().find(|profile| {
            profile
                .examples
                .iter()
                .any(|example| engine_code(example) == nation.code)
        }) {
            return Some(profile);
        }
        let continent = nation.continent.or_else(|| {
            EXTRA_CONTINENTS
                .iter()
                .find(|(code, _)| *code == nation.code)
                .map(|(_, id)| *id)
        })?;
        let room = |profile: &NationalFallbackProfile| {
            i32::from(profile.expected_countries)
                - i32::from(assigned.get(&profile.id).copied().unwrap_or(0))
        };
        let mut candidates: Vec<&NationalFallbackProfile> = profiles
            .iter()
            .filter(|profile| profile.continent == continent)
            .collect();
        if candidates
            .iter()
            .any(|profile| profile.cycle_type.crosses_year() == nation.crosses_year)
        {
            candidates.retain(|profile| profile.cycle_type.crosses_year() == nation.crosses_year);
        }
        // The profile with most room left; the first in the file wins a tie.
        candidates
            .into_iter()
            .rev()
            .max_by_key(|profile| room(profile))
    }

    /// Resolve the calendar of every country. Countries of `national_overrides.json`
    /// are resolved first. The others take a fallback profile and a rollover day
    /// chosen with `fnv1a_32`, with at most `maxCountriesPerRolloverDay` per day.
    pub fn resolve_nations(
        &self,
        nations: &[NationInput],
    ) -> Result<Vec<NationalCalendar>, CalendarError> {
        let constraints = &self.world.national_rollover_constraints;
        let cap = constraints
            .max_countries_per_rollover_day
            .min(self.fallbacks.max_countries_per_rollover_day);
        let forbidden = self.forbidden_national_rollovers();
        let international = self.international_core_days();
        let mut day_loads = [0_u16; 366];
        let mut resolved: HashMap<String, NationalCalendar> = HashMap::new();

        for config in &self.overrides.countries {
            let code = engine_code(&config.country_code);
            let Some(nation) = nations.iter().find(|nation| nation.code == code) else {
                continue;
            };
            let fail = |reason: String| CalendarError::National(code.to_string(), reason);
            if resolved.contains_key(code) {
                return Err(fail("listed twice in the overrides".into()));
            }
            let rollover = config.rollover_date;
            let day = rollover.day_of_year(REFERENCE_YEAR);
            if forbidden.contains(&rollover) {
                return Err(fail(format!(
                    "rollover {rollover} is a reserved rollover date"
                )));
            }
            if constraints.avoid_world_intl_windows_for_rollover && international.is_set(day) {
                return Err(fail(format!(
                    "rollover {rollover} is inside an international window"
                )));
            }
            if day_loads[day] >= cap {
                return Err(fail(format!("rollover {rollover} is over the daily limit")));
            }
            day_loads[day] += 1;
            resolved.insert(
                code.to_string(),
                NationalCalendar {
                    code: code.to_string(),
                    source: NationalSource::Override,
                    continent: nation.continent.unwrap_or(config.continent),
                    cycle_type: config.cycle_type,
                    rollover,
                    season_window: config.season_window,
                    blackout_windows: config.blackout_windows.clone(),
                },
            );
        }

        let mut pending: Vec<&NationInput> = nations
            .iter()
            .filter(|nation| !resolved.contains_key(&nation.code))
            .collect();
        pending.sort_by(|left, right| left.code.cmp(&right.code));
        let mut assigned: HashMap<String, u16> = HashMap::new();
        for nation in pending {
            let fail = |reason: String| CalendarError::National(nation.code.clone(), reason);
            let profile = self
                .fallback_profile(nation, &assigned)
                .ok_or_else(|| fail("no fallback profile".into()))?;
            *assigned.entry(profile.id.clone()).or_default() += 1;
            let valid: Vec<usize> = profile
                .rollover_range
                .spans(REFERENCE_YEAR)
                .into_iter()
                .flat_map(|(first, last)| first..=last)
                .filter(|&day| {
                    !forbidden.contains(&MonthDay::from_day_of_year(REFERENCE_YEAR, day))
                        && !(constraints.avoid_world_intl_windows_for_rollover
                            && international.is_set(day))
                })
                .collect();
            let day = assign_fallback_rollover(&nation.code, &valid, &mut day_loads, cap)
                .ok_or_else(|| fail(format!("profile {} has no free rollover day", profile.id)))?;

            let offsets = profile.season_start_offset_days;
            let low = offsets.min.max(constraints.min_pre_season_days);
            let high = offsets.max.max(low);
            let offset = low + (fnv1a_32(&nation.code) % u32::from(high - low + 1)) as u16;
            let start = (day + usize::from(offset)) % 365;

            let ends: Vec<usize> = profile
                .season_end_range
                .spans(REFERENCE_YEAR)
                .into_iter()
                .flat_map(|(first, last)| first..=last)
                .collect();
            let off_season = |end: usize| (day + 365 - end) % 365;
            let pick = (fnv1a_32(&format!("{}:end", nation.code)) as usize) % ends.len().max(1);
            let end = ends
                .iter()
                .cycle()
                .skip(pick)
                .take(ends.len())
                .copied()
                .find(|&end| off_season(end) >= usize::from(constraints.min_off_season_days))
                .ok_or_else(|| fail(format!("profile {} leaves no off-season", profile.id)))?;

            resolved.insert(
                nation.code.clone(),
                NationalCalendar {
                    code: nation.code.clone(),
                    source: NationalSource::Fallback(profile.id.clone()),
                    continent: nation.continent.unwrap_or(profile.continent),
                    cycle_type: profile.cycle_type,
                    rollover: MonthDay::from_day_of_year(REFERENCE_YEAR, day),
                    season_window: DateWindow {
                        start: MonthDay::from_day_of_year(REFERENCE_YEAR, start),
                        end: MonthDay::from_day_of_year(REFERENCE_YEAR, end),
                    },
                    blackout_windows: profile.default_blackout_windows.clone(),
                },
            );
        }

        Ok(nations
            .iter()
            .filter_map(|nation| resolved.get(&nation.code).cloned())
            .collect())
    }

    /// Events of one date, in the order World -> Continental -> National.
    pub fn events_on(&self, date: MonthDay, nations: &[NationalCalendar]) -> Vec<CalendarEvent> {
        let mut events = Vec::new();
        if date == self.gregorian_tick() {
            events.push(CalendarEvent::GregorianYearTick);
        }
        if date == self.world_rollover() {
            events.push(CalendarEvent::WorldSeasonRollover);
        }
        for continent in &self.continental.continents {
            if continent.continental_rollover_date == date {
                events.push(CalendarEvent::ContinentalRollover(continent.id));
            }
        }
        for nation in nations {
            if nation.rollover == date {
                events.push(CalendarEvent::NationalRollover(nation.code.clone()));
            }
        }
        events
    }
}

/// Masks of the current year and of the next year, both kept in memory so a
/// season that crosses the year reads one continuous calendar.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ActiveCalendar {
    pub curr: YearMasks,
    pub next: YearMasks,
}

impl ActiveCalendar {
    pub fn new(stack: &CalendarStack, year: u16) -> Result<Self, CalendarError> {
        Ok(Self {
            curr: stack.year_masks(year)?,
            next: stack.year_masks(year.saturating_add(1))?,
        })
    }

    /// The Gregorian tick: the next year becomes the current year and the masks of
    /// a new year are built. Nothing else changes.
    pub fn gregorian_tick(&mut self, stack: &CalendarStack) -> Result<(), CalendarError> {
        let following = stack.year_masks(self.next.year.saturating_add(1))?;
        self.curr = std::mem::replace(&mut self.next, following);
        Ok(())
    }

    /// Masks and day of year for a day counted from 1 January of the current year.
    fn locate(&self, day_index: u32) -> Option<(&YearMasks, usize)> {
        let first = days_in_year(self.curr.year);
        if day_index < first {
            return Some((&self.curr, day_index as usize));
        }
        let rest = day_index - first;
        (rest < days_in_year(self.next.year)).then_some((&self.next, rest as usize))
    }

    /// Whether the world layer forbids domestic fixtures on the day.
    pub fn world_blocks_domestic(&self, day_index: u32) -> bool {
        self.locate(day_index)
            .is_some_and(|(masks, day)| masks.world.domestic_block.is_set(day))
    }

    /// Whether the day is a club matchday of the continent.
    pub fn continental_matchday(&self, continent: ContinentId, day_index: u32) -> bool {
        self.locate(day_index)
            .is_some_and(|(masks, day)| masks.continent(continent).club_matchdays.is_set(day))
    }

    /// Whether the country plays no domestic fixture on the day because of its own blackout.
    pub fn national_blackout(&self, nation: &NationalCalendar, day_index: u32) -> bool {
        self.locate(day_index).is_some_and(|(masks, day)| {
            nation
                .blackout_windows
                .iter()
                .any(|window| window.mask(masks.year).is_set(day))
        })
    }

    /// Why a domestic fixture of `nation` may not be played on the day, if anything
    /// forbids it. `participant` tells whether one of its clubs plays a club
    /// competition of the continent in the season.
    pub fn domestic_block(
        &self,
        nation: &NationalCalendar,
        participant: bool,
        day_index: u32,
    ) -> Option<DomesticBlock> {
        if self.world_blocks_domestic(day_index) {
            return Some(DomesticBlock::World);
        }
        if participant && self.continental_matchday(nation.continent, day_index) {
            return Some(DomesticBlock::Continental);
        }
        if self.national_blackout(nation, day_index) {
            return Some(DomesticBlock::Blackout);
        }
        None
    }
}

/// Layer that forbids a domestic fixture on a day, highest layer first.
#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum DomesticBlock {
    World,
    Continental,
    Blackout,
}

// ---------------------------------------------------------------------------
// Engine catalog and world
// ---------------------------------------------------------------------------

/// Calendar of every country of the engine catalog.
pub fn catalog_calendars() -> &'static [NationalCalendar] {
    static CALENDARS: OnceLock<Vec<NationalCalendar>> = OnceLock::new();
    CALENDARS.get_or_init(|| {
        let nations: Vec<NationInput> = crate::universe::catalog_season_cycles()
            .into_iter()
            .map(|(code, crosses_year)| NationInput {
                continent: ContinentId::ALL.into_iter().find(|id| {
                    crate::continental_calendar::continent_countries(id.code())
                        .contains(&code.as_str())
                }),
                code,
                crosses_year,
            })
            .collect();
        CalendarStack::embedded()
            .resolve_nations(&nations)
            .expect("calendar of the catalog countries")
    })
}

/// Calendar of one country of the catalog.
pub fn national_calendar(code: &str) -> Option<&'static NationalCalendar> {
    catalog_calendars()
        .iter()
        .find(|nation| nation.code.eq_ignore_ascii_case(code))
}

/// A domestic fixture placed on a day that a higher layer reserves.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct DomesticViolation {
    pub competition: String,
    pub nation: String,
    pub date: String,
    pub block: DomesticBlock,
    pub top_division: bool,
}

/// Unplayed domestic fixtures of the world that sit on reserved days.
pub fn audit_domestic_fixtures(world: &crate::world::WorldState) -> Vec<DomesticViolation> {
    let Ok(active) = ActiveCalendar::new(CalendarStack::embedded(), world.season_year) else {
        return Vec::new();
    };
    let mut participants = std::collections::HashSet::new();
    for competition in &world.competitions {
        if crate::depth::is_continental_pyramid(&competition.pyramid_id) {
            participants.extend(competition.club_ids.iter().copied());
        }
    }
    let mut violations = Vec::new();
    for fixture in world.fixtures.iter().filter(|fixture| !fixture.played) {
        let Some(competition) = world
            .competitions
            .iter()
            .find(|competition| competition.id == fixture.competition_id)
        else {
            continue;
        };
        if crate::depth::is_continental_pyramid(&competition.pyramid_id) {
            continue;
        }
        let Some(nation) = competition
            .nation_id
            .and_then(|id| world.nation_slugs.get(id.index()))
            .and_then(|code| national_calendar(code))
        else {
            continue;
        };
        let participant =
            participants.contains(&fixture.home) || participants.contains(&fixture.away);
        if let Some(block) = active.domestic_block(nation, participant, fixture.day_index) {
            violations.push(DomesticViolation {
                competition: world
                    .competition_slugs
                    .get(competition.id.index())
                    .cloned()
                    .unwrap_or_default(),
                nation: nation.code.clone(),
                date: crate::calendar::calendar_date(world.season_year, fixture.day_index),
                block,
                top_division: competition.tier == 1
                    && crate::world::format_is_league(&competition.format),
            });
        }
    }
    violations
}

#[cfg(test)]
mod tests {
    use super::*;

    fn stack() -> &'static CalendarStack {
        CalendarStack::embedded()
    }

    fn md(month: u8, day: u8) -> MonthDay {
        MonthDay::new(month, day)
    }

    #[test]
    fn year_mask_matches_the_reference_layout() {
        let mut mask = YearMask::default();
        mask.set_day(0);
        mask.set_day(64);
        mask.set_day(365);
        assert!(mask.is_set(0) && mask.is_set(64) && mask.is_set(365));
        assert!(!mask.is_set(1));
        assert_eq!(mask.0[0], 1);
        assert_eq!(mask.0[1], 1);
        assert_eq!(mask.0[5], 1 << (365 - 320));
        assert_eq!(mask.count(), 3);
        let mut other = YearMask::default();
        other.set_day(1);
        assert!(!mask.intersects(other));
        assert!(mask.union(other).intersects(other));
    }

    #[test]
    fn fnv1a_32_matches_known_vectors() {
        assert_eq!(fnv1a_32(""), 0x811C_9DC5);
        assert_eq!(fnv1a_32("a"), 0xE40C_292C);
        assert_eq!(fnv1a_32("foobar"), 0xBF9C_F968);
    }

    #[test]
    fn month_day_round_trips_in_normal_and_leap_years() {
        assert_eq!(md(1, 1).day_of_year(2027), 0);
        assert_eq!(md(12, 31).day_of_year(2027), 364);
        assert_eq!(md(12, 31).day_of_year(2028), 365);
        assert_eq!(md(3, 1).day_of_year(2028), 60);
        for year in [2027, 2028] {
            for day in 0..days_in_year(year) as usize {
                let date = MonthDay::from_day_of_year(year, day);
                assert_eq!(date.day_of_year(year), day);
            }
        }
        assert!(MonthDay::try_from("13-01".to_string()).is_err());
        assert!(MonthDay::try_from("1-1".to_string()).is_err());
    }

    #[test]
    fn tick_world_rollover_and_continental_rollovers_are_separate_events() {
        let stack = stack();
        assert_eq!(stack.gregorian_tick(), md(1, 1));
        assert_eq!(stack.world_rollover(), md(7, 1));
        let expected = [
            (ContinentId::SouthAmerica, md(1, 5)),
            (ContinentId::Oceania, md(1, 10)),
            (ContinentId::NorthAmerica, md(6, 16)),
            (ContinentId::Europe, md(6, 20)),
            (ContinentId::Asia, md(6, 25)),
            (ContinentId::Africa, md(6, 28)),
        ];
        for (id, date) in expected {
            assert_eq!(stack.continent(id).unwrap().continental_rollover_date, date);
        }
        let nations = catalog_calendars();
        // The tick and the world rollover never roll a country or a continent.
        assert_eq!(
            stack.events_on(md(1, 1), nations),
            vec![CalendarEvent::GregorianYearTick]
        );
        assert_eq!(
            stack.events_on(md(7, 1), nations),
            vec![CalendarEvent::WorldSeasonRollover]
        );
        assert_eq!(
            stack.events_on(md(1, 5), nations),
            vec![CalendarEvent::ContinentalRollover(
                ContinentId::SouthAmerica
            )]
        );
        assert_eq!(
            stack.events_on(md(12, 26), nations),
            vec![CalendarEvent::NationalRollover("BRA".into())]
        );
        // Every country rolls exactly once in a year.
        let mut rollovers = 0;
        for day in 0..365 {
            let date = MonthDay::from_day_of_year(REFERENCE_YEAR, day);
            rollovers += stack
                .events_on(date, nations)
                .iter()
                .filter(|event| matches!(event, CalendarEvent::NationalRollover(_)))
                .count();
        }
        assert_eq!(rollovers, nations.len());
    }

    #[test]
    fn world_masks_hold_buffers_and_four_year_tournaments() {
        let stack = stack();
        let normal = stack.world_masks(2027);
        // WORLD_INTL_MAR 03-20..03-31 with two release days and one recovery day.
        assert!(!normal.domestic_block.is_set(md(3, 17).day_of_year(2027)));
        assert!(normal.domestic_block.is_set(md(3, 18).day_of_year(2027)));
        assert!(normal.domestic_block.is_set(md(4, 1).day_of_year(2027)));
        assert!(!normal.domestic_block.is_set(md(4, 2).day_of_year(2027)));
        // The Intercontinental slot blocks continental clubs, not domestic divisions.
        assert!(normal.club_block.is_set(md(12, 15).day_of_year(2027)));
        assert!(!normal.domestic_block.is_set(md(12, 15).day_of_year(2027)));
        assert!(!normal.domestic_block.is_set(md(7, 10).day_of_year(2027)));
        // World Cup in years with remainder 2, Club World Cup with remainder 1.
        assert!(stack
            .world_masks(2030)
            .domestic_block
            .is_set(md(7, 10).day_of_year(2030)));
        assert!(stack
            .world_masks(2029)
            .domestic_block
            .is_set(md(7, 10).day_of_year(2029)));
        assert!(!stack
            .world_masks(2028)
            .domestic_block
            .is_set(md(7, 10).day_of_year(2028)));
    }

    #[test]
    fn club_windows_never_use_world_days() {
        let stack = stack();
        for year in 2026..=2040 {
            // `year_masks` fails when a club window uses a recurring world day.
            let masks = stack.year_masks(year).expect("no overlap");
            let mut recurring = YearMask::default();
            for window in &stack.world.reserved_dates.recurring_annual {
                recurring = recurring.union(window.mask(year));
            }
            for id in ContinentId::ALL {
                let continent = masks.continent(id);
                assert!(
                    !continent.club_windows.intersects(recurring),
                    "{id:?} {year}"
                );
                // Four-year tournaments silence the club days they cover.
                assert!(
                    !continent.club_matchdays.intersects(masks.world.club_block),
                    "{id:?} {year}"
                );
                assert!(continent.club_matchdays.count() > 0, "{id:?} {year}");
            }
        }
    }

    #[test]
    fn a_club_window_moves_past_the_national_team_tournament() {
        let stack = CalendarStack::embedded();
        let africa = stack.continent(ContinentId::Africa).unwrap();
        let window = |id: &str| {
            africa
                .reserved_match_windows
                .iter()
                .find(|window| window.id == id)
                .unwrap()
        };
        let day = |month: u8, day: u8, year: u16| MonthDay { month, day }.day_of_year(year);
        let tournament = africa.national_team_tournament.as_ref().unwrap();
        assert!(tournament.plays_in(2027));
        assert!(!tournament.plays_in(2028));

        // Without the tournament the window keeps the dates of the file.
        let last_groups = window("AF_GS_5_6");
        assert_eq!(
            stack.club_window_span(africa, last_groups, 2028),
            (day(1, 22, 2028), day(2, 14, 2028))
        );
        // With the tournament the window ends later by the days it lost and stops on
        // the day before the next club window.
        let (first, last) = stack.club_window_span(africa, last_groups, 2027);
        assert_eq!(first, day(1, 22, 2027));
        assert_eq!(last, day(3, 2, 2027));
        assert_eq!(last + 1, window("AF_KO_QF").start.day_of_year(2027));
        // No match is played while the tournament runs.
        let matchdays = stack.club_window_days(africa, last_groups, 2027);
        let tournament_end = tournament.end.day_of_year(2027);
        assert!(!matchdays.is_empty());
        assert!(matchdays
            .iter()
            .all(|&day| day > tournament_end && day <= last));
        // The masks of the year hold the same days.
        let masks = stack.year_masks(2027).unwrap();
        let continent = masks.continent(ContinentId::Africa);
        for day in first..=last {
            assert!(continent.club_windows.is_set(day));
            assert_eq!(
                continent.club_matchdays.is_set(day),
                matchdays.contains(&day)
            );
        }
        // A window outside the tournament is never moved.
        let quarter_finals = window("AF_KO_QF");
        assert_eq!(
            stack.club_window_span(africa, quarter_finals, 2027),
            (
                quarter_finals.start.day_of_year(2027),
                quarter_finals.end.day_of_year(2027)
            )
        );
    }

    #[test]
    fn an_overlapping_club_window_is_rejected() {
        let mut continental: serde_json::Value =
            serde_json::from_str(include_str!("../../../data/continental_calendars.json")).unwrap();
        // Move the first club window of the first continent into the March international window.
        let window = &mut continental["continents"][0]["reservedMatchWindows"][0];
        window["start"] = "03-10".into();
        window["end"] = "03-22".into();
        let stack = CalendarStack::from_json(
            include_str!("../../../data/world_calendar.json"),
            &continental.to_string(),
            include_str!("../../../data/national_overrides.json"),
            include_str!("../../../data/national_fallback_ranges.json"),
        )
        .expect("files parse");
        for year in [2027, 2028] {
            assert!(matches!(
                stack.year_masks(year),
                Err(CalendarError::WorldOverlap { .. })
            ));
            assert!(ActiveCalendar::new(&stack, year - 1).is_err());
        }
    }

    #[test]
    fn continental_rollovers_must_be_distinct_and_off_world_dates() {
        let files = [
            include_str!("../../../data/world_calendar.json"),
            include_str!("../../../data/national_overrides.json"),
            include_str!("../../../data/national_fallback_ranges.json"),
        ];
        let original: serde_json::Value =
            serde_json::from_str(include_str!("../../../data/continental_calendars.json")).unwrap();
        for date in ["07-01", "01-01"] {
            let mut continental = original.clone();
            continental["continents"][0]["continentalRolloverDate"] = date.into();
            let result =
                CalendarStack::from_json(files[0], &continental.to_string(), files[1], files[2]);
            assert!(
                matches!(result, Err(CalendarError::ContinentalRollover(..))),
                "{date}"
            );
        }
        let mut continental = original.clone();
        let other = continental["continents"][1]["continentalRolloverDate"].clone();
        continental["continents"][0]["continentalRolloverDate"] = other;
        let result =
            CalendarStack::from_json(files[0], &continental.to_string(), files[1], files[2]);
        assert!(matches!(
            result,
            Err(CalendarError::ContinentalRollover(..))
        ));
    }

    #[test]
    fn current_and_next_year_stay_active_across_the_tick() {
        let stack = stack();
        let mut active = ActiveCalendar::new(stack, 2027).unwrap();
        assert_eq!((active.curr.year, active.next.year), (2027, 2028));
        // March of the next year is read through the same day count.
        let next_march = 365 + md(3, 25).day_of_year(2028) as u32;
        assert!(active.world_blocks_domestic(md(3, 25).day_of_year(2027) as u32));
        assert!(active.world_blocks_domestic(next_march));
        assert!(!active.world_blocks_domestic(365 + 366 + 10));
        let next = active.next.clone();
        active.gregorian_tick(stack).unwrap();
        assert_eq!(active.curr, next);
        assert_eq!(active.next.year, 2029);
        // 2029 has the Club World Cup.
        assert!(active.world_blocks_domestic(366 + md(7, 1).day_of_year(2029) as u32));
    }

    #[test]
    fn every_catalog_country_is_resolved_overrides_first() {
        let stack = stack();
        let nations = catalog_calendars();
        assert_eq!(nations.len(), crate::universe::catalog_nation_codes().len());
        assert_eq!(nations.len(), 209);

        let overrides: Vec<&NationalCalendar> = nations
            .iter()
            .filter(|nation| nation.source == NationalSource::Override)
            .collect();
        assert_eq!(overrides.len(), stack.overrides.countries.len());
        for config in &stack.overrides.countries {
            let nation = national_calendar(engine_code(&config.country_code))
                .unwrap_or_else(|| panic!("{} is not in the catalog", config.country_code));
            assert_eq!(nation.source, NationalSource::Override);
            assert_eq!(nation.rollover, config.rollover_date);
            assert_eq!(nation.season_window, config.season_window);
        }
        let brazil = national_calendar("BRA").unwrap();
        assert_eq!(brazil.rollover, md(12, 26));
        assert_eq!(
            (brazil.season_window.start, brazil.season_window.end),
            (md(1, 12), md(12, 8))
        );
        let england = national_calendar("ENG").unwrap();
        assert_eq!(england.rollover, md(6, 22));
        let germany = national_calendar("GER").unwrap();
        assert_eq!(germany.rollover, md(6, 24));

        // Examples of a fallback profile take that profile.
        assert_eq!(
            national_calendar("CZE").unwrap().source,
            NationalSource::Fallback("FB_EU_CENTRAL_EAST".into())
        );
        assert_eq!(
            national_calendar("BUL").unwrap().source,
            NationalSource::Fallback("FB_EU_CENTRAL_EAST".into())
        );
    }

    #[test]
    fn calendar_files_group_countries_by_the_continents_of_the_engine() {
        let stack = stack();
        let engine = |code: &str| {
            ContinentId::ALL.into_iter().find(|id| {
                crate::continental_calendar::continent_countries(id.code()).contains(&code)
            })
        };
        let mut checked = 0;
        for config in &stack.overrides.countries {
            let code = engine_code(&config.country_code);
            if let Some(continent) = engine(code) {
                assert_eq!(config.continent, continent, "{code}");
                checked += 1;
            }
        }
        for profile in &stack.fallbacks.profiles {
            for example in &profile.examples {
                let code = engine_code(example);
                if let Some(continent) = engine(code) {
                    assert_eq!(profile.continent, continent, "{code} in {}", profile.id);
                    checked += 1;
                }
            }
        }
        assert!(checked > 120);
        // Guyana and Suriname are South American, Australia is in Oceania, Kazakhstan in Asia.
        for (code, continent) in [
            ("GUY", ContinentId::SouthAmerica),
            ("SUR", ContinentId::SouthAmerica),
            ("AUS", ContinentId::Oceania),
            ("KAZ", ContinentId::Asia),
        ] {
            assert_eq!(
                national_calendar(code).unwrap().continent,
                continent,
                "{code}"
            );
        }
        assert_eq!(
            national_calendar("GUY").unwrap().source,
            NationalSource::Fallback("FB_SA_DEFAULT".into())
        );
        for id in ContinentId::ALL {
            assert_eq!(ContinentId::from_code(id.code()), Some(id));
            assert!(stack.continent(id).is_some(), "{id:?}");
        }
    }

    #[test]
    fn rollovers_are_staggered_with_at_most_five_countries_a_day() {
        let stack = stack();
        let nations = catalog_calendars();
        let constraints = &stack.world.national_rollover_constraints;
        let forbidden = stack.forbidden_national_rollovers();
        let international = stack.international_core_days();
        let mut loads: HashMap<MonthDay, u16> = HashMap::new();
        for nation in nations {
            *loads.entry(nation.rollover).or_default() += 1;
            assert!(
                !forbidden.contains(&nation.rollover),
                "{} {}",
                nation.code,
                nation.rollover
            );
            let day = nation.rollover.day_of_year(REFERENCE_YEAR);
            assert!(
                !international.is_set(day),
                "{} rolls inside an international window",
                nation.code
            );
            let start = nation.season_window.start.day_of_year(REFERENCE_YEAR);
            let end = nation.season_window.end.day_of_year(REFERENCE_YEAR);
            if let NationalSource::Fallback(id) = &nation.source {
                let profile = stack
                    .fallbacks
                    .profiles
                    .iter()
                    .find(|profile| &profile.id == id)
                    .unwrap();
                assert!(
                    profile.rollover_range.mask(REFERENCE_YEAR).is_set(day),
                    "{}",
                    nation.code
                );
                assert!(
                    profile.season_end_range.mask(REFERENCE_YEAR).is_set(end),
                    "{}",
                    nation.code
                );
                assert!(
                    (start + 365 - day) % 365 >= usize::from(constraints.min_pre_season_days),
                    "{} pre-season",
                    nation.code
                );
                assert!(
                    (day + 365 - end) % 365 >= usize::from(constraints.min_off_season_days),
                    "{} off-season",
                    nation.code
                );
            }
        }
        let peak = loads.values().copied().max().unwrap();
        assert!(peak <= 5, "{peak} countries on one day");
        assert_eq!(constraints.max_countries_per_rollover_day, 5);

        // The same input always gives the same result.
        let again = catalog_calendars();
        assert_eq!(
            nations
                .iter()
                .map(|nation| nation.rollover)
                .collect::<Vec<_>>(),
            again
                .iter()
                .map(|nation| nation.rollover)
                .collect::<Vec<_>>()
        );
    }

    #[test]
    fn fallback_assignment_respects_the_cap_and_fails_when_full() {
        let mut loads = [0_u16; 366];
        let days = [10_usize, 11, 12];
        let mut seen = Vec::new();
        for index in 0..15 {
            let day = assign_fallback_rollover(&format!("X{index:02}"), &days, &mut loads, 5);
            seen.push(day.expect("room left"));
        }
        assert!(days.iter().all(|&day| loads[day] == 5));
        assert_eq!(assign_fallback_rollover("X99", &days, &mut loads, 5), None);
        assert_eq!(assign_fallback_rollover("X99", &[], &mut loads, 5), None);
    }

    #[test]
    fn domestic_days_follow_world_then_continental_then_national() {
        let active = ActiveCalendar::new(stack(), 2027).unwrap();
        let day = |month, date| md(month, date).day_of_year(2027) as u32;
        let brazil = national_calendar("BRA").unwrap();
        let spain = national_calendar("ESP").unwrap();

        // International window: nobody plays.
        assert_eq!(
            active.domestic_block(brazil, false, day(3, 24)),
            Some(DomesticBlock::World)
        );
        assert_eq!(
            active.domestic_block(brazil, true, day(3, 24)),
            Some(DomesticBlock::World)
        );
        // Wednesday 2027-04-07 is a South American club day: only participants are blocked.
        assert_eq!(weekday_of(2027, day(4, 7) as usize), 3);
        assert_eq!(
            active.domestic_block(brazil, true, day(4, 7)),
            Some(DomesticBlock::Continental)
        );
        assert_eq!(active.domestic_block(brazil, false, day(4, 7)), None);
        // The weekend inside the same window is free for everybody.
        assert_eq!(active.domestic_block(brazil, true, day(4, 10)), None);
        // Each continent blocks only its own clubs.
        assert_eq!(active.domestic_block(spain, true, day(4, 21)), None);
        assert_eq!(
            active.domestic_block(brazil, true, day(4, 21)),
            Some(DomesticBlock::Continental)
        );
        assert_eq!(
            active.domestic_block(spain, true, day(12, 1)),
            Some(DomesticBlock::Continental)
        );
        assert_eq!(active.domestic_block(brazil, true, day(12, 1)), None);
        // Spanish winter blackout 12-22..01-02 crosses the year.
        assert_eq!(
            active.domestic_block(spain, false, day(12, 27)),
            Some(DomesticBlock::Blackout)
        );
        assert_eq!(
            active.domestic_block(spain, false, 365 + 1),
            Some(DomesticBlock::Blackout)
        );
        assert_eq!(active.domestic_block(spain, false, 365 + 2), None);
    }

    #[test]
    fn audit_reports_domestic_fixtures_on_reserved_days() {
        let mut world = crate::campaign::start_campaign(crate::campaign::StartCampaignRequest {
            seed: 11,
            season_year: 2027,
            generate_nation_codes: vec!["BRA".into()],
            playable_nation_slugs: vec!["BRA".into()],
            live_cup_draws: false,
            ..Default::default()
        })
        .expect("campaign");
        let league = world
            .competition_slugs
            .iter()
            .position(|slug| slug == "bra_serie_a")
            .expect("top division");
        let index = world
            .fixtures
            .iter()
            .position(|fixture| fixture.competition_id.index() == league && !fixture.played)
            .expect("league fixture");
        let id = world.fixtures[index].competition_id;
        let reported = |world: &crate::world::WorldState, date: &str| {
            audit_domestic_fixtures(world)
                .into_iter()
                .filter(|item| item.competition == "bra_serie_a" && item.date == date)
                .collect::<Vec<_>>()
        };
        // Keep only this fixture in the division so the dates below are its own.
        let fixture = world.fixtures[index].clone();
        world.fixtures.retain(|item| item.competition_id != id);
        world.fixtures.push(fixture);
        let last = world.fixtures.len() - 1;

        // Wednesday 2027-03-24 is inside the March international window.
        world.fixtures[last].day_index = md(3, 24).day_of_year(2027) as u32;
        let hits = reported(&world, "2027-03-24");
        assert_eq!(hits.len(), 1);
        assert_eq!(hits[0].block, DomesticBlock::World);
        assert!(hits[0].top_division);
        assert_eq!(hits[0].nation, "BRA");

        // Saturday 2027-04-10 is free for every club.
        world.fixtures[last].day_index = md(4, 10).day_of_year(2027) as u32;
        assert!(reported(&world, "2027-04-10").is_empty());

        // A played fixture is never reported.
        world.fixtures[last].day_index = md(3, 24).day_of_year(2027) as u32;
        world.fixtures[last].played = true;
        assert!(reported(&world, "2027-03-24").is_empty());
    }
}
