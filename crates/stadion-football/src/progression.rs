//! Athlete development, aging, and fatigue (port of `progression.ts`).

use crate::world::Athlete;
use stadion_core::Rng;

pub const PEAK_AGE: u16 = 28;
pub const MAX_ATTRIBUTE: u8 = 20;
pub const MIN_ATTRIBUTE: u8 = 1;
pub const MAX_ABILITY: u8 = 20;
/// Athletes older than this retire at the season change and are replaced by a youth.
pub const RETIREMENT_AGE: u16 = 36;

pub fn athlete_age_years(athlete: &Athlete) -> u16 {
    athlete.age_days / 365
}

fn clamp_attr(value: f64) -> u8 {
    value
        .round()
        .clamp(f64::from(MIN_ATTRIBUTE), f64::from(MAX_ATTRIBUTE)) as u8
}

fn scale_attrs_to_ability(athlete: &mut Athlete) {
    let target = f64::from(athlete.ability.clamp(MIN_ATTRIBUTE, MAX_ABILITY));
    let keys = [
        athlete.finishing,
        athlete.shooting,
        athlete.passing,
        athlete.tackling,
        athlete.positioning,
        athlete.pace,
        athlete.stamina,
    ];
    let mean = keys.iter().map(|v| f64::from(*v)).sum::<f64>() / keys.len() as f64;
    let factor = if mean == 0.0 { 1.0 } else { target / mean };
    athlete.finishing = clamp_attr(f64::from(athlete.finishing) * factor);
    athlete.shooting = clamp_attr(f64::from(athlete.shooting) * factor);
    athlete.passing = clamp_attr(f64::from(athlete.passing) * factor);
    athlete.tackling = clamp_attr(f64::from(athlete.tackling) * factor);
    athlete.positioning = clamp_attr(f64::from(athlete.positioning) * factor);
    athlete.pace = clamp_attr(f64::from(athlete.pace) * factor);
    athlete.stamina = clamp_attr(f64::from(athlete.stamina) * factor);
}

/// End-of-season development: approach PA before peak age, decline after.
pub fn develop_athlete(athlete: &mut Athlete, rng: &mut Rng) {
    let age = athlete_age_years(athlete);
    let mut ca = f64::from(athlete.ability);
    let mut pa = f64::from(athlete.potential.max(athlete.ability));

    if age <= PEAK_AGE {
        let room = (pa - ca).max(0.0);
        let gain = room * (0.08 + rng.next_f64() * 0.07);
        ca = (ca + gain).clamp(1.0, f64::from(MAX_ABILITY));
    } else {
        let decline = 0.15 + f64::from(age - PEAK_AGE) * 0.04 + rng.next_f64() * 0.1;
        ca = (ca - decline).clamp(1.0, f64::from(MAX_ABILITY));
        pa = pa.min(ca + 2.0).clamp(1.0, f64::from(MAX_ABILITY));
    }

    athlete.ability = ca.round() as u8;
    athlete.potential = pa.round() as u8;
    athlete.age_days = athlete.age_days.saturating_add(365);
    athlete.fatigue = ((f64::from(athlete.fatigue) * 0.35).round() as u8).min(100);
    scale_attrs_to_ability(athlete);
}

/// Replace athletes past retirement age with youths at the same club, keeping their identifiers.
pub fn renew_retired_athletes(world: &mut crate::world::WorldState, rng: &mut Rng) -> usize {
    let mut replaced = 0;
    for index in 0..world.athletes.len() {
        if athlete_age_years(&world.athletes[index]) <= RETIREMENT_AGE {
            continue;
        }
        let reputation = world
            .clubs
            .get(world.athletes[index].club_id.index())
            .map(|club| club.reputation)
            .unwrap_or(5000);
        crate::universe::youth_replacement(&mut world.athletes[index], reputation, rng);
        replaced += 1;
    }
    replaced
}

pub fn apply_match_fatigue(athlete: &mut Athlete, played: bool, rng: &mut Rng) {
    if !played {
        athlete.fatigue = athlete.fatigue.saturating_sub(4);
        return;
    }
    let gain = 8.0 + rng.next_f64() * 10.0;
    athlete.fatigue = (f64::from(athlete.fatigue) + gain)
        .clamp(0.0, 100.0)
        .round() as u8;
}

pub fn recover_between_matchdays(athlete: &mut Athlete) {
    athlete.fatigue = athlete.fatigue.saturating_sub(6);
}

#[cfg(test)]
mod tests {
    use super::*;
    use stadion_core::{AthleteId, ClubId};

    fn sample() -> Athlete {
        Athlete {
            id: AthleteId::from_raw(0),
            club_id: ClubId::from_raw(0),
            name: "Test".into(),
            age_days: 22 * 365,
            fatigue: 40,
            ability: 12,
            potential: 16,
            finishing: 12,
            shooting: 11,
            passing: 10,
            tackling: 9,
            positioning: 10,
            pace: 11,
            stamina: 12,
            wage: 1_200,
        }
    }

    #[test]
    fn young_player_can_grow() {
        let mut a = sample();
        let before = a.ability;
        develop_athlete(&mut a, &mut Rng::new(1));
        assert!(a.ability >= before);
        assert_eq!(athlete_age_years(&a), 23);
    }

    #[test]
    fn retired_athletes_are_replaced_by_youths_in_the_same_club() {
        let mut world = crate::world::WorldState::empty(3, 2027);
        world.clubs.push(crate::world::Club {
            id: ClubId::from_raw(0),
            nation_id: stadion_core::NationId::from_raw(0),
            reputation: 6000,
            balance: 1_000_000,
            name: "Club".into(),
            strategy_id: String::new(),
            tactics: Default::default(),
            preferred_lineup: Vec::new(),
            preferred_bench: Vec::new(),
            has_custom_lineup: false,
            has_custom_bench: false,
            branding: None,
            region_id: String::new(),
        });
        for index in 0..12 {
            let mut athlete = sample();
            athlete.id = AthleteId::from_raw(index);
            athlete.age_days = if index < 4 { 40 * 365 } else { 24 * 365 };
            world.athletes.push(athlete);
        }
        let replaced = renew_retired_athletes(&mut world, &mut Rng::new(4));
        assert_eq!(replaced, 4);
        assert_eq!(
            world
                .athletes
                .iter()
                .filter(|athlete| athlete.club_id == ClubId::from_raw(0))
                .count(),
            12
        );
        for athlete in &world.athletes[..4] {
            assert!(athlete_age_years(athlete) <= 18);
            assert!(athlete.age_days >= 17 * 365);
        }
        assert!(world
            .athletes
            .iter()
            .enumerate()
            .all(|(index, athlete)| athlete.id.raw() as usize == index));
    }

    #[test]
    fn fatigue_rises_when_played() {
        let mut a = sample();
        apply_match_fatigue(&mut a, true, &mut Rng::new(2));
        assert!(a.fatigue > 40);
    }
}
