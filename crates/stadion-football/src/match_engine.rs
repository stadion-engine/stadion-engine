//! Level-1 / Level-2 football match (Poisson xG).

use crate::strength::{apply_tactics_to_strength, compute_team_strength, LineupPlayer};
use crate::tactics::FootballTactics;
use serde::{Deserialize, Serialize};
use stadion_core::{sample_poisson, ClubId, Rng};

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct TeamStrength {
    pub atk: f64,
    pub def: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct ExpectedGoals {
    pub home: f64,
    pub away: f64,
}

#[derive(Clone, Copy, Debug, PartialEq, Serialize, Deserialize)]
pub struct Level1Params {
    /// Baseline expected goals per team before strength and home adjustments.
    pub g_base: f64,
    /// Sensitivity of expected goals to (atk - def) differences.
    pub k: f64,
    /// Home advantage multiplier H.
    pub home_advantage: f64,
}

impl Default for Level1Params {
    fn default() -> Self {
        Self {
            g_base: 1.3,
            k: 0.18,
            home_advantage: 1.12,
        }
    }
}

/// λ_home = G_base * exp(k * (atk_home - def_away)) * H  
/// λ_away = G_base * exp(k * (atk_away - def_home)) / H
pub fn compute_expected_goals(
    home: TeamStrength,
    away: TeamStrength,
    params: Level1Params,
) -> ExpectedGoals {
    ExpectedGoals {
        home: params.g_base * (params.k * (home.atk - away.def)).exp() * params.home_advantage,
        away: (params.g_base * (params.k * (away.atk - home.def)).exp()) / params.home_advantage,
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum MatchWinner {
    Home,
    Away,
    Draw,
}

#[derive(Clone, Debug, PartialEq)]
pub struct MatchResult {
    pub home_id: ClubId,
    pub away_id: ClubId,
    pub home_goals: u32,
    pub away_goals: u32,
    pub expected_goals: ExpectedGoals,
    pub winner: MatchWinner,
}

fn resolve_winner(home_goals: u32, away_goals: u32) -> MatchWinner {
    match home_goals.cmp(&away_goals) {
        std::cmp::Ordering::Greater => MatchWinner::Home,
        std::cmp::Ordering::Less => MatchWinner::Away,
        std::cmp::Ordering::Equal => MatchWinner::Draw,
    }
}

/// Simulate from precomputed team strengths.
pub fn simulate_level1(
    home_id: ClubId,
    away_id: ClubId,
    home: TeamStrength,
    away: TeamStrength,
    rng: &mut Rng,
    params: Level1Params,
) -> MatchResult {
    let expected_goals = compute_expected_goals(home, away, params);
    let home_goals = sample_poisson(expected_goals.home, rng);
    let away_goals = sample_poisson(expected_goals.away, rng);
    MatchResult {
        home_id,
        away_id,
        home_goals,
        away_goals,
        expected_goals,
        winner: resolve_winner(home_goals, away_goals),
    }
}

#[derive(Clone, Copy, Debug)]
pub struct SimulateOptions {
    pub apply_tactics: bool,
    pub occasion: f64,
    pub home_preparation: f64,
    pub away_preparation: f64,
}

impl Default for SimulateOptions {
    fn default() -> Self {
        Self {
            apply_tactics: false,
            occasion: 0.0,
            home_preparation: 0.0,
            away_preparation: 0.0,
        }
    }
}

/// Inputs for [`simulate_match`] (keeps the call site under clippy's arity limit).
pub struct MatchSimulateInput<'a> {
    pub home_id: ClubId,
    pub away_id: ClubId,
    pub home_lineup: &'a [LineupPlayer],
    pub away_lineup: &'a [LineupPlayer],
    pub home_tactics: FootballTactics,
    pub away_tactics: FootballTactics,
    pub params: Level1Params,
    pub options: SimulateOptions,
}

/// Level-1 (and optional Level-2 tactics) from lineups.
pub fn simulate_match(input: MatchSimulateInput<'_>, rng: &mut Rng) -> MatchResult {
    let mut home = compute_team_strength(input.home_lineup, input.options.occasion);
    let mut away = compute_team_strength(input.away_lineup, input.options.occasion);
    if input.options.apply_tactics {
        home = apply_tactics_to_strength(home, input.home_tactics, input.options.home_preparation);
        away = apply_tactics_to_strength(away, input.away_tactics, input.options.away_preparation);
    }
    simulate_level1(input.home_id, input.away_id, home, away, rng, input.params)
}

#[cfg(test)]
mod tests {
    use super::*;
    use stadion_core::ClubId;

    #[test]
    fn equal_teams_home_advantage_raises_home_xg() {
        let s = TeamStrength {
            atk: 50.0,
            def: 50.0,
        };
        let xg = compute_expected_goals(s, s, Level1Params::default());
        assert!(xg.home > xg.away);
        assert!((xg.home * xg.away - 1.3_f64.powi(2)).abs() < 1e-9);
    }

    #[test]
    fn golden_scoreline_for_seed() {
        let mut rng = Rng::new(1_234_567);
        let home = TeamStrength {
            atk: 55.0,
            def: 48.0,
        };
        let away = TeamStrength {
            atk: 52.0,
            def: 50.0,
        };
        let result = simulate_level1(
            ClubId::from_raw(0),
            ClubId::from_raw(1),
            home,
            away,
            &mut rng,
            Level1Params::default(),
        );
        // Locked against this crate's Mulberry32 + Knuth Poisson port.
        assert_eq!((result.home_goals, result.away_goals), (3, 1));
        assert_eq!(result.winner, MatchWinner::Home);
    }

    #[test]
    fn deterministic_across_runs() {
        let home = TeamStrength {
            atk: 40.0,
            def: 40.0,
        };
        let away = TeamStrength {
            atk: 45.0,
            def: 42.0,
        };
        let a = simulate_level1(
            ClubId::from_raw(0),
            ClubId::from_raw(1),
            home,
            away,
            &mut Rng::new(99),
            Level1Params::default(),
        );
        let b = simulate_level1(
            ClubId::from_raw(0),
            ClubId::from_raw(1),
            home,
            away,
            &mut Rng::new(99),
            Level1Params::default(),
        );
        assert_eq!(a.home_goals, b.home_goals);
        assert_eq!(a.away_goals, b.away_goals);
    }
}
