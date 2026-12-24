//! Stadion Engine — Reference World Competitions Helpers & Fixed-Group Validator
//! Target suggestion: `crates/stadion-football/src/world_competitions.rs`
//! Uses integer milli-points (u32, 1000 = 1.000) and strictly geographic ContinentId.

use std::collections::HashSet;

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

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct IntercontinentalSchedulePair {
    pub stage1_host: ContinentId,
    pub stage1_away: ContinentId,
    pub stage2a_bye_host: ContinentId,
}

/// Even years: AS vs OC -> winner visits AF. Odd years: AF vs OC -> winner visits AS.
pub const fn intercontinental_even_odd_pair(year: i32) -> IntercontinentalSchedulePair {
    if year % 2 == 0 {
        IntercontinentalSchedulePair {
            stage1_host: ContinentId::As,
            stage1_away: ContinentId::Oc,
            stage2a_bye_host: ContinentId::Af,
        }
    } else {
        IntercontinentalSchedulePair {
            stage1_host: ContinentId::Af,
            stage1_away: ContinentId::Oc,
            stage2a_bye_host: ContinentId::As,
        }
    }
}

/// 4-year Club World Cup points (u32 milli-points).
/// `is_eu_mode == false`: 3/1/0 + 3 per stage advanced.
/// `is_eu_mode == true`: 2/1/0 + 4 group + 5 r16 + 1 per subsequent stage.
pub fn club_wc_4y_score_milli(
    wins: u32,
    draws: u32,
    stages_advanced: u32,
    entered_group_or_league: bool,
    reached_r16: bool,
    subsequent_stages: u32,
    is_eu_mode: bool,
) -> MilliPoints {
    if !is_eu_mode {
        wins * 3_000 + draws * 1_000 + stages_advanced * 3_000
    } else {
        let g = if entered_group_or_league { 4_000 } else { 0 };
        let r16 = if reached_r16 { 5_000 } else { 0 };
        wins * 2_000 + draws * 1_000 + g + r16 + subsequent_stages * 1_000
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct PlayoffTeam {
    pub team_id: u32,
    pub continent: ContinentId,
    pub world_ranking_milli: u32,
}

/// Assigns 8 teams into 2 paths of 4 (rank 1 in path A, rank 2 in path B),
/// enforcing no duplicate continent within the same path.
pub fn assign_playoff_8_paths(
    mut teams: Vec<PlayoffTeam>,
) -> Result<(Vec<PlayoffTeam>, Vec<PlayoffTeam>), &'static str> {
    if teams.len() != 8 {
        return Err("playoff_8 requires exactly 8 teams");
    }
    teams.sort_by(|a, b| {
        b.world_ranking_milli
            .cmp(&a.world_ranking_milli)
            .then_with(|| a.team_id.cmp(&b.team_id))
    });
    let mut path_a: Vec<PlayoffTeam> = Vec::with_capacity(4);
    let mut path_b: Vec<PlayoffTeam> = Vec::with_capacity(4);

    fn backtrack(
        idx: usize,
        teams: &[PlayoffTeam],
        a: &mut Vec<PlayoffTeam>,
        b: &mut Vec<PlayoffTeam>,
    ) -> bool {
        if idx == teams.len() {
            return a.len() == 4 && b.len() == 4;
        }
        let t = &teams[idx];
        let can_a = a.len() < 4 && !a.iter().any(|x| x.continent == t.continent);
        let can_b = b.len() < 4 && !b.iter().any(|x| x.continent == t.continent);

        // Anchor #1 in Path A, #2 in Path B.
        if idx == 0 && can_a {
            a.push(t.clone());
            if backtrack(idx + 1, teams, a, b) {
                return true;
            }
            a.pop();
            return false;
        }
        if idx == 1 && can_b {
            b.push(t.clone());
            if backtrack(idx + 1, teams, a, b) {
                return true;
            }
            b.pop();
            return false;
        }
        if can_a {
            a.push(t.clone());
            if backtrack(idx + 1, teams, a, b) {
                return true;
            }
            a.pop();
        }
        if can_b {
            b.push(t.clone());
            if backtrack(idx + 1, teams, a, b) {
                return true;
            }
            b.pop();
        }
        false
    }

    if backtrack(0, &teams, &mut path_a, &mut path_b) {
        Ok((path_a, path_b))
    } else {
        Err("could not separate continents into two 4-team paths")
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct FixedGroupSpec {
    pub group_id: String,
    pub slot_order: usize,
    pub team_ids: Vec<String>,
}

/// Strictly preserves group membership and order from datapacks without reshuffling.
pub fn validate_fixed_groups(
    groups: &[FixedGroupSpec],
    expected_groups: usize,
    expected_teams_per_group: usize,
) -> Result<(), &'static str> {
    if groups.len() != expected_groups {
        return Err("group count mismatch");
    }
    let mut seen_groups = HashSet::new();
    let mut seen_teams = HashSet::new();
    for (idx, g) in groups.iter().enumerate() {
        if g.slot_order != idx {
            return Err("group slot_order must preserve sequential declared order");
        }
        if !seen_groups.insert(g.group_id.as_str()) {
            return Err("duplicate group_id");
        }
        if g.team_ids.len() != expected_teams_per_group {
            return Err("group team count mismatch");
        }
        for tid in &g.team_ids {
            if !seen_teams.insert(tid.as_str()) {
                return Err("duplicate team_id across fixed groups");
            }
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn test_intercontinental_alternation() {
        let even = intercontinental_even_odd_pair(2026);
        assert_eq!(even.stage1_host, ContinentId::As);
        assert_eq!(even.stage2a_bye_host, ContinentId::Af);
        let odd = intercontinental_even_odd_pair(2027);
        assert_eq!(odd.stage1_host, ContinentId::Af);
        assert_eq!(odd.stage2a_bye_host, ContinentId::As);
    }

    #[test]
    fn test_club_wc_4y_scoring() {
        assert_eq!(club_wc_4y_score_milli(3, 1, 2, true, true, 0, false), 16_000);
        assert_eq!(club_wc_4y_score_milli(4, 2, 0, true, true, 2, true), 21_000);
    }

    #[test]
    fn test_playoff_8_separation_2030_slots() {
        // 2030 slots: EU(1), AF(2), SA(2), NA(1), AS(1), OC(1) = 8 teams
        let teams = vec![
            PlayoffTeam { team_id: 1, continent: ContinentId::Eu, world_ranking_milli: 90_000 },
            PlayoffTeam { team_id: 2, continent: ContinentId::Sa, world_ranking_milli: 85_000 },
            PlayoffTeam { team_id: 3, continent: ContinentId::Af, world_ranking_milli: 80_000 },
            PlayoffTeam { team_id: 4, continent: ContinentId::Sa, world_ranking_milli: 75_000 },
            PlayoffTeam { team_id: 5, continent: ContinentId::Af, world_ranking_milli: 70_000 },
            PlayoffTeam { team_id: 6, continent: ContinentId::Na, world_ranking_milli: 65_000 },
            PlayoffTeam { team_id: 7, continent: ContinentId::As, world_ranking_milli: 60_000 },
            PlayoffTeam { team_id: 8, continent: ContinentId::Oc, world_ranking_milli: 50_000 },
        ];
        let (a, b) = assign_playoff_8_paths(teams).expect("must separate cleanly");
        assert_eq!(a.len(), 4);
        assert_eq!(b.len(), 4);
        assert_eq!(a[0].team_id, 1);
        assert_eq!(b[0].team_id, 2);
        let sa_a: HashSet<_> = a.iter().map(|t| t.continent).collect();
        let sa_b: HashSet<_> = b.iter().map(|t| t.continent).collect();
        assert_eq!(sa_a.len(), 4);
        assert_eq!(sa_b.len(), 4);
    }

    #[test]
    fn test_fixed_groups_preservation() {
        let g = vec![
            FixedGroupSpec { group_id: "A".into(), slot_order: 0, team_ids: vec!["T1".into(), "T2".into()] },
            FixedGroupSpec { group_id: "B".into(), slot_order: 1, team_ids: vec!["T3".into(), "T4".into()] },
        ];
        assert_eq!(validate_fixed_groups(&g, 2, 2), Ok(()));
        let dup = vec![
            FixedGroupSpec { group_id: "A".into(), slot_order: 0, team_ids: vec!["T1".into(), "T2".into()] },
            FixedGroupSpec { group_id: "B".into(), slot_order: 1, team_ids: vec!["T1".into(), "T4".into()] },
        ];
        assert!(validate_fixed_groups(&dup, 2, 2).is_err());
    }
}
