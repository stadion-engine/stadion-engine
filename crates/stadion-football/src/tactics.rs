//! Level-2 tactics (port of `packages/sports/football/src/tactics.ts`).

use serde::{Deserialize, Serialize};

/// Level-2 tactical axes on a 0–100 scale (50 = balanced).
#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FootballTactics {
    pub mentality: f64,
    pub pressing: f64,
    pub defensive_line: f64,
    pub width: f64,
    pub vertical_spread: f64,
}

impl Default for FootballTactics {
    fn default() -> Self {
        Self {
            mentality: 50.0,
            pressing: 50.0,
            defensive_line: 50.0,
            width: 50.0,
            vertical_spread: 50.0,
        }
    }
}

pub fn clamp_tactic_axis(value: f64) -> f64 {
    if !value.is_finite() {
        return 50.0;
    }
    value.clamp(0.0, 100.0)
}

/// Level-2 axes for a club strategy label (port of `tacticsFromStrategyId`).
pub fn tactics_from_strategy(strategy_id: &str) -> FootballTactics {
    match strategy_id {
        "attacking" => FootballTactics {
            mentality: 72.0,
            pressing: 62.0,
            defensive_line: 60.0,
            width: 58.0,
            vertical_spread: 72.0,
        },
        "defensive" => FootballTactics {
            mentality: 28.0,
            pressing: 38.0,
            defensive_line: 32.0,
            width: 42.0,
            vertical_spread: 34.0,
        },
        "counter" => FootballTactics {
            mentality: 40.0,
            pressing: 30.0,
            defensive_line: 28.0,
            width: 55.0,
            vertical_spread: 40.0,
        },
        _ => FootballTactics::default(),
    }
}

pub fn normalize_tactics(tactics: FootballTactics) -> FootballTactics {
    FootballTactics {
        mentality: clamp_tactic_axis(tactics.mentality),
        pressing: clamp_tactic_axis(tactics.pressing),
        defensive_line: clamp_tactic_axis(tactics.defensive_line),
        width: clamp_tactic_axis(tactics.width),
        vertical_spread: clamp_tactic_axis(tactics.vertical_spread),
    }
}

fn axis_offset(value: f64) -> f64 {
    (clamp_tactic_axis(value) - 50.0) / 50.0
}

#[derive(Clone, Copy, Debug, PartialEq)]
pub struct TacticalStrengthModifiers {
    pub attack_factor: f64,
    pub defense_factor: f64,
}

/// Converts tactics into multiplicative strength factors.
pub fn compute_tactical_modifiers(tactics: FootballTactics) -> TacticalStrengthModifiers {
    let t = normalize_tactics(tactics);
    let mentality = axis_offset(t.mentality);
    let pressing = axis_offset(t.pressing);
    let line = axis_offset(t.defensive_line);
    let width = axis_offset(t.width);
    let vertical = axis_offset(t.vertical_spread);

    let attack_factor =
        1.0 + 0.09 * mentality + 0.045 * pressing + 0.03 * line + 0.04 * width + 0.055 * vertical;
    let defense_factor =
        1.0 - 0.07 * mentality + 0.035 * pressing - 0.055 * line - 0.03 * width - 0.05 * vertical;

    TacticalStrengthModifiers {
        attack_factor: attack_factor.clamp(0.75, 1.3),
        defense_factor: defense_factor.clamp(0.75, 1.3),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn balanced_is_near_identity() {
        let m = compute_tactical_modifiers(FootballTactics::default());
        assert!((m.attack_factor - 1.0).abs() < 1e-12);
        assert!((m.defense_factor - 1.0).abs() < 1e-12);
    }

    #[test]
    fn attacking_raises_attack_factor() {
        let t = FootballTactics {
            mentality: 72.0,
            pressing: 62.0,
            defensive_line: 60.0,
            width: 58.0,
            vertical_spread: 72.0,
        };
        let m = compute_tactical_modifiers(t);
        assert!(m.attack_factor > 1.0);
    }
}
