//! Stadion Engine — Reference Preliminary Bracket Verifier & Seeding Pairing
//! Companion module to `crates/stadion-football/src/coefficients.rs` (does NOT replace it).
//! Uses generic identifiers only (SA, EU, NA, AS, AF, OC).

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct SeededClub {
    pub club_id: u32,
    pub country_code: [u8; 3],
    pub club_sport_coeff_milli: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct KnockoutTie {
    pub seeded_club_id: u32,
    pub unseeded_club_id: u32,
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct RoundConservationSpec {
    pub id: &'static str,
    pub direct_entrants: u32,
    pub from_winners: u32,
    pub from_drops: u32,
    pub expected_entrants: u32,
    pub expected_winners: u32,
    pub expected_losers: u32,
    pub is_two_way_knockout: bool,
}

/// Validates exact team conservation and even parity before scheduling ties.
pub fn verify_round_conservation(spec: &RoundConservationSpec) -> Result<(), &'static str> {
    let incoming = spec.direct_entrants + spec.from_winners + spec.from_drops;
    if incoming != spec.expected_entrants {
        return Err("incoming club count does not match expected_entrants");
    }
    if spec.expected_winners + spec.expected_losers != spec.expected_entrants {
        return Err("winners + losers must equal expected_entrants");
    }
    if spec.is_two_way_knockout {
        if spec.expected_entrants % 2 != 0 {
            return Err("knockout round entrants must be even");
        }
        if spec.expected_winners != spec.expected_entrants / 2 {
            return Err("knockout round must advance exactly half the entrants");
        }
    }
    Ok(())
}

/// Builds seeded vs. unseeded knockout pairs sorted by `club_sport_coeff_milli` descending.
/// Tries to avoid same-country pairings by scanning for the next eligible unseeded club.
pub fn build_seeded_knockout_pairs(mut clubs: Vec<SeededClub>) -> Result<Vec<KnockoutTie>, &'static str> {
    if clubs.len() % 2 != 0 {
        return Err("club list must be even for knockout pairing");
    }
    clubs.sort_by(|a, b| {
        b.club_sport_coeff_milli
            .cmp(&a.club_sport_coeff_milli)
            .then_with(|| a.club_id.cmp(&b.club_id))
    });

    let half = clubs.len() / 2;
    let seeded = &clubs[..half];
    let mut unseeded: Vec<SeededClub> = clubs[half..].to_vec();
    let mut ties = Vec::with_capacity(half);

    for s in seeded {
        let pick_idx = unseeded
            .iter()
            .position(|u| u.country_code != s.country_code)
            .unwrap_or(0);
        let u = unseeded.remove(pick_idx);
        ties.push(KnockoutTie {
            seeded_club_id: s.club_id,
            unseeded_club_id: u.club_id,
        });
    }
    Ok(ties)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_eu_and_sa_and_af_conservation() {
        let specs = [
            // EU key nodes
            RoundConservationSpec { id: "eu_t1_qr1_c", direct_entrants: 32, from_winners: 0, from_drops: 0, expected_entrants: 32, expected_winners: 16, expected_losers: 16, is_two_way_knockout: true },
            RoundConservationSpec { id: "eu_t1_qr2_c", direct_entrants: 8, from_winners: 16, from_drops: 0, expected_entrants: 24, expected_winners: 12, expected_losers: 12, is_two_way_knockout: true },
            RoundConservationSpec { id: "eu_t2_po", direct_entrants: 7, from_winners: 13, from_drops: 6, expected_entrants: 26, expected_winners: 13, expected_losers: 13, is_two_way_knockout: true },
            RoundConservationSpec { id: "eu_t3_qr2_m", direct_entrants: 35, from_winners: 37, from_drops: 8, expected_entrants: 80, expected_winners: 40, expected_losers: 40, is_two_way_knockout: true },
            RoundConservationSpec { id: "eu_t3_po_m", direct_entrants: 5, from_winners: 24, from_drops: 7, expected_entrants: 36, expected_winners: 18, expected_losers: 18, is_two_way_knockout: true },
            // SA
            RoundConservationSpec { id: "sa_t1_qr1", direct_entrants: 8, from_winners: 0, from_drops: 0, expected_entrants: 8, expected_winners: 4, expected_losers: 4, is_two_way_knockout: true },
            RoundConservationSpec { id: "sa_t1_qr2", direct_entrants: 12, from_winners: 4, from_drops: 0, expected_entrants: 16, expected_winners: 8, expected_losers: 8, is_two_way_knockout: true },
            RoundConservationSpec { id: "sa_t1_qr3", direct_entrants: 0, from_winners: 8, from_drops: 0, expected_entrants: 8, expected_winners: 4, expected_losers: 4, is_two_way_knockout: true },
            RoundConservationSpec { id: "sa_t2_qr1", direct_entrants: 32, from_winners: 0, from_drops: 0, expected_entrants: 32, expected_winners: 16, expected_losers: 16, is_two_way_knockout: true },
            // AF
            RoundConservationSpec { id: "af_t1_prelim_1", direct_entrants: 52, from_winners: 0, from_drops: 0, expected_entrants: 52, expected_winners: 26, expected_losers: 26, is_two_way_knockout: true },
            RoundConservationSpec { id: "af_t1_prelim_2", direct_entrants: 6, from_winners: 26, from_drops: 0, expected_entrants: 32, expected_winners: 16, expected_losers: 16, is_two_way_knockout: true },
            // OC centralized 7 -> 2 (not two-way KO)
            RoundConservationSpec { id: "oc_t1_prelim", direct_entrants: 7, from_winners: 0, from_drops: 0, expected_entrants: 7, expected_winners: 2, expected_losers: 5, is_two_way_knockout: false },
        ];
        for sp in &specs {
            assert_eq!(verify_round_conservation(sp), Ok(()), "failed on {}", sp.id);
        }
    }

    #[test]
    fn test_pairing_avoids_same_country_when_possible() {
        let clubs = vec![
            SeededClub { club_id: 1, country_code: *b"BRA", club_sport_coeff_milli: 90_000 },
            SeededClub { club_id: 2, country_code: *b"ARG", club_sport_coeff_milli: 80_000 },
            SeededClub { club_id: 3, country_code: *b"BRA", club_sport_coeff_milli: 40_000 },
            SeededClub { club_id: 4, country_code: *b"CHL", club_sport_coeff_milli: 30_000 },
        ];
        let ties = build_seeded_knockout_pairs(clubs).expect("even clubs");
        assert_eq!(ties.len(), 2);
        assert_eq!(ties[0].seeded_club_id, 1);
        assert_eq!(ties[0].unseeded_club_id, 4); // avoids club 3 (BRA)
        assert_eq!(ties[1].seeded_club_id, 2);
        assert_eq!(ties[1].unseeded_club_id, 3);
    }
}
