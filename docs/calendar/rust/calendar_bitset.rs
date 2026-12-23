//! Stadion Engine — Reference Calendar Bitset ([u64; 6]) & Rollover Slot Assigner
//! Matches data/world_calendar.json, continental_calendars.json, and fallback rules.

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
}

/// Deterministic FNV-1a 32-bit hash identical to scripts/validate_calendar_stack.py.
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
