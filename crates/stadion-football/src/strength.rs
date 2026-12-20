//! Team strength from lineup (port of `strength.ts` / `attributes.ts` / `hidden.ts`).

use crate::match_engine::TeamStrength;
use crate::tactics::{compute_tactical_modifiers, FootballTactics};
use serde::{Deserialize, Serialize};
use stadion_core::AthleteId;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Hash, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum FootballPosition {
    Gk,
    Df,
    Mf,
    Fw,
}

impl FootballPosition {
    pub fn attack_weight(self) -> f64 {
        match self {
            Self::Gk => 0.15,
            Self::Df => 0.45,
            Self::Mf => 0.95,
            Self::Fw => 1.25,
        }
    }

    pub fn defense_weight(self) -> f64 {
        match self {
            Self::Gk => 1.2,
            Self::Df => 1.25,
            Self::Mf => 0.75,
            Self::Fw => 0.35,
        }
    }
}

/// Level-1 football attributes on a 1–20 scale (10 ≈ average).
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct FootballAttributes {
    pub finishing: f64,
    pub shooting: f64,
    pub passing: f64,
    pub tackling: f64,
    pub positioning: f64,
    pub pace: f64,
    pub stamina: f64,
}

impl FootballAttributes {
    pub fn flat(value: f64) -> Self {
        Self {
            finishing: value,
            shooting: value,
            passing: value,
            tackling: value,
            positioning: value,
            pace: value,
            stamina: value,
        }
    }

    fn attack_raw(self) -> f64 {
        self.finishing * 0.45 + self.shooting * 0.35 + self.passing * 0.2
    }

    fn defense_raw(self) -> f64 {
        self.tackling * 0.45 + self.positioning * 0.4 + self.pace * 0.15
    }
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct LineupPlayer {
    pub athlete_id: AthleteId,
    pub position: FootballPosition,
    pub attributes: FootballAttributes,
    /// Current ability on the 1–20 scale.
    pub ability: f64,
    pub form: f64,
    pub fatigue: f64,
    pub consistency: f64,
    pub big_game: f64,
}

impl LineupPlayer {
    pub fn average(athlete_id: AthleteId, position: FootballPosition) -> Self {
        Self {
            athlete_id,
            position,
            attributes: FootballAttributes::flat(10.0),
            ability: 10.0,
            form: 1.0,
            fatigue: 0.0,
            consistency: 50.0,
            big_game: 50.0,
        }
    }
}

fn clamp_hidden(value: f64) -> f64 {
    if !value.is_finite() {
        return 50.0;
    }
    value.clamp(0.0, 100.0)
}

fn hidden_readiness_factor(consistency: f64, big_game: f64, occasion: f64) -> f64 {
    let c = clamp_hidden(consistency);
    let g = clamp_hidden(big_game);
    let occ = occasion.clamp(0.0, 1.0);
    let consistency_mod = 1.0 + ((c - 50.0) / 50.0) * 0.04;
    let big_game_mod = 1.0 + ((g - 50.0) / 50.0) * 0.12 * occ;
    (consistency_mod * big_game_mod).clamp(0.85, 1.2)
}

fn player_readiness(player: &LineupPlayer, occasion: f64) -> f64 {
    let fatigue = player.fatigue.clamp(0.0, 100.0);
    let freshness = 1.0 - (fatigue / 100.0) * 0.25;
    let base = player.form * freshness;
    base * hidden_readiness_factor(player.consistency, player.big_game, occasion)
}

fn player_level(player: &LineupPlayer) -> f64 {
    if player.ability.is_finite() && player.ability > 0.0 {
        player.ability.clamp(1.0, 20.0)
    } else {
        ((player.attributes.attack_raw() + player.attributes.defense_raw()) / 2.0).clamp(1.0, 20.0)
    }
}

/// Share of home, reputation, and player-level weight kept when both clubs share a division.
pub const SAME_DIVISION_OTHER_WEIGHT: f64 = 0.5;

/// Full weight across divisions; half of the other weights inside one division.
pub fn other_match_weight(home_division: Option<u8>, away_division: Option<u8>) -> f64 {
    match (home_division, away_division) {
        (Some(home), Some(away)) if home == away => SAME_DIVISION_OTHER_WEIGHT,
        _ => 1.0,
    }
}

/// Pulls a multiplier back toward 1. `weight` 1 keeps the full effect.
pub fn dampen_toward_neutral(factor: f64, weight: f64) -> f64 {
    let weight = weight.clamp(0.0, 1.0);
    1.0 + (factor - 1.0) * weight
}

fn blend_with_level(raw: f64, level: f64, other_weight: f64) -> f64 {
    let level_share = 0.3 * other_weight.clamp(0.0, 1.0);
    raw * (1.0 - level_share) + level * level_share
}

/// Reputation 1_000–9_000 maps to roughly 0.92–1.08.
pub fn reputation_factor(reputation: u16) -> f64 {
    let centered = (f64::from(reputation).clamp(1_000.0, 9_000.0) - 5_000.0) / 4_000.0;
    (1.0 + centered * 0.08).clamp(0.92, 1.08)
}

/// First division is strongest; each step down trims a little.
pub fn division_factor(tier: u8) -> f64 {
    let tier = if tier == 0 { 3 } else { tier };
    (1.06 - 0.02 * f64::from(tier.saturating_sub(1))).clamp(0.92, 1.06)
}

/// Club stature on top of the starting eleven.
pub fn apply_club_context(strength: TeamStrength, reputation: u16, division: u8) -> TeamStrength {
    apply_club_context_weighted(strength, reputation, division, 1.0)
}

/// Same as [`apply_club_context`], with reputation pulled toward neutral by `other_weight`.
pub fn apply_club_context_weighted(
    strength: TeamStrength,
    reputation: u16,
    division: u8,
    other_weight: f64,
) -> TeamStrength {
    let reputation = dampen_toward_neutral(reputation_factor(reputation), other_weight);
    let factor = reputation * division_factor(division);
    TeamStrength {
        atk: strength.atk * factor,
        def: strength.def * factor,
    }
}

/// Weighted attack/defense ratings from the starting eleven.
pub fn compute_team_strength(lineup: &[LineupPlayer], occasion: f64) -> TeamStrength {
    compute_team_strength_weighted(lineup, occasion, 1.0)
}

/// Same as [`compute_team_strength`], with the player-level blend scaled by `other_weight`.
pub fn compute_team_strength_weighted(
    lineup: &[LineupPlayer],
    occasion: f64,
    other_weight: f64,
) -> TeamStrength {
    if lineup.is_empty() {
        return TeamStrength { atk: 0.0, def: 0.0 };
    }

    let mut atk_sum = 0.0;
    let mut atk_weight = 0.0;
    let mut def_sum = 0.0;
    let mut def_weight = 0.0;

    for player in lineup {
        let readiness = player_readiness(player, occasion);
        let attack_weight = player.position.attack_weight();
        let defense_weight = player.position.defense_weight();
        let level = player_level(player);
        atk_sum += blend_with_level(player.attributes.attack_raw(), level, other_weight)
            * attack_weight
            * readiness;
        atk_weight += attack_weight;
        def_sum += blend_with_level(player.attributes.defense_raw(), level, other_weight)
            * defense_weight
            * readiness;
        def_weight += defense_weight;
    }

    TeamStrength {
        atk: if atk_weight == 0.0 {
            0.0
        } else {
            atk_sum / atk_weight
        },
        def: if def_weight == 0.0 {
            0.0
        } else {
            def_sum / def_weight
        },
    }
}

/// Applies Level-2 tactical modifiers onto base team strength.
pub fn apply_tactics_to_strength(
    strength: TeamStrength,
    tactics: FootballTactics,
    preparation: f64,
) -> TeamStrength {
    let modifiers = compute_tactical_modifiers(tactics);
    let prep = 1.0 + 0.08 * preparation.clamp(0.0, 1.0);
    TeamStrength {
        atk: strength.atk * modifiers.attack_factor * prep,
        def: strength.def * modifiers.defense_factor * prep,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use stadion_core::AthleteId;

    fn eleven(value: f64) -> Vec<LineupPlayer> {
        let positions = [
            FootballPosition::Gk,
            FootballPosition::Df,
            FootballPosition::Df,
            FootballPosition::Df,
            FootballPosition::Df,
            FootballPosition::Mf,
            FootballPosition::Mf,
            FootballPosition::Mf,
            FootballPosition::Fw,
            FootballPosition::Fw,
            FootballPosition::Fw,
        ];
        positions
            .into_iter()
            .enumerate()
            .map(|(i, position)| LineupPlayer {
                athlete_id: AthleteId::from_raw(i as u32),
                position,
                attributes: FootballAttributes::flat(value),
                ability: value,
                form: 1.0,
                fatigue: 0.0,
                consistency: 50.0,
                big_game: 50.0,
            })
            .collect()
    }

    #[test]
    fn stronger_lineup_has_higher_atk() {
        let weak = compute_team_strength(&eleven(8.0), 0.0);
        let strong = compute_team_strength(&eleven(14.0), 0.0);
        assert!(strong.atk > weak.atk);
        assert!(strong.def > weak.def);
    }

    #[test]
    fn tactics_shift_strength() {
        let base = compute_team_strength(&eleven(10.0), 0.0);
        let attacking = FootballTactics {
            mentality: 80.0,
            pressing: 70.0,
            defensive_line: 70.0,
            width: 60.0,
            vertical_spread: 70.0,
        };
        let boosted = apply_tactics_to_strength(base, attacking, 0.0);
        assert!(boosted.atk > base.atk);
    }

    #[test]
    fn reputation_and_division_shift_club_strength() {
        let base = compute_team_strength(&eleven(10.0), 0.0);
        let elite = apply_club_context(base, 8500, 1);
        let modest = apply_club_context(base, 2500, 4);
        assert!(elite.atk > modest.atk);
        assert!(elite.def > modest.def);
        assert!(reputation_factor(8500) > reputation_factor(2500));
        assert!(division_factor(1) > division_factor(4));
    }

    #[test]
    fn same_division_halves_the_other_match_weights() {
        assert_eq!(other_match_weight(Some(1), Some(1)), 0.5);
        assert_eq!(other_match_weight(Some(1), Some(4)), 1.0);
        assert_eq!(other_match_weight(None, Some(1)), 1.0);
        assert!((dampen_toward_neutral(1.12, 0.5) - 1.06).abs() < 1e-12);

        let base = compute_team_strength(&eleven(10.0), 0.0);
        let full = apply_club_context_weighted(base, 8500, 1, 1.0);
        let reduced = apply_club_context_weighted(base, 8500, 1, 0.5);
        assert!(reduced.atk < full.atk);
        assert!(reduced.atk > base.atk * division_factor(1));

        let mut skilled = eleven(10.0);
        for player in &mut skilled {
            player.ability = 18.0;
        }
        let full_level = compute_team_strength_weighted(&skilled, 0.0, 1.0);
        let reduced_level = compute_team_strength_weighted(&skilled, 0.0, 0.5);
        assert!(reduced_level.atk < full_level.atk);
        assert!(reduced_level.atk > compute_team_strength(&eleven(10.0), 0.0).atk);
    }
}
