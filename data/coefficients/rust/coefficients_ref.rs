//! Stadion Engine — Reference Continental Coefficients Module (u32 milli-points)
//! Suggested target path: `crates/stadion-football/src/coefficients.rs`
//! Uses strictly geographic ContinentId (SA, EU, NA, AS, AF, OC) and integer floor math.

use std::cmp::Ordering;

/// Fixed-point points scaled by 1000 (e.g., 28.680 == 28_680, 1.500 == 1_500).
pub type MilliPoints = u32;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash)]
pub enum ContinentId {
    Sa,
    Eu,
    Na,
    As,
    Af,
    Oc,
}

impl ContinentId {
    /// Must match `.cursor/rules/calendar-hierarchy.mdc` exactly.
    pub const fn rollover_mmdd(self) -> &'static str {
        match self {
            Self::Sa => "01-05",
            Self::Oc => "01-10",
            Self::Na => "06-16",
            Self::Eu => "06-20",
            Self::As => "06-25",
            Self::Af => "06-28",
        }
    }
}

/// Exact integer floor truncation (never rounds up):
/// Example: 258_125 / 9 = 28_680 (28.680). 176_750 / 8 = 22_093 (22.093).
#[inline]
pub fn compute_country_season_coeff_milli(
    raw_points_milli: u64,
    divisor_clubs: u32,
    use_divisor: bool,
) -> MilliPoints {
    if !use_divisor {
        return raw_points_milli.min(u32::MAX as u64) as MilliPoints;
    }
    if divisor_clubs == 0 {
        return 0;
    }
    (raw_points_milli / (divisor_clubs as u64)).min(u32::MAX as u64) as MilliPoints
}

/// Computes weighted multi-season sum.
/// `season_coeffs_newest_first` must follow `[most_recent, ..., oldest]` matching `weights_milli`.
/// Each weight uses scale 1000 (1000 = 1.0x, 900 = 0.9x, 5000 = 5.0x for AF).
#[inline]
pub fn weighted_window_total_milli(
    season_coeffs_newest_first: &[MilliPoints],
    weights_milli: &[u32],
) -> MilliPoints {
    let mut total: u64 = 0;
    for (&coeff, &weight) in season_coeffs_newest_first.iter().zip(weights_milli.iter()) {
        total += ((coeff as u64) * (weight as u64)) / 1000u64;
    }
    total.min(u32::MAX as u64) as MilliPoints
}

/// Applies country floor to individual club sport coefficient (e.g., 20% in EU).
#[inline]
pub fn apply_country_floor(
    club_total_milli: MilliPoints,
    country_total_milli: MilliPoints,
    floor_percent: u8,
) -> MilliPoints {
    let floor = ((country_total_milli as u64) * (floor_percent as u64)) / 100u64;
    club_total_milli.max(floor as MilliPoints)
}

/// Scales a 36-slot position bonus array when a datapack changes field size `n != 36`.
pub fn lookup_league_phase_bonus(bonus_table_36: &[MilliPoints], rank_1_based: usize, field_size: usize) -> MilliPoints {
    debug_assert!(bonus_table_36.len() == 36);
    if field_size == 0 || rank_1_based == 0 {
        return 0;
    }
    if field_size == 36 {
        return bonus_table_36[(rank_1_based - 1).min(35)];
    }
    if rank_1_based == 1 {
        return bonus_table_36[0];
    }
    let idx = ((rank_1_based - 1) * 35) / (field_size - 1).max(1);
    bonus_table_36[idx.min(35)]
}

#[derive(Clone, Debug, Eq, PartialEq)]
pub struct CountryRankingEntry {
    pub country_code: String,
    /// Ordered `[most_recent_in_window, ..., oldest_in_window]`.
    pub window_coeffs: Vec<MilliPoints>,
    pub total_milli: MilliPoints,
}

/// Deterministic comparator: total desc -> most recent season desc -> walk back -> country code asc.
pub fn cmp_country_ranking(a: &CountryRankingEntry, b: &CountryRankingEntry) -> Ordering {
    b.total_milli
        .cmp(&a.total_milli)
        .then_with(|| {
            for (sa, sb) in a.window_coeffs.iter().zip(b.window_coeffs.iter()) {
                let ord = sb.cmp(sa);
                if ord != Ordering::Equal {
                    return ord;
                }
            }
            Ordering::Equal
        })
        .then_with(|| a.country_code.cmp(&b.country_code))
}

/// Snapshot window index calculation honoring `lag_years`.
/// Example (EU, season_target=2027, window=5, lag=1): returns `[2025, 2024, 2023, 2022, 2021]` (newest first).
pub fn access_list_window_years(target_season: i32, window_years: usize, lag_years: usize) -> Vec<i32> {
    let newest = target_season - 1 - (lag_years as i32);
    (0..window_years).map(|i| newest - (i as i32)).collect()
}


#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_truncation_floor() {
        assert_eq!(compute_country_season_coeff_milli(258_125, 9, true), 28_680);
        assert_eq!(compute_country_season_coeff_milli(176_750, 8, true), 22_093);
        assert_eq!(compute_country_season_coeff_milli(0, 0, true), 0);
        assert_eq!(compute_country_season_coeff_milli(42_000, 4, false), 42_000);
    }

    #[test]
    fn test_weighted_window_and_floor() {
        // AF example: 6000 * 5 + 3000 * 4 = 42000
        assert_eq!(weighted_window_total_milli(&[6_000, 3_000], &[5_000, 4_000]), 42_000);
        // AS example: 10000 * 1.0 + 10000 * 0.9 = 19000
        assert_eq!(weighted_window_total_milli(&[10_000, 10_000], &[1_000, 900]), 19_000);
        // EU club 20% floor
        assert_eq!(apply_country_floor(10_000, 100_000, 20), 20_000);
        assert_eq!(apply_country_floor(35_000, 100_000, 20), 35_000);
    }

    #[test]
    fn test_lagged_window_years() {
        assert_eq!(access_list_window_years(2027, 5, 1), vec![2025, 2024, 2023, 2022, 2021]);
        assert_eq!(access_list_window_years(2027, 5, 0), vec![2026, 2025, 2024, 2023, 2022]);
    }

    #[test]
    fn test_country_tie_breaker_walks_back() {
        let a = CountryRankingEntry {
            country_code: "AAA".to_string(),
            window_coeffs: vec![12_000, 8_000],
            total_milli: 20_000,
        };
        let b = CountryRankingEntry {
            country_code: "BBB".to_string(),
            window_coeffs: vec![13_000, 7_000],
            total_milli: 20_000,
        };
        assert_eq!(cmp_country_ranking(&b, &a), Ordering::Less);
    }

    #[test]
    fn test_rollovers_match_calendar_spec() {
        assert_eq!(ContinentId::Sa.rollover_mmdd(), "01-05");
        assert_eq!(ContinentId::Oc.rollover_mmdd(), "01-10");
        assert_eq!(ContinentId::Na.rollover_mmdd(), "06-16");
        assert_eq!(ContinentId::Eu.rollover_mmdd(), "06-20");
        assert_eq!(ContinentId::As.rollover_mmdd(), "06-25");
        assert_eq!(ContinentId::Af.rollover_mmdd(), "06-28");
    }
}
