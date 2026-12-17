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

/// Weighted attack/defense ratings from the starting eleven.
pub fn compute_team_strength(lineup: &[LineupPlayer], occasion: f64) -> TeamStrength {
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
        atk_sum += player.attributes.attack_raw() * attack_weight * readiness;
        atk_weight += attack_weight;
        def_sum += player.attributes.defense_raw() * defense_weight * readiness;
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
}
