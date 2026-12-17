//! Circle-method round-robin and opening knockout ties
//! (port of `packages/kernel` / football schedule helpers).

use crate::ids::{ClubId, CompetitionId, FixtureId};

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ScheduledFixture {
    pub id: FixtureId,
    pub competition_id: CompetitionId,
    pub round: u16,
    pub home: ClubId,
    pub away: ClubId,
}

/// Pair clubs into opening-round knockout ties (1 or 2 legs).
/// Odd participant counts give the first club a bye (skipped).
pub fn generate_knockout_round(
    competition_id: CompetitionId,
    clubs: &[ClubId],
    legs: u8,
    round: u16,
) -> Vec<ScheduledFixture> {
    let legs = legs.max(1);
    if clubs.len() < 2 {
        return Vec::new();
    }

    let start = if clubs.len() % 2 == 1 { 1 } else { 0 };
    let mut fixtures = Vec::new();
    let mut serial: u32 = 0;
    let mut i = start;
    while i + 1 < clubs.len() {
        let home = clubs[i];
        let away = clubs[i + 1];
        serial = serial.saturating_add(1);
        fixtures.push(ScheduledFixture {
            id: FixtureId::from_raw(serial),
            competition_id,
            round,
            home,
            away,
        });
        if legs >= 2 {
            serial = serial.saturating_add(1);
            fixtures.push(ScheduledFixture {
                id: FixtureId::from_raw(serial),
                competition_id,
                round,
                home: away,
                away: home,
            });
        }
        i += 2;
    }
    fixtures
}

/// Builds a circle-method round-robin schedule.
/// Odd participant counts get a synthetic bye slot that is skipped.
pub fn generate_round_robin(
    competition_id: CompetitionId,
    clubs: &[ClubId],
    legs: u8,
) -> Vec<ScheduledFixture> {
    let legs = legs.max(1);
    if clubs.len() < 2 {
        return Vec::new();
    }

    let mut slots: Vec<Option<ClubId>> = clubs.iter().copied().map(Some).collect();
    if slots.len() % 2 == 1 {
        slots.push(None);
    }
    let n = slots.len();
    let rounds_per_leg = n - 1;
    let half = n / 2;
    let mut fixtures = Vec::new();
    let mut serial: u32 = 0;

    for leg in 0..legs {
        let mut arrangement = slots.clone();
        for round_offset in 0..rounds_per_leg {
            let round = (u16::from(leg) * rounds_per_leg as u16) + round_offset as u16 + 1;
            for i in 0..half {
                let mut home = arrangement[i];
                let mut away = arrangement[n - 1 - i];
                if home.is_none() || away.is_none() {
                    continue;
                }
                if leg == 1 {
                    std::mem::swap(&mut home, &mut away);
                }
                serial = serial.saturating_add(1);
                fixtures.push(ScheduledFixture {
                    id: FixtureId::from_raw(serial),
                    competition_id,
                    round,
                    home: home.expect("checked"),
                    away: away.expect("checked"),
                });
            }
            // Rotate all but the first slot clockwise.
            if arrangement.len() < 2 {
                break;
            }
            let fixed = arrangement[0];
            let last = arrangement.pop().expect("len>=2");
            let mut rest = arrangement.split_off(1);
            rest.insert(0, last);
            arrangement.clear();
            arrangement.push(fixed);
            arrangement.append(&mut rest);
        }
    }

    fixtures
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::ids::{ClubId, CompetitionId};

    #[test]
    fn four_teams_two_legs() {
        let clubs: Vec<_> = (0..4).map(ClubId::from_raw).collect();
        let fixtures = generate_round_robin(CompetitionId::from_raw(0), &clubs, 2);
        // 4 teams → 3 rounds/leg × 2 matches × 2 legs = 12
        assert_eq!(fixtures.len(), 12);
        assert_eq!(fixtures.iter().map(|f| f.round).max(), Some(6));
    }

    #[test]
    fn knockout_pairs_even_field() {
        let clubs: Vec<_> = (0..8).map(ClubId::from_raw).collect();
        let fixtures = generate_knockout_round(CompetitionId::from_raw(1), &clubs, 1, 1);
        assert_eq!(fixtures.len(), 4);
        assert!(fixtures.iter().all(|f| f.round == 1));
    }

    #[test]
    fn knockout_bye_when_odd() {
        let clubs: Vec<_> = (0..5).map(ClubId::from_raw).collect();
        let fixtures = generate_knockout_round(CompetitionId::from_raw(1), &clubs, 1, 1);
        // First club bye → 2 ties from remaining 4
        assert_eq!(fixtures.len(), 2);
    }
}
